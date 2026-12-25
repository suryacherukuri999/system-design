title: Counting to a billion
sum: Why "+1" gets lost, one hot row, many small counters, adding up first, money that must be exact, different people instead of all visits, the last hour, and the ten biggest.
words: counting at scale counter likes views race condition lost update atomic increment optimistic locking version redis incr sharded counter adaptive aggregation stream processing kafka flink tumbling window deduplication event id exactly once lambda batch recount billing unique visitors hyperloglog merge fixed window sliding window trending count-min sketch top k rounding display
---
Counting sounds like the easiest thing in the world: `claps = claps + 1`. With one server and ten people it is. With 800 servers and a concert with **30,000 claps per second** it is a real problem.

> ex: Counting people at a festival|One person with a list at one door works for a village party. For 100,000 people you need many doors, each with its own clicker. Every few minutes somebody adds up the clickers.

## First ask: what kind of number?
::stack Four questions decide everything
cols: Question | Easy answer | Hard answer
{plain} Exact? | "About 1.2 million" is fine | Somebody pays by it
{plain} What is counted? | Every clap | Every **person** only once
{plain} Since when? | From the beginning | Only the last hour
{plain} How fresh? | Some seconds late | At once
::

## Trap 1: two servers, one lost clap
::seq Read, add, write back: wrong
Server A | Database | Server B
0>1: how many? 
1+>0: 100
2>1: how many?
1+>2: 100
0>1: write 101
2=>1: write 101 || should be 102
::

Let the database do it in **one step**: `UPDATE songs SET claps = claps + 1`. Or, if more has to be calculated, write only if nobody was faster: "... where version = 7". If somebody was, start again ([more](transactions.html)).

## Trap 2: one row, a long line
Now it is correct, but slow. Each "+1" locks the row for a moment, so they all stand in line. More database servers do not help: the row lies on one of them ([hot key](hot-keys.html)).

::bars Changes that one row can take per second (roughly)
The concert sends | 30,000 | 30000 | hot
A row in a normal database | 1,000 | 1000 |
A counter in Redis | 100,000 | 100000 | good
scale: log
::

### Way 1: count in Redis
`INCR claps:42` is one step and happens only in memory. Every few seconds a small job writes the number into the database.

Price: if Redis dies, the last moments are lost. For claps: fine. For money: no.

### Way 2: many small counters
Is one Redis server not enough either? Split the number:

::cells claps:42 is the sum of ten
row Counter: 0, 1, 2, 3, 4, 5, 6, 7, 8, 9
row Claps: 812, 790, 805, 821, 799, 808, 794, 816, 802, 803
note: Each clap goes to one by chance. Sum = 8,050. Still exact.
::

- Choose by chance, or by the number of the clap. Not by the person: one very eager fan would heat up one counter.
- More counters: easier writing, harder reading. So keep the sum for one or two seconds.
- Start every song with **one**. Split only when it gets hot.

### Way 3: add up before you write
::flow Many claps, few writes
App 1:s@0,0 | App 2:s@0,1 | App 800:s@0,2 | Database:db@1,1 | Screen:c@2,1
App 1 > Database: +41
App 2 > Database: +36
App 800 > Database: +38
Database > Screen: sum
::

Every server counts in its own memory and sends **once per second**. So the row changes at most 800 times per second, no matter how famous the band is.

For very large systems the same is done with a stream:

::flow The big version
App servers:s@0,0 | Kafka:q@1,0 | Flink:hl@2,0 | Database:db@2,1 | Cache:cache@1,1 | Screen:c@0,1
App servers > Kafka: each clap
Kafka > Flink
Flink > Database: every 10 s
Database > Cache
Cache > Screen
::

The key in [Kafka](kafka.html) is the song, so all claps of one song meet at the same worker ([Flink](flink.html)). In a rush the claps wait in Kafka, and the database notices nothing.

## When it is about money
An advertiser pays for every click. Too many: they are angry. Too few: you lose money. The largest danger is **double counting**: a phone sends again, a worker crashes and reads the same message twice.

::seq Every click has its own number
Phone | Counter
0>1: click c-9001
1: new, count it
0>1: click c-9001 again || the answer got lost
1!: seen already, skip
1+>0: thanks
::

And a second way for safety:

::flow Fast for the eyes, exact for the bill
Clicks with numbers:p@0,1 | Kafka:q@1,1 | Quick counter:s@2,0 | Everything stored:st@2,2 | Screen:c@3,0 | Bill:ok@3,2
Clicks with numbers > Kafka
Kafka > Quick counter
Kafka > Everything stored
Quick counter > Screen
Everything stored > Bill: nightly
::

