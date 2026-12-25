title: Latency, bandwidth and percentiles
sum: How long one thing takes, how much fits through at once, and why the average hides your unhappy users.
words: latency bandwidth throughput p50 p95 p99 percentile tail latency little's law queue numbers every programmer should know
---
"Make it fast" can mean two different things: **quicker** or **more at once**. These need different fixes, so we need the right words.

## Three words
::stack The motorway example
cols: Word | Meaning | On a motorway | Unit
{app} **Latency** | How long one thing takes | How long one car needs from A to B | ms
{tcp} **Bandwidth** | The most that could fit through | Number of lanes | Mbit/s
{ip} **Throughput** | How much really gets through | Cars that arrive per hour | requests per second
::

More lanes do not make one car faster. In the same way, a bigger internet line does not make a small request quicker: that is about distance.

## What one request's time is made of
::lanes One request from the middle of the USA to London
x: 0, 20 ms, 40 ms, 60 ms, 80 ms, 100 ms, 120 ms, 140 ms, 160 ms, 180 ms
lane Travelling :: 0-2.8 way there:cool; 5.8-8.6 way back:cool
lane Waiting in line :: 2.8-3.8 queue:hot
lane Working :: 3.8-5.8 code and database:ok
::

- **Travelling**: light in glass needs about 5 ms for 1,000 km, one way. You cannot beat that, only shorten the way.
- **Waiting in line**: everybody else was there first.
- **Working**: your code, the database, other services.
- **Pushing it out**: size divided by bandwidth. Small for an API answer, large for a video.

## Numbers to have in your head
::bars How long things take (each step of the scale is ten times more)
scale: log
Read from the processor's own cache | 1 ns | 1 | good
Read from memory (RAM) | 100 ns | 100 | good
Read 4 KB from an SSD | 100 µs | 100000
Round trip inside a data centre | 0.5 ms | 500000
Read from a spinning disk | 10 ms | 10000000 | hot
Round trip across the USA | 60 ms | 60000000 | hot
Round trip from the USA to India | 230 ms | 230000000 | hot
::

If reading from memory took one second, then an SSD read would take 17 minutes, a trip inside the data centre more than an hour, and a trip to India 27 days. That is why caches near the user help so much.

| Remember | Value |
| Memory against SSD | about 1,000 times faster |
| Trip inside one zone | about 0.5 ms |
| Between two zones of a region | 1 to 2 ms |
| Between two continents | 80 to 250 ms |
| A person feels it is instant | under 100 ms |
| A person loses patience | after 1 to 3 seconds |

## Why the average lies
Ten requests: nine take 50 ms, one takes 2,000 ms. The average is 245 ms. **Nobody** had 245 ms. Nine people were happy, one was angry.

::cells Ten requests, sorted from fast to slow
row ms: 50:ok, 50:ok, 50:ok, 50:ok, 50:ok, 50:ok, 50:ok, 50:ok, 50:ok, 2000:hot
ptr 4: p50 = 50 ms
ptr 9: the slow one
note: average = (9 × 50 + 2000) / 10 = 245 ms, which describes nobody
::

So we use **percentiles**. Sort all requests from fast to slow and look at a position:
- **p50** (the median): half are faster. The normal experience.
- **p95**: 95 of 100 are faster. 1 in 20 is worse.
- **p99**: 99 of 100 are faster. 1 in 100 is worse. This is the **tail**.

::plot A typical service: fine for most, bad for a few
x: percent of the requests, from fast to slow
y: ms
xt: 0, 25, 50, 75, 95, 99=
yt: 0, 200, 400, 600, 800, 1000
line : 0 30, 10 38, 25 45, 50 60, 75 90, 90 160, 95 260, 97 420, 99 900, 100 1000
mark 50 60 a: p50 = 60 ms
mark 95 260 l: p95 = 260 ms
mark 99 900 l: p99 = 900 ms
::

