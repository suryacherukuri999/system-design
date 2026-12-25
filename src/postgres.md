title: PostgreSQL up close
sum: The best first choice for most systems. Its parts in one picture, why it needs a pool, why it must clean up, and how far you get with one machine.
words: postgresql postgres mysql shared buffers wal vacuum autovacuum mvcc connection pool pgbouncer partitioning jsonb gin gist brin index types pgvector postgis replication logical physical explain
---
In an interview "I start with PostgreSQL" is nearly always a good sentence. It keeps your data safe, it can do [SQL](sql.html), text search, maps and JSON, and it is free. Here is what happens inside.

## The parts
::flow From your program to the disk
Your program:s@0,0 | Pool (PgBouncer):lb@1,0 | One process per connection:s@2,0
Log (WAL):hl@1,1 | Page memory:cache@2,1
Copies:db@0,1 | Data files:db@2,2
Your program > Pool (PgBouncer)
Pool (PgBouncer) > One process per connection
One process per connection > Page memory
One process per connection => Log (WAL)
Page memory ~> Data files: later
Log (WAL) > Copies
::

::steps What happens at COMMIT
The page is changed in memory | quick
The change goes into the log on the disk | this is the moment it is safe
"OK" to your program | done
Later, in peace | The changed pages go into the data files (checkpoint)
::

More about it: [the way of a query](query-journey.html) and [transactions](transactions.html).

## Why it needs a pool
Every connection is its own process and needs 5 to 10 MB. 5,000 connections would eat the whole memory, and the processor would only switch back and forth.

::flow Many clients share a few connections
500 web servers:s@0,0 | Pool:hl@1,0 | PostgreSQL:db@2,0
500 web servers > Pool: 10,000
Pool > PostgreSQL: 100
::

> ex: Taxis|10,000 people do not need 10,000 taxis. Each one needs a taxi only for ten minutes. A hundred taxis and a good taxi stand are enough.

A good size: 2 to 4 times the number of processor cores. More makes it slower, not quicker.

## Why it must clean up
When you change a row, the old version stays there at first, because somebody might still be reading it ([MVCC](isolation.html)). So each UPDATE leaves rubbish behind.

::tables Two changes to one row leave two dead versions
[customers] id, name, city, state
1, Anna, Austin, dead !dim
1, Anna, Houston, dead !dim
1, Anna, Dallas, alive !ok
::

A cleaner called **autovacuum** goes round and makes the space free again. If it cannot keep up (very many changes, or one transaction has been open for hours), the table gets fatter and fatter: **bloat**. So: no transactions that stay open for hours.

## Not only B-trees
::stack The right index for the question
cols: Index | Good for | Example
{good} **B-tree** (normal) | =, <, >, sorting | customer_id = 7
{tcp} **GIN** | Many values in one field | Words in a text, JSON, tags
{eth} **GiST** | Shapes and overlaps | Maps, "is this time free?"
{ip} **BRIN** | Huge tables sorted by time | Logs: tiny index, rough answer
{app} **HNSW** (pgvector) | "Similar to this one" | Search with AI vectors
::

Two tricks that save a lot:
- **Partial index:** only the rows that matter. `CREATE INDEX ON orders (created) WHERE status = 'open'` is tiny, because hardly any order is open.
- **Covering index:** `INCLUDE (total)`: the answer is already in the index, no look into the table.

## Tables and JSON together
You do not need a second database only because some data has no fixed form:

::tables Fixed columns for the important things, JSON for the rest
[products] id, name, price, extra
1, Lamp, 30, { "watt": 9 }
2, Shoe, 80, { "size": 42 }
::

`SELECT * FROM products WHERE extra @> '{"watt": 9}'` finds the lamp (`@>` means "contains"), and a GIN index makes such questions quick.

## Very large tables: cut them inside
Ten billion rows of events in one table are hard to handle. With **partitions** it stays one table for you, but inside it is one per month.

::flow One table outside, many inside
Your question:c@0,1 | events:hl@1,1
October:db@2,0
November:db@2,1
December:ok@2,2
Your question > events
events ~> October
events ~> November
events +> December: only here
::

- A question for December reads only December.
- Deleting old data: `DROP` a whole month in a moment, instead of deleting 300 million rows one by one.

This is still **one** machine. Cutting over several machines is [sharding](sharding.html).

## How far does one machine get?
::stack Rough values on a good large machine
cols: What | About how much | If you need more
{good} **Simple reads per second** | 50,000 and more | Read copies, cache
{tcp} **Writes per second** | 5,000 to 20,000 | Larger machine, then shards
{plain} **Size** | Up to about 10 TB | Partitions, then shards
{hot} **Connections without a pool** | 300 to 500 | A pool
::

::steps The usual order when it gets slow
Look first | `EXPLAIN ANALYZE` shows where the time goes
Index | Nine times out of ten this is the cure
Pool | Too many connections?
Larger machine | More memory, so that the often used data fits in
Read copies | Reading somewhere else
Cache | In front of it
Partitions | For tables that grow for ever
Shards | Only now, because it is the most work
::

## Copies
- **Physical:** the whole log goes over, the copy is exactly the same. For failures and for reading.
- **Logical:** single tables, also into another version or another system. For moving house, and for [CDC](batch-stream.html).

By default a COMMIT does not wait for the copies. With `synchronous_commit` you can switch it on, even for single important transactions.

## PostgreSQL or MySQL?
Both are very good. MySQL sorts its tables by the primary key ([more here](indexes.html)) and is strong for simple, very frequent questions. PostgreSQL can do more: more kinds of indexes, better JSON, maps, vectors, stricter rules. In an interview say which one you know.

> warn: When not PostgreSQL?|Very many writes that never stop (hundreds of thousands per second): [wide-column store](cassandra-dynamo.html). Only key and value, in under 1 ms: [Redis](redis.html). Reports over billions of rows: a column store. Photos and videos: [object storage](file-storage.html).

## The official words
| They say | It means |
| **Shared buffers** | The pages PostgreSQL keeps in memory |
| **JSONB** | A column that holds JSON and can have an index |
| **PostGIS** | The addition for places on a map |
| **Streaming, logical replication** | The whole log goes to a copy, or only the rows of some tables |
| **PITR (point in time recovery)** | Going back to any minute with the saved log |
| **Extension** | An addition that the database loads, like pgvector |

!! I start with PostgreSQL: safe, flexible, and one machine is enough for most systems.
!! In front of it I put a connection pool, because every connection is a process.
!! Before I think of shards I look at EXPLAIN, indexes, a larger machine, read copies and partitions.

?? Why does PostgreSQL need a connection pool?
Every connection is its own process with several MB. Thousands of them use up memory and processor.
?? What does vacuum do?
It frees the space of old row versions that nobody can see any more.
?? What is a partial index?
An index on only some of the rows, for example only open orders. It is small and quick.
?? Why partitions by month?
A question about one month reads only that part, and old months can be dropped at once.
?? In which order do you act when the database gets slow?
Look at the plan, index, pool, larger machine, read copies, cache, partitions, and shards at the very end.
