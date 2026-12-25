title: Reliability: doing the right thing, every time
sum: A system can be up and still be wrong. What reliability means, how it is counted, and the helpers that catch small faults before they become big ones.
words: reliability fault failure fault tolerance durability mtbf mttr mean time between failures recovery error rate cascading failure timeout retry idempotency circuit breaker bulkhead backup replication correctness reconciliation chaos
---
> ex: The cash machine|A cash machine is on every hour of the year. But once a month it gives 40 and writes down 60. It is always **there**, and you still cannot trust it. Being there is called availability. Doing the right thing is called **reliability**.

## Four words that people mix up
::stack Each word answers another question
cols: Word | The question | Broken when
{tcp} **Availability** | Can I use it now? | The page does not open
{ip} **Reliability** | Does it do the right thing, every time? | One order is charged twice
{app} **Durability** | Is saved data still there tomorrow? | A photo is gone after a crash
{eth} **Fault tolerance** | Does it go on when a part breaks? | One dead disk stops everything
::

They help each other, but one does not give you the other:

- Down for ten minutes, but no wrong order and nothing lost: bad availability, good durability.
- Always open, but one customer in a thousand pays twice: good availability, bad reliability.

## A fault is not yet a failure
A **fault** is when one part goes wrong. A **failure** is when the user notices. Between the two stand all the helpers of this lesson.

::flow The same fault, with and without help
One disk breaks:x@0,0 | A second copy takes over:ok@1,0 | Nobody notices:ok@2,0
One disk breaks#2:x@0,1 | There is no copy:bad@1,1 | The shop is closed:bad@2,1
One disk breaks +> A second copy takes over
A second copy takes over +> Nobody notices
One disk breaks#2 => There is no copy
There is no copy => The shop is closed
::

You cannot stop faults. You can stop them from growing.

## Where do faults come from?
::stack Three sources
cols: From | Examples | Hits | Helps
{tcp} Machines | Disk, power, a cable | Mostly one at a time | A second one, in another building
{hot} Software | A bug, memory that fills up | **All copies at once** | Small steps, tests, the way back
{hot} People | A wrong command, a wrong setting | Often everything | Checks, four eyes, undo
::

The second and third row are the dangerous ones. Ten servers do not help when all ten run the same bug.

## Counting it: how often, and how long?
Two numbers say most:

- **MTBF** (mean time between failures): how long does it run on average until it breaks? Hours of work divided by the number of breaks.
- **MTTR** (mean time to recovery): how long until it works again? All repair time divided by the number of breaks.

::lanes Six weeks of a shop: three breaks
x: 0, week 1, week 2, week 3, week 4, week 5, week 6
lane Shop :: 0-1.5 works:ok; 1.5-2 down:hot; 2-3.3 works:ok; 3.3-3.8 down:hot; 3.8-5 works:ok; 5-5.5 down:hot; 5.5-6 ok:ok
::

An example with round numbers: 1,000 hours, 4 breaks, 8 hours of repair together.

| Number | Sum | Result |
| MTBF | 992 hours of work / 4 | 248 hours |
| MTTR | 8 hours / 4 | 2 hours |
| Availability | 248 / (248 + 2) | 99.2% |

You can improve it on both sides: **break less often**, or **come back quicker**. The second is often easier. Look where the two hours go:

::lanes Two hours of repair: most of it is not the repair
x: 0, 30 min, 60 min, 90 min, 120 min
lane Repair :: 0-1.2 nobody knows yet:hot; 1.2-2.8 searching the cause:warm; 2.8-3.4 repair:cool; 3.4-4 check:ok
::

So good [alarms](monitoring.html) and a quick way back to the old version save more time than clever repairs.

## With many machines something is always broken
One server breaks perhaps once in three years. That sounds good. But:

::bars How often does one of them break?
1 server | every 3 years | 1 | good
100 servers | every 11 days | 98
1,000 servers | about one every day | 1000 | hot
::

So in a large system a broken machine is not an accident. It is Tuesday. The design must expect it.

## The quiet mistakes
A dead server shouts. A wrong number is silent. So count two things:

1. **Error rate:** failed requests divided by all requests. 20 of 100,000 is 0.02%.
2. **Correctness:** is the answer right? A request can end with "200 OK" and still take the money twice.

For the second you need a check from outside: every night, compare the orders with the money that came in. This is called **reconciliation** (you find it again in [the payment design](design-payment.html)).

## A copy is not a backup
::seq Why copies do not save you from a wrong command
Tired admin | Main database | Copy
0=>1: delete all orders of 2025
1=>2: delete all orders of 2025 || a copy copies everything, also mistakes
0!: both are empty
0+: yesterday's backup saves the day
::

- **Copies** ([replication](replication.html)) protect against broken machines.
- **Backups** protect against broken commands. Keep them somewhere else, and try to restore one regularly. A backup nobody has ever restored is only a hope.

## Five helpers when one service calls another
::stack Small tools against small faults
cols: Helper | What it does | Without it
{tcp} **Timeout** | Stop waiting after, say, 2 seconds | One slow partner blocks you for minutes
{tcp} **Retry with a pause** | Try again after 1, 2, 4 seconds | A short hiccup becomes an error
{ip} **Idempotency key** | The second try does nothing new | The retry charges the card twice
{app} **Circuit breaker** | After many errors, stop asking for a while | You keep hitting a partner who is down
{eth} **Bulkhead** | Each partner gets its own small pool | One slow partner takes all threads
::

More: [timeouts, retries and circuit breakers](retries-breakers.html), [idempotency](idempotency.html), [bulkhead](bulkhead.html).

## How a small fire becomes a big one
::steps A cascading failure, step by step
The database of the payment service gets slow | Answers take 30 seconds instead of 0.1
The shop waits for each payment | All its 200 threads are waiting
The shop cannot serve anybody | Not even people who only want to look
Users press "reload" | Three times more requests arrive
The whole site is down | Because one database was slow
::

The cure is in the table above: a timeout at step 2, a circuit breaker at step 3. Then only paying is down for a while, and people can still look around.

## Practise it
Turn off a server on purpose, on a quiet morning, with everybody watching. Does the second one take over? Does the alarm ring? What you never tried does not work. Large companies let a program do this at random ("chaos testing").

!! Availability asks "is it there?", reliability asks "does it do the right thing?". I design for both.
!! Faults are normal. I stop them from becoming failures with copies, timeouts, retries that are safe to repeat, and circuit breakers.
!! Replication does not replace backups, because a wrong delete is copied too.
?? What is the difference between a fault and a failure?
A fault is one part going wrong. A failure is when the user notices, because nothing caught the fault.
?? A system runs 480 hours, breaks 4 times, and each repair takes 5 hours. What are MTBF, MTTR and availability?
MTBF is 460 / 4 = 115 hours, MTTR is 5 hours, availability is 115 / 120 = about 95.8%.
?? Why can ten servers all fail at the same time?
Because they run the same software and settings. A bug or a wrong setting hits all of them.
?? Which helper makes a retry safe?
An idempotency key: the other side recognises the second try and does nothing new.
?? Why is a copy of the database not a backup?
It repeats every change at once, also a wrong delete. A backup keeps an older state.
