title: Memcached: the simple memory shelf
sum: Only put, get and forget. The client finds the right server, boxes of fixed sizes, what happens when a server dies, and when Redis is better.
words: memcached cache in memory key value slab allocator slab class chunk lru eviction ttl multi threaded consistent hashing ketama virtual nodes client library cache aside add cas incr stampede lock soft expiry hot key local cache circuit breaker request coalescing capacity planning redis comparison
---
Memcached can do one thing: hold small pieces of data in memory and give them back at once. No lists, no copies, no saving to disk. Because it does so little, it is quick, cheap and easy to understand.

> ex: The kitchen counter|Salt and oil stand on the counter, because you need them all the time. The pantry has everything. If somebody clears the counter, nothing is lost, you only walk a bit more.

Good for: finished pages, answers of the database, products, sessions that may be lost.

::seq First the shelf, then the database (cache aside)
App | Memcached | Database
0>1: get user:123
1=>0: not there
0>2: read user 123
2>0: Anna, Oslo
0>1: set user:123, keep it for 1 hour
--- next time
0>1: get user:123
1+>0: Anna, Oslo || under 1 ms, the database sleeps
::

## The servers do not know each other
This is the special thing. There is no boss and no talking between them. The **client** (a small library in your program) calculates which server has the key.

::flow The program decides, not the server
App 1:s@0,0 | App 2:s@0,2 | calculate from the name:p@1,1 | Server A:cache@2,0 | Server B:cache@2,1 | Server C:cache@2,2
App 1 > calculate from the name
App 2 > calculate from the name
calculate from the name > Server A
calculate from the name > Server B: user 123
calculate from the name > Server C
::

All programs must have the **same list** of servers and the same rule. Otherwise app 1 puts it on A, and app 2 looks on B.

The rule is [consistent hashing](consistent-hashing.html), so a new server takes over only a part:

::bars Which part of the shelf becomes empty when server 4 comes?
Simple rule (number % 4) | about 75% | 75 | hot
Consistent hashing | about 25% | 25 | good
::

## Inside: boxes of fixed sizes
If you take memory in just the size you need, after some days there are thousands of tiny holes that fit nothing. So Memcached has **boxes**:

::cells An entry of 100 bytes goes into the next larger box
row Boxes of 96: full, full, free:dim
row Boxes of 120: 100 bytes:ok, full, free:dim
row Boxes of 152: free:dim, free:dim, free:dim
note: 20 bytes stay unused, but there are never any holes.
::

- If all boxes of **this size** are full, the one that nobody has used for the longest time goes ([eviction](cache-eviction.html)). This happens for each size separately.
- An entry whose time is over is not thrown away at once, but only when somebody asks for it or a sweeper comes by.
- One value may have at most **1 MB**.
- Several threads work at the same time, so it uses all cores of the machine.

## All commands on one card
::stack That is nearly everything
cols: Command | Does
{plain} `get` / `set` / `delete` | Fetch, put, remove
{plain} `add` | Put only if it is **not** there yet. Can be used as a small lock
{plain} `incr` / `decr` | Count, in one step. The entry must already exist
{plain} `gets` / `cas` | "Change it only if nobody else has changed it meanwhile"
::

## When a server dies
Its entries are gone, nothing else. The questions go to the database until the shelf is full again.

::stack What should the client do?
cols: Choice | Good | Bad
{tcp} Take it off the list | The neighbours take over its keys | More load for them, and old values when it comes back
{plain} Leave it on the list | Quiet, nothing moves | These keys always go to the database until it is back
{plain} Write everything to two servers | Nobody notices | Twice the memory
::

> warn: The real danger is behind it|If the shelf serves 95 of 100 requests and disappears, the database suddenly gets 20 times as many. So: wait only a very short time for the cache (100 ms), let only a limited number through to the database, and stop asking a dead cache for a while ([circuit breaker](retries-breakers.html)).

## Four well known problems
### 1. Everybody runs at once
The page of the day expires, and 5,000 requests go to the database in the same moment ([more](cache-problems.html)).

::seq Only one fetches it (with `add` as a lock)
Request 1 | Memcached | Request 2
0>1: get page:home
1=>0: not there
0>1: add lock:home, 10 seconds
1+>0: yes, you are the first
2>1: add lock:home
1=>2: no, somebody has it || wait a moment and ask again
0: asks the database
0>1: set page:home
::

Another way: keep the old value a little longer and give it out, while one request fetches the new one in the background.

### 2. One very famous key
100,000 questions per second for one key, all to one server. Make copies `home:1`, `home:2`, `home:3` and take one by chance. Or keep it for 1 to 5 seconds in the program itself.

### 3. Old values
After a change in the database: **delete** the key (do not write it new). Or put a version in the name, `user:123:v7`: the next version is a new name, and the old one falls out by itself.

### 4. Names
Short, clear, always the same pattern: `user:123:profile`. Without spaces.

## How many servers?
::steps A small sum
20 million entries of 600 bytes, plus 60 for the administration | 20 million × 660 = 13 GB
A quarter more because of the boxes | about 17 GB
Each server has 8 GB free | 3 servers for the space
300,000 requests per second, one server does 200,000 | 2 servers for the speed
Take the larger number, and one more | **4 servers**
::

Watch: how often it finds something (under 80% something is wrong), how much it must throw away, and how long it takes.

## Memcached or Redis?
::stack The famous question
cols: Point | Memcached | [Redis](redis.html)
{plain} Kinds of data | Only text or bytes | Lists, sets, rankings, streams, ...
{plain} After a restart | Empty | Can be there again
{plain} Copies | None | Yes
{plain} Cores | Uses all | Commands run on one
{plain} Memory per key | Less | A bit more
{plain} Largest value | 1 MB | 512 MB
{good} **Take it for** | A pure, large, simple cache | Everything else: rankings, limits, locks, sessions
::

Speed is **not** the difference, both are about equally fast. Some large sites use both.

## The official words
| They say | It means |
| **Slab allocator (slab class, chunk)** | Memory in drawers of fixed sizes, so that it never crumbles |
| **LRU** | The longest unused goes first, in each drawer |
| **Ketama (consistent hashing)** | The app itself knows which server has the key |
| **CAS (check and set)** | Save only if nobody was quicker |
| **Cache stampede** | A popular copy is gone, and all run to the database |
| **Soft expiry** | Renew it a little early, while the old copy still answers |
| **Multi get** | Many keys in one question |

!! I need only get and set, and everything can be made again from the database. So Memcached is enough.
!! The client finds the server by consistent hashing. The servers know nothing of each other.
!! If a cache server dies, I only have to protect the database from the wave.

?? Who decides on which server a key lies?
The client library in your program, by consistent hashing.
?? What is lost when a server restarts?
All its entries. Nothing important, because the database has everything.
?? Why boxes of fixed sizes?
So that no small useless holes appear in memory.
?? How do you prevent 5,000 requests from fetching the same value?
The first one puts a small lock with `add`. The others wait or take the old value.
?? When do you choose Redis instead?
When you need rankings, lists, counters with more logic, copies, or data that survives a restart.
