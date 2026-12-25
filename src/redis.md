title: Redis up close
sum: The small, very quick memory that nearly every large system has. What it can do besides caching, how it survives a crash, and how it grows.
words: redis sorted set leaderboard hash list set string stream pub sub rdb aof persistence sentinel cluster slots eviction lru ttl single threaded pipeline lua hot key memcached valkey
---
Redis is a large dictionary in memory: you give a key and get a value back, in less than a millisecond. One machine answers 100,000 questions per second and more. It is used as a [cache](caching.html), but it can do much more.

## Not only text: the kinds of values
::stack Each one is good at something
cols: Kind | Looks like | Used for
{good} **String** | "Anna", 42 | Cache, counters (`INCR`), locks
{tcp} **Hash** | name: Anna, city: Dallas | One user, one session
{eth} **List** | a, b, c in order | Simple queue, "last 10 searches"
{ip} **Set** | Anna, Ben (each only once) | Who liked it? Friends in common
{hot} **Sorted set** | Anna 95, Ben 80 | Leaderboards, "newest first", delayed jobs
{app} **Stream** | Messages with numbers | Queue with several readers
{plain} **HyperLogLog, Geo** | Special | [Counting different ones](clever-structures.html), [near me](locations.html)
::

### The star: the sorted set
Each entry has a number of points. Redis keeps them sorted all the time.

::cells A game with points
row Rank: 1, 2, 3, 4
row Player: Cara:ok, Anna:ok, Dev:cool, Ben:cool
row Points: 990, 950, 720, 610
::

::note Everything a leaderboard needs
ZADD game 610 ben || Ben has 610 points
ZINCRBY game 400 ben || 400 more, and Ben is sorted in again at once
ZREVRANGE game 0 9 || the 10 best
ZREVRANK game anna || which place has Anna?
::

With 10 million players each of these takes well under a millisecond. In SQL "which place has Anna?" would have to count everybody above her.

## Why is it so quick?
1. Everything is in **memory**, nothing waits for a disk.
2. **One** thread does all commands, one after the other. No locks, no waiting for each other.
3. Simple commands instead of a language that must be planned.

Because there is only one thread, each command is **atomic**: nobody can get in between. That is why counters and [locks](distributed-locks.html) work so well.

::seq Two servers count at the same time, nothing gets lost
Server 1 | Redis | Server 2
0>1: INCR visits
2>1: INCR visits
1: first one, then the other
1>0: 101
1>2: 102
::

> warn: One slow command stops everybody|`KEYS *` on 50 million keys takes seconds, and during that time nobody gets an answer. Use `SCAN` (in small pieces). And do not store a list with a million entries under one key.

### Many commands in one trip
Most of the time goes for the way there and back, not for the work. Send ten commands in one letter (**pipeline**):

::lanes Ten questions, 0.5 ms for the way
x: 0, 1 ms, 2 ms, 3 ms, 4 ms, 5 ms
lane One by one :: 0-5 10 trips:hot
lane Pipeline :: 0-0.8 1 trip:ok
::

## Memory is empty after a power cut. And then?
::stack Two ways to write it down
cols: | Snapshot (RDB) | Diary (AOF)
{plain} How | A picture of everything, every few minutes | Every change goes into a file
{plain} After a crash | The last minutes are missing | At most 1 second is missing
{plain} File | Small, loads quickly | Large, loads slowly
{good} Take it when | It is only a cache | You would miss the data
::

You can use both. Still: things that must never be lost (orders, money) belong in a real database. Redis is the quick copy in front.

## When the memory is full
You set a limit, for example 10 GB, and a rule for what goes out:

| Rule | Throws out |
| `allkeys-lru` | What nobody has used for the longest time. Good for a cache |
| `allkeys-lfu` | What is used most seldom |
| `volatile-ttl` | What would run out soonest anyway |
| `noeviction` | Nothing. New writes are refused. Good if it is not only a cache |

## If the machine dies
::flow A copy stands ready, and watchers decide
Servers:s@0,0 | Redis leader:hl@1,0 | Copy 1:cache@2,0
Sentinel, 3 watchers:s@1,1 | Copy 2:cache@2,1
Servers > Redis leader
Redis leader > Copy 1
Redis leader > Copy 2
Sentinel, 3 watchers ~> Redis leader: alive?
::

Three small watchers (**Sentinel**) ask all the time. If two of them agree that the leader is dead, a copy becomes the new leader. The copying is asynchronous, so the last milliseconds can be lost.

## When one machine is not enough: cluster
There are 16,384 **slots**. Each key belongs to one (calculated from its name), and each machine owns a part of them.

::cells Three machines share the slots
row Machine A: 0 to 5460:ok
row Machine B: 5461 to 10922:cool
row Machine C: 10923 to 16383:warm
::

::seq Asked the wrong machine
Client | Machine A | Machine B
0>1: GET cart:7
1=>0: MOVED: slot 9546 is on B
0>2: GET cart:7
2+>0: here it is
0: remembers: slot 9546 = B
::

A new machine gets some slots from the others, while everything goes on running. One limit: a command with several keys works only if one slot holds them all. With curly brackets you can force it: `{user7}:cart` and `{user7}:name` are together.

## Sending news: pub/sub or stream?
::stack Two ways
cols: | Pub/sub | Stream
{plain} Who gets it | Everybody who listens right now | Everybody, also later
{plain} Not listening for a moment | Missed for ever | Still there
{good} Good for | "Anna is typing ..." | Small queues, events that count
::

For really large streams take [Kafka](kafka.html).

## Redis or Memcached?
Memcached can only do "key and text", but uses several threads. It is a good plain cache. In a new system nearly everybody takes Redis (or Valkey, its free sister), because of all the other kinds of values.

## The official words
| They say | It means |
| **Persistence (RDB, AOF)** | A photo from time to time, or a line for each change |
| **Eviction policy** | What is thrown out when the memory is full |
| **Single threaded** | One command after the other, so nobody comes in between |
| **Lua script** | Several commands as one step |
| **Hash slot** | One of 16,384 boxes that are shared out over the machines |
| **Pipelining** | Many commands sent together, without waiting for each answer |

!! Redis runs one command after the other, so each command is atomic. That is perfect for counters, limits and locks.
!! For a leaderboard I take a sorted set: adding, the top 10 and "my rank" are all under a millisecond.
!! It is my quick copy. What must never get lost is in the real database.

?? Why does INCR never lose a count?
All commands run one after the other in one thread. Reading and writing are one step.
?? What is the difference between RDB and AOF?
RDB saves a picture every few minutes. AOF writes down every change and loses at most about a second.
?? Which kind of value do you take for a leaderboard?
A sorted set.
?? Why should you never use KEYS * in production?
It walks through all keys and blocks everybody else during that time.
?? How does Redis Cluster decide where a key lives?
From the name of the key it calculates one of 16,384 slots, and each slot belongs to one machine.
