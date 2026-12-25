title: Sharding: splitting the data over many machines
sum: When one machine is too small, each machine keeps a part. How to cut, how to find a row again, and what becomes harder.
words: shard sharding partition partitioning horizontal vertical range hash modulo consistent hashing ring virtual nodes hot key celebrity problem resharding rebalancing shard key cross shard query scatter gather directory slots global secondary index
---
[Copies](replication.html) help when many people **read**. They do not help when there is too much to **write** or to **store**, because every copy must take everything. Then the data must be cut into pieces. Each piece is a **shard** (also called partition), and each shard lives on its own machine.

> ex: A library in four buildings|One building is full. So authors A to F go to the first building, G to M to the second, and so on. Each building is small and quick again. But you need a sign at the entrance that says where to go.

## First try the easier things
Sharding makes everything else harder. So go in this order:

::steps Before you cut
Better questions and indexes | Often 100 times quicker, for free
A bigger machine | More memory and processor cores. This goes surprisingly far
A cache | Takes most of the reads away
Copies for reading | For the rest of the reads
Move old data out | Orders from 2015 into cheap storage
Sharding | Only when writes or size are still too much
::

A rough feeling: one good machine takes thousands of writes per second and a few terabytes.

## Two ways to cut a table
::tables The whole table
[users] id, name, city, photo
1, Anna, Dallas, 2 MB
2, Ben, Austin, 3 MB
3, Cara, Dallas, 1 MB
4, Dev, Paris, 2 MB
::

::tables Vertical: cut between the columns
[users] id, name, city
1, Anna, Dallas
2, Ben, Austin
3, Cara, Dallas
4, Dev, Paris
[photos, on another machine] id, photo
1, 2 MB
2, 3 MB
3, 1 MB
4, 2 MB
::

::tables Horizontal: cut between the rows. This is sharding
[shard A] id, name, city, photo
1, Anna, Dallas, 2 MB !cool
3, Cara, Dallas, 1 MB !cool
[shard B] id, name, city, photo
2, Ben, Austin, 3 MB !warm
4, Dev, Paris, 2 MB !warm
::

## The shard key
One column decides where a row lives: the **shard key**. A small part in front, the **router**, looks at it and sends the question to the right machine.

::flow The router knows who has what
App:c@0,1 | Router:lb@1,1
Shard A:db@2,0
Shard B:db@2,1
Shard C:db@2,2
App > Router: user 42?
Router > Shard A
Router => Shard B: 42 is here
Router > Shard C
::

## Four ways to decide
### 1. By range
::cells Names from A to Z, cut into four
row Shard: A to F:cool, G to M:warm, N to S:ok, T to Z:hot
brace 0: Anna, Ben
brace 1: Hugo, Kim
brace 2: Omar, Rao
brace 3: Zoe
::
- Good: neighbours stay together, so "all names from K to L" asks one machine.
- Bad: uneven. If the key is the **date**, every new row goes to the last shard. That one burns, the others sleep.

### 2. By hash
A **hash function** turns any key into a number that looks random. Then: number modulo 4 (the rest after dividing by 4) gives the shard.

::cells hash(id) modulo 4
row User: 41, 42, 43, 44, 45, 46
row Hash: 918, 203, 777, 610, 124, 351
row Shard: 2:ok, 3:hot, 1:warm, 2:ok, 0:cool, 3:hot
::
- Good: spreads evenly by itself.
- Bad: neighbours are torn apart, so "all users from 41 to 46" must ask every shard.

### 3. By a list
A small table says: customer 7 lives on shard B. You can move anybody at any time. But that table is asked for every question, so it must be very quick and must never fail.

### 4. By place or customer
Users from Europe in Europe, users from India in India. Quick for them, and some laws demand it.

## The trouble with modulo
You have 3 shards and add a fourth. Now `modulo 3` becomes `modulo 4`. Look what happens to the rows:

::cells Red rows must move to another machine
row Id: 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11
row mod 3: 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2
row mod 4: 0:ok, 1:ok, 2:ok, 3:hot, 0:hot, 1:hot, 2:hot, 3:hot, 0:hot, 1:hot, 2:hot, 3:hot
::

9 of 12 rows move, **75%**. With billions of rows this blocks the system for days. There are two better ways.

## Consistent hashing: the ring
Put the machines on a circle, at the place their hash gives them. Each key also gets a place on the circle. **It belongs to the next machine clockwise.**

::ring Each key walks clockwise to the next machine
nodes: A@0, B@120, C@240
keys: k1@30>B, k2@170>C, k3@300>A
::

Now add machine D between A and B. Only the keys between A and D move. All others stay where they are.

::ring D is new. Only k1 moves, from B to D
nodes: A@0, D@75, B@120, C@240
keys: k1@30>D, k2@170>C, k3@300>A
new: D
::

::bars How many keys move when a 4th machine joins 3 others
Modulo | 75% | 75 | hot
Consistent hashing | about 25% | 25 | good
::

25% is the smallest possible number: the new machine has to get its quarter from somewhere.

### Virtual nodes
With only three points the pieces are very uneven. And if A dies, its whole load falls on **one** neighbour. So each machine is put on the ring many times.

::ring Each machine has three places, so the pieces are mixed
nodes: A1@0, C1@40, B1@80, C2@120, A2@160, B2@200, C3@240, A3@280, B3@320
keys: k1@20>C1, k2@100>C2, k3@220>C3
::

If C disappears now, k1 walks on to B, but k2 and k3 walk on to A. So the load of a dead machine is spread over all the others in small portions.

## Fixed slots: even simpler
Cut the data into many small boxes from the beginning, for example 1,024, far more than you have machines. A list says which machine holds which boxes. A key never changes its box, only boxes move.

