title: Stream engines: counting something that never ends
sum: How Flink and its relatives work inside: operators, memory, checkpoints, windows, late events, and what happens when too much comes in.
words: stream processing engine apache flink kafka streams spark structured streaming beam source operator sink state keyed state rocksdb checkpoint barrier savepoint exactly once at least once event time processing time watermark tumbling sliding session window join backpressure parallelism
---
"Warn me if a card is used in two countries within an hour." For that a program must read all payments all the time, **remember** something for each card, and still be right after a crash. You could write it yourself with a [Kafka](kafka.html) reader. But then you would need, one after the other:

::stack What you would have to build yourself
cols: Problem | What a stream engine does
{plain} One machine is not enough | Splits the work by key
{plain} The memory is lost in a crash | Saves it regularly, and loads it again
{plain} Events come late or in the wrong order | Works with the time of the event
{plain} More comes in than it can do | Slows the source down
::

A **stream engine** (Apache Flink, Spark, Kafka Streams) has solved these four. You write only the calculation.

## Source, steps, target
::flow A program is a chain of steps
Payments:q@0,0 | Read:s@1,0 | Remove tests:s@2,0
Warnings:q@0,1 | Write:s@1,1 | Compare per card:hl@2,1
Payments > Read
Read > Remove tests
Remove tests > Compare per card: by card number
Compare per card > Write
Write > Warnings
::

- **Without memory:** "remove test payments" looks at each event alone. Easy to split.
- **With memory:** "compare per card" must know the last country of each card. This memory is called **state**.

### Splitting by key
All payments of one card must go to **the same** helper, otherwise nobody sees both.

::flow The card number decides
Card 11, France:c@0,0 | Card 11, Japan:c@0,1 | Card 22, Italy:c@0,2
Helper A: cards 11, 33:hl@1,0 | Helper B: cards 22, 44:s@1,2
Warning: card 11:ok@2,0
Card 11, France > Helper A: cards 11, 33
Card 11, Japan > Helper A: cards 11, 33
Card 22, Italy > Helper B: cards 22, 44
Helper A: cards 11, 33 +> Warning: card 11
::

The state lies directly in the helper (in memory or on its own disk), so it does not have to ask a database for each event. That is why these engines manage millions of events per second.

## What if a helper dies?
Its memory is gone. So all helpers regularly save a **photo** of their memory (*checkpoint*), together with the note "I have read up to place 5,000".

How can many helpers take a photo of the **same moment** without stopping? The engine sends a marker through the stream. Whoever sees it takes its photo and passes it on.

::cells The marker swims along with the events
row Stream: e1, e2, e3, photo 7:hot, e4, e5
brace 0-2: is in photo 7
brace 4-5: comes into photo 8
::

::seq A crash, and back to the last photo
Kafka | Engine | Storage
1>2: photo 7: numbers + "read up to 5,000"
0>1: 5,001 to 5,340
1!: crash
2>1: photo 7
1>0: again from 5,001, please
0+>1: 5,001 to 5,340 once more
::

The numbers in the memory are now as if each event had been counted **exactly once**. But look at the target: if warnings for 5,001 to 5,340 were already sent, they go out a second time.

::stack Three promises
cols: Promise | Meaning | How
{hot} At most once | Something can be missing | No photos
{warm} At least once | Something can come twice | Photos, simple target
{good} Exactly once, end to end | As if each counted once | Photos, **and** a target that takes a whole block at once or ignores doubles
::

A photo that you take on purpose, to stop the program, change it and go on, is called a *savepoint*.

## Which time counts?
Ben pays at 11:59 in a tunnel. The event arrives at 12:03.

::lanes Time of the event, or time of arrival
x: 11:58, 12:00, 12:02, 12:04
lane Payment :: 0.3-0.8 11:59, happened:ok
lane Arrives :: 2.3-2.9 12:03:hot
mark 1: midday
::

By the **event time** it belongs to the morning. That gives the same result every time, also after a replay. By the **arrival time** it belongs to the afternoon: simpler and quicker, but the result depends on the network.

### The watermark: when may I close?
Whoever counts by event time must decide: when have I seen everything until 12:00? The engine follows the events: "The newest one is from 12:04. I allow 3 minutes of delay. So everything up to 12:01 is complete." This is the **watermark**.

