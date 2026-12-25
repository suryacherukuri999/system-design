title: MongoDB: whole things in one place
sum: Documents instead of rows, put it inside or point to it, indexes, one leader with copies, how safe a write is, and how it is cut over many machines.
words: mongodb document database bson collection objectid embedding referencing lookup subset pattern extended reference computed bucket wiredtiger checkpoint journal index esr rule multikey compound covered explain ttl partial geospatial 2dsphere aggregation pipeline replica set oplog primary secondary election write concern majority read concern local linearizable read preference causal session transaction shard key mongos config server chunk balancer hashed ranged scatter gather change streams time series
---
In a normal database an order is torn apart: a row here, five rows there, the address somewhere else. MongoDB keeps the whole order as **one document**, the way your program sees it.

> ex: The folder|A doctor keeps one folder per patient: name, allergies, last visits, all inside. To read it, you take one folder. You do not walk to five cupboards.

::note One document
{ _id: 77, || its number. If you give none, MongoDB makes one that begins with the time
  customer: { id: 7, name: "Anna" }, || a document inside a document
  lines: [ {lamp, 2}, {pen, 10} ], || a list
  status: "paid" } || fields. The next document may have other ones
::

Many documents form a **collection** (like a table). Inside, they are stored in a compact form called BSON. One document may have at most **16 MB**.

Good for: product lists where a shirt and a laptop have different fields, articles, player profiles in games. You can still give rules ("price must be a number"), and MongoDB refuses what does not fit.

## The main question: inside, or only a pointer?
::stack Put it inside or point to it
cols: Question | Inside (embed) | Pointer (reference)
{plain} **Example** | The lines of an order | The comments of a famous post
{plain} **How many?** | A few, with a limit | Maybe millions
{plain} **Read together?** | Always | Often alone
{plain} **Change together?** | In one safe step | Two steps
::

What you read together, you keep together. But a list that grows for ever breaks the 16 MB, and gets slow long before.

::steps Four tricks between the two
Only the newest inside | The product keeps the 10 newest reviews. All others are in their own collection
Copy what you show | The order keeps the customer's name and address, as they were on that day
Keep the sum | `likes: 812` stands in the post. Nobody counts again
One document per hour | 60 measurements of a sensor in one document, not in 60
::

The price: copies can get old. For an order that is even right (the address of that day). For a changed profile picture somebody must update the copies.

## Finding things
Without an index MongoDB reads **every** document. With an index it jumps ([B-tree](b-trees.html), like in other databases).

### The order of the fields: equal, sort, range
"Orders of Anna, newest first, over 100 euros."

::steps Index on (customer, date, amount)
Equal | `customer = 7`: jump to Anna
Sort | `date`: her orders already lie in order, nobody must sort
Range | `amount > 100`: skip the small ones while walking
::

This rule is called **ESR**. Is every asked field in the index? Then the document itself is not even opened. With `explain` you see if it jumped (IXSCAN) or read everything (COLLSCAN).

::stack Special indexes
cols: Kind | For
{plain} **Unique** | Never two people with the same mail address
{plain} **Partial** | Only the open orders. Small and quick
{plain} **TTL** | Sessions disappear by themselves after an hour (it looks once a minute)
{plain} **Place** | Restaurants within 3 km ([Finding places](locations.html))
{plain} **List** | One entry for each tag of an article
{plain} **Text and meaning** | Its own search part, like a small [Elasticsearch](elasticsearch.html)
::

Each index makes writing slower and needs memory. What is used often should fit into the memory.

## Calculating: a row of machines
::flow Money per product group, last 7 days
Orders:db@0,0 | Only last 7 days:s@1,0 | One per line:s@2,0 | Add up per group:s@2,1 | Sort:s@1,1 | Result:ok@0,1
Orders > Only last 7 days
Only last 7 days > One per line
One per line > Add up per group
Add up per group > Sort
Sort > Result
::

This is the **aggregation pipeline**. Put the filter first, because it can use an index. There is also a join (`$lookup`), but if you need it for every request, your documents are cut wrongly. Reports over years belong in a [data warehouse](data-warehouse.html).

## Inside one machine
::flow First the diary, then the big files
Write:t@0,0 | Memory:cache@1,0 | Diary (journal):st@2,0 | Data files:db@1,1
Write > Memory
Memory > Diary (journal): every 100 ms
Memory ~> Data files: every 60 s
::

After a crash it loads the last data files and replays the diary. Two people can change two different documents at the same time. If both want the same one, one of them tries again. And who reads sees one quiet picture of the data ([versions](isolation.html)).

## Three machines: one leads
::flow A replica set
App:c@1,0 | Leader:db@1,1 | Copy 1:db@0,1 | Copy 2:db@2,1
App > Leader: all writes
Leader ~> Copy 1
Leader ~> Copy 2
::

- The leader notes every change in a list, the **oplog**. The copies read this list and do the same.
- It writes down the **result**, not the calculation: not "take away 100", but "is now 400". So it does no harm if a copy does it twice.
- The list has a fixed length. A copy that was away too long must copy everything again.

