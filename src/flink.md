title: Flink: counting while it rains
sum: How a job is built, why each helper remembers its own numbers, snapshots against crashes, late events, slow ends, and when a simple program is enough.
words: apache flink stream processing stateful dataflow source operator sink keyby shuffle parallelism subtask jobmanager taskmanager slot operator chaining keyed state key groups max parallelism state backend heap rocksdb forst ttl checkpoint barrier unaligned savepoint uid exactly once idempotent sink transactional sink event time processing time watermark idleness tumbling sliding session window allowed lateness side output backpressure async io broadcast state cdc interval join flink sql dynamic table cep kafka streams spark structured streaming
---
Clicks come in without an end, and somebody wants to know **now** how many there were in this minute. You cannot wait until all rain has fallen and then measure. You must count while it rains. That is what Flink does.

> ex: The person at the turnstile|They hold a little counter and press it for every visitor. At 10 o'clock they shout the number and start again at zero. The counter in the hand is what makes it work: it is a **memory**.

Good for: clicks per advert and minute, trends of the last hour, prices by demand, "this bank card is used in two countries at once".

This lesson is about the tool. The basic ideas are in [Streaming engines](streaming-engines.html).

## Where it stands
::flow Kafka keeps, Flink calculates
Apps:c@0,0 | Kafka:q@1,0 | Flink:hl@2,0 | Database:db@2,1 | Screen:c@1,1
Apps > Kafka: events
Kafka > Flink: read
Flink > Database: results
Database > Screen
::

## A job is a chain
::flow Clicks per advert and minute
Kafka:q@0,0 | Throw out robots:s@1,0 | Sort by advert:hl@2,0 | Count 1 minute:s@2,1 | Write down:db@1,1
Kafka > Throw out robots
Throw out robots > Sort by advert
Sort by advert > Count 1 minute
Count 1 minute > Write down
::

You write it in Java, in Python, or simply as SQL that never stops:

```
SELECT advert, minute, count(*) FROM clicks GROUP BY advert, minute
```

Each step runs many times at once. Steps that follow directly on the same machine are joined, so nothing has to travel.

::stack Who does what?
cols: Part | Job
{good} **Job manager** | The boss: makes the plan, orders the snapshots, starts again after a crash. Have a second one waiting
{tcp} **Task managers** | The workers. Each has some places (*slots*) for pieces of work
::

## Same key, same helper
::flow All clicks of advert 42 must meet
Reader 1:s@0,0 | Reader 2:s@0,2 | Which advert?:p@1,1 | Counter A:ok@2,0 | Counter B:cache@2,2
Reader 1 > Which advert?
Reader 2 > Which advert?
Which advert? > Counter A: 42 and 17
Which advert? > Counter B: 99 and 5
::

This is `keyBy`. It costs a trip through the network (*shuffle*), but then one single helper knows everything about advert 42.

### One advert gets all the clicks
More helpers do not help, because one key goes to one helper. So count in two rounds:

::tables First spread by chance, then add up
[round 1] key, clicks
42#1, 1000
42#2, 1010
42#3, 990
[round 2] key, clicks
42, 3000 !ok
op the second round gets 3 numbers and not 3,000 clicks
::

## The memory sits next to the work
Each helper keeps the numbers of its keys **itself** (*keyed state*). No question to a database, so it is very fast.

::stack Where does the memory lie?
cols: Place | Good | Bad
{good} **In RAM** | Fastest | Only as much as fits
{tcp} **On its own disk** (RocksDB) | Hundreds of gigabytes | A bit slower
{plain} **In [S3](s3.html), disk as cache** | A new machine starts at once | New, still being tested
::

- Numbers that nobody needs any more must go: "forget a bank card after 30 days without news" (*TTL*). Otherwise the memory grows for ever.
- At the start you fix into how many **packets** the keys are divided (default 128). You can never have more helpers than packets. So choose a large number if you want to grow.

## The snapshot: if a helper dies
::flow A line on the assembly belt (barrier)
Kafka, place 500:q@0,0 | Counter:s@1,0 | Writer:s@2,0 | S3:st@1,1
Kafka, place 500 > Counter: line 7
Counter > Writer: line 7
Counter ~> S3: my numbers up to line 7
Kafka, place 500 ~> S3: place 500
::

1. Every minute, for example, the boss puts a **line** between the events.
2. When the line reaches a helper, it saves its numbers and passes the line on.
3. When all have done it, the snapshot is complete. Nobody had to stop.

::lanes Crash at second 90
x: 0 s, 30 s, 60 s, 90 s, 120 s, 150 s
lane Work :: 0-2 count:ok; 2-3 count; 3-3.6 crash:hot; 3.6-4.6 60 to 90 again; 4.6-5 on:ok
mark 2: snapshot
::

It takes the numbers of second 60 *and* the place in Kafka of second 60, and counts the same 30 seconds again. No click is lost, none counts twice. This is what "**exactly once**" means here.

> note: How often?|Often: little to repeat, but more work all the time. Seldom: the other way round. Usual is from some seconds to a few minutes.

- Does a helper read from **several** sides? Then it waits until the line has come on all of them.
- If everything is jammed, the lines get stuck too. Then let them overtake, and save the waiting events with them (*unaligned*).

### But what about the results outside?
After the crash some results are written a second time. Two ways out:

