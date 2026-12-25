title: Design a key-value store
sum: Build your own small DynamoDB: put(key, value) and get(key), on hundreds of machines that may die at any time. All the ideas of the harder lessons in one picture.
words: design key value store dynamo distributed cache memcached consistent hashing replication quorum vector clock hinted handoff merkle tree gossip lsm sstable bloom filter lru eviction
---
## What should it do?
::stack Only two commands, but they must always work
cols: What it does | How well
{plain} `put(key, value)` | Value up to 10 KB, 100 TB altogether
{plain} `get(key)` | Under 10 ms, 1 million per second
{plain} Machines may come and go | It always answers, even if machines are dead
::

This question is a good test, because it needs everything at once: [consistent hashing](sharding.html), [copies](replication.html), [quorum](replication.html), [storage](storage-engines.html). We build it step by step.

## Step 1: one machine
In memory: a [hash table](clever-structures.html). Very quick, 100,000 answers per second. But 100 TB do not fit, and if the power goes, everything is gone.

::steps What one machine can do and what we need
Space | 100 TB × 3 copies, 2 TB fit on one machine | 150 machines
Questions | 1 million per second × 3 copies, one machine can do 20,000 | 150 machines
So we take | both say 150, plus some reserve | 200 machines
::

## Step 2: who has which key?
Not `hash % 200`: with a new machine nearly everything would move. So the ring:

::ring Go to the right until you meet a machine
nodes: A@0, B@72, C@144, D@216, E@288
keys: cart:7@36>B, user:1@180>D, photo:9@324>A
::

New machine: only its neighbour gives something away. In reality each machine has about 100 small places on the ring, so the load is spread evenly.

## Step 3: copies
Each key also lies on the **next two** machines on the ring. `cart:7` is on B, C and D.

::flow The three must not burn together
Building 1:x@0,0 | B:db@1,0
Building 2:x@0,1 | C:db@1,1
Building 3:x@0,2 | D:db@1,2
Building 1 -- B
Building 2 -- C
Building 3 -- D
::

When choosing the next two, skip machines that are in the same building.

## Step 4: how many must answer?
N = 3 copies. We wait for W on writing and R on reading.

::seq W = 2: do not wait for the slowest
Client | Any machine | B | C | D
0>1: put cart:7
1>2: write
1>3: write
1x>4: write || D is asleep
2+>1: OK
3+>1: OK
1+>0: done, 2 of 3
::

::cells With R = 2 at least one has the new value
row Written: B new:ok, C new:ok, D old:hot
row Read: B:dim, C:cool, D:cool
note: 2 + 2 is more than 3, so the two groups meet at C
::

::stack The user may choose
cols: W and R | Good for | Price
{good} W=2, R=2 | The normal case | One machine may be down
{tcp} W=1, R=1 | Fastest, counters, logs | You may read something old
{eth} W=3, R=1 | Read often, written seldom | Writing stops if one is down
::

## Step 5: D was asleep
### It comes back soon
The machine E keeps a note for D ("when you are back: cart:7 is new") and hands it over later. That is called **hinted handoff**.

### It was away for a long time
Then B, C and D have to compare. A hundred million keys one by one? Better a tree of check sums (**Merkle tree**): compare the top, and only where it is different go down.

::tree Different only on the way to key 7
[top: not equal]*
  [keys 1-4: equal]~
  [keys 5-8: not equal]*
    [5-6: equal]~
    [7-8: not equal]*
::

Three steps down, and you have found the one difference. The parts that are equal need no further look.

### And while reading
If the coordinator sees "C is new, D is old", it sends the new value to D by the way (**read repair**).

## Step 6: two write at the same time
Anna puts a lamp into the cart on her phone, and a book on her laptop, while the two halves of the system cannot see each other. Now there are two versions. Which one is right?

::stack Two answers
cols: Way | Result | Price
{plain} The later time wins | Simple, one value | The lamp is silently lost
{good} Keep both, with a [version vector](clocks-order.html) | The next reader gets both and merges them | More work for the program
::