::lanes The leader dies
x: 0 s, 4 s, 8 s, 12 s, 16 s
lane Machine 1 :: 0-1 leader:ok; 1-4 dead:hot
lane Machine 2 :: 0-3 copy; 3-4 leader:ok
lane Writes :: 0-1 fine:ok; 1-3 must wait:hot; 3-4 fine:ok
::

After 10 seconds of silence the copies vote. The new leader needs more than half of the votes. All in all about 12 seconds. The program tries a failed write once more by itself, and MongoDB notices if it was already done.

## When is a write safe?
::seq Write concern
App | Leader | Copy 1
0>1: likes + 1, one is enough (w 1)
1+>0: ok
1!: dies before it could copy. The like is lost, though the app got an "ok"
---+ For an order
0>1: new order, most must have it (majority)
1>2: copy
2>1: written
1+>0: ok || survives the death of the leader
::

*Majority* is the default today. It costs a few milliseconds, because a second machine must answer.

And for reading:

::stack What do you want to see?
cols: Setting | You get
{plain} **local** (default) | The newest of this machine. It could still be taken back after a crash
{good} **majority** | Only what most machines have. Stays for sure
{tcp} **linearizable** | The very newest for sure. Slow, only from the leader
{plain} **From a copy** | Quick and near, but maybe a little old
::

Anna changes her picture and sees the old one, because she reads from a copy. For that there are *causal sessions*: in one session you always see at least your own changes.

## Several documents at once
One document always changes in **one step**. For "take from Anna, give to Ben" there are real [transactions](transactions.html), also over several documents. They cost time and may run at most 60 seconds. If you need them everywhere, choose your documents again, or another database.

## Too large for one machine: sharding
::flow The router knows who has what
App:c@0,1 | Router (mongos):lb@1,1 | List of places:hl@1,0 | Shard 1:db@2,0 | Shard 2:db@2,1 | Shard 3:db@2,2
App > Router (mongos)
Router (mongos) ~> List of places
Router (mongos) > Shard 1
Router (mongos) > Shard 2
Router (mongos) > Shard 3
::

Each shard is a whole group of three with its own leader. Data moves in packets of about 128 MB, and a helper moves packets until all shards have about the same.

### The shard key decides everything
::stack Good and bad shard keys
cols: Key | What happens
{hot} **Date** | All new orders go to the last shard. The others sleep
{hot} **Shop** | One giant shop does not fit into one packet, and cannot be cut
{good} **Shop + order number** | The giant shop is spread too
{tcp} **Hash of the customer** | Evenly spread, but "customers 100 to 200" asks everybody
::

::flow Ask with the key or without it
Customer 7?:c@0,0 | Router:lb@1,0 | Shard 2:ok@2,0
All orders with a lamp?:c@0,1 | Router#1:lb@1,1 | All shards:bad@2,1
Customer 7? > Router
Router +> Shard 2: one
All orders with a lamp? > Router#1
Router#1 => All shards: everybody
::

- "Every e-mail only once" is only possible over all shards if the key begins with the e-mail. Otherwise keep a second collection just for the addresses.
- You can change the key later, but it is a lot of work for the machines.
- You can also say: customers from Europe only on shards in Europe.

## Tell me when something changes
**Change streams**: your program listens to a collection and gets every change, for a [search index](elasticsearch.html) or a cache. It keeps a bookmark, so after a crash it goes on at the right place.

For measurements there are *time series collections*: they pack the values of one sensor together by themselves, and delete old ones ([more](time-series-databases.html)).

## When not to use it
::stack Something else is better
cols: You have | Take
{hot} Many joins, money, strict rules between tables | [Postgres](postgres.html), it can store JSON too
{hot} Billions of writes per day, many regions | [Cassandra](cassandra-dynamo.html)
{hot} Only "give me the value for this key" | [DynamoDB](dynamodb.html), [Redis](redis.html)
::

## The official words
| They say | It means |
| **BSON, ObjectId** | The packed form it stores, and the number it gives each document |
| **Embedding, referencing** | Put it inside, or only its number |
| **Subset, bucket, computed pattern** | Only the newest inside, many readings in one, a ready sum |
| **WiredTiger** | The part that puts it on the disk |
| **Compound, multikey, 2dsphere index** | Several fields, lists, places on a map |
| **Covered query** | The index alone can answer |
| **Primary, secondary, election** | The main copy, the others, and choosing a new one |
| **Read preference** | Which copy may answer |
| **Chunk, balancer** | A piece of the data, and what moves it to keep things even |
| **Scatter gather** | Without the shard key all shards must be asked |

!! What is read together goes into one document. What grows without end gets its own collection.
!! Orders are written with majority, so an "ok" survives the death of the leader.
!! I shard by customer, because nearly every question names the customer and then goes to one shard.

?? When do you put data inside, and when do you only point to it?
Inside when it is small, limited and read together. A pointer when it can grow without end or is read alone.
?? What does ESR mean?
The order of the fields in an index: equal, sort, range.
?? Why can a write with "one is enough" get lost?
The leader dies before a copy has it, and the new leader never saw it.
?? Why is the date a bad shard key?
All new data goes to the same last shard.
?? What happens to a question without the shard key?
The router must ask all shards.
