title: What if this part fails?
sum: One question for every box in your picture. Servers, database, cache, slow neighbours, and what people still see when something is gone.
words: component failure fault tolerance redundancy n+1 availability zone health check failover replication lag synchronous asynchronous split brain fencing epoch cache failure thundering herd timeout retry storm backoff jitter circuit breaker bulkhead graceful degradation fallback queue decoupling chaos engineering chaos monkey game day
---
A good server runs for about four years before it breaks. With one server you sleep well. With 8,000 servers: 8,000 / (4 × 365 days) = **five or six break every day**. And there are also discs, cables, wrong updates, and buildings without power.

So the question is not *if*. The question is: **what happens then?**

::stack Three ways to fail
cols: Kind | What you see | How bad?
{plain} Dead | No answer at all | The easy case. Everybody notices
{hot} Slow | 10 seconds instead of 50 ms | Often **worse**. All who ask get stuck too
{warm} Cut off | Both halves are alive but cannot reach each other | Each believes the other is dead
::

> ex: The restaurant|If the cook is ill, you see it at once and call another one. If the cook is there but needs two hours for each dish, the whole room fills up with hungry people, and even those who only want coffee get nothing.

Take an online shop for bicycles and walk through it, one part after another:

::flow Five places to ask the question
Customer:c@1,0 | Shop servers:s@1,1 | Cache:cache@0,1 | Database:db@0,2 | Stock service:x@2,1 | Mail service:x@2,2
Customer > Shop servers: 1
Shop servers > Database: 2
Shop servers > Cache: 3
Shop servers > Stock service: 4
Shop servers > Mail service: 5
::

## 1. A server dies
The easy part. Servers keep nothing for themselves, so any other can do the work. The [balancer](load-balancers.html) knocks every few seconds, and stops sending when no answer comes.

But the others must be able to **carry the rest**. If the evening rush needs 6 servers, run at least 7. That is called *N+1*. And if a whole building may fail:

::cells The rush needs 6, so you run 9
row Building A: 1:ok, 2:ok, 3:ok
row Building B: 4:hot, 5:hot, 6:hot
row Building C: 7:ok, 8:ok, 9:ok
note: No power in building B. Six are left. Just enough.
::

With three buildings, each two together must be enough, so each one can carry **half** of the rush.

## 2. The database dies
Here you cannot just start a new one: it would be empty. So there are copies in other buildings, and one of them takes over ([failover](replication.html)). Three questions always follow:

::stack The three questions about failover
cols: Question | Answer
{hot} Is something lost? | If the leader does **not** wait for a copy, the last few writes. If it waits for one copy, nothing, but each write is slower
{warm} How long does it take? | Notice, choose, switch: often one to two minutes. Writes fail during that time: try again, or say so honestly
{ip} What if the old leader comes back? | Then there are two. That must not happen
::

The common middle way: wait for **one** copy, let the others follow.

::seq The old leader comes back and is refused
Old leader | Watcher | New leader | Storage
0x>1: I am alive
1: three times nothing
1>2: you are the leader, number 8
2+>3: write, number 8
0=>3: write, number 7
3!: 7 is older than 8, refused
::

The rising number is a *fencing token*. Without it, two leaders would write at the same time ([split brain](split-brain.html)).

## 3. The cache dies
This one is often forgotten. A cache is "only" for speed? Look:

::bars Questions that reach the database per second
Cache is there, 96% hits | 8,000 | 8000 | good
Cache is gone | 200,000 | 200000 | hot
::

**25 times more** in one second. So the cache falls, and one minute later the database falls too.

- Keep a **copy of each cache server**, so that one dead machine loses nothing.
- Share out the keys with [consistent hashing](consistent-hashing.html): if one of ten dies, only a tenth of the keys must be loaded again.
- **A gate in front of the database:** at most 300 questions at a time. All others get a quick "please try again" or older data. Better some without an answer than all.

## 4. A neighbour is slow
Before the shop sells a bicycle, it asks the stock service. Normally the answer takes 50 ms. Today it takes 20 seconds.

The shop has 200 threads, and each one waits with its question:

::bars What 200 waiting threads can do
Stock answers in 50 ms | 4,000 requests/s | 4000 | good
Stock answers in 20 s | 10 requests/s | 10 | hot
scale: log
::

Soon all 200 are waiting. Now even people who only want to see a picture get nothing. **One slow neighbour stops the whole shop.**