::stack So that the outside is right too
cols: Way | How
{good} **Overwrite** | "Advert 42, minute 12:05 = 41". Writing it twice changes nothing
{tcp} **Show it later** | Hold the results in a [transaction](transactions.html) and open it only with the snapshot. Costs up to a minute of waiting
{hot} **A mail** | Cannot be taken back. Only put the order into a queue, with a number, and let another service send it
::

### A snapshot by hand
Before you change the program: take a **savepoint**, stop, start the new version with it. It goes on exactly where the old one stopped, also with more helpers. For this every step needs a fixed name (`uid`), or the numbers cannot find their place.

## Which time counts?
::seq A click in the tunnel
Phone | Kafka | Flink
0: 12:04:58 click, no network
0>1: 12:07:03 arrives
1>2: the time in the event is 12:04:58
2: counts for minute 12:04, not 12:07
::

Take the time at which it **happened**. Only then a repeat of last week's data gives the same result.

### When may I close the minute?
The **watermark** says: "I think everything up to this time has arrived."

::cells Allowed delay: 10 seconds
row Newest event: 12:04:40, 12:05:02, 12:05:10:ok
row Watermark: 12:04:30, 12:04:52, 12:05:00:ok
row The old minute: open, open, close it:ok
::

- Short delay: quick results, but more come too late. Long delay: the other way round.
- The slowest reader decides. If one Kafka part is silent, the watermark stops, and nothing closes! Mark silent ones as "idle" after a minute.

### Windows
::lanes Three kinds of windows
x: 0 min, 1 min, 2 min, 3 min, 4 min, 5 min, 6 min
lane Fixed :: 0-2 window 1; 2-4 window 2; 4-6 window 3
lane Sliding 1 :: 0-3 last 3 minutes:cool; 3-6 last 3 minutes:cool
lane Sliding 2 :: 1-4 last 3 minutes:cool
lane Session :: 0-2.5 Anna is active:ok; 4-6 back again:ok
::

Fixed windows never overlap. Sliding ones do ("last 5 minutes, new every minute"), so one event counts in several. A session ends after a pause. Keep only the **sum**, not all events, where you can. For the exact middle value (median) you must keep them all.

### And if it is still too late?
::steps Three places for a late click
A little late | The window is kept 5 more minutes, and a corrected number is sent
Much too late | It goes to a side exit and is saved
At night | A slow, exact job counts everything again and corrects the bill
::

## When the end is slow
::flow The jam goes backwards (backpressure)
Kafka:q@0,0 | Reader:s@1,0 | Counter:s@2,0 | Slow database:bad@3,0
Kafka > Reader
Reader > Counter
Counter => Slow database
::

The database is slow, so the counter waits, so the reader reads less. Nothing is lost, because the events wait in Kafka. The guilty one is the step that is busy all the time while those **before** it are waiting.

## More facts for each event
A click has only the advert number. You also want the name of the customer.

::stack Four ways to look it up
cols: Way | Good for
{hot} Ask the database for every click | 5 ms each: only 200 per second and helper
{tcp} Ask many at once and do not wait | Up to 100 open questions at a time
{good} Give every helper a **copy** of the list | Small lists, like rules against fraud
{good} Let the changes of the database flow in too | Large lists ([change data capture](change-data-capture.html)). Each helper has its part
::

Two streams can also meet: a view and a click with the same number, at most 10 minutes apart. And there is a tool for **patterns**: "three wrong passwords, then a right one from a new device, all in 5 minutes".

## Running it
- More readers than parts of the Kafka topic bring nothing.
- A job with terabytes of memory needs long to start again. Save only what has changed.
- Watch four numbers: how far behind in Kafka, how long the snapshots take, where the jam is, how far the watermark is behind the clock.

## Do you need it at all?
::stack Take the smallest that does it
cols: You want | Take
{good} Change each event a little and pass it on | A normal Kafka reader
{good} Counting inside one app, all in Kafka | Kafka Streams, a library without its own machines
{tcp} You have [Spark](spark.html) already, seconds are fine | Spark streaming, in tiny batches
{good} Large memory, event time, late data, exact | **Flink**
{plain} Once per hour is enough | A normal night job
::

## The official words
| They say | It means |
| **Dataflow: source, operator, sink** | Where it comes from, what is done, where it goes |
| **JobManager, TaskManager** | The head that plans, and the machines that work |
| **Parallelism, key group** | How many side by side, and the parcels of keys they share |
| **State backend (RocksDB)** | Where the numbers in between are kept |
| **Idempotent, transactional sink** | Writing twice does no harm, or nothing counts until the end |
| **Allowed lateness, side output** | How long late ones still count, and where the others go |
| **Async I/O** | Asking another service without standing still |
| **CEP (complex event processing)** | Finding patterns, like three wrong PINs and then a payment |

!! Kafka keeps the events, Flink counts them per advert and minute by the time of the click.
!! Every minute it saves a snapshot with the places in Kafka. After a crash it goes back there, so every click counts exactly once.
!! Results are written as "advert 42, minute 12:05 = 41", so writing twice does no harm.

?? Why must all clicks of one advert go to the same helper?
Only then it has the whole number in its own memory.
?? What is in a snapshot?
The numbers of all helpers and the place in Kafka up to which they were counted.
?? What does a watermark say?
That probably all events up to this time have arrived.
?? What is the difference between a checkpoint and a savepoint?
The first is made automatically against crashes. The second you make yourself, before a change.
?? What is backpressure?
A slow step makes all steps before it slower, back to Kafka.
