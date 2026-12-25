title: Key-value stores: a name, and the thing behind it
sum: Put, get, delete. The simplest of all databases, why it is so quick, how it grows over many machines, and what it cannot do.
words: key-value store redis dynamodb memcached rocksdb etcd get put delete hash table ttl persistence snapshot append only file composite key partition sort key hash slot quorum n w r leaderless hot key
---
Three commands are enough: **put** a value under a name, **get** it, **delete** it. The store does not know or care what is inside the value.

::cells A few names and what is behind them
row Key: session:a91f:cool, cart:7:cool, product:88:cool, views:home:cool
row Value: user 7, 3 things, {"name": "Lamp"}, 88120
::

> ex: The cloakroom|You give your coat and get number 47. Later you show 47 and get exactly that coat, at once. But the question "who has a red coat?" cannot be answered without looking at every hook.

## Why so quick?
In a **hash table** the name itself is turned into the place. No searching, no tree, one step:

::flow From the name to the place
"cart:7":c@0,0 | Hash function:hl@1,0 | Place 5:ok@2,0
"cart:7" > Hash function
Hash function > Place 5: 5
::

It makes no difference if there are a thousand or a billion entries. If everything is in memory, an answer takes well under a millisecond, and most of that is the network.

## What people use it for
::stack Typical jobs
cols: Job | Key | Value
{tcp} [Cache](caching.html) | `product:88` | The ready answer, for 10 minutes
{ip} Login | `session:a91f` | User 7, ends in 30 minutes
{app} Cart | `cart:7` | A list of things
{eth} Counter | `views:home` | 88,120, plus 1 at every visit
{plain} Limit | `calls:7:14.02` | 37 calls in this minute
::

## In memory or on disk?
**In memory (Redis, Memcached).** Very quick, but memory is expensive, and it is empty after a power cut. Redis can protect itself in two ways:

::lanes What is lost if the power goes at minute 7?
x: 0, 1 min, 2 min, 3 min, 4 min, 5 min, 6 min, 7 min, 8 min
lane A photo every 5 minutes :: 0-5 saved with the photo:ok; 5-7 lost:hot
lane A diary of every change :: 0-6.5 written down, second by second:ok
::

- **Photo (snapshot):** now and then everything goes to disk. Small and quick to load, but the last minutes are lost.
- **Diary (append only file):** every change is added to a file. At most one second is lost.

**On disk (DynamoDB, RocksDB).** A few milliseconds, but terabytes and more. Inside there is usually an [LSM tree](lsm-trees.html), sometimes a [B-tree](b-trees.html).

## Good names
The name is all you have, so choose it well:

- A clear pattern: `cart:7`, `cart:7:count`. Then nobody treads on somebody else's keys.
- You must be able to **build** the name from what you know. If you know only the email, the user must be found by the email.
- Short names. A billion keys with 100 letters too many are 100 GB.

### Two-part names
Some stores (DynamoDB) let you use two parts: the first says **which machine**, the second says **which order**.

::tables All orders of user 7 lie together, sorted by date
[orders] user (first part), date (second part), total
7, 2026-05-02, 40 !cool
7, 2026-06-11, 15 !cool
7, 2026-06-30, 99 !cool
12, 2026-06-01, 22
::

Now "the last ten orders of user 7" is one quick read, although it is still only a key-value store.

## Things that disappear by themselves
Each entry can have a lifetime (TTL). A login that ends after 30 minutes needs no cleaning program. And when the memory is full, somebody must leave: [who must leave?](cache-eviction.html)

## Growing over many machines
The hash of the name tells which machine is responsible. Three ways to do that:

::stack Who is responsible for "cart:7"?
cols: Way | How | If you add a machine
{hot} **Remainder** | hash % number of machines | Nearly everything moves
{ip} **[Ring](consistent-hashing.html)** | The next machine on a circle | Only a small part moves
{good} **Slots** | 16,384 fixed boxes, each machine owns some | You move a few boxes (Redis Cluster)
::

::cells Boxes: machine 4 takes over a few from each of the others
row Before: 1:cool, 1:cool, 1:cool, 1:cool, 2:warm, 2:warm, 2:warm, 2:warm, 3:ok, 3:ok, 3:ok, 3:ok
row After: 1:cool, 1:cool, 1:cool, 4:new, 2:warm, 2:warm, 2:warm, 4:new, 3:ok, 3:ok, 3:ok, 4:new
::

## Copies: how many must say yes?
Each value is stored on several machines. In stores without a boss, like Cassandra or the old Dynamo, you choose three numbers:

- **N:** how many copies there are, for example 3.
- **W:** how many must confirm a write.
- **R:** how many you ask when reading.

::cells N = 3, W = 2, R = 2: the two groups always share a machine
row Write reaches: copy 1:ok, copy 2:ok, copy 3 missed it:dim
row Read asks: copy 1 not asked:dim, copy 2 new:ok, copy 3 old:warm
note: copy 2 is in both groups, so the reader sees the new value
::

If **W + R is larger than N**, at least one machine that you ask knows the newest value. With W = 1 and R = 1 it is quicker, but you may read something old.

## What it cannot do
::stack Easy and impossible
cols: Question | Possible?
{good} "Give me cart 7" | At once
{good} "Plus one for the views" | At once, and safe with many at the same time
{hot} "All users from Austin" | Only by reading everything, or you keep a second list yourself
{hot} "Orders together with customers" | No joins. Your program must do it
{hot} "Take 10 here and add 10 there" | Only in some stores, with limits
::

## One name that everybody wants
A star posts something, and a million people read the same key. It lives on **one** machine, and more machines do not help. Keep it for a second in each server, make some copies under different names, or read from the copies: [hot keys](hot-keys.html).

## Which product?
| Product | In one line |
| [Redis](redis.html) | In memory, and also knows lists, sets, sorted sets |
| [Memcached](memcached.html) | In memory, very simple, only a cache |
| [DynamoDB](dynamodb.html) | On disk, Amazon looks after it, grows without end |
| RocksDB | A library inside other databases |
| etcd | Small but strict, for settings and locks ([Raft](raft.html)) |

## The official words
| They say | It means |
| **Persistence** | It survives a restart, because it is also on the disk |
| **Composite key** | A key of two parts: who, and which of their things |
| **Partition key** | The part that decides which machine keeps it |
| **Quorum** | Enough copies must answer, mostly more than half |
| **Leaderless replication** | There is no boss. Every copy may take a write |

!! A key-value store finds one thing by its exact name in one step. It cannot search inside the values.
!! I design the keys from the questions, because the key is the only way in.
!! If W + R is larger than N, a read always meets at least one machine with the newest value.
?? Why is a lookup equally quick with a thousand and with a billion entries?
The hash of the name gives the place directly. Nothing is searched.
?? How can you ask "all orders of user 7" in a key-value store?
With a two-part key: the user decides the place, and the date decides the order.
?? What is the difference between a snapshot and an append only file?
A snapshot saves everything now and then. The file writes down every change, so less is lost.
?? N = 3, W = 1, R = 1. What can happen?
You may ask a copy that does not have the new value yet, and read an old one.
?? Why do more machines not help with one very popular key?
One key lives on one machine. You need copies of that key.
