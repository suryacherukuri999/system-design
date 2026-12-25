title: One place, two people: no double booking
sum: Both look, both see "free", both book. Four ways to let only one win, what to do while somebody pays, and how to survive the rush on 40,000 tickets.
words: double booking race condition check-then-act time of check unique constraint exclusion constraint date range overlap pessimistic lock select for update deadlock optimistic concurrency conditional update version number compare and set temporary hold reservation expiry distributed lock redis fencing token virtual waiting room contention queue per event all or nothing overbooking
---
The dentist has one free time: Tuesday, 9:00. Anna and Ben look at the same moment.

::seq Both did everything right, and still it is wrong
Anna | Server 1 | Database | Server 2 | Ben
0>1: 9:00, please
4>3: 9:00, please
1>2: is it free?
3>2: is it free?
2>1: yes
2>3: yes
1=>2: Anna, 9:00
3=>2: Ben, 9:00
::

Between **looking** and **writing** lies a small gap. In this gap the world can change. A second look does not help: after that look there is again a gap.

> tip: The only cure|Looking and writing must be **one step**. And the one who makes sure of that is the database, because both servers must go through it.

## Way 1: a rule in the table
Tell the database once: this may exist only once.

```
CREATE TABLE bookings (
  dentist   INT,
  starts_at TIMESTAMP,
  person    TEXT,
  UNIQUE (dentist, starts_at)
);
```

::seq The second one is refused
Server 1 | Database | Server 2
0>1: Anna, 9:00
2>1: Ben, 9:00
1+>0: saved
1=>2: exists already
2: show Ben other times
::

Simple, short, always right. If things come in **fixed pieces** (seat, appointment, table), take this.

### And with nights?
A flat by the lake. Anna books from the 3rd to the 6th, Ben from the 5th to the 8th. The start is different, the end is different, so the rule sees no problem. But both want the night of the 5th.

::cells Write one row for each night
row Night: 3, 4, 5, 6, 7
row Anna: x:ok, x:ok, x:hot, :gap, :gap
row Ben: :gap, :gap, x:hot, x:cool, x:cool
note: The day of leaving is not a night. Only the 5th collides, and that is enough.
::

One row per night and flat, with `UNIQUE (flat, night)`. Or let PostgreSQL compare the time spans itself:

```
EXCLUDE USING gist (flat WITH =, nights WITH &&)
```

In words: refuse a row if the flat is the same **and** the nights overlap.

## Way 2: lock the door while I look
::seq Ben has to wait until Anna is finished
Server 1 | Database | Server 2
0>1: look at 9:00 and lock it
2>1: look at 9:00 and lock it
wait 2: waits
0>1: Anna. Finished
1+>0: saved, lock is open
1>2: 9:00 belongs to Anna
2: show Ben other times
::

In SQL: `SELECT ... FOR UPDATE`. Right and easy to understand, but:
- **All others wait.** So be quick. Never hold a lock while you are asking a payment company.
- **Two can block each other.** Anna has 9:00 and wants 9:30 as well. Ben has 9:30 and wants 9:00.

::flow Each waits for the other
Anna:c@0,0 | 9.00:db@1,0 | Ben:c@2,0 | 9.30:db@1,1
Anna +> 9.00: has
Ben => 9.00: wants
Ben +> 9.30: has
Anna => 9.30: wants
::

The cure: everybody locks in the **same order**, for example the earlier time first. If it happens anyway, the database cancels one of them, and that one tries again.

## Way 3: write only if it is still free
No lock at all. Put the question **into** the order to write:

```
UPDATE slots
SET    state = 'booked', person = 'Anna'
WHERE  id = 88 AND state = 'free';
```

::cells How many rows were changed?
row Anna: 1 row:ok, she has it:ok
row Ben: 0 rows:hot, too late:hot
note: The database does looking and writing in one step.
::

Or with a version number: "change it, if it is still version 5". Good if people rarely want the same thing. If a thousand want the same thing, 999 are disappointed again and again.

::stack Which one?
cols: Way | How it works | Good for | Watch out
{good} Rule in the table | The second row is refused | Seats, appointments, nights | Needs fixed pieces
{warm} Lock | The second one waits | Several steps in a short time | Waiting, blocking each other
{ip} Write if free | The second one changes 0 rows | Few want the same | Many failures in a rush
::

## Paying takes time
Between "I want this one" and "paid" lie minutes. Hold a lock for so long? No. Let Ben pay, and then say "gone"? Even worse.

So a third state: **held**, with an end time.

