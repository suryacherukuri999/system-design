title: At eight o'clock sharp: planned work
sum: Millions of reminders, each at its own time, exactly once. How the due ones are found, who may take them, what summer time does to you, and what to do when you were asleep at eight.
words: scheduled jobs delayed jobs recurring jobs cron scheduler run_at index due jobs claim conditional update for update skip locked lease separate scheduling from execution queue workers time buckets cassandra shard etcd zookeeper redis sorted set zadd zrem sqs delay loader cron expression next run time zone daylight saving dst misfire policy missed runs jitter idempotency key version cancel reschedule
---
An app reminds people of their medicine. Anna wants it every day at 8:00, Ben on Mondays at 19:30, Cara once, tomorrow at 14:15. There are 20 million of them.

One computer can do this with a small program called *cron*: "at this time, do that". But:

::cells One clock is too few, two are too many
row One clock: Anna:ok, Ben:ok, dies here:hot, nobody:hot, nobody:hot
row Two clocks: Anna twice:hot, Ben twice:hot, Cara twice:hot
note: A tablet too few or too many. Both are bad.
::

So we want: very many jobs, each at its time, **nothing lost** when a machine dies, and **nothing twice**.

> ex: The hotel reception|All wake-up calls stand in **one book**, not in the head of the person at the desk. So anybody can take over the shift. And whoever makes a call puts a tick behind it, so that nobody calls twice.

## The book: a table
::tables Each reminder is one row
[jobs] id, run_at, state, what
71, 08:00:00, waiting, Anna: 1 tablet
72, 08:00:00, waiting, Dev: insulin
73, 14:15:00, waiting, Cara: drops
::

Every second somebody asks: what is due?

```
SELECT * FROM jobs
WHERE  state = 'waiting' AND run_at <= now()
ORDER  BY run_at
LIMIT  500;
```

With an [index](indexes.html) on `run_at` this is quick, even with many millions of rows: the due ones stand together at the beginning. And if the program dies, the book is still there.

## Two at the same time
You want at least two such programs, in case one dies. Now both see job 71.

::seq Only one gets it
Finder A | Database | Finder B
0>1: 71 for A, if it is waiting
2>1: 71 for B, if it is waiting
1+>0: 1 row changed, it is yours
1=>2: 0 rows changed
2: too late, next one
::

Looking and taking in **one** step, just like with [seats](double-booking.html). Even better, the database can hand out whole packages and let each one **skip** what somebody else is holding:

::cells FOR UPDATE SKIP LOCKED
row Jobs: 71, 72, 73, 74, 75, 76, 77, 78, 79
row A holds: 71:ok, 72:ok, 73:ok
row B skips: :gap, :gap, :gap, 74:cool, 75:cool, 76:cool
row C skips: :gap, :gap, :gap, :gap, :gap, :gap, 77:warm, 78:warm, 79:warm
note: Nobody waits for anybody.
::

### And if A dies with a job in its hand?
Then the job would be "taken" for ever. So it is only **lent**, for five minutes:

::lanes A loan with an end
x: 8:00, 8:01, 8:05, 8:06
lane Finder A :: 0-1 takes 71, dies:hot
lane Job 71 :: 0-2 lent until 8:05:warm; 2-3 free again:ok
lane Finder B :: 2-3 takes 71:ok
::

The loan must be longer than the work normally takes. If the work is long, the worker extends it on the way.

## Finding is one job, doing is another
Sending a message takes 50 ms. Making a report takes ten minutes. If the finder does it itself, all others wait in the meantime.

::flow Finding stays quick
Table:db@0,1 | Finder:hl@1,1 | Queue:q@2,1 | Worker 1:s@3,0 | Worker 2:s@3,1 | Worker 3:s@3,2
Table > Finder: due
Finder > Queue
Queue > Worker 1
Queue > Worker 2
Queue > Worker 3
::

Now each part can grow for itself. Much to do? More workers.

## Billions of jobs
One table no longer holds them. So sort them into **boxes, one for each minute**, and split each minute again:

::cells One box for each minute, in four parts
row 8.00: part 0:hot, part 1:hot, part 2:hot, part 3:hot
row 8.01: part 0, part 1, part 2, part 3
row 8.02: part 0, part 1, part 2, part 3
note: At 8.00 you read only the first line. All other boxes stay closed.
::

This fits [Cassandra](cassandra-dynamo.html): one box part = one partition. And each finder looks after certain parts:

::flow Who looks after which part?
etcd:db@1,0 | Finder A:hl@0,1 | Finder B:hl@2,1 | Parts 0 and 1:q@0,2 | Parts 2 and 3:q@2,2
etcd ~> Finder A: lends 0, 1
etcd ~> Finder B: lends 2, 3
Finder A > Parts 0 and 1
Finder B > Parts 2 and 3
::

If B dies, its loan runs out and A takes over parts 2 and 3. A then looks **once more** into the last one or two minutes, because B may have died in the middle of a box.

## Other tools
::stack Which one for what?
cols: Tool | How | Watch out
{good} Table with an index on the time | As above | Enough for many millions
{ip} Boxes per minute, in parts | Cassandra and loans | For billions
{warm} [Redis](redis.html), sorted by time | "Give me all up to now". Very exact | Memory is expensive, and it may forget after a crash
{plain} Queue with a delay | "Show this only in 10 minutes" | SQS: at most 15 minutes
::

Good together: everything stands safely in the database, and only the **next five minutes** lie in Redis.