If the two numbers differ, the nightly one is right ([Lambda architecture](lambda-architecture.html)).

## Different people instead of all visits
"How many **people** watched today?" If Anna comes five times, she counts once. So you must remember who was there.

::bars Memory for 20 million different people
A list of all numbers | about 1 GB | 1000000 | hot
[HyperLogLog](hyperloglog.html) | 12 KB | 12 | good
scale: log
::

It is a guess, about 0.8% off: 20 million ± 160,000. And it can do something nice: you can lay the seven days **on top of each other** and get the people of the week. Adding the seven numbers would be wrong, because Anna came on Monday and on Friday.

It cannot tell you **who** was there, and it cannot forget anybody.

## Only the last minute, only the last hour
**One counter per minute:** key `anna:10:05`. After two minutes it deletes itself. Simple, but it has a gap:

::lanes 200 requests in two seconds, although only 100 per minute are allowed
x: 10:04, 10:05, 10:06, 10:07
lane Allowed :: 0-1 100:dim; 1-2 100:dim; 2-3 100:dim
lane Anna :: 1.5-2 100 at the end:hot; 2-2.5 100 at the start:hot
::

**Better: let the window slide.** Take a part of the minute before. It is 10:06:15, so three quarters of the last 60 seconds lie in minute 10:05:

::cells 80 in the last minute, 30 in this one
row The minute before: 80 × 0.75 = 60:cool
row This minute: 30:ok
row Together: 60 + 30 = 90:hot
note: 90 is below 100, so this request may pass.
::

**The last hour:** 60 counters, one for each minute. Every minute the oldest falls out and a new one comes in.

::cells Trending in the last hour
row Minute: 0:dim, 1, 2, ..., 59, 60:ok
row Claps: 410:dim, 380, 395, ..., 902, 870:ok
note: Sum of 60 small numbers. The grey one has just fallen out.
::

## The ten biggest out of millions
You need not keep a counter for each song in the world. Two ways:

::stack How to find the top ten
cols: Way | Idea | Exact?
{good} [Count-min sketch](count-min-sketch.html) plus a small list | A small table with fixed size. It may say a bit too much, never too little | About
{ip} Split by song | Each song has **one** worker. Each worker gives its best ten, somebody puts the lists together | Yes
::

> warn: Split by song, not by chance|If the claps of one song are spread over ten workers, it can be number 11 everywhere, and still be the real number 1.

## What the visitor sees
Nobody needs "1,203,417". "1.2 million" is just as good and may be some seconds old. But **your own** clap must be visible at once: the app simply adds it on your screen, before the server knows it.

::stack Choose
cols: You need | Take
{plain} Some hundred per second and song | One counter in one step
{good} A few very hot ones | Small counters, sum kept for 2 seconds
{ip} Very many everywhere | Kafka and Flink, write every 10 seconds
{hot} Money | Numbers for each event, and count again at night
{tcp} Different people | HyperLogLog
{app} The top ten | Sketch plus list, or split by song
::

## The official words
| They say | It means |
| **Race condition (lost update)** | Two read 5, both write 6 |
| **Atomic increment** | "Plus one" as one step in the database |
| **Optimistic concurrency** | Write only if the number is still the one I saw |
| **Reconciliation** | Count again at night from the real rows |
| **Tumbling window** | One minute after the other, without overlaps |
| **Heavy hitters (top k)** | The few that come most often |

!! First I ask whether the count must be exact, whether it counts events or unique users, and which time window it covers.
!! For hot counters I use sharded counters or aggregate per server for one second. The shown number is cached for two seconds.
!! For billing every click has a unique ID, I deduplicate, and a nightly batch job over the raw events gives the final number.

?? Two servers read 100 and both write 101. What is this called, and how do you prevent it?
A lost update. Let the database add in one step, or write only if the version has not changed.
?? Why not start every counter with 50 small ones?
Reading needs 50 values then, and most things are never hot. Split only when it is necessary.
?? Monday 5 million different people, Tuesday 5 million. How many in both days?
Between 5 and 10 million. You must put the two sets (or the two HyperLogLogs) together, not add the numbers.
?? Why does each click need its own number?
So that a repeated message is recognised and counted only once.
?? Why must all events of one song go to the same worker for a top ten?
Otherwise its number is split into small pieces, and it may be missing in every list.
