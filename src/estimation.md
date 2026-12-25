title: Rough numbers in two minutes
sum: How many requests, how much space, how many machines? Four small sums that decide the whole design.
words: estimation back of the envelope capacity planning qps rps throughput storage bandwidth powers of two latency numbers peak dau daily active users
---
"Design a photo app." For 1,000 friends or for 100 million strangers? The two designs have nothing in common. So first you make a rough calculation. It does not have to be exact. You only want to know: is it 100, 10,000 or 1 million?

## Three things to remember
::stack Small helpers that make every sum easy
cols: Helper | Value | Use it as
{good} **Seconds in a day** | 86,400 | 100,000
{tcp} **1 million per day** | 11.6 per second | about 10 per second
{ip} **Peak** | 2 to 5 times the average | times 3
::

::cells Each step is 1,000 times more
row Number: thousand:cool, million:ok, billion:warm, trillion:hot, quadrillion:new
row Zeros: 3:cool, 6:ok, 9:warm, 12:hot, 15:new
row Bytes: KB:cool, MB:ok, GB:warm, TB:hot, PB:new
::

So "1 million things of 1 KB" is **1 GB**, and "1 billion things of 1 KB" is **1 TB**. Only move three zeros at a time.

| Thing | About |
| A short text, one row | 100 bytes to 1 KB |
| A web page without pictures | 100 KB |
| A photo from a phone | 3 to 5 MB, made smaller for the screen 200 KB |
| One minute of video in HD | 40 to 60 MB |

## The way: always the same five steps
::flow From people to machines
Users per day:c@0,0 | Requests per day:s@1,0 | Requests per second:hl@2,0
Space per year:db@1,1 | Machines:ok@2,1
Users per day > Requests per day: times actions
Requests per day > Requests per second: / 100,000
Requests per day > Space per year: times size
Requests per second > Machines: peak
::

## Example: a photo app
**Given:** 100 million people use it each day. Each looks at 50 photos. One in ten uploads one photo.

### 1. Reading
::steps How many photos are shown per second?
People per day | given | 100 million
Photos shown per day | 100 million × 50 | 5 billion
Per second | 5 billion / 100,000 | 50,000
At the peak | times 3 | 150,000
::

### 2. Writing
::steps How many uploads per second?
Uploads per day | 100 million / 10 | 10 million
Per second | 10 million / 100,000 | 100
At the peak | times 3 | 300
::

Reading is **500 times** more than writing. That one number already tells you: this app needs caches and a CDN, not a special database for writing.

### 3. Space
::steps How many disks?
One photo, all sizes together | the large one and some small ones | 1 MB
Per day | 10 million × 1 MB | 10 TB
Per year | 10 TB × 365 | 3.65 PB
With copies against failures | times 1.5 to 3 | 5 to 11 PB
Facts about the photos | 10 million × 1 KB per day | 10 GB a day
::

So the photos go into object storage. The facts (3.65 TB per year) fit into a database with a few shards.

### 4. Data on the line
50,000 photos per second, each 200 KB, are **10 GB per second**. Networks are counted in bits: times 8 makes **80 Gbit per second**.

::bars Who sends the photos? (95% hits in the CDN)
All together | 80 Gbit/s | 80
The CDN | 76 Gbit/s | 76 | good
Your own storage | 4 Gbit/s | 4 | good
::

### 5. Machines
The CDN answers the photos. The app itself is asked for lists ("the next 10 photos"): 5 billion / 10 = 500 million per day, 5,000 per second, 15,000 at the peak. If one server does 1,000 per second, you need 15, and with some air **25 servers**.

## What can one machine do?
Rough values for good machines and simple work:

::bars Per second
scale: log
Web server, with some logic | 1,000 to 5,000 requests | 3000
SQL database, writes | 5,000 | 5000 | hot
SQL database, simple reads | 20,000 to 50,000 | 30000
Redis | 100,000 and more | 100000 | good
Kafka machine, small messages | 500,000 and more | 500000 | good
::

| Also useful | About |
| Memory of a large machine | 256 GB to 1 TB |
| Disk of a large machine | 10 to 50 TB |
| Network of a machine | 10 to 25 Gbit/s, so 1 to 3 GB per second |
| Open connections of a chat server | 100,000 or more |

## Second example, quicker: a chat
50 million people, 40 messages each per day.
- 2 billion messages per day, so **20,000 per second**, at the peak 60,000. That is too much writing for one SQL machine: think of shards or a wide-column store.
- 100 bytes each: 200 GB per day, **73 TB per year**.
- If 10 million are online at the same moment and one server holds 100,000 connections: **100 chat servers**.

## What the numbers tell you
::stack From the number to the design
cols: If you find | Think of
{good} 100 requests per second | One database, two servers. Keep it simple
{tcp} 10,000 reads per second | Cache, read copies, CDN
{hot} 10,000 writes per second | Shards, a wide-column store, a queue in front
{eth} Hundreds of terabytes | Object storage, shards, moving old data away
{app} 100,000 open connections | Special servers only for connections
::

> tip: How to say it in an interview|Round boldly and say it aloud: "86,400 seconds, I take 100,000." Write the assumptions down. Nobody checks the third digit. They want to see that you find the right size, and that you **use** the result: "so one database is enough", or "so we must shard".

> warn: Four usual mistakes|Bits and bytes mixed up (times 8). Forgot the peak. Forgot the copies. Calculated for ten minutes and then never used the numbers.

## The official words
| They say | It means |
| **Back of the envelope estimation** | A quick sum with round numbers |
| **QPS (RPS)** | Questions in one second |
| **DAU, MAU** | People who come each day, and each month |
| **Peak factor** | The busiest hour compared with the average, mostly 2 to 5 times |
| **Throughput, bandwidth** | How much really goes through, and how much could |
| **Order of magnitude** | Ten times more or less. Only that matters here |
| **Capacity planning** | How many machines to buy |

!! A day has about 100,000 seconds, so 1 million per day is about 10 per second.
!! I compare reads and writes first. That tells me whether I need caches or shards.
!! After each sum I say what follows from it for the design.

?? 30 million requests per day. How many per second?
About 300, at the peak perhaps 1,000.
?? 1 billion rows of 500 bytes. How much space?
500 GB.
?? 1,000 videos of 50 MB are watched per second. How much is on the line?
50 GB per second, which is 400 Gbit per second. So a CDN is a must.
?? Why do we multiply by 3?
People do not come evenly over the day. In the evening it is several times the average.
?? 200 writes per second and 80,000 reads per second. What does it say?
400 times more reads. Cache, read copies and CDN help, shards are not needed for the writes.
