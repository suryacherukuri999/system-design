title: Wide-column databases: built for endless writing
sum: Billions of chat messages, no single boss, three copies of everything. How Cassandra stores rows, why you start with the questions, and what goes wrong with a bad key.
words: wide column cassandra scylladb hbase bigtable partition key clustering column sparse rows query first denormalize bucketing ring replication factor gossip tunable consistency one quorum all memtable sstable upsert last write wins tombstone ttl
---
A chat app writes 200,000 messages per second, day and night, in all countries. Nothing may stop when a machine dies. One relational database with one writing machine cannot do this. A **wide-column database** spreads the writes over a hundred machines, and none of them is the boss.

> ex: Many post boxes|A small shop has one letter box. A city has five hundred, and each street knows its own. Nobody has to walk to the main office, and if one box is broken, you use the next.

## First: a name that misleads
::stack Wide column is not "columnar"
cols: | Wide column | Columnar
{tcp} Stores together | All of **one row group**, for example one chat | All values of **one column**
{ip} Made for | Many small writes and reads | Reports over billions of rows
{plain} Examples | Cassandra, ScyllaDB, HBase | BigQuery, Snowflake, Parquet files
::

## How the data lies
The key has two parts, and they do different jobs:

::tables Same chat = same machine. Inside a chat: sorted by time
[messages] chat (which machine), time (which order), from, text
room 5, 10:03, Anna, see you !cool
room 5, 10:02, Ben, great !cool
room 5, 10:01, Anna, at eight? !cool
room 9, 10:02, Cara, who is there? !warm
::

- **Partition key** (here: chat): decides which machine holds the rows. Everything with the same value lies together.
- **Clustering key** (here: time): the order inside.

"The newest 50 messages of room 5" is now: go to one machine, jump to one place, read 50 rows in a row. It does not matter that there are 100 billion other messages.

**Rows may have holes.** Each row stores only the columns that it really has. A missing one costs nothing.

## Start with the questions
In a relational database you first think about the things. Here you first write down **the questions**, and then make one table for each:

::flow One message is written into two tables
New message:c@0,1
messages_by_chat:db@1,0 | messages_by_user:db@1,2
Show room 5:ok@2,0 | Show all from Anna:ok@2,2
New message > messages_by_chat
New message > messages_by_user
messages_by_chat +> Show room 5
messages_by_user +> Show all from Anna
::

The same data twice? Yes, on purpose. There are no joins, writes are cheap, and disks too. What you pay with: a question that you did not plan has no table.

## A good partition key
Two things must be right:
- **Spread evenly.** Not "country": then the machine with India drowns while the one with Iceland sleeps.
- **Not too large.** One partition should stay under about 100 MB.

::stack Three keys for the same messages
cols: Key | What happens
{hot} Date | Everything of today goes to one machine
{eth} Chat | Good, but a room with 5,000 messages a day grows for ever: 365 MB per year
{good} Chat + month | Each month a new, small part. "Bucketing"
::

::cells Room 5 cut into months
row Room 5: 2026-04, 2026-05, 2026-06, 2026-07:ok
ptr 3: newest messages: only this part is read
::

If July has too few messages, the app simply goes on with June.

## Many machines, no boss
::ring Each partition lives on the next three machines
nodes: A@0, B@60, C@120, D@180, E@240, F@300
keys: room 5@70>C
copy: C, D, E
::

The hash of the key gives a place on the [ring](consistent-hashing.html). The next machine clockwise takes it, and the two after that keep a copy (here the green ones, C, D and E). Every machine can take your request and passes it on. They tell each other who is alive by [gossip](gossip.html).

(HBase is built differently: it has one responsible machine per part of the data, and a master. Then every read is right, but if that machine dies, its part is away for some seconds.)

## You choose how strict it is, for every request
With three copies:

::stack How many must answer?
cols: Level | Waits for | Good | Bad
{tcp} **ONE** | 1 of 3 | Quickest, works if two are down | You may read something old
{good} **QUORUM** | 2 of 3 | Right, and one may be down | A bit slower
{hot} **ALL** | 3 of 3 | Very right | One machine down, and nothing works
::

Write with QUORUM and read with QUORUM: 2 + 2 is more than 3, so at least one machine is in both groups and knows the newest value. More about it: [key-value stores](key-value-stores.html).

## Why writing is so quick
Each machine works like an [LSM tree](lsm-trees.html): a line in the log, a line in memory, done. No reading before writing.

This has a surprising effect: **insert and update are the same thing.** The database does not look whether the row exists. It writes the value with a time stamp, and later the **newest time wins**.

::seq Nobody checks what was there before
App | Machine
0>1: row 7, name = Anna, time 100
1+>0: done
0>1: row 7, name = Anne, time 105
1+>0: done || it did not even look
0>1: read row 7
1: Anna (100) or Anne (105)? The newer one
1+>0: Anne
::

> warn: Clocks must agree|If the clock of one server is three seconds ahead, its old value beats a newer one. So all machines need well set [clocks](clock-synchronization.html).

## Deleting leaves gravestones
Because other copies might still have the row, a delete is written as a small note: "this is gone" (**tombstone**). It stays for some days, so that every copy hears of it.

::cells Reading a list that was used as a queue
row Partition: gone:hot, gone:hot, gone:hot, gone:hot, gone:hot, gone:hot, gone:hot, job 8:ok
note: to find one living row, seven gravestones are read
::

So do not use it as a queue. If things shall disappear after some time, give them a lifetime (TTL) from the start, and put old and new data into different partitions.

## What it does not do
| You want | Here |
| Join two tables | No. Write the data twice |
| Search by any column | Slow or impossible. Make another table |
| Several rows changed together | Only inside one partition, and slower |
| Sum over everything | No. Send the data to a [warehouse](data-warehouse.html) |

## When to take it
Very many writes, too much data for one machine, several countries, and you know your questions. Typical: chat messages, activity lists, measurements, "last seen". Netflix and Apple have run huge Cassandra systems, and Discord keeps its messages in ScyllaDB.

Do **not** take it for a small shop, for bookkeeping, or when new questions come every week.

## The official words
| They say | It means |
| **Sparse** | A row holds only the columns it really has |
| **Query first design** | One table for each question, even if facts are stored twice |
| **Replication factor** | How many copies there are, often 3 |
| **Tunable consistency** | Each question says how many copies must answer |
| **Memtable, SSTable** | The list in memory, and the sorted file on the disk |
| **Upsert** | Insert or overwrite, without looking first |
| **Bigtable, Cassandra, HBase** | Three well known ones |

!! The partition key says which machine, the clustering key says which order. A good read touches one partition.
!! I start with the questions and make one table for each. Data is stored several times on purpose.
!! With three copies I write and read with quorum, so I always see the newest value and one machine may fail.
?? What are the two parts of the key for?
The partition key chooses the machine, the clustering key sorts the rows inside.
?? Why is the date a bad partition key?
Everything written today goes to the same machine.
?? What is bucketing?
Adding something like the month to the key, so that a partition cannot grow without end.
?? Why is an insert the same as an update?
The database does not look at the old row. It writes the value with a time stamp, and the newest wins.
?? Why are many deletes a problem?
Each leaves a tombstone, and reads must walk over them until they are cleaned away.