::flow Far away in the database, near in the memory
Database:db@0,0 | Loader:s@1,0 | Redis:cache@2,0 | Queue:q@2,1 | Workers:s@1,1
Database > Loader: next 5 min
Loader > Redis
Redis > Queue: exactly on time
Queue > Workers
::

## Every day again
Anna's reminder has no end. You do not write a row for each day until she is 100. You store the **rule** and the **next time**:

::tables The rule, and when it is next
[rules] id, rule, zone, next
5, every day 8:00, Berlin, Thu 08:00 !hot
6, Mondays 19:30, Madrid, Mon 19:30
::

When it is due, two things happen **in one transaction**: write today's job into the table, and set `next` to tomorrow.

::cells Why in one transaction?
row First the job: job written:ok, dies:hot, comes twice:hot
row First the next time: next = Fri:ok, dies:hot, Thursday is missing:hot
row Together: both or nothing:ok
::

### Summer time
Anna wants it at 8:00 **on her kitchen clock**. In UTC, the world time, that is not always the same:

::stack What happens in autumn, when the clocks change?
cols: Stored as | In July | In December
{good} "8:00 in Berlin" | 6:00 UTC, her clock says 8:00 | 7:00 UTC, her clock says 8:00
{hot} "6:00 UTC" | Her clock says 8:00 | Her clock says **7:00**. Wrong
::

So store the **place**, not the difference. And two odd nights in the year need a rule:

::cells Two strange nights in Berlin
row End of March: 1.59, 3.00:hot, 3.01
row End of October: 2.30:hot, ..., 2.59, 2.00, ..., 2.30:hot
note: In March 2.30 does not exist, so do it at 3.00. In October it comes twice, so do it only the first time.
::

## Exactly once?
A worker sends the bill, and dies before it can write "done". The loan ends, and another worker sends it **again**. You know this already ([duplicates](duplicates.html)).

The cure is a key made of the job and the date:

::seq The bank recognises it
Worker 1 | Bank | Worker 2
0>1: 20 euros, key gym-5-2027-01
1+: taken
0!: dies
2>1: 20 euros, key gym-5-2027-01
1+>2: done already
::

The finder makes doubles rare. The key makes the rare ones **harmless**.

## We slept through it
The system was off from 7:55 to 8:10. Now there are 15 minutes of old jobs. What to do? It depends:

::stack Each kind of job needs its own rule
cols: Job | Then
{good} Monthly bill | Do it, even late
{ip} "Report every 5 minutes" | Missed three times? Do it **once**
{hot} "Your bus leaves at 8:05" | Throw it away. Nobody wants it now
{warm} "Take your tablet at 8:00" | Do it, but say how late it is
::

## Everybody loves full hours
::bars Reminders per minute
7.59 | 9,000 | 9000 |
8.00 | 1,400,000 | 1400000 | hot
8.01 | 11,000 | 11000 |
::

- Is the exact minute **not** important (cleaning up, a weekly summary)? Then add a random 0 to 10 minutes.
- Is it important? Then you need enough workers for the **worst** minute, not for the average.

## Anna changes her mind
It is 7:59:58. The job is in the queue already. Anna moves it to 9:00.

::seq The version decides
Anna | Table | Queue | Worker
1~>2: job 71, version 3
0>1: now at 9.00, version 4
2>3: job 71, version 3
3>1: which version is right?
1=>3: 4
3: 3 is old, do nothing
::

The same when she deletes it: the worker looks, finds nothing, and does nothing.

## The official words
| They say | It means |
| **Cron expression** | Five fields for minute, hour, day, month, weekday |
| **Conditional update (claim)** | Take the job only if nobody else has it |
| **Time bucket** | All jobs of one minute lie together |
| **Delayed queue (sorted set)** | Sorted by time, the next one is on top |
| **Leader election, lease** | One is on duty, and only for a while |
| **Misfire policy** | What to do with a job whose time was missed |
| **DST (daylight saving time)** | An hour that is missing or comes twice. Plan in UTC and keep the zone |
| **Jitter** | Not everything at 00:00:00 |

## In the interview
::steps Say it in this order
Ask | How many jobs, how many in the worst minute, how exact, once or repeated?
The book | Stored in a database, found by time
Taking | One step, lent for some minutes
Two parts | Finders and workers, with a queue in between
Large | Boxes per minute, parts, a loan for each part
Repeated | The rule, the next time, the time zone
The hard cases | Twice, too late, full hour, changed
::

!! Schedulers only find due jobs and put them on a queue. Separate workers execute them, so a slow job never delays the clock.
!! Jobs are claimed with FOR UPDATE SKIP LOCKED and a lease, so each job has one owner and a crashed owner loses it after a few minutes.
!! I store the schedule with the user's time zone, not as a UTC offset, because daylight saving time changes the offset.

?? Why does the finder not send the reminder itself?
A slow job would hold it up, and all other due jobs would be late.
?? What does SKIP LOCKED do?
Each finder takes a package of due jobs and jumps over those that somebody else is holding. Nobody waits.
?? A finder dies after taking a job. Why is the job not lost?
It was only lent. After the end of the loan somebody else may take it.
?? Why do you store "8:00 in Berlin" and not "6:00 UTC"?
In winter 6:00 UTC is 7:00 in Berlin. The reminder would come an hour too early.
?? The job was changed while it was already in the queue. How does the worker notice?
The message carries a version number. The table has a higher one, so the message is old.
