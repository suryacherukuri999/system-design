title: How the data lies on the disk
sum: Two questions decide what a database is good at: does it change in place or only append? And does it keep rows together, or columns?
words: storage engine b-tree lsm tree memtable sstable compaction bloom filter tombstone write amplification read amplification column store row store olap oltp parquet compression run length encoding dictionary cassandra rocksdb clickhouse data warehouse etl cdc
---
Why is Cassandra so quick at writing and PostgreSQL so good at single rows? Why does a report over a billion rows take one second in one system and an hour in another? The answer lies in how the bytes are placed on the disk.

A disk likes one thing most: reading and writing **in one long line**. It dislikes jumping around.

## Question 1: change in place, or only append?

### Way A: the B-tree (change in place)
You know it from [indexes](indexes.html). To change a row, the database finds its page, changes it in memory, and later writes the whole page back to the **same place**.

::flow Changing 100 bytes in a B-tree
Change 100 bytes:c@0,0 | Log:q@1,0
Page 812 in memory:cache@1,1 | Page 812 on the disk:st@2,1
Change 100 bytes > Log: 1. at once
Change 100 bytes > Page 812 in memory: 1. at once
Page 812 in memory => Page 812 on the disk: 2. later, all 8 KB
::

100 bytes changed, 8,192 bytes written. This is called **write amplification**.

### Way B: the LSM tree (only append)
LSM means *log-structured merge*. The idea: **never change a file. Only write new ones, and tidy up later.**

::flow How a write goes through an LSM tree
Write:c@0,0 | Log:q@1,0
Sorted list in memory:hl@0,1 | New sorted file:st@1,1 | Larger sorted file:st@2,1
Write > Log: for a crash
Write > Sorted list in memory
Sorted list in memory > New sorted file: when full
New sorted file ~> Larger sorted file: merge
::

1. The new value goes into the log (in case of a crash) and into a sorted list in memory, the **memtable**. Done. That is why writing is so quick.
2. When the memtable is full (for example 64 MB), it is written to the disk in one go, as a sorted file: an **SSTable**. This file is never changed again.
3. In the background, several files are merged into a larger one: **compaction**.

::tables Compaction: the newest value wins, deleted keys disappear
[old file] key, value
anna, Dallas !dim
ben, Austin
cara, Dallas !dim
op plus
[newer file] key, value
anna, Paris !ok
cara, deleted !hot
dev, Boston
op becomes
[merged file] key, value
anna, Paris !ok
ben, Austin
dev, Boston
::

Because both files are sorted, merging is easy: two fingers walk along the lists.

**Deleting** is also a write: a small marker, the **tombstone**, says "this key is gone". The real space becomes free at the next compaction.

### Reading from an LSM tree
The value could be in memory or in any of the files. So look from new to old:

::flow Where is "anna"?
Read anna:c@0,0 | In memory?:hl@1,0
Newest file?:st@1,1
Older file?:st@1,2
Found:ok@2,1
Read anna > In memory?
In memory? > Newest file?: no
Newest file? > Older file?: no
In memory? +> Found: yes
Newest file? +> Found: yes
Older file? +> Found: yes
::

With many files this would be slow, above all for keys that do not exist. A clever small helper solves it.

### The Bloom filter: "surely not" or "maybe"
A **Bloom filter** is a row of bits, all 0 at the start. For each key in the file, three hash functions choose three places, and these become 1.

::cells Put "anna" in: places 1, 4 and 7. Put "ben" in: places 2, 4 and 9
row Place: 0:dim, 1:dim, 2:dim, 3:dim, 4:dim, 5:dim, 6:dim, 7:dim, 8:dim, 9:dim
row Bits: 0, 1:ok, 1:warm, 0, 1:ok, 0, 0, 1:ok, 0, 1:warm
::

Now ask: is "zoe" in this file? Her places are 1, 5 and 9.

::cells One of the three is 0, so "zoe" was surely never put in
row Bits: 0:dim, 1:ok, 1:dim, 0:dim, 1:dim, 0:hot, 0:dim, 1:dim, 0:dim, 1:ok
ptr 5: a zero: surely not here
::

- One 0 is enough: **surely not in this file**. Skip it, no disk needed.
- All three are 1: **maybe**. Look into the file. Sometimes it was only a coincidence.
- With about 10 bits per key, only 1 of 100 such questions is a false alarm.

