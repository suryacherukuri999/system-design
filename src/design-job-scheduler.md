title: Design a job scheduler
sum: "Do this at 9 o'clock", "every night at 2", "in 30 days": millions of alarm clocks that may not forget anything, also if machines die.
words: design job scheduler cron distributed task queue delayed job airflow recurring timer time wheel lease visibility timeout retry idempotent worker heartbeat dag
---
## What should it do?
::stack Agree on this first
cols: What it does | How well
{plain} Do a task at a certain time | At most 2 seconds late
{plain} Repeat it: "every night at 2" | Never forget one, also after a crash
{plain} Try again after a mistake, show the state | 100 million tasks per day
::

> ex: Where you meet this|The reminder "your parcel is here since yesterday", the invoice on the first of the month, the nightly backup, "send this email at 8:30".

## Rough numbers
::steps The full hour is the problem
Tasks per day | 100 million | about 1,200 per second
But at 9:00:00 | everybody chooses the full hour | 100,000 at once
One row | 500 bytes
Per day | 100 million × 500 bytes | 50 GB
::

::plot People like round times
x: time
y: tasks per second
xt: 0=8:58, 2=9:00, 4=9:02, 6=9:04
yt: 0, 50000, 100000
line [hot]: 0 800, 1.8 900, 2 100000, 2.2 12000, 2.6 2000, 4 1000, 6 900
::

## Two different jobs
Mixing these two is the most common mistake: **seeing that it is time**, and **doing the work**.

::flow The clock only throws things into the queue
Users:c@0,0 | Service:s@1,0 | Tasks:db@2,0
Clock:hl@2,1 | Queue:q@1,1 | Workers:s@0,1
Users > Service: new task
Service > Tasks
Tasks > Clock: due now
Clock > Queue
Queue > Workers
::

The clock must be quick and never busy. If it did the work itself, one long task would hold up all others.

## The tasks
::tables Definition and single runs are two things
[tasks] task, when, what
t1, every day 2 AM, backup
t2, once 09:00, email to Anna
::

::tables Each run is one row
[runs] run, task, due, state
r1, t1, Dec 24 02:00, done !ok
r2, t1, Dec 25 02:00, waiting
r3, t2, Dec 24 09:00, running !warm
::

For "every day" there is always only the **next** run in the table. When it is started, the one after it is written down. Otherwise "every minute, for ever" would be endless rows.

## How does the clock find what is due?
::note Every second
SELECT * FROM runs || show me the runs
WHERE state='waiting' AND due <= now() || whose time has come
ORDER BY due LIMIT 1000 || the oldest first
::

With an [index](indexes.html) on (state, due) this is quick: the due ones all lie side by side at the beginning.

::cells The index is sorted by time
row Due: 8:59:58:hot, 9:00:00:hot, 9:00:00:hot, 9:00:05, 9:15:00, Dec 26
brace 0-2: take these
brace 3-5: not yet, do not even look
::

### Several clocks, without taking a task twice
One clock would be a weak place. But if three clocks ask the same question, they all find the same rows.

::seq Take it, and mark it in the same step
Clock A | Database | Clock B
0>1: r3: waiting becomes queued
1+>0: 1 row changed, it is yours
2=>1: r3: waiting becomes queued
1=>2: 0 rows: already taken
0: puts r3 into the queue
::

(PostgreSQL has a nice help for it: `FOR UPDATE SKIP LOCKED` means "give me rows nobody else is holding".)

If that is still too slow: cut the tasks into 100 parts, and each clock looks after some of them.

### Exact to the second
Looking once per second into a large table is all right. Some systems look **ahead**: every minute load everything for the next 5 minutes into memory and let it run there, sorted by time. That takes the pressure off the database at 9:00:00, because the 100,000 tasks are already there.

## Doing the work: what if the worker dies?
::seq A loan with an end, and a sign of life
Queue | Worker 1 | Worker 2
0>1: r3, you have 60 seconds
1>0: still working (every 20 s)
1>0: still working
1!: dies
wait 0: 60 seconds without a sign
0>2: r3, you have 60 seconds
2+>0: done
::