::stack Five protections, from the inside out
cols: Protection | The rule | Example
{good} [Timeout](retries-breakers.html) | Never wait without an end. A little more than the slowest normal answer | Normal 100 ms, so stop at 400 ms
{plain} Try again | Only if it can help, with longer and random pauses, and at **one** place in the chain | Not after "wrong input"
{plain} Budget for trying | At most a tenth more requests | Otherwise you kill the weak one completely
{ip} Circuit breaker | Half of the calls fail? Stop asking for 30 seconds, then test with a few | Answer at once: "not now"
{tcp} [Bulkhead](bulkhead.html) | Each neighbour gets its own small pool | Stock 40, reviews 10, tips 10
::

::flow The breaker has three positions
Closed:ok@0,0 | Open:bad@2,0 | Half open:p@1,1
Closed => Open: too many errors
Open > Half open: after 30 s
Half open +> Closed: tests are fine
Half open => Open: tests fail
::

*Closed* is the good state, like a light switch: the current flows.

## 5. The mail service is down
Must a customer wait for the mail to be able to buy? No. So do not call the mail service directly. Put a note into a [queue](queues.html):

::flow Nobody notices the break
Order saved:s@0,0 | Queue:q@1,0 | Mail service:bad@2,0
Order saved > Queue: 3,000 notes
Queue ~> Mail service: later
::

The mail service sleeps for 20 minutes. 3,000 notes wait. It comes back and works through them. The shop has sold bicycles all the time.

This fits everything that the customer does not have to wait for: mails, statistics, the search index.

## What do people still see?
Decide **before** it happens: what is a must, and what is nice to have?

::map The page of a bicycle, while two parts are down
size: 100, 58
px: 600
area 2 2 40 34 [ok] c: Picture
area 46 2 52 10 [ok] c: Name and price
area 46 15 52 10 [ok] c: Buy
area 46 28 52 8 [warm] c: Arrives in 3 to 5 days
area 2 40 96 7 [dim] c: Reviews come back soon
area 2 50 96 7 [dim] c: Popular bicycles of the week
::

::stack Each part has a plan B
cols: Is down | The page shows
{warm} Exact delivery date | "3 to 5 days", a safe guess
{plain} Your personal tips | The same popular list for everybody, from the cache
{plain} Reviews | Nothing, or "come back soon"
{hot} Payment | This one is a must. Say it honestly, and keep the basket
::

This is called *graceful degradation*: worse, but not gone.

## Try it out before it is serious
A plan B that nobody has ever used does not work. So people break things **on purpose**:
- Netflix wrote a program that switches off servers by chance, during working hours. So every team had to build for it.
- A *game day*: the team stops a database together and watches. Nearly always something surprising comes out, such as a timeout that nobody had set.
- And [alarms](alerts.html), so that you know it before the customers do.

## The official words
| They say | It means |
| **Fault tolerance** | It goes on although a part is broken |
| **Redundancy** | More than one of every important part |
| **Availability zone** | A building of its own, with its own power |
| **Synchronous, asynchronous replication** | No loss but slower, or quick but the last second may be lost |
| **Fencing (epoch)** | The old leader is refused |
| **Retry storm, thundering herd** | Everybody comes back at once |
| **Decoupling** | A queue in between, so that one may stop without the other |
| **Chaos engineering** | Breaking parts on purpose, to see if the rest holds |

## In the interview
Your picture is finished. Now take a coloured pen and go from box to box: "What if this one fails?"

::stack The table to keep in your head
cols: Part | What can happen | Your answer
{plain} Servers | One dies, a building dies | Several buildings, health checks, N+1
{eth} Database | The leader dies | Copies, failover, rising number
{warm} Cache | One or all are gone | Copies, consistent hashing, a gate before the database
{plain} Other services | Slow or dead | Timeout, careful retries, breaker, own pool
{plain} Nice extras | Gone | Plan B or leave it out
{tcp} Work behind the scenes | Workers are down | A queue keeps it
::

!! A slow dependency is more dangerous than a dead one, because it holds my threads. So every remote call has a timeout, a circuit breaker and its own connection pool.
!! If the cache goes down, the database would get 25 times its normal load, so I limit concurrent queries and serve stale data.
!! I separate critical features from optional ones: if recommendations fail, the page still loads and people can still buy.

?? Why is slow often worse than dead?
Everybody who asks keeps waiting and holds a thread. Soon the healthy service has none left.
?? The rush needs 6 servers, and you have three buildings. How many do you run?
Nine, three in each. If one building fails, six are left.
?? The cache has 96% hits. What does the database feel when it dies?
Before 4 of 100 questions, now all 100: 25 times more.
?? The old leader wakes up and wants to write. What stops it?
The rising number. The storage has seen a higher one and refuses.
?? Mail is down. Why can customers still buy?
The order only puts a note into a queue. The mail service works through the notes when it is back.
