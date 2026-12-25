title: When a part fails: think first, then act
sum: In a large system something is always broken. This page shows how to think about it: name the trouble, protect what must never be wrong, and only then choose a tool.
words: handling failures distributed systems fault tolerance resilience patterns fail open fail closed graceful degradation fallback invariant bulkhead load shedding backpressure chaos testing game day split brain automation
---
> ex: The power goes out in a hospital|The operating room keeps its light, whatever it costs. The lifts stop at the next floor. The coffee machine stays off. Nobody has to discuss it in that moment, because it was decided long before. A good system has the same kind of list.

## Step 1. Give the trouble a name
"It does not work" is no help. Eight different things can be wrong, and each one needs a different answer.

::stack The same red lamp, eight different reasons
cols: What | How it looks | The first answer
{plain} The way | No answer, names not found | Wait with a limit, then ask again
{plain} A machine | It is gone, with its memory | Others take over
{plain} A program | Errors, or it hangs | Start it again, or go back one version
{plain} A neighbour | The database or the bank is away | Stop asking, use plan B
{plain} Too much | Everything gets slower and slower | Refuse a part of it early
{plain} The data | Old, missing or twice | Compare and repair
{hot} A new version | Broken everywhere at the same minute | Back to the old one, at once
{plain} The time | Clocks differ, a lock runs out | Numbers instead of clocks
::

The red row is the most common one. Most large breaks do not come from machines, but from **a change that somebody made**. So the first question in an emergency is always: what did we change last?

## Step 2. What must never be wrong?

::stack Decide this in quiet times, not at night
cols: Must be right, even now | May be worse for a while
{plain} Money is taken only once | "You may also like" is empty
{plain} The last seat is sold only once | The search shows results from yesterday
{plain} Nobody sees strangers' data | The mail comes ten minutes later
{plain} What was saved stays saved | The number of likes stands still
::

For the left side we rather give **an error than a wrong answer**. For the right side we rather give **something old than an error**.

::flow The rights service does not answer. What now?
Is it dangerous to say yes?:p@0,0 | Say no:bad@1,0
Say yes, and write it down:ok@0,1
Is it dangerous to say yes? => Say no: yes
Is it dangerous to say yes? +> Say yes, and write it down: no
::

"In doubt, no" is called **fail closed**: a safe stays locked when the power is gone. "In doubt, yes" is **fail open**: a fire door opens. May Ben see the patient's file? Fail closed. Has Ben asked too often this minute? Most teams fail open, because one question too many does little harm.

## Step 3. Put the guards around every call
Here is one call to a neighbour, with everything that protects us. Each box has its own lesson, the links are in the table below.

::flow From the outside to the inside
Room free for this neighbour?:p@0,0 | Breaker closed?:p@1,0 | Ask, wait 300 ms at most:s@2,0
Answer:ok@2,1
Plan B:w@0,1 | May I ask again?:p@1,1
Room free for this neighbour? > Breaker closed?
Breaker closed? > Ask, wait 300 ms at most
Ask, wait 300 ms at most +> Answer: good
Ask, wait 300 ms at most ~> May I ask again?: bad
May I ask again? > Plan B: no
Room free for this neighbour? > Plan B: no
::

If there is no free room, or the breaker is open, we do not even ask. We go straight to plan B.

"May I ask again?" has four conditions, and **all** of them must be true: it may be better in a moment, asking twice does no harm, there is still time left, and we have not asked too often already.

## The toolbox

