title: Change data capture: let the database tell what changed
sum: The search, the cache and the reports must hear of every change. Three ways to notice changes, how reading the log works, and what can go wrong.
words: change data capture cdc debezium transaction log wal binlog query based trigger based log based snapshot before after event offset at least once replication slot log growth schema evolution outbox kafka connect sync search index warehouse
---
A shop keeps its products in PostgreSQL. But the same product is also in the [search](search.html), in the [cache](caching.html) and in the [warehouse](data-warehouse.html) for the reports. The price changes from 30 to 25. Now four places must know it.

::flow One change, four places
Shop:s@0,1 | PostgreSQL:db@1,1
Search:s@2,0 | Cache:cache@2,1 | Warehouse:db@2,2
Shop > PostgreSQL: price 25
PostgreSQL ~> Search: ?
PostgreSQL ~> Cache: ?
PostgreSQL ~> Warehouse: ?
::

If the shop itself writes to all four, one of them will fail some day, and then two prices are in the world ([why](outbox.html)). Better: the shop writes to **one** place, and something else notices the change and carries it on. This is **change data capture**, CDC for short.

> ex: The village newspaper|Nobody runs to every house after a wedding. It is written into the church book once. The newspaper reads the book each day, and everybody reads the newspaper.

## Way 1: ask again and again
Each row has a column `changed_at`. Every minute somebody asks: "What is newer than my last visit?"

::note A question every minute
SELECT * FROM products || all products
WHERE changed_at > '12:01:00'; || that changed since my last visit
::

Simple. But three things get lost:

::lanes What the one-minute question sees
x: 12:00, 12:01, 12:02, 12:03
lane Price :: 0-0.9 30; 0.9-1.4 28:hot; 1.4-3 25:ok
lane Visitor sees :: 0-1 30; 1-2 28:warm; 2-3 25:ok
lane Lamp :: 0-1.2 exists; 1.2-3 deleted:hot
mark 1.2: nobody notices
::

- **Deleted rows** are simply gone. No question finds them.
- If a price changes twice between two visits, the middle one is never seen.
- It loads the database, even when nothing has happened.

## Way 2: a trigger in the database
The database itself runs a small rule at each change: "Write it also into the table `changes`."

::flow Every write becomes two writes
UPDATE products:c@0,0 | Table products:db@1,0
Table changes:db@1,1 | Reader:s@2,1
UPDATE products > Table products
Table products > Table changes: trigger
Table changes > Reader
::

Now nothing is lost, deletions are seen too. But each write gets slower, because it is two, and the rules are easily forgotten when tables change.

## Way 3: read the diary of the database
Every good database writes each change into a **log** first, so that it can recover after a crash ([how](storage-engines.html)). In PostgreSQL it is called WAL, in MySQL binlog. All changes are in it, in the right order. We only have to **read along**.

::flow The usual way: Debezium reads the log
Shop:s@0,0 | PostgreSQL:db@1,0 | Its log:db@2,0
Kafka:q@1,1 | Debezium:hl@2,1
Search:s@0,1 | Warehouse:db@0,2
Shop > PostgreSQL
PostgreSQL > Its log
Its log > Debezium
Debezium > Kafka
Kafka > Search
Kafka > Warehouse
::

::stack The three ways
cols: | Asking | Trigger | Reading the log
{plain} Sees deletions | No | Yes | Yes
{plain} Sees every step | No | Yes | Yes
{plain} Load on the database | Questions | Each write is double | Nearly none
{plain} Delay | Up to a minute | Short | Under a second
{plain} Effort | Very small | Medium | One more system
{good} Take it for | Small tables, nightly copies | Rarely | Everything important
::

## What such a message looks like
::note The price of lamp 5 changes from 30 to 25
"op": "u" || u = update, c = created, d = deleted
"before": { "id": 5, "price": 30 } || how the row looked
"after": { "id": 5, "price": 25 } || how it looks now
"source": { "table": "products", "position": 88412 } || where it stood in the log
"time": "12:01:24" || when
::

