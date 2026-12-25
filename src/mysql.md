title: MySQL: the workhorse of the web
sum: Rows sorted by their number, the diary, old versions, locks and gaps, copies for reading, what happens when the leader dies, and cutting it into pieces.
words: mysql innodb myisam buffer pool redo log undo log mvcc doublewrite clustered index secondary index covering composite leftmost prefix explain isolation repeatable read gap lock next-key lock for update skip locked nowait deadlock optimistic pessimistic binlog replication row based asynchronous semi synchronous group replication gtid lag failover split brain fencing orchestrator vitess sharding range hash directory shard key proxysql connection pool online schema change gh-ost postgres aurora
---
Facebook, Shopify, WordPress, YouTube: a large part of the web runs on MySQL. It is a normal [database with tables](tables.html), simple, quick at reading, and people know how to look after it.

> ex: The old, good van|There are faster cars and cleverer ones. But it starts every morning, every garage can repair it, and it carries nearly everything.

Good for: users, orders, shops, blogs. That is, much reading, clear tables, and money that must be right.

## Inside: the engine InnoDB
MySQL has an exchangeable engine. Today it is always **InnoDB**. (The old one, MyISAM, locked the whole table and had no transactions. Only good to know.)

::flow A write
UPDATE:t@0,0 | Memory (buffer pool):cache@1,0 | Diary (redo log):st@2,0 | Old versions (undo log):p@0,1 | Data files:db@1,1
UPDATE > Memory (buffer pool)
Memory (buffer pool) > Diary (redo log): at once
Memory (buffer pool) ~> Data files: later
Memory (buffer pool) > Old versions (undo log)
::

- **Buffer pool:** the pages you use often lie in memory. If they all fit, MySQL is fast. If not, it becomes slow very suddenly.
- **Redo log:** the change is written into a diary first. After a crash it is read again. That is why a commit is quick *and* safe.
- **Undo log:** the old version of the row is kept for a while. So a reader sees a quiet picture while somebody else writes ([versions](isolation.html)).
- A page has 16 KB. If the power fails in the middle of writing it, half would be new and half old. So it is first written to a second place (*doublewrite*).

## The rows lie in the order of their number
In MySQL the table **is** a tree, sorted by the primary key ([B-tree](b-trees.html)). The other indexes do not know the place of a row, only its **number**.

::flow Two steps for a search by mail address
Ben's address:t@0,0 | Index by mail:hl@1,0 | Table by number:db@2,0 | Whole row:ok@2,1
Ben's address > Index by mail
Index by mail > Table by number: number 25
Table by number > Whole row
::

Three things follow:

- Search by number: one step. Very quick.
- Is everything you want already in the index? Then the second step falls away (*covering index*).
- Every index carries the number. A long number makes **all** indexes thick.

::stack Which number should I take?
cols: Number | Good | Bad
{good} 1, 2, 3, ... | Short, new rows go neatly to the end | One place must count
{hot} Random (UUID 4) | Made anywhere | 16 bytes, new rows land everywhere, pages tear
{tcp} Random with the time first (UUID 7) | Made anywhere, nearly in order | 16 bytes
::

### An index over several columns
::cells Index on (family name, first name), like in a phone book
row Find by: family name:ok, both:ok, only first name:hot
row Works?: yes:ok, yes:ok, no:hot
::

First the columns with "equal", then the one with "from to". Example: "orders of Anna, by date": index on (customer, date). A function around the column (`YEAR(date) = 2026`) or a search with a star in front (`'%son'`) cannot use the index. And look with `EXPLAIN` ([Query optimization](query-optimization.html)).

## Locks: a little more than you think
The normal level is **repeatable read**: during your transaction you always see the same picture. If you read *in order to change*, take a lock:

::cells Lock all rooms from 10 to 20: the gaps are locked as well
row Room: 10:hot, gap:warm, 15:hot, gap:warm, 20:hot, gap, 30
note: Nobody can add a room 12 meanwhile. That is called a gap lock.
::

::stack Reading with a lock
cols: Words | Meaning
{plain} `FOR UPDATE` | I am going to change this. Others wait
{good} `FOR UPDATE SKIP LOCKED` | Skip what somebody else has. Good for a list of jobs
{tcp} `FOR UPDATE NOWAIT` | Do not wait, tell me at once
{plain} `FOR SHARE` | Others may read, not change
::

::flow Deadlock: each has what the other wants
Buyer 1:c@0,0 | Row A:ok@1,0 | Buyer 2:c@1,1 | Row B:ok@0,1
Buyer 1 +> Row A: has
Buyer 2 => Row A: wants
Buyer 2 +> Row B: has
Buyer 1 => Row B: wants
::

