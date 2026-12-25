title: Amazon DynamoDB: a table that never gets slow
sum: Partition key and sort key, why one key can be too hot, second indexes, "only if" writes, streams, and when another database is better.
words: dynamodb aws nosql partition key sort key item attribute 400 kb capacity unit rcu wcu on demand provisioned hot partition adaptive capacity write sharding query scan getitem gsi lsi sparse index single table design conditional write optimistic locking atomic counter transactwriteitems streams ttl dax global tables point in time recovery
---
DynamoDB answers in a few milliseconds, with a thousand rows or with a thousand billion. You run no servers at all. The price: you must know your **questions** before you build the table.

> ex: Lockers at the station|If you know the number, you open your locker at once, however many there are. If you do not know it, you would have to open all of them.

Good for: shopping carts, sessions, link shorteners, chat messages, the orders of one customer.

## The key is everything
::tables Messages of a chat
[messages] chat (partition key), time (sort key), text
chat-7, 10:01, Hi! !ok
chat-7, 10:02, Lunch? !ok
chat-7, 10:05, Yes at 12 !ok
chat-9, 09:30, Hello
op "chat-7, all after 10:01": one step
::

- The **partition key** (`chat-7`) decides on which machine the row lies ([hash](consistent-hashing.html)).
- The **sort key** (`time`) keeps the rows of one chat in order. It is optional.
- Both together must be unique. All other fields are free, and each row (*item*) may have different ones. At most **400 KB** per item. Larger things go to [S3](s3.html), and only the address stays here.

::flow From the key to the machine
chat-7:c@0,0 | hash:hl@1,0 | Partition 2:db@2,1
Partition 1:db@2,0 | Partition 3:db@2,2
chat-7 > hash
hash > Partition 2
::

Each partition has three copies in three [zones](availability.html). One of them is the leader and takes the writes.

## New or maybe a little old
::seq Two ways to read
You | Leader | Copy
0>1: write: price 30
1>0: saved (2 of 3 copies have it)
0>2: read (normal)
2=>0: 25 || may be a moment old, half the price
0>1: read, strongly consistent
1+>0: 30 || always the newest, full price
::

## How you pay: units
::stack Small sums you can do in your head
cols: You do | Costs
{plain} Write 1 item of 1 KB | 1 write unit
{plain} Write 1 item of 3 KB | 3 write units
{plain} Read 4 KB, always the newest | 1 read unit
{plain} Read 6 KB, always the newest | 2 read units (rounded up to 8 KB)
{good} Read 4 KB, maybe a moment old | half a unit
::

Two ways to pay: **per request** (on demand, good if you do not know what comes), or a fixed amount **per second** (provisioned, cheaper if it is steady).

## The hot key
One partition can do about **3,000 reads and 1,000 writes per second**. More machines do not help if everybody wants the *same* key.

::bars Likes for one famous post, all on the key `post-1`
Writes that come | 5,000 per second | 5000 | hot
What one key can take | 1,000 per second | 1000 | good
::

::cells The trick: ten keys for one post
row Key: post-1#0, post-1#1, post-1#2, ..., post-1#9
row Writes: 500:ok, 500:ok, 500:ok, ...:ok, 500:ok
note: Take one by chance when writing. When reading, add up all ten.
::

::stack Good and bad partition keys
cols: Key | Why
{good} User number, order number, device | Very many different ones, evenly used
{hot} Status ("open"), country | Few different ones: all land in the same place
{hot} Today's date | The whole world writes to one key today
::

DynamoDB helps a little by itself: it gives busy partitions more, and splits them. But it cannot split one single key without a sort key. For keys that are *read* too often, put a [cache](caching.html) in front.

## Three ways to ask
::stack From cheap to dangerous
cols: Call | What it does
{good} **GetItem** | One item by its full key
{good} **Query** | One partition key, a range of the sort key. Up to 1 MB per answer
{hot} **Scan** | Reads the **whole table**. Never for normal requests
::

There are no joins. Questions that are not covered by a key need a second index.

## A second index (GSI)
"All orders with status open." But the partition key is the customer.

::flow A second table that is kept up to date for you
Orders by customer:db@0,0 | Index by status:db@1,0
New order:c@0,1 | "All open orders":c@1,1
New order > Orders by customer
Orders by customer ~> Index by status: a moment later
"All open orders" > Index by status
::