| Tool | Against what | More about it |
|---|---|---|
| A limit for waiting | One slow neighbour holds all our threads | [Retries and breakers](retries-breakers.html) |
| Ask again, with pauses | Short troubles | [Retries and breakers](retries-breakers.html) |
| A key for each order | Doing it twice | [Idempotency](idempotency.html) |
| Circuit breaker | Asking somebody who is ill | [Retries and breakers](retries-breakers.html) |
| Own rooms (bulkheads) | One hole sinks the whole ship | [When a part breaks](component-failures.html) |
| Refuse early | Too many requests | [Rush hours](traffic-spikes.html) |
| Queue | The other one is away for a while | [Queues](queues.html) |
| Dead letters | One message that always fails | [Dead letter queues](dead-letter-queues.html) |
| Copies | A machine dies | [Replication](replication.html) |
| Votes | Two leaders at once | [Consensus](consensus.html) |
| Signs of life | Nobody notices the death | [Heartbeats](heartbeats.html) |

## Good and bad plans B

::stack A bad plan B is worse than an error
cols: What is broken | The plan B | Good or bad?
{good} Pictures and texts of the shop | Show the copy from an hour ago | Good. Nobody is harmed
{good} "You may also like" | Leave the box out | Good. Nobody misses it
{hot} The account at the bank | Show the old amount, say nothing | Bad. Say "from 10:15" next to it
{hot} The rights service | Let everybody in | Very bad
{hot} The payment service | Throw the order away quietly | Very bad. Put it into a queue
::

Three words to check it: is it **safe**, does the user **see** it, and was it ever **tried out**?

## What may a machine repair by itself?

::stack Only what cannot make it worse
cols: Repair | By itself? | Why
{good} Start a crashed server again | Yes | It keeps nothing important
{good} Take an ill server out of the line | Yes | The others do its work
{good} Back to the last version when errors jump | Yes | We know that one works
{hot} Make a copy of the database the new leader | Only if the old one is surely stopped | Otherwise two leaders write ([split brain](split-brain.html))
{hot} Delete data to get free disk space | No | Nobody can bring it back
::

## Break it yourself, before it breaks

::steps From small to serious
On your own computer | switch off the cache | does the page still open?
In the test system | make the bank 5 seconds slow | does the breaker open?
In the test system | send the same message twice | is it paid only once?
For real, small | stop one server, in the morning | does anybody notice?
For real, large | a whole data centre, planned | are we ready?
::

Three rules: say before what you expect, have a button to stop, and sit next to it.

## What people get wrong

| Mistake | What comes of it |
|---|---|
| No limit for waiting | One slow neighbour stops everything |
| Asking again after every error | A small trouble becomes a storm. And "wrong password" does not get better |
| A queue without an end | Work is done that nobody needs any more |
| "The server is up", so all is fine | It answers, but every answer is an error |
| Dead letters that nobody reads | Data is lost, only quietly |
| A plan B that was never tried | It is broken, too |

## The official words
| They say | It means |
| **Fault tolerance** | It goes on although a part is broken |
| **Resilience** | It comes back quickly after a blow |
| **Graceful degradation** | A simpler page instead of no page |
| **Load shedding** | Saying no to some, so that the others get an answer |
| **Backpressure** | Telling the sender to go slower |
| **Chaos engineering, game day** | Breaking parts on purpose, to practise |
| **Invariant** | A rule that must hold at every moment, like "never below zero" |

!! "First I say what must never be wrong, even in a failure, and what may degrade. Payments and permissions fail closed, recommendations just disappear."
!! "Every remote call gets a timeout, a small number of retries with jitter, a circuit breaker and a fallback."
!! "Most outages come from changes. So I roll out slowly, and a jump in errors rolls back by itself."

?? What do "fail closed" and "fail open" mean?
Closed: in doubt the answer is no, like a safe. Open: in doubt yes, like a fire door.
?? A payment got no answer after 300 ms. Was it paid?
Nobody knows. Silence is not a no. So ask again with the same key, and it is paid only once.
?? When may you ask again automatically?
If it may be better soon, if twice does no harm, if there is time left, and not too often.
?? Why should a machine not simply make a copy the new leader?
The old leader may still live and write. Then there are two truths.
?? What do you ask first when everything is suddenly red?
What was changed last? And then go back to the old version.
