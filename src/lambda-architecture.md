title: Lambda architecture: quick now, exact later
sum: Two paths for the same data: a stream for the last hours and a nightly job for everything before. How the answers are joined, and what it costs.
words: lambda architecture batch layer speed layer serving layer master dataset immutable recompute stream merge view hyperloglog kappa duplicate logic beam spark summingbird
---
A video page shows "1,204,330 views". The number should be **fresh** (it moves while you look) and **right** (the maker is paid by it). One path alone is not good at both:

::stack Two paths, two characters
cols: | Nightly job (batch) | Stream
{plain} How old is the number? | Up to a day | Seconds
{plain} Exact? | Yes, it sees everything, late events too | Nearly
{plain} After a mistake in the program | Calculate again from the start | The wrong numbers are already in
::

**Lambda architecture** says: take **both**. The night job is right, the stream fills the hours since then.

> ex: Your bank account|In the morning the bank sends the exact statement of yesterday. During the day the app adds what you have paid since. The next morning the statement comes again, and the small notes of the day can be thrown away.

## Three layers
::flow The same events take two paths
Events:q@0,1
Archive of all events:st@1,0 | Nightly job:s@2,0
Stream:s@1,2 | Today's numbers:cache@2,2
Exact numbers:db@3,0 | Answer:ok@3,1
Events > Archive of all events
Archive of all events > Nightly job
Nightly job > Exact numbers
Events > Stream
Stream > Today's numbers
Exact numbers > Answer
Today's numbers > Answer
::

- **Batch layer:** keeps every event for ever, unchanged, and calculates everything again each night.
- **Speed layer:** counts what came since the last night job.
- **Serving layer:** adds both when somebody asks.

::tables How many views has video 7?
[until midnight (exact)] video, views
7, 1200000 !ok
[since midnight (quick)] video, views
7, 4330 !warm
op add when somebody asks
[answer] video, views
7, 1204330 !cool
::

## The most important part: events are never changed
"Anna watched video 7 at 9:01" stays in the archive for ever. Nobody corrects it, nobody deletes it. The numbers are only **calculated from it**. So if you find a mistake in the program, you repair the program and calculate again. The archive is the truth, everything else can be thrown away.

## How the two hand over
The night job starts at midnight and needs two hours. During this time the stream must keep the numbers of **yesterday and today**.

::lanes Nothing is missing, nothing is counted twice
x: 22:00, 0:00, 2:00, 4:00
lane Exact numbers :: 0-2 complete until yesterday 0:00:cool; 2-3 until today 0:00:ok
lane Night job :: 1-2 calculates:warm
lane Stream, yesterday :: 0-2 still needed; 
lane Stream, today :: 1-3 counts on:ok
mark 2: hand over
::

At 2:00 the new exact numbers are complete. In **one** step the answer switches to them, and the stream's numbers of yesterday are deleted. With them all small mistakes of the stream disappear too.

## Can the two be added at all?
::stack Joining the exact part and the quick part
cols: Question | Can I add them?
{good} Number of views, sums | Yes
{good} Largest, smallest | Yes, take the larger one
{warm} Average | Only if both keep sum and count
{hot} How many **different** viewers? | No! Anna is in both. Keep [HyperLogLog](hyperloglog.html) sketches and join those
{hot} The ten most watched | No! Number 11 of both lists may be number 1 together. Keep longer lists
::

## The price
The rule "a view counts after 30 seconds, robots do not count" must be written **twice**: once for the night job, once for the stream. Two programs, often two languages, two teams.

::flow The same rule in two places
Rule: 30 seconds:p@1,0
Night program:s@0,1 | Stream program:s@2,1
1,200,000:ok@0,2 | 1,187,000:bad@2,2
Rule: 30 seconds > Night program
Rule: 30 seconds > Stream program: changed too late
Night program > 1,200,000
Stream program > 1,187,000
::

Somebody changes one and forgets the other. Then the number jumps each night, and you look for days for the reason. Also there are two systems to watch, to pay and to repair.

What helps:
- One program text for both. **Apache Beam**, **Spark** and **Flink** can run the same code over a finished heap and over a stream.
- Compare both numbers each morning, and give an alarm if they differ too much.

## And today?
When the idea came up (about 2011), streams lost events and counted some twice. The night job was needed to repair that. Today's [stream engines](streaming-engines.html) can count exactly once. So many ask: why not only the stream? That is the [Kappa architecture](kappa-architecture.html).

::stack Lambda or Kappa?
cols: | Lambda | Kappa
{plain} Paths | Two | One
{plain} The rules are written | Twice | Once
{plain} Repairing old numbers | The night job does it by itself | Play all events again
{good} Good when | The exact calculation is quite different from the quick one, or old data is huge | The same calculation works for both
::

Good reasons for Lambda: money is paid by the exact number, and the night job needs things that the stream does not have, for example the robots list that comes only in the evening.

## The official words
| They say | It means |
| **Master dataset (immutable)** | All raw events, never changed |
| **Recompute** | Working it out again from the raw events |
| **Two code bases** | The weak point: the same rule written twice |

!! Lambda has two paths: a nightly job for exact numbers, a stream for the hours since then, and the answer adds both.
!! All events are kept unchanged, so after a mistake I repair the program and calculate everything again.
!! The price is the same logic written twice. If one stream can do it, I prefer Kappa.

?? What are the three layers for?
Batch gives exact numbers over all events, speed gives the newest part, serving joins both into one answer.
?? What happens to the stream's numbers when the night job is ready?
They are thrown away, and small mistakes disappear with them.
?? Why can you not add the number of different viewers?
A person who came in both parts would be counted twice. Sketches such as HyperLogLog can be joined.
?? What is the biggest disadvantage?
The same rules live in two programs, and sooner or later they differ.
?? When is Lambda still a good choice?
When the exact calculation is different from the quick one, for example with a list that arrives only at night.