MySQL notices this, breaks one off, and you start that one again. To avoid it: always take rows in the same order, and keep transactions short.

Many people on the same row (last ticket)? Lock first. Seldom two at once (own profile)? Take a version number: "only if it is still version 5" ([both ways](isolation.html)).

## Copies for reading
::flow One writes, many read
App:c@1,0 | Leader:db@1,1 | Copy 1:db@0,1 | Copy 2:db@2,1
App > Leader: write
Leader ~> Copy 1: binlog
Leader ~> Copy 2: binlog
App > Copy 1: read
App > Copy 2: read
::

The leader writes every change into a second list, the **binlog**. The copies read it and do the same. (The redo log is for the crash of one machine, the binlog is for others: copies, [Kafka](change-data-capture.html), going back in time.)

::stack When does the leader say "saved"?
cols: Kind | When | If the leader dies
{hot} **Asynchronous** | At once | The last writes may be lost
{good} **Half synchronous** | One copy has received it | Nothing lost, if that copy takes over
{tcp} **Group** | More than half agree | New leader by itself, slower writing
::

**The copy is behind.** Anna changes her name, the page reads from a copy and shows the old one. For some seconds after a write, let her read from the leader ([Replication](replication.html)).

### The leader dies
::steps Failover
Notice | No answer for some seconds. Not too short, or a hiccup counts as death
Choose | The copy that has got the furthest. Every change has a worldwide number (**GTID**), so this can be compared
Lock out the old one | It must not write any more, or there are two leaders ([split brain](split-brain.html))
Turn over | The others follow the new one, the proxy sends the writes there
::

Nobody does this by hand. A tool does it (Orchestrator, InnoDB Cluster), or the cloud (Amazon RDS, Aurora).

## Too many writes: cut it
Copies help only with reading. Every copy must do every write. When one leader is not enough:

::stack Three ways to divide users
cols: Way | Good | Bad
{plain} **Ranges** (1 to 1 million, ...) | Simple | The newest users are all in the last one
{good} **Hash** of the number | Even | Adding a shard moves data
{tcp} **List** ("Anna is in shard 3") | You can move single customers | The list must never be down
::

- Choose the key by your questions: if all orders of a customer are together, most requests go to one shard. Joins and transactions over several shards are slow or not possible.
- MySQL does not do this itself. **Vitess** does it for you (from YouTube): your app talks to it as if it was one single database.
- Before that: index, cache, copies, a larger machine. Cutting comes last ([Sharding](sharding.html)).

## Daily life
- **Connections:** each one costs memory. Put a [pool](connection-pooling.html) or a proxy (ProxySQL) in front.
- **Change a large table:** tools copy it in the background and then swap (gh-ost). No standstill.
- **Backups:** a full copy every night plus the binlog. So you can go back to 14:03, just before somebody deleted everything. Try it out!

## MySQL or Postgres?
::stack Both are good. The small differences
cols: Point | MySQL | [Postgres](postgres.html)
{plain} Strong at | Simple reading by number, many copies | Difficult questions, special types
{plain} Rows lie | Sorted by number | Where there is room
{plain} Old versions | In the undo log | In the table itself, must be swept (vacuum)
{plain} JSON, maps, vectors | It works | Much better
{plain} Cutting | Vitess | Citus
::

In an interview: take the one you know, and say why a table database fits.

## The official words
| They say | It means |
| **Clustered index** | The rows lie in the tree of the primary key |
| **Leftmost prefix rule** | An index on (a, b) helps for a, not for b alone |
| **MVCC (undo log)** | Old versions stay, so that readers need not wait |
| **Next key lock (gap lock)** | It locks a row and the gap before it, against new rows |
| **Semi synchronous replication** | Wait until one copy has it |
| **Online schema change (gh-ost)** | Change a huge table without stopping |

!! Users, orders and payments go into MySQL with InnoDB: transactions, locks on single rows, and it is well known.
!! Reads go to copies. Right after an own change the user reads from the leader.
!! I use half synchronous copying, so the death of the leader loses no saved order.

?? Why does a search by mail address need two steps?
The index only knows the number of the row. With that number it looks into the table.
?? Why is a random number a bad primary key?
New rows land everywhere in the tree, pages tear, and all indexes get thicker.
?? What is the difference between the redo log and the binlog?
The redo log repairs this machine after a crash. The binlog tells the changes to others.
?? What is a gap lock?
Also the space between rows is locked, so nobody can add a row there.
?? Why do copies not help against too many writes?
Every copy has to do every write as well.