::cells 12 boxes, first on 3 machines, then on 4
row Before: A:cool, A:cool, A:cool, A:cool, B:warm, B:warm, B:warm, B:warm, C:ok, C:ok, C:ok, C:ok
row After: A:cool, A:cool, A:cool, D:hot, B:warm, B:warm, B:warm, D:hot, C:ok, C:ok, C:ok, D:hot
::

Redis Cluster works this way, with 16,384 slots.

## How to choose the shard key
Three rules:
1. **Many different values.** "Country" has 200, "user id" has millions.
2. **Evenly used.** Not one value with half of the traffic.
3. **It is in nearly every question.** Otherwise all shards must be asked.

::stack Good and bad choices
cols: System | Good key | Bad key
{plain} Chat | Chat id: all messages of a chat together | Time: everything new hits one shard
{plain} Shop with many sellers | Seller id, or order id | Status: only 4 values
{plain} Photo app | User id: a profile is one shard | Country: far too uneven
{plain} Sensors | Sensor id plus the day | Day alone: today burns
::

## What becomes harder
### Questions without the shard key
"All users in Dallas", but the shards are cut by user id. The router must ask **everybody** and put the answers together.

::flow Scatter and gather: the slowest one decides
Router:lb@0,1 | Merge:hl@2,1 | Answer after 480 ms:ok@3,1
Shard A, 9 ms:db@1,0
Shard B, 11 ms:db@1,1
Shard C, 480 ms:bad@1,2
Router > Shard A, 9 ms
Router > Shard B, 11 ms
Router > Shard C, 480 ms
Shard A, 9 ms > Merge
Shard B, 11 ms > Merge
Shard C, 480 ms > Merge
Merge > Answer after 480 ms
::

Way out: a second copy of the data that is cut by city (a **global index**). Writing then costs more.

### Joins and transactions
- A join between two shards goes over the network. So keep together what belongs together: users **and** their orders, both cut by user id.
- Small tables that hardly change (countries, prices) are simply copied to every shard.
- A transaction over two shards needs special methods: [distributed transactions](distributed-transactions.html).
- A rising number for ids no longer works, because each shard would count for itself: [unique ids](unique-ids.html).

### Everyday work
Everything that was one job is now many:
- A change of the tables must run on every shard, and for a while some are new and some old.
- Backups of all shards should show the same moment.
- Each shard must be watched on its own. "Everything is fine on average" hides one shard that burns.
- "It works for me but not for you" may simply mean: we live on different shards.

There is one good side: if a shard is down, only **its** users notice.

::cells One of eight shards is down: 7 of 8 users see nothing
row Shards: 1:ok, 2:ok, 3:hot, 4:ok, 5:ok, 6:ok, 7:ok, 8:ok
ptr 2: down
::

### Hot keys: the star with 200 million followers
Even with a perfect hash, one key can be too popular. All questions about it hit one shard.

::flow Cut the hot key into ten
Likes for photo 12:c@0,1 | Pick a number from 0 to 9:hl@1,1
12 part 0:db@2,0
12 part 1:db@2,1
12 part 9:db@2,2
Add all ten:ok@3,1
Likes for photo 12 > Pick a number from 0 to 9
Pick a number from 0 to 9 > 12 part 0
Pick a number from 0 to 9 > 12 part 1
Pick a number from 0 to 9 > 12 part 9
12 part 0 ~> Add all ten
12 part 1 ~> Add all ten
12 part 9 ~> Add all ten
::

For **writes**: spread the key over several parts and add them up when reading. For **reads**: a [cache](caching.html) in front, or copies of this one key.

## Shards and copies together
Real systems use both: each shard has its own leader and its own followers.

::flow Three shards, each with one copy
Leader A:hl@0,0 | Leader B:hl@1,0 | Leader C:hl@2,0
Copy of A:db@0,1 | Copy of B:db@1,1 | Copy of C:db@2,1
Leader A > Copy of A
Leader B > Copy of B
Leader C > Copy of C
zone Shard A@0,0,0,1
zone Shard B@1,0,1,1
zone Shard C@2,0,2,1
::

The copies stand on other machines than the leader, best in another building.

## Moving a shard while people use it
::steps Nobody should notice
Copy | Take a picture of the data and copy it to the new machine
Catch up | Send all changes that happened in the meantime
Compare | Are both equal?
Switch | For a moment stop writes, then the router points to the new machine
Clean up | Delete the old part some days later
::

## The official words
| They say | It means |
| **Horizontal partitioning** | The book word: the rows are shared out over machines |
| **Celebrity problem (hot shard)** | One part gets far more work than the others |
| **Resharding, rebalancing** | Cutting anew, and moving rows until it is even again |
| **Cross shard query (scatter gather)** | Asking all parts and putting the answers together |
| **Directory based sharding** | A list says where each key lives |
| **Global secondary index** | An index over all parts by another column |

!! I shard only when one machine cannot hold the data or take the writes. Before that: indexes, bigger machine, cache, read copies.
!! The shard key needs many different values, even use, and it must be in most questions.
!! With modulo, adding a machine moves nearly everything. With consistent hashing or fixed slots only a small part moves.

?? Why not simply use hash modulo number of machines?
When the number changes, most keys get another machine. From 3 to 4 machines, 75% of the data moves.
?? What are virtual nodes for?
Each machine has many places on the ring. The pieces become even, and when a machine dies its load is spread over all others.
?? Your chat app is sharded by user id. What is the problem?
The messages of one chat lie on several shards. Better take the chat id, so a conversation is on one machine.
?? What is a hot key, and what helps?
One key with extremely many requests, such as a star. Cache it, copy it, or split it into several parts.
?? Do shards replace copies?
No. Shards split the load, copies protect it. Without copies, one dead machine means a part of the data is gone.