::flow Three states
free:ok@0,0 | held:q@1,0 | booked:s@2,0
free > held: I want it
held > booked: paid
held ~> free: 10 min are over
::

```
UPDATE slots
SET    state = 'held', person = 'Anna', held_until = now() + interval '10 min'
WHERE  id = 88
AND   (state = 'free' OR (state = 'held' AND held_until < now()));
```

The clever part is in the last line: a hold that has run out **counts as free**. So nobody has to clean up in time. A cleaning job may come later, only to make the display nice.

::lanes The bad case: the money comes too late
x: 0 min, 9 min, 10 min, 11 min, 12 min
lane Anna :: 0-2 held:warm; 2-3 pays too late:hot
lane Ben :: 3-4 has it now:ok
::

So look again when the money arrives: is the hold **still valid**? If not, and somebody else has it, pay the money back.

## Way 4: a lock outside, in Redis
Useful if the thing is not in one database. But it has a hole:

::seq The lock runs out while server 1 is asleep
Server 1 | Redis lock | Server 2
0>1: lock 88, for 5 seconds
1+>0: you have it
0!: stands still for 8 seconds
1: time is over
2>1: lock 88
1+>2: you have it
0!: wakes up and writes too
::

Both believe that they are alone. Help comes from a [rising number](distributed-locks.html) that the storage checks. In short: a Redis lock keeps the crowd away, but **the last word has the database**.

## The rush: 40,000 seats, 600,000 people
Now everybody wants the same few rows, and even right locks do not save the database.

::flow Four steps, each lets fewer through
600,000 people:c@0,0 | Waiting room:hl@1,0 | Seat plan:cache@2,0 | Queue for each block:q@2,1 | One worker:s@1,1 | Seats:db@0,1
600,000 people > Waiting room
Waiting room > Seat plan: 2,000 at a time
Seat plan > Queue for each block: this one!
Queue for each block > One worker
One worker > Seats: one by one
::

- **[Waiting room](traffic-spikes.html):** lets in only as many as the rest can bear.
- **Seat plan from the cache:** it may be two seconds old. The final check comes later anyway.
- **One queue for each block, one worker for each queue:** whoever works alone need not fight. The answer comes a little later, for example over a [live connection](realtime-updates.html).

## Four seats together
A family wants four seats, or none.

::cells Only four of four counts
row Seats: 11:ok, 12:ok, 13:hot, 14:ok
row Changed: 1, 1, 0:hot, 1
note: Three rows changed, not four. So undo everything, in the same transaction.
::

Flight **and** hotel from two companies? Then there is no common transaction. Hold both, and let go of the first if the second says no: a [saga](transactions-across-services.html).

## Sometimes it is wanted
Airlines sell 184 tickets for 180 seats, because a few people never come. Hotels do it too. So ask in the interview: **strictly never**, or a controlled few more? For concerts and doctors it is "never".

## The official words
| They say | It means |
| **Pessimistic locking (FOR UPDATE), deadlock** | Lock first. And two who wait for each other for ever |
| **Optimistic concurrency control** | Save only if the version is still the same |
| **Reservation (hold) with a TTL** | Kept for ten minutes, then free again |
| **Exclusion constraint** | The database itself refuses overlapping dates |
| **Fencing token** | A growing number, so that a late buyer is refused |
| **Virtual waiting room** | A queue in front of the shop |
| **Overbooking** | Selling a little more than there is, on purpose |

## In the interview
::steps Say it in this order
What? | Fixed pieces or time spans? Is a little too much allowed?
The gap | Looking and then writing is not safe
The rule | UNIQUE, or write only if free. The database has the last word
Paying | Hold with an end time, and check again at the end
The rush | Waiting room, plan from the cache, queue per block
Several | All or nothing
::

!! Check-then-act is a race condition. I make the check and the write one atomic step, with a unique constraint or a conditional update.
!! While the user pays, the seat is held with an expiry time. An expired hold counts as free, so no cleanup job is needed for correctness.
!! A Redis lock can reduce contention, but the database constraint stays the final guard.

?? Why does a second check in the program not help?
After every check there is again a small gap before writing. In it somebody else can be faster.
?? How do you stop overlapping nights?
One row for each night with a UNIQUE rule on flat and night, or an exclusion rule on the time span.
?? You run "UPDATE ... WHERE state = 'free'" and 0 rows are changed. What does it mean?
Somebody else was faster. Show other possibilities.
?? Why must you not hold a database lock while the person is paying?
It can take minutes, and all others who want this row would have to wait.
?? The money arrives after the hold has run out. What do you do?
Check if it is still free. If somebody else has it, pay the money back.
