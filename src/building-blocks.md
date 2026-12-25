title: The building blocks, all on one page
sum: Every part you will need in the interview: what it solves, what it costs, a small picture, and the way to the full lesson.
words: building blocks core concepts recap scaling load balancer availability caching indexing replication sharding consistent hashing object storage cdn queue summary cheat sheet
---
Read this page the day before. Each part has one job and one price. In the interview you need both sentences.

> ex: The tool box|A good craftsperson does not take out every tool at the start. They look at the problem, and then take the one tool that fits.

::flow A whole shop, with every part in its place
User:c@0,0 | CDN:cache@1,0 | Load balancer:lb@2,0
Bucket:st@0,1 | Queue:q@1,1 | Servers:s@2,1 | Cache:cache@3,1
Workers:s@1,2 | Database:db@2,2 | Copy:db@3,2
User > CDN: pictures
CDN > Load balancer: the rest
CDN > Bucket
Load balancer > Servers
Servers > Cache: first
Servers > Database: then
Database ~> Copy
Servers ~> Queue: later
Queue ~> Workers
href Cache=caching.html | CDN=cdn.html | Queue=queues.html | Load balancer=load-balancers.html | Bucket=object-storage.html | Copy=replication.html
::

(Click on a part, and its lesson opens.)

## More visitors: grow
::cells Larger, or more
row Up: 1 larger server:warm
row Out: server:ok, server:ok, server:ok, server:ok
note: Up is simple, but it has an end, and one server is one point of failure.
::
- **Out** only works if the servers remember nothing about a user (*stateless*). Put the memory into a [database or cache](session-or-token.html).
- More: [growing](scaling.html).

## Many servers: a load balancer
::flow It asks each server every few seconds: are you all right?
Users:c@0,1 | Load balancer:lb@1,1
Server 1:ok@2,0 | Server 2:bad@2,1 | Server 3:ok@2,2
Users > Load balancer
Load balancer > Server 1
Load balancer => Server 2: no answer
Load balancer > Server 3
::
- **Layer 4** sees only addresses and is very quick. **Layer 7** reads the request and can send `/pictures` somewhere else.
- In turn (*round robin*), or to the one with the least work (*least connections*) if requests last very differently.
- More: [load balancers](load-balancers.html), [how they choose](load-balancing-algorithms.html).

## Never down: two of everything
::bars How long may it be down in a year?
scale: log
99% | 3.7 days | 316224 | hot
99.9% | 8.8 hours | 31622
99.99% | 53 minutes | 3162 | good
99.999% | 5 minutes | 316 | good
::
- At least two copies of each part, in different [zones](availability.html) (houses with their own power).
- Two parts, one after the other, each 99.9%: together only 99.8%.

## Quick reading: a cache
::seq Look in the cache first
Server | Cache | Database
0>1: product 7?
1=>0: not here
0>2: product 7?
2>0: lamp, 30 dollars
0+>1: keep it for 10 minutes
::
- Wins: 1 ms instead of 10, and a quiet database.
- Price: it can be **old**. Delete the entry when you write, and give it an end time as well.
- More: [caching](caching.html), [what can go wrong](cache-problems.html).

## Quick finding: an index
::cells 1 million rows
row Without: read all 1 million rows:hot
row With index: 3 or 4 pages:ok
note: Like the register at the end of a book.
::
- Price: every write must also change the index. So only for columns you search by. More: [indexes](indexes.html).

## Many readers: copies of the database
::flow One writes, many read
Writes:c@0,0 | Leader:db@1,0
Reads:c@0,1 | Copy 1:db@1,1 | Copy 2:db@2,1
Writes > Leader
Leader ~> Copy 1
Leader ~> Copy 2
Reads > Copy 1
::
- The copies are a little **behind** (usually well under a second). Anna saves her name and still sees the old one. So her own page reads from the leader.
- Waiting for the copies (*synchronous*): safe, but slower. Not waiting: quick, but the last writes can be lost.
- More: [replication](replication.html).

## Too much data for one: split it
::cells By customer number
row Server A: 1 to 999:ok, :gap, :gap
row Server B: :gap, 1000 to 1999:cool, :gap
row Server C: :gap, :gap, 2000 to 2999:warm
::
- The key decides everything: it should spread evenly, and most questions should need only **one** server.
- Price: questions and transactions across several servers become hard. So do it last. More: [sharding](sharding.html).

## One server more, and not everything moves
::ring Only the arc before the new server moves
nodes: A@0, D@60, B@120, C@240
new: D
keys: k1@30>D, k2@100>B, k3@200>C, k4@300>A
::
With "number modulo servers" almost every key would move. On the ring only a small part does. More: [consistent hashing](consistent-hashing.html).

## Large files: a bucket and a CDN
::seq The file does not go through your server
Phone | Your server | Bucket
0>1: I want to upload a photo
1+>0: a link, good for 5 minutes
0>2: the photo, 4 MB
2~>1: it has arrived
::
- In the database you keep only the **address** of the file. More: [buckets](object-storage.html).
- The [CDN](cdn.html) keeps copies near the people: 10 ms instead of 200.

## It may happen later: a queue
::flow The user does not wait for the slow part
Order:c@0,0 | Shop:s@1,0 | Queue:q@2,0
Mail:s@3,0 | Invoice:s@3,1
Order > Shop
Shop ~> Queue: "ordered"
Queue ~> Mail
Queue ~> Invoice
::
- It also swallows sudden rushes: the queue gets longer, nothing breaks.
- Price: the result comes a little later, and a message can come **twice**. So the work must be [safe to repeat](idempotency.html). More: [queues](queues.html).

## From a wish to a block
::stack Always this direction, never the other way
cols: You hear | You take | Because
{tcp} "People read 100 times more than they write" | Cache, then copies | Reading can be shared out
{good} "Users on three continents" | CDN, perhaps several regions | Distance is time
{ip} "Pictures and videos" | Bucket + CDN | A database is too expensive for that
{eth} "Sending an email after the order" | Queue + worker | Nobody has to wait for it
{app} "10 TB and growing" | Sharding | One server is not enough
{hot} "It must never be lost" | Copies, and wait for at least one | One disk can die
::

> warn: Do not build all of it|Start with a server and a database. Take a new block only when you can name the problem it solves. "I add Kafka" without a reason costs points.

!! What problem do I have? Then I take the block. Not the other way round.
!! Each block has a price: the cache can be old, the copy lags behind, the queue delivers twice, the shard makes joins hard.
!! I would first add a cache, then read copies, and split the data only when one machine is really not enough.

?? What must be true so that you can simply add servers?
They keep nothing about the user in their own memory.
?? Why does an index make writing slower?
Because each write must also change the index.
?? Which two steps come before sharding?
A cache and copies for reading (and a larger server).
?? Why does the photo not go through your server?
It would only block it. The phone sends it directly to the bucket with a link that is valid for a short time.
?? What two things does a queue give you, and what does it cost?
The user does not wait, and rushes are swallowed. The result comes later, and messages can come twice.
