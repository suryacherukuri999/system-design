title: LSM trees: write first, tidy up later
sum: How Cassandra, RocksDB and friends write so quickly. Memory, log, sorted files, and the cleaning in the background that makes it work.
words: lsm tree log structured merge memtable sstable write ahead log wal flush compaction size tiered leveled tombstone bloom filter sparse index block cache amplification rocksdb cassandra leveldb
---
A [B-tree](b-trees.html) changes data **in its place**: find the page, read it, change it, write it back. For each write the disk must jump to a different spot. If a hundred thousand writes come per second, that is too slow. An **LSM tree** never changes anything. It only writes **new** sorted files, and tidies up later.

> ex: The desk and the folders|You do not walk to the cabinet for every single paper. New papers go on a sorted pile on the desk. When the pile is high, it becomes one folder in the cabinet. On Friday you merge the folders and throw away what is outdated.

## The three parts
::flow Quick in front, tidy behind
Write:c@0,0
Log on disk:db@1,0 | Table in memory:hl@1,1
Sorted file 3:s@2,1 | Sorted file 2:s@2,2 | Sorted file 1:s@2,3
Write > Log on disk: 1
Write > Table in memory: 2
Table in memory ~> Sorted file 3: when full
Sorted file 3 -- Sorted file 2
Sorted file 2 -- Sorted file 1
::

::stack Who is who
cols: Name | What it is | Why
{ip} **Write-ahead log** | A file where every change is added at the end | So that nothing is lost if the power goes
{tcp} **Memtable** | A sorted table in memory | Taking in new things is very quick
{app} **SSTable** | A sorted file on disk that never changes | Easy to search and to merge
::

## How a write goes
::seq Two quick steps, and done
App | Log | Memory | Disk
0>1: price of lamp = 25 || added at the end, no jump
0>2: price of lamp = 25
2+>0: done
--- later, when the table in memory is full (for example 64 MB)
2>3: write one sorted file
3>1: this part of the log may go
::

The disk only ever writes at the end or writes one large file in one go. That is what disks do best.

## How a read goes
The newest value wins, so look at the newest place first:

::flow Where is "lamp"?
Read "lamp":c@0,0
Memory:hl@1,0 | File 3:s@1,1 | File 2:s@1,2 | File 1:s@1,3
Found, 25:ok@2,2
Read "lamp" > Memory
Memory > File 3: not here
File 3 > File 2: not here
File 2 +> Found, 25
File 2 ~> File 1: not needed
::

If a key does **not** exist, all files would have to be searched. Three helpers make this quick:

::steps Three helpers
Bloom filter | A tiny check for each file: "surely not in here" or "perhaps". Nearly all useless files are skipped
Signs inside the file | Every hundredth key and its place is kept in memory. So only one small block must be read
Block cache | Blocks that were just read stay in memory
::

How the first one works: [Bloom filter](bloom-filter.html).

## Changing and deleting
Files never change. So:
- **Change:** write the new value. The old one still lies in an older file, but nobody looks that far.
- **Delete:** write a little gravestone (**tombstone**): "lamp is gone". Without it the old value would come back to life.

::cells The same key in three files
row File 3, newest: lamp: deleted:hot
row File 2: lamp: 25:dim
row File 1, oldest: lamp: 30:dim
note: the answer is: there is no lamp
::

## Tidying up: compaction
More and more files would make reading slow, and old values waste space. So a program in the background merges files. That is easy because all of them are sorted.

::tables Two old files become one new one
[file 1] key, value
chair, 80
lamp, 30 !dim
table, 120
[file 2] key, value
desk, 200
lamp, 25
table, deleted !hot
[merged] key, value
chair, 80 !ok
desk, 200 !ok
lamp, 25 !ok
::

### Two ways to tidy up
::stack When are files merged?
cols: | By size | By levels
{tcp} Rule | Four files of about the same size become one large | Each level is ten times larger than the one above, and inside a level no key is twice
{ip} Writing | **Cheaper** | Data is rewritten more often
{app} Reading | More files to look at | **At most one file per level**
{eth} Space | May need twice as much for a while | About 10% extra
{plain} Take it for | Very many writes | Many reads
::

::bars Levels: each one is ten times larger, so a few levels reach terabytes
Level 1 | 1 GB | 1
Level 2 | 10 GB | 10
Level 3 | 100 GB | 100
::

## Nothing is free: three prices
::stack You can make two of them small, never all three
cols: Price | It means | Who has it worst
{hot} **Write amplification** | One byte of yours is written several times, because files are merged again and again | Levels
{eth} **Read amplification** | One question looks into several files | By size
{ip} **Space amplification** | Old values still lie around | By size
::

> warn: When tidying up cannot keep pace|If more comes in than the cleaner can merge, the number of files grows, reads get slow, and in the end the database slows down the writers. Watch the number of waiting files.

## "All from A to F"
Every file may hold a part of the answer. So all files are read side by side, like a zip: always take the smallest next key, and if a key comes twice, the newest wins. That is slower than in a B+ tree.

## LSM or B-tree?
| | B-tree | LSM tree |
| Writes | Change in place, disk jumps | Only add, very quick |
| Reads | Quick and always the same | Quick, but may look into several files |
| Space | Pages 70% full | Tight, compresses well |
| Work in the background | Little | A lot |
| Used by | PostgreSQL, MySQL, Oracle | Cassandra, ScyllaDB, RocksDB, HBase |

## The official words
| They say | It means |
| **LSM tree (log structured merge tree)** | The whole idea: write in memory, save sorted files, merge them later |
| **SSTable (sorted string table)** | The sorted file on the disk, never changed again |
| **WAL (write ahead log)** | The notebook that saves you after a power cut |
| **Flush** | The full list in memory becomes a file |
| **Size tiered, leveled** | Merge files of similar size, or keep levels without overlaps |
| **Sparse index** | Only some keys are noted. From there it is a short look |
| **RocksDB, LevelDB** | Two well known programs that work this way |

!! An LSM tree never changes data in place. It writes to memory and a log, and then puts sorted files on disk.
!! Reads look at the newest data first, and a Bloom filter skips the files that surely do not have the key.
!! Compaction merges files in the background. I pay with extra writes to get quick reads and less space.
?? Why is a write in an LSM tree so quick?
It goes to memory and to the end of a log. The disk does not have to jump.
?? What is a tombstone?
A note that a key was deleted. It is needed because older files still contain the old value.
?? What would happen without compaction?
More and more files, slower reads, and old values that waste space.
?? Which way of tidying up is better for many reads?
By levels: a key is in at most one file per level.
?? Your computer crashes while data is only in memory. Is it lost?
No. It is also in the log, and after the restart the table in memory is built again from it.