::flow Neither is newer than the other
cart, empty {}:s@0,0 | lamp {A 1}:ok@1,0 | both {A 1, B 1}:hl@2,0
book {B 1}:ok@1,1
cart, empty {} > lamp {A 1}
cart, empty {} > book {B 1}
lamp {A 1} > both {A 1, B 1}
book {B 1} > both {A 1, B 1}
::

For a shopping cart: put both together. For a profile picture: the later one may win.

## Step 7: who is alive?
No boss who could fail. Each machine tells one or two others every second what it knows (**gossip**). After a few seconds everybody knows that D is not answering.

::plot News spreads like a rumour
x: rounds of 1 second
y: machines that know it
xt: 0, 2, 4, 6, 8, 10
yt: 0, 50, 100, 150, 200
line [good]: 0 1, 1 2, 2 4, 3 8, 4 16, 5 32, 6 62, 7 112, 8 165, 9 192, 10 200
::

## Step 8: on the disk of one machine
Many writes, so an [LSM tree](storage-engines.html): first into a diary and into memory, then as sorted files onto the disk.

::flow Writing on top, reading below
put:c@0,0 | Diary on disk:st@1,0 | Memory, sorted:cache@2,0 | Files, sorted:db@3,0
get:c@0,1 | Memory?#2:cache@1,1 | Bloom filter?:hl@2,1 | Only 1 file:ok@3,1
put > Diary on disk
Diary on disk > Memory, sorted
Memory, sorted > Files, sorted
get > Memory?#2
Memory?#2 > Bloom filter?
Bloom filter? > Only 1 file
::

The [Bloom filter](clever-structures.html) says for each file "surely not in here". So usually only one file has to be opened.

## Everything in one picture
::stack Problem and answer
cols: Problem | Our answer
{plain} Too much data for one machine | Consistent hashing
{plain} Machines die | 3 copies in 3 buildings
{plain} One is slow or down | Quorum: 2 of 3 are enough
{plain} Short failure | Hinted handoff
{plain} Long failure | Merkle tree
{plain} Two versions | Version vector, or the later one wins
{plain} Who is alive? | Gossip
{plain} Quick writing | LSM tree
::

## The sister question: a distributed cache
"Design Memcached or Redis Cluster" is the same, only easier:

- The truth is in the database, so losing something is not bad. One copy or two are enough, and no quorum.
- Everything stays in memory. If it is full, throw out what was **not used for the longest time** (LRU).

How does the LRU find the oldest one quickly? Two things together: a hash table to find it, and a chain in order of use.

::cells Each use moves a key to the front
row Before: photo, user:1, cart:7, old:4
row Read the cart: cart:7:ok, photo, user:1, old:4
row A new key: new:9:new, cart:7, photo, user:1
note: old:4 was at the end, so it had to go
::

Both steps take the same short time, whether there are 100 or 100 million keys. (This is also a favourite coding question.)

## The official words
| They say | It means |
| **Consistent hashing, virtual nodes** | A ring on which each machine stands many times |
| **Replication factor (N), W, R** | How many copies, how many confirm, how many are read |
| **Vector clock** | Tells which change is newer, or that both are |
| **Memtable, SSTable** | Sorted in memory, then a sorted file |

!! Consistent hashing spreads the keys, each key has three copies in three buildings, and two of three must answer.
!! Short failures are bridged by hinted handoff, long ones are repaired with Merkle trees.
!! There is no boss. The machines tell each other by gossip who is alive.

?? Why consistent hashing and not hash % N?
With a new machine only a small part of the keys moves, not nearly all.
?? Why does W + R > N help?
Then the machines that were written and those that are read overlap in at least one, and that one has the new value.
?? D was down for 10 minutes. How does it get the missed writes?
Another machine has kept notes for it and hands them over.
?? What is a Merkle tree good for?
To find the few differences between two copies without comparing all keys.
?? How is an LRU cache built?
A hash table to find a key at once, and a linked chain in order of use to know the oldest.