> warn: Do not average percentiles|The p99 of two servers is not the middle of their two p99 values. Collect all the times (or counts per time slot) and work out the percentile from everything together.

## The tail hits almost everybody
One page often calls many services at the same time and must wait for the **slowest**. If each service is slow only 1 time in 100:

::bars Chance that a page has at least one slow call
1 call | 1% | 1 | good
10 calls | 10% | 9.6
50 calls | 39% | 39.5
100 calls | 63% | 63.4 | hot
::

::flow The page waits for its slowest helper
Page:hl@0,1
Prices, 20 ms:s@1,0 | Reviews, 25 ms:s@1,1 | Stock, 900 ms:bad@1,2
Answer after 900 ms:t@2,1
Page > Prices, 20 ms
Page > Reviews, 25 ms
Page => Stock, 900 ms
Prices, 20 ms > Answer after 900 ms
Reviews, 25 ms > Answer after 900 ms
Stock, 900 ms => Answer after 900 ms
::

What helps: a time limit per call, showing the page without the missing part, or asking a second copy when the first takes too long (a **hedged request**).

## Why everything gets slow when it is busy
A server at 50% load answers quickly. At 95% nearly everybody waits in line. The curve goes up like a wall.

::plot Waiting time against how busy the server is
x: how busy the server is, in percent
y: answer time, in times the work itself
xt: 0, 20, 40, 60, 80, 90, 100
yt: 1, 5, 10, 20
line : 0 1, 20 1.25, 40 1.7, 50 2, 60 2.5, 70 3.3, 80 5, 85 6.7, 90 10, 93 14, 95 20
mark 50 2 a: 2 times
mark 80 5 a: 5 times
mark 95 20 l: 20 times
::

That is why we plan for 60 to 70% load, and not for 100%.

## Little's law: how many are inside?
A simple sum that is useful everywhere:

**people inside = arrivals per second × time each one stays**

::flow A shop and a server follow the same rule
200 requests per second:t@0,0 | Server, each takes 0.1 s:hl@1,0 | 200 × 0.1 = 20 at the same time:ok@2,0
200 requests per second > Server, each takes 0.1 s
Server, each takes 0.1 s > 200 × 0.1 = 20 at the same time
::

So you need about 20 workers (or database connections). If each request suddenly takes 1 second, you need 200, and a pool of 20 is overrun. This is how one slow database takes down a healthy app.

## Quicker or more?
| You want | Do this |
| Lower latency | Move closer (CDN, region), cache, fewer round trips, do things in parallel, better index |
| More throughput | More servers, bigger batches, queues, less work per request |

Sometimes they pull against each other. A **bus** moves more people per hour than a car, but you wait for it to fill. Sending 100 messages in one batch is the same: more per second, but each one waits a little.

## The official words
| They say | It means |
| **Utilization** | How much of a thing is in use. Above about 80% the waiting grows quickly |
| **Bottleneck** | The slowest part. It decides how much the whole can do |
| **Round trip time (RTT)** | There and back again |
| **Bandwidth-delay product** | How much data is on the way at once: bandwidth × round trip |

!! I set goals with percentiles, for example p99 under 300 ms, because an average hides the slow requests.
!! When one page calls many services, the slowest one decides, so I add time limits and can show the page without that part.
!! I plan for about 60 to 70% load, because waiting time explodes near 100%.

?? Your line goes from 100 Mbit/s to 1 Gbit/s. Does a small API call to India get faster?
No. Its time is almost all distance. You need a server or a copy closer to the user.
?? What does p99 = 900 ms mean?
99 of 100 requests are faster than 900 ms, and 1 of 100 is slower.
?? 500 requests per second arrive and each holds a database connection for 20 ms. How many connections are busy?
500 × 0.02 = 10.
?? Each of 100 parallel calls is slow 1% of the time. How often is the page slow?
About 63% of the time, because it is enough that one of them is slow.
