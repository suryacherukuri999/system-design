title: Hot keys: when all want the same thing
sum: One post, one server, half a million requests. How to find it, how to copy it, how to split a counter, and what to do when the number must be exact.
words: hot key hot spot celebrity problem skew hot shard hot partition local cache in process cache copies suffix replicate stampede singleflight request coalescing detection counting per key top k lfu redis hotkeys split counter sharded counter buffering aggregating kafka partition random suffix inventory atomic decrement lua buckets single worker reservation tenant dedicated shard cascading failure
---
You have 8 cache servers and shared out all keys evenly. Perfect? No. **Even keys are not even traffic.**

::flow One star, one sweating server
Star posts:c@0,1 | Server 3:bad@1,1 | Server 1:x@2,0 | Server 2:x@2,1 | Servers 4 to 8:x@2,2
Star posts => Server 3: 400,000 per second
Server 3 -- Server 1
Server 3 -- Server 2: bored
Server 3 -- Servers 4 to 8
::

Each server can answer 80,000 per second. One famous footballer posts a photo, 400,000 want it **per second**, and the photo lies on exactly one server. The other seven do nearly nothing.

> ex: The supermarket|Ten checkouts, but everybody wants the cashier who is on television. Opening five more checkouts changes nothing.

More servers do not help: the key still lies on one of them. And it gets worse by itself:

::steps How one hot server pulls down the others
Server 3 is too slow | Requests wait longer than the limit
Everybody tries again | Now it is twice as much ([retries](retries-breakers.html))
Server 3 falls over | Its keys move to server 4
Server 4 gets the star | And falls over next
::

In your curves this is easy to miss. The **average** looks fine:

::bars Processor of each server
Server 1 | 9% | 9 | good
Server 2 | 11% | 11 | good
Server 3 | 100% | 100 | hot
Server 4 | 10% | 10 | good
Average of all 8 | 21% | 21 |
::

## First: are they reading or writing?
::stack Three cases, three cures
cols: Case | Example | Idea
{good} Hot **reading** | The photo of the star | Make copies
{ip} Hot **writing** | The number of likes | Split it, or add up first
{hot} Hot writing, **must be exact** | 2,000 concert tickets | Make it fast, but keep it correct
::

## Hot reading
### Cure 1: keep it in the app server itself
Each app server keeps the photo's data in its own memory for **one second**.

::bars Requests that still reach cache server 3, per second
Without | 400,000 | 400000 | hot
60 app servers, each keeps it 1 second | 60 | 60 | good
scale: log
::

Price: for up to a second, two people may see different versions. For the text of a post nobody minds.

### Cure 2: several copies on different servers
Store it as `photo:77#0`, `photo:77#1` ... `photo:77#7`. The names are different, so they land on different servers. Each reader takes one **by chance**.

::flow Eight names, eight servers
Readers:c@0,1 | take one by chance:p@1,1 | copy 0:cache@2,0 | copy 1:cache@2,1 | copy 7:cache@2,2
Readers > take one by chance
take one by chance > copy 0
take one by chance > copy 1: 50,000 each
take one by chance > copy 7
::

Price: when the photo changes, you must change all eight. So it is good for things that are read often and changed seldom.

### And when the copy runs out?
Then thousands want to fetch it in the same moment. Let only **one** go. The others wait for its answer, or take the old one for a moment ([cache stampede](cache-problems.html)).

## Hot writing: the likes
In a database, two changes of the same row cannot happen at the same time. They stand in line. With 90,000 likes per second on one row, the line never ends.

### Cure 1: split the counter
::flow Twenty small counters instead of one
Likes:c@0,1 | take one by chance:p@1,1 | counter 0:db@2,0 | counter 1:db@2,1 | counter 19:db@2,2
Likes > take one by chance
take one by chance > counter 0
take one by chance > counter 1: 4,500 each
take one by chance > counter 19
::

Who wants to know the number adds up all twenty, and keeps the sum for a second. The result is exact, each like is counted once. Split only what is really hot: a post with 10 likes needs no 20 counters.

