title: Skip list: a sorted list with express lines
sum: Quick to search, quick to change, and simple. How coins decide the levels, why Redis uses it for leaderboards, and what it costs.
words: skip list express lane levels coin flip probability insert delete search range query rank span redis sorted set zset lsm memtable concurrentskiplistmap compare and swap lock free balanced tree logarithmic
---
A game has a million players, sorted by points. Every second thousands of them get new points and move up or down. We need three things at once: **find** quickly, **change** quickly, and read **in order**. Which structure can do that?

::stack The simple ones fail
cols: | Sorted array | Sorted linked list
{plain} Find a value | Quick: always halve, 20 steps | Slow: one after the other, 500,000 steps
{plain} Put something in | Slow: everything behind it moves by one place | Quick: change two pointers
{plain} Read in order | Quick | Quick
::

::cells In an array, one new number moves all others
row Before: 10, 20, 30, 50, 60, 70, :gap
row Put in 40: 10, 20, 30, 40:ok, 50:hot, 60:hot, 70:hot
::

A [balanced tree](indexes.html) can do all of it. But it must turn itself round again and again to stay balanced. That is hard to write, and even harder when several threads work in it at once.

## The idea: express lines
> ex: The underground|The express stops at 4 stations, the normal train at all 20. You take the express as far as you can, change, and go the last stops with the normal train.

::cells A skip list with three floors
row Express: 10:ok, :gap, :gap, 50:ok, :gap, :gap, 90:ok
row Middle: 10:cool, :gap, 30:cool, 50:cool, :gap, 70:cool, 90:cool
row All: 10, 20, 30, 50, 60, 70, 90
::

The lowest floor holds everything, sorted. Each floor above holds a part of the one below. Each entry points to the next one **on its floor**, and down to itself.

## Searching
The rule: go right as long as the next number is not too large. Otherwise go down.

::steps Look for 60
Express: 10, next is 50 | 50 is not too large | go right
Express: 50, next is 90 | too large | go down
Middle: 50, next is 70 | too large | go down
All: 50, next is 60 | found | 4 looks
::

Each floor lets you skip about half of what is left. So a million entries need about 20 floors, and about 20 to 40 looks.

::bars Looks to find one of a million
One after the other | 500,000 | 500000 | hot
Skip list | about 40 | 40 | good
::

## Who may go up? A coin decides
When 40 is put in, how many floors does it get? Flip a coin:

::steps Flip until tails
Floor 1 | always | every entry
Heads? | also on floor 2 | half of all
Heads again? | also on floor 3 | a quarter
Tails | stop | done
::

::bars How many of 16 entries stand on each floor?
Floor 5 | 1 | 1 | good
Floor 4 | 2 | 2
Floor 3 | 4 | 4
Floor 2 | 8 | 8
Floor 1 | 16 (all) | 16
::

That is the beauty: **nobody has to tidy up**. No tree is turned, no neighbour is asked. By chance the floors are nearly always well spread. Could all coins fall badly? In theory yes, then it is as slow as a normal list. With a million entries that is so unlikely that you can forget it.

## Putting in
::steps Put in 40
Search for 40 | on each floor remember where you went down | 10, 30, 30
Flip the coin | heads, tails: two floors | luck
Floor 1 | 30 now points to 40, and 40 to 50 | 2 pointers
Floor 2 | 30 now points to 40, and 40 to 50 | 2 pointers
::

::cells Only a few pointers have changed
row Express: 10, :gap, :gap, :gap, 50, :gap, :gap, 90
row Middle: 10, :gap, 30, 40:ok, 50, :gap, 70, 90
row All: 10, 20, 30, 40:ok, 50, 60, 70, 90
::

**Taking out** is the same backwards: find it, and on each floor let the one before point to the one after.

## Reading a range
"All players with 30 to 60 points": search 30, then simply walk along the lowest floor until 60 is passed.

::cells Find the start once, then walk
row All: 10:dim, 20:dim, 30:ok, 40:ok, 50:ok, 60:ok, 70:dim, 90:dim
ptr 2: start here
::

## "What place am I?"
Redis adds one small thing: each pointer also remembers **how many entries it jumps over**. On the way to a player you add these numbers up. The sum is the rank.

::cells The jumps add up to the place
row Pointer: 10 to 50:cool, 50 to 70:cool, 70 to 90:ok
row Jumps over: 4, 2, 1
note: 1 + 4 + 2 + 1 = place 8
::

So "Anna is on place 184,203" also takes only about 40 looks. This is what is behind `ZRANK` and the [leaderboards](design-leaderboard.html) in [Redis](redis.html). (Redis goes up only with a chance of 1 in 4, which saves memory. And next to it there is a normal hash table for "how many points has Anna?".)

## What does it cost?
| | With coins 1 in 2 | With 1 in 4 (Redis) |
| Pointers per entry | 2 on average | 1.33 on average |
| Looks for a million | about 40 | about 40 |

A sorted array needs no pointers at all, and its numbers lie side by side in memory, which the processor likes. So for data that hardly changes, an array is better.

## Many threads at once
In a tree a change can turn a large part round, so a large part must be locked. In a skip list only a few neighbours change. They can even be changed **without a lock**:

::seq "Change it only if it is still what I saw"
Thread A | Pointer of 30 | Thread B
0>1: read: points to 50
2>1: read: points to 50
0+>1: if still 50, then 40
2=>1: if still 50, then 45
1=>2: no, it is 40 now
2+>1: read again, if still 40, then 45
::

This is called *compare and swap*. Java has a finished one: `ConcurrentSkipListMap`.

## Where it is used
- **Redis:** sorted sets.
- **LSM databases** (RocksDB, Cassandra): new writes are first collected in memory, sorted, in a skip list. When it is full, it is written to a file in order ([how](storage-engines.html)).
- **Search engines** (Lucene): to jump ahead in long lists of documents.

::stack Which sorted structure?
cols: Structure | Best at
{good} **Skip list** | In memory, many changes, many threads
{tcp} **B-tree** | On disk, in pages: normal database [indexes](indexes.html)
{eth} **Sorted array** | Hardly any changes, smallest memory
{hot} **Hash table** | Only "find exactly this one". It has no order
::

## The official words
| They say | It means |
| **Express lane (level)** | A quicker lane that jumps over many |
| **Probability (coin flip)** | Chance decides how high each one stands |
| **O(log n)** | Twice as many entries, only one step more |
| **Range query** | From this one to that one, along the lowest lane |
| **Sorted set (ZSET), memtable** | Where it is used: Redis, and LSM databases |
| **Lock free** | Several threads at once without waiting. Easier here than in a tree |

!! A skip list is a linked list in order, with express lines above it. Searching takes about 40 looks for a million entries.
!! A coin decides how high an entry goes. So nothing must ever be rebalanced.
!! Redis uses it for sorted sets, and adds jump widths so it also knows the rank.

?? Why is a normal linked list too slow to search?
You can only go from one entry to the next, on average half a million steps for a million entries.
?? How does the search go through the floors?
To the right as long as the next value is not too large, otherwise one floor down.
?? What does the coin decide?
On how many floors a new entry stands. Half of them get a second floor, a quarter a third one.
?? How does Redis know the rank of a player?
Each pointer stores how many entries it jumps over, and the search adds these numbers up.
?? Why is a skip list good for many threads?
A change touches only a few neighbouring pointers, not a large part of a tree.