- It is a **copy** with another key. It costs again for storing and writing.
- It is a moment **behind**. You cannot ask it for "always the newest".
- If the index is too slow, it slows down your table as well.
- Up to 20 per table, and you can add them later. (There is also a *local* index: same partition key, other sort key. It must be made at the very beginning, and one key may then hold only 10 GB.)

### A small trick: the sparse index
Only items that **have** the field go into the index. Give a field `open_since` only to open orders, and delete it when the order is finished. The index then holds just the few open ones.

::tables A million orders, two in the index
[orders] order, open_since
1, 
2, 2 Jan !ok
3, 
4, 5 Jan !ok
[index] open_since, order
2 Jan, 2 !ok
5 Jan, 4 !ok
::

## Everything in one table
In DynamoDB you put things together that are **read together**.

::tables One question brings customer and orders
[shop] partition key, sort key, data
CUSTOMER#7, PROFILE, Anna (Oslo) !ok
CUSTOMER#7, ORDER#2026-11-02, lamp !ok
CUSTOMER#7, ORDER#2026-12-20, bag !ok
CUSTOMER#8, PROFILE, Ben (Rome)
op Query CUSTOMER#7: the whole account page in one step
::

Quick, but hard to read for people, and new questions are hard to add. For a small service with simple questions use normal separate tables.

## Only if
::seq Two people, one seat
Anna | DynamoDB | Ben
0>1: seat 12 for me, only if it is free
2>1: seat 12 for me, only if it is free
1+>0: done
1=>2: condition failed
::

- The same with a **version number**: "change it only if it is still version 7" ([more](isolation.html)).
- **Counters:** "add 1" is one safe step. You do not read first.
- **Transactions:** up to 100 items together, all or nothing. They cost twice as much, and all in one region.

## The stream: what has changed?
::flow Each change goes on its way
Table:db@0,0 | Stream (24 hours):q@1,0 | Small function:s@2,0
Search:s@3,0 | Mail:s@3,1
Table ~> Stream (24 hours)
Stream (24 hours) ~> Small function
Small function > Search
Small function > Mail
::

So you do not have to write into two places yourself, where one could fail ([outbox](outbox.html), [change data capture](change-data-capture.html)). A change may arrive twice.

## Things that end by themselves
Give an item an end time (**TTL**), and it is deleted some time afterwards, for free. Not to the second: it can take a few days, so check the time when you read. The deletion also runs through the stream, so you can move old items to [S3](s3.html).

## More helpers
::stack Good to know the names
cols: Name | What
{plain} **DAX** | A cache in front, answers in microseconds. Only for reads that may be a little old
{plain} **Global tables** | The same table in several regions, everybody can write. If two write the same item, the later one wins. (There is also a stricter, slower kind)
{plain} **Restore** | Back to any second of the last 35 days
{plain} **Export** | The whole table to S3, for reports, without disturbing it
::

## When something else is better
::stack Look at the questions
cols: You need | Take
{hot} Joins, questions you do not know yet | [Postgres](postgres.html)
{hot} Text search | [Elasticsearch](elasticsearch.html)
{hot} Sums and reports over everything | [Data warehouse](data-warehouse.html)
{hot} Items over 400 KB | [S3](s3.html)
{hot} It must run without AWS | [Cassandra](cassandra-dynamo.html), [MongoDB](mongodb.html)
::

## The official words
| They say | It means |
| **RCU, WCU** | One unit of reading, and one of writing |
| **Adaptive capacity** | A busy part gets more by itself, up to a limit |
| **Write sharding** | A number is added to a hot key, so it spreads out |
| **GSI, LSI** | A second key over everything, or a second order inside one partition |
| **TransactWriteItems** | Up to 100 changes, all or none |
| **DynamoDB Streams** | Every change as a message |

!! I first write down the questions, then I choose partition key and sort key so that each question is one Query.
!! For the seat I use a conditional write: only if it is still free. No lock needed.
!! A famous post would be a hot key, so I spread its counter over ten keys and add them up when reading.

?? What does the partition key decide?
On which partition, so on which machines, the item lies.
?? What is the difference between Query and Scan?
Query reads one partition key. Scan reads the whole table.
?? Why can a second index give an old answer?
It is a copy that is updated a moment later.
?? How much can one partition do?
About 3,000 reads and 1,000 writes per second.
?? How do you prevent that two people get the same seat?
Write with a condition: only if the seat is free. The second write fails.