### Cure 2: add up in the app server
Each of the 60 app servers counts in its memory and sends **once per second** "+1,500".

::bars Changes of this row, per second
Every like alone | 90,000 | 90000 | hot
20 counters, each | 4,500 | 4500 |
Added up in 60 servers | 60 | 60 | good
scale: log
::

Price: the number is a second late, and if a server dies, its last second is lost. For likes that is fine. More in [counting](counting.html).

**The same in Kafka:** all events of post 77 land in one partition, and its reader cannot keep up. If the order does not matter, add a small random number to the key, and they spread over several.

## Hot and exact: 2,000 tickets, 80,000 people
Here you may not guess and not lose anything. Selling 2,001 is a real problem.

::stack Three ways that stay correct
cols: Way | How | Price
{good} One quick step in Redis | "Take one, but only if there is one left", as **one** step | One server does all. But it can do about 100,000 per second
{ip} Boxes | 10 boxes with 200 tickets each, on different servers. Is a box empty, try the next | At the end, people look into several boxes
{plain} One line, one worker | All wishes into a queue, one worker takes them one by one | Slow, but never wrong
::

::cells Boxes near the end
row Tickets left: 0:hot, 14, 3, 0:hot, 21, 0:hot, 8, 2, 0:hot, 5
note: No box can go below 0, so all together can never sell more than 2,000.
::

Often you **hold** a ticket for some minutes first and sell it at the payment. Not paid in time: it goes back ([more](double-booking.html)).

## How do you find a hot key?
**Some you know before:** people with 50 million followers, the sale at 12 o'clock. Prepare the copies and fill them with values before it starts.

**Others come from nowhere.** Then count:

::seq Found within seconds
App 1 | App 2 | Hot key finder
0: count each key for 5 seconds
0>2: photo 77: 31,000 times
1>2: photo 77: 29,000 times
2: over the limit
2+>0: photo 77 is hot
2+>1: photo 77 is hot
0: keep it in own memory now
::

You need not count all keys exactly. A [count-min sketch](count-min-sketch.html) finds the largest with very little memory. Redis can show its favourites too (`--hotkeys`). And set an alarm: "one server is busy, but the average is low."

> tip: Only for the few|Special treatment costs effort. Give it to the 20 hot keys, not to 10 million normal ones.

## When a whole part is hot
Sometimes it is not one star, but a bad choice of the key:

::stack Bad keys and the cure
cols: Split by | What goes wrong | Better
{hot} Time | All new data on the newest part | Hash, or "device + day"
{hot} Country | Most users live in one | The user number
{hot} Customer, and one is 100 times larger | This part is full | An own part only for this customer
::

The difference: here **many** keys are on one part, so another key or moving some of them helps. With one star it does not.

## The official words
| They say | It means |
| **Hot spot, celebrity problem** | One thing that everybody wants |
| **Data skew** | The parts are not equally big |
| **Key salting (suffix)** | The key becomes key_1 to key_10, so it spreads |
| **Singleflight (request coalescing)** | One asks, the others wait for that answer |
| **Replicated cache entry** | The same copy on several machines |
| **Dedicated shard** | A place of its own for the biggest customer |
| **Cascading failure** | One full machine falls, and the next gets its load |

!! First I ask: is this key hot because of reads or because of writes? Reads get copies, writes get split or aggregated.
!! With a one second local cache on 60 servers, the cache node sees 60 requests per second instead of 400,000.
!! Inventory must be exact, so I use an atomic decrement that never goes below zero, or buckets if one node is not enough.

?? Why do more cache servers not help against a hot key?
The key lies on one server only. Another server gets other keys, but not a part of this one.
?? The average load is 21%, but users complain. What do you look at?
At each single server. One may be at 100% while the others sleep.
?? When is a split counter a bad idea?
When there is a hard limit, like tickets. Each small counter would not know how many are left in total. Boxes solve that, because each box has its own limit.
?? What do you lose when each app server adds up likes for a second?
The number is a second late, and a crash loses the last second of this server.
?? How do you prepare for a sale that starts at 12?
Write a list of the keys that will be hot, make copies, fill them before, and watch them closely while it runs.