The queue gives the task only **on loan**. Without a sign of life it goes to somebody else. So nothing is forgotten. But a task **may run twice**: worker 1 was perhaps not dead, only slow.

So every task must bear a repeat: "send email with the number r3" instead of "send an email". See [doing things twice](retries-breakers.html).

::flow The life of a run
waiting:s@0,0 | queued:cache@1,0 | running:hl@2,0 | done:ok@3,0
try later:cache@1,1 | given up:bad@2,1
waiting > queued
queued > running
running > done
running => try later: mistake
try later > queued
running => given up: 5 times
::

## Trying again
::lanes Longer and longer pauses
x: 0, 1 min, 2 min, 3 min, 4 min, 5 min, 6 min, 7 min, 8 min
lane Run r3 :: 0-0.4 1:hot; 1-1.4 2:hot; 3-3.4 3:hot; 7-7.4 4:ok
::

After 5 attempts it goes into a box for problem cases, and a person gets a message. Why longer pauses? If a foreign service is down, it does not help to knock 100 times a minute.

## Questions they like to ask
### "The computer was off at 2 o'clock. What about the backup?"
The run still lies there as "waiting", due 2:00. When the clock is back at 2:20, it finds it: too late, but not forgotten. For "every minute" tasks this makes no sense: there do only the newest one. So let the user choose: **make up for it, or skip it**.

### "At 2:30 in the night the clocks change"
In spring the clock jumps from 2:00 to 3:00, so there is no 2:30. In autumn it goes back from 3:00 to 2:00, so 2:30 comes twice. (That is how it is in Paris. In the USA the hour that comes twice is 1:00 to 2:00.) So store the time zone with the task (`Europe/Paris`) and calculate the next run from it. Store the result in UTC ([clocks](clocks-order.html)).

### "Task B may only start after A and C"
Then tasks form a net without circles (a DAG). When a task ends, look which ones wait for it, and whether all of their conditions are met. This is what Airflow does.

::flow Report only when both are finished
Get orders:s@0,0 | Clean:s@1,0 | Report:ok@2,0 | Email:s@3,0
Get customers:s@1,1
Get orders > Clean
Clean > Report
Get customers > Report
Report > Email
::

### "One customer has a million tasks"
Then the others wait behind them. Cure: a queue for each customer (or group), and take from them in turn.

## When something fails
| What happens? | What do we do? |
| A clock dies | The others go on, the rows are in the database |
| A worker dies | Loan runs out, another one takes the task |
| The queue is full at 9:00 | More workers. Important tasks have their own queue |
| The database is down | Replica takes over. Some seconds late, nothing lost |

## The official words
| They say | It means |
| **Cron expression** | Five fields that say when |
| **Leader election** | Only one looks for jobs that are due |
| **Lease (visibility timeout)** | A job is yours for a while. No sign, and another one gets it |
| **Timing wheel** | A round table with a slot for each second |
| **At least once, idempotent** | It may run twice, so twice must do no harm |
| **Heartbeat** | The worker says "still at it" |
| **Misfire policy** | What to do with a job whose time was missed |

!! Seeing that it is time and doing the work are two things. The clock only puts due tasks into a queue.
!! A worker gets a task on loan and sends signs of life. No sign means somebody else gets it.
!! So a task can run twice, and every task must be built to bear that.

?? Why does the clock not do the work itself?
A long task would hold up all others that are due.
?? How do several clocks avoid taking the same task?
Each one changes the state only if it is still "waiting". Only one can win.
?? What happens if a worker dies in the middle?
The loan runs out and the queue gives the task to another worker.
?? Why may a task run twice?
The first worker was perhaps only slow and not dead. From outside you cannot tell the difference.
?? How do you store "every night at 2"?
One row with the rule and only the next run. When that one starts, the next is written down.