With "before" and "after" a receiver can do what it needs: the search takes "after", the cache deletes the key, a report calculates the difference. After a deletion "after" is empty.

All messages about one row have the same key, so they stay in order in [Kafka](kafka.html).

## The first day: a photo first
The log only goes back a few days. But the new search needs **all** products, also those that have not changed for years. So:

::steps How a new reader starts
Remember the present position in the log | 88,000 | the bookmark
Read the whole table once | 2 million rows | the photo (snapshot)
Then follow the log from the bookmark | 88,001, 88,002 ... | live
::

This way nothing is missing between the photo and the live messages.

## Three things to watch
### 1. The same message can come twice
The reader notes its position now and then. If it dies, it starts from the last note and sends a few again.

::cells Dead after 88,415, but the last note says 88,412
row Sent: 88411, 88412, 88413, 88414, 88415:hot
row After the restart: 88413:warm, 88414:warm, 88415:warm, 88416:ok, 88417:ok
note: 88413 to 88415 come twice
::

So receivers must not mind doubles. "Set the price to 25" is harmless twice. "Reduce the stock by 1" is not: remember the position you have done.

### 2. The log grows
The database keeps its log until the reader has read it. If the reader is dead over the weekend, the log grows until the **disk is full**, and then the whole database stops!

::plot The reader is dead since Friday evening
x: hours
y: log in GB
xt: 0, 12, 24, 36, 48
yt: 0, 100, 200, 300, 400
line Log [hot]: 0 5, 6 40, 12 80, 24 155, 36 230, 48 305
mark 48 305 al: disk full, database stops
::

So watch how far the reader is behind, give an alarm early, and set an upper limit.

### 3. The table changes
Somebody adds a column or renames one. A new column is mostly harmless. A renamed one breaks all readers. So talk to them first, and check the form of the messages automatically ([schema changes](schema-migrations.html)).

## With the outbox
Raw rows tell what changed in the **table**. Other teams would rather hear what happened in the **shop**: "order 7 was paid". So write this sentence into an [outbox](outbox.html) table, in the same transaction, and let CDC carry only this table. Then you may change your other tables as you like.

::stack What it is used for
cols: Goal | What follows the changes
{good} Search | Each changed product is put into the search index
{good} Cache | The changed key is deleted
{good} Reports | The warehouse is minutes old, not a day
{good} Moving | The new database follows the old one, until you switch over
{good} Record | Who changed what, and when
::

**Not needed** if one program reads the same database anyway, or if a copy from last night is good enough.

## The official words
| They say | It means |
| **Log based** | Reading the notebook of the database (WAL or binlog) |
| **Query based, trigger based** | Asking for new rows, or a rule in the table |
| **Debezium, Kafka Connect** | The best known tools for it |
| **Initial snapshot** | First everything once, then only the changes |
| **Replication slot** | PostgreSQL keeps the log until the reader has it. Watch the disk |
| **Schema evolution** | A new column must not break the readers |
| **At least once** | A change may come twice |

!! I write to one database, and change data capture carries each change to the search, the cache and the warehouse.
!! Reading the log is best: it sees deletions, keeps the order, and hardly loads the database.
!! Messages can come twice, and a dead reader lets the log grow, so I watch how far it is behind.

?? Why does "give me everything newer than" miss things?
Deleted rows are gone, and of two quick changes only the last one is seen.
?? Why can a tool read all changes from the log?
The database writes every change there first, in the right order, for its own recovery.
?? How does a new reader get the old data?
It notes the position in the log, reads the whole table once, and then follows the log from there.
?? What happens if the reader is dead for two days?
The database keeps the log for it, and the disk can fill up. So an alarm and a limit are needed.
?? Why combine it with an outbox?
Then others get clear messages about what happened, and do not depend on the form of your tables.
