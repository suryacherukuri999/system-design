title: Caching: keep a copy close by
sum: Keep what is asked often in a quick place. Where caches sit, how they are filled and emptied, and what leaves when they are full.
words: cache caching hit miss hit rate ratio ttl eviction lru lfu fifo cache aside lazy loading read through write through write back write behind write around redis memcached local distributed invalidation warm up
---
> ex: Desk and cellar|The papers you need all day lie on your desk. Everything else is in the cellar. If you had to walk to the cellar for every paper, you would get nothing done. A **cache** is the desk: small, close and quick. The database is the cellar: large, safe and slower.

::bars How long one look takes
scale: log
In the memory of the same program | 0.1 µs | 0.1 | good
In a shared cache (Redis) over the network | 0.5 ms | 500 | good
A simple database question | 5 ms | 5000
A heavy database question | 500 ms | 500000 | hot
::

## Hit and miss
If the answer is in the cache, it is a **hit**. If not, it is a **miss**, and somebody must go to the database.

::seq First a miss, then a hit
App | Cache | Database
0>1: product 7?
1=>0: I do not have it (miss)
0>2: product 7?
2>0: lamp, 30 dollars
0>1: keep it for 10 minutes
--- The next request
0>1: product 7?
1+>0: lamp, 30 dollars (hit)
::

The **hit rate** is the share of requests that the cache can answer. Watch what it does for the database:

::bars 10,000 requests per second: how many still reach the database?
No cache | 10,000 | 10000 | hot
80% hits | 2,000 | 2000
95% hits | 500 | 500 | good
99% hits | 100 | 100 | good
::

From 95% to 99% sounds small, but the database has **five times** less to do.

## Where caches sit
On the way from the user to the disk there is one nearly everywhere. The earlier the answer is found, the better.

::steps From the user to the disk
Browser | Pictures and styles the user already has | 0 ms
CDN | A copy in a city near the user | 10 ms
In the program | A small list in the memory of each server | 0.1 µs
Shared cache | Redis or Memcached, used by all servers | 0.5 ms
Inside the database | The pages used last (buffer pool) | part of the question
::

### In the program, or shared?
::flow Each server has its own small cache: they may disagree
Server 1:s@0,0 | Own cache, price 30:cache@1,0
Server 2:s@0,1 | Own cache, price 25:cache@1,1
Database, price 25:db@2,0
Server 1 <> Own cache, price 30
Server 2 <> Own cache, price 25
Own cache, price 30 ~> Database, price 25: old
Own cache, price 25 ~> Database, price 25: fresh
::

::stack Local or shared?
cols: | In the program | Shared (Redis)
{plain} Speed | Quickest of all | One short trip over the network
{plain} All servers see the same | No | Yes
{plain} After a restart | Empty | Still full
{plain} Size | Small, in every server again | Large, only once
{good} Good for | Things that rarely change: settings, countries | Nearly everything else
::

Large systems use both: first the own list (for some seconds), then Redis, then the database.

## What name does an entry get?
You find an entry by its name, the **key**. It must contain everything that changes the answer, and nothing else:

::stack Three names for the same page
cols: Key | What goes wrong
{hot} `products` | Too broad: English and German users get the same page
{hot} `products:anna:14.02.33` | Too narrow: nobody ever asks for it again
{good} `products:lamps:page1:en` | Right: all English readers share it
::

> warn: The most dangerous mistake|If an answer belongs to one person, their number must be in the key. Otherwise Ben sees Anna's orders.

## How does it get filled, and who writes?
::stack Five ways, in one line each
cols: Way | How | Good for
{good} **Cache aside** | The program looks into the cache, on a miss it asks the database and fills the cache | Nearly everything
{tcp} **Read through** | The cache fetches by itself | Simple programs
{ip} **Write through** | A change goes through the cache into the database | Read right after writing
{eth} **Write back** | The cache says "done" and writes later | Many small writes, such as likes
{plain} **Write around** | A change goes past the cache | Things that are hardly read
::

Each one with its picture: [five ways to fill a cache](caching-strategies.html).

## How to keep it fresh
"There are only two hard things in computer science: cache invalidation and naming things." When the price changes in the database, the copy is old. The usual answer has two parts:

::seq Change the database, then delete the copy
App | Cache | Database
0>2: price 25
2+>0: saved
0>1: delete the price
--- the next reader
0>1: price?
1>0: nothing here
0>2: price?
2+>0: 25 || fresh, and back into the cache with a lifetime
::

And every entry gets a **lifetime (TTL)**, in case a delete gets lost. Everything about this: [getting rid of old copies](cache-invalidation.html).

> tip: How long should the TTL be?|Ask: how old may it be before somebody gets angry? Stock prices: 1 second. Product text: 10 minutes. List of countries: 1 day.

## When it is full
Memory is small, so something must leave. The usual rule is **LRU** (least recently used): what has not been used for the longest time goes out. The other rules: [who must leave?](cache-eviction.html)

::cells LRU with room for four
row Start: D, C, B, A
row Ask for A: A:ok, D, C, B
row Ask for E: E:new, A, D, C, B:hot
brace 4: has to leave
::

## What belongs into a cache?
::stack Yes or no?
cols: | Good | Not good
{plain} How often read | Read 1,000 times, changed once | Changed as often as it is read
{plain} Who needs it | Many users, the same answer | Different for each question
{plain} If it is old | Nobody minds a minute | Account balance before a payment
{plain} Cost | Slow to work out | Already quick
::

**How large?** In most systems a small part gets most of the traffic: about 20% of the things get 80% of the questions. 100 million products of 1 KB are 100 GB. The most wanted 20% are 20 GB. That fits into the memory of one machine.

## The official words
| They say | It means |
| **Hit ratio** | Hits out of all questions. 95 of 100 makes 95% |
| **LRU, LFU, FIFO** | Throw out the longest unused, the least often used, or the oldest |
| **Cache aside (lazy loading)** | The app itself fills the cache after a miss |
| **Write through, write behind** | Save in both at once, or in the cache now and in the database later |
| **Distributed cache** | One cache for all servers, on machines of its own |
| **Cache warming** | Filling the cache before the users come |

!! I use cache aside: read the cache, on a miss read the database and fill the cache with a TTL. On a change I update the database and delete the entry.
!! The hit rate counts: from 95% to 99% means five times less work for the database.
!! I do not cache things where an old value hurts, such as a balance right before a payment.

?? What happens at a miss?
The program asks the database, gives the answer, and stores it in the cache for the next one.
?? Why delete an entry instead of updating it?
Two updates can arrive in the wrong order and leave an old value for a long time. After deleting, the next reader fetches the right one.
?? Write through or write back for a like counter?
Write back. Many likes become one write, and it is not terrible if a few are lost.
?? The cache has room for 4: D, C, B, A (A was used longest ago). A is asked for, then E. Who leaves with LRU?
B. Asking for A made A fresh again.
?? Why is a TTL useful even if you delete entries on every change?
Some delete will be lost one day. Then the TTL makes sure the wrong value disappears by itself.