### Side by side
::stack B-tree or LSM tree?
cols: | B-tree | LSM tree
{plain} Writing | Slower, many places | Very quick, one line after another
{plain} Reading one row | Quick, always 3 to 4 pages | A little slower, several files
{plain} Reading a range | Very good | Good, but several files must be merged
{plain} Space | Pages are partly empty | Dense, but old values wait for the clean-up
{plain} Surprise | Page splits | Compaction can slow everything down for a while
{good} Used in | PostgreSQL, MySQL | Cassandra, RocksDB, HBase, ScyllaDB
::

## Question 2: rows together, or columns together?
The same small table, written on the disk in two ways:

::tables The table
[orders] id, city, total
101, Dallas, 30
102, Dallas, 50
103, Austin, 20
::

::cells Row store: one row after the other
row Disk: 101:cool, Dallas:cool, 30:cool, 102:warm, Dallas:warm, 50:warm, 103:ok, Austin:ok, 20:ok
brace 0-2: row 1
brace 3-5: row 2
brace 6-8: row 3
::

::cells Column store: one column after the other
row Disk: 101:cool, 102:cool, 103:cool, Dallas:warm, Dallas:warm, Austin:warm, 30:ok, 50:ok, 20:ok
brace 0-2: all ids
brace 3-5: all cities
brace 6-8: all totals
::

"Show order 102": the row store reads one place, the column store three. "Average of all totals": the row store reads **everything**, the column store only the last part.

::bars Average of one column in a table with 20 columns and 100 GB
Row store | reads 100 GB | 100 | hot
Column store | reads 5 GB | 5 | good
Column store, compressed | reads about 1 GB | 1 | good
::

### Why columns shrink so well
Equal things stand next to each other, so they can be written short.

::cells Run-length: write the value once, and how often it comes
row Before: Austin:warm, Austin:warm, Dallas:cool, Dallas:cool, Dallas:cool, Dallas:cool
row After: Austin ×2:warm, Dallas ×4:cool
::

::cells Dictionary: Austin is number 0, Dallas is number 1
row Before: Dallas:cool, Dallas:cool, Austin:warm, Dallas:cool, Dallas:cool, Austin:warm
row Stored: 1:cool, 1:cool, 0:warm, 1:cool, 1:cool, 0:warm
::

## Daily work and reports: two systems
::stack OLTP and OLAP
cols: | Daily work (OLTP) | Reports (OLAP)
{plain} Question | "Order 102, please" | "Sales per month and city since 2022"
{plain} Reads | A few rows, all columns | Millions of rows, few columns
{plain} Writes | One row at a time, all day | Large loads
{plain} Storage | Rows | Columns
{good} Used | PostgreSQL, MySQL | ClickHouse, BigQuery, Snowflake, Parquet files
::

A heavy report on the shop's own database would slow down every customer. So the data is copied into a second system:

::flow From the shop to the reports
App:c@0,0 | Shop database:db@1,0 | Stream of changes:q@2,0
Reports:ok@1,1 | Data warehouse:db@2,1
App <> Shop database: rows
Shop database > Stream of changes: each change
Stream of changes > Data warehouse
Data warehouse > Reports: columns
::

Sending every change as it happens is called **CDC** (change data capture). Copying everything once a night is called **ETL** (extract, transform, load).

## The official words
| They say | It means |
| **Storage engine** | The part of a database that puts the rows on the disk |
| **Encoding (serialization)** | How a row becomes bytes |
| **Read amplification** | One question makes the disk read in several places |

!! A B-tree changes pages in place and is good at reading. An LSM tree only appends and is good at writing, and it tidies up later with compaction.
!! A Bloom filter answers "surely not here" or "maybe", so an LSM tree can skip most files.
!! For reports I use a column store: it reads only the needed columns, and they compress very well.

?? Why is writing in Cassandra so quick?
A write only goes to the end of a log and into a list in memory. Sorting files and cleaning up happens later.
?? A Bloom filter says "maybe". What does it mean?
The key may be in the file, so you must look. If it says "no", it is surely not there.
?? What is a tombstone?
A marker that says a key was deleted. Files are never changed, so the old value disappears only at the next compaction.
?? Why is a column store bad for "show me order 102"?
The parts of one row lie in many different places, one for each column.
?? What is write amplification?
More bytes are written to the disk than you changed. In a B-tree a whole page for a few bytes, in an LSM tree again at every merge.