::cells Watermark = newest event minus 3 minutes
row Event time: 11:57, 11:59, 12:01, 12:00, 12:04:ok
row Watermark: 11:54, 11:56, 11:58, 11:58, 12:01:ok
note: at 12:01 the window until 12:00 is closed
::

What comes later still? Throw it away, correct the result afterwards, or put it into a side list for somebody to look at. You choose.

## Windows
::lanes Four ways to cut endless time
x: 0, 5 min, 10 min, 15 min, 20 min
lane Tumbling :: 0-1 0 to 5:ok; 1-2 5 to 10:cool; 2-3 10 to 15:ok; 3-4 15 to 20:cool
lane Sliding A :: 0-2 0 to 10:warm
lane Sliding B :: 1-3 5 to 15:warm
lane Session :: 0.2-1.5 Anna's visit:ok; 2.6-3.6 next visit:ok
lane Everything :: 0-4 one endless window, result every minute:cool
::

- **Tumbling:** one number per 5 minutes. Each event is in exactly one box.
- **Sliding:** "the last 10 minutes", new every 5. Each event is in two boxes, so twice the memory.
- **Session:** ends when nothing has come for, say, 10 minutes.

> note: Memory must be able to forget|"Remember the last country of each card" grows for ever. So give each entry an end: "forget after one hour without a payment".

## Joining two streams
**Stream with stream:** a click on an ad and the purchase 20 minutes later. The engine must keep all clicks for the longest time you allow, for example 30 minutes, and compare.

**Stream with facts:** each payment needs the customer's country. Asking the database each time is slow. Better: read the customer table as a stream too ([CDC](change-data-capture.html)), and keep a copy inside the helper.

## When too much comes in
The target database becomes slow. Then the step before it must wait, and the one before that too, until the first one reads less from Kafka. This is called **backpressure**.

::flow The traffic jam grows backwards, up to the source
Kafka keeps the rest:q@0,0 | Read:s@1,0 | Calculate:s@2,0 | Write, slow:bad@3,0
Kafka keeps the rest > Read
Read > Calculate
Calculate > Write, slow
Write, slow ~> Calculate: wait
Calculate ~> Read: wait
::

Nothing is lost, because Kafka keeps the events. But the results get older and older. So watch how far you are behind, and add helpers in time.

## Which one?
::stack Four known tools
cols: | Good at | Think of
{good} Apache Flink | Each event at once, large memory, exact time | Its own cluster to run
{plain} Kafka Streams | Only a library inside your program, no cluster | Only from Kafka to Kafka
{plain} Spark Structured Streaming | You already have Spark, a delay of about a second is fine | Works in small portions
{plain} Apache Beam | Write once, run on several engines | It is only the language, an engine is still needed
::

Often you need none of them. If each event can be handled alone, a normal program that reads from the queue is enough. If numbers from last night are fine, take a [batch job](batch-stream.html).

## The official words
| They say | It means |
| **Source, operator, sink** | Where it comes from, what is done, where it goes |
| **Event time, processing time** | When it happened, and when it was seen |
| **Tumbling, sliding, session window** | One after the other, overlapping, or until it is quiet |
| **State backend (RocksDB)** | Where the numbers in between are kept |
| **Checkpoint barrier** | A mark in the stream that makes a clean copy possible |
| **Parallelism** | How many work side by side |

!! A stream engine splits by key, keeps its memory beside the calculation, and saves photos of it for a crash.
!! I count by the time of the event, and a watermark says when a window may be closed.
!! Exactly once inside the engine is not enough. The target must also ignore doubles or take whole blocks.

?? What is state in a stream program?
What it must remember between events, for example the last country of each card.
?? How does the program go on after a crash?
It loads the last photo of its memory and reads the queue again from the place noted in it.
?? What does a watermark of 12:01 say?
"I believe that all events up to 12:01 have arrived." So windows that end before may be closed.
?? What is backpressure?
A slow step makes all steps before it wait, until less is read from the source. The queue keeps the rest.
?? Why must memory have an end time?
Because the stream never ends. Without forgetting, the memory grows until the disk is full.
