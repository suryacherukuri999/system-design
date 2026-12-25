title: Only one at a time: locks across machines
sum: Ten workers, one job. How to let exactly one do it, why a lock must run out, and why even that is not enough.
words: distributed lock redis setnx redlock lease ttl fencing token watchdog zookeeper etcd mutex optimistic locking pessimistic compare and swap unique constraint select for update
---
Inside one program a lock is easy ([threads](computer-basics.html)). But your ten workers run on ten different machines. They have no common memory.

::seq Without a lock: Anna gets two invoices
Worker 1 | Database | Worker 2
0>1: which invoices are open?
1>0: number 7
2>1: which invoices are open?
1>2: number 7
0: sends invoice 7
2!: sends invoice 7 too
::

## The simple lock in Redis
> ex: The key at the petrol station|There is one key for the toilet. If it hangs there, take it. If not, wait. When you are finished, hang it back.

::note One command that does it all
SET lock:invoice7 "worker-1-x8k" || the key, and a random word that only I know
NX || only if it does Not eXist yet
PX 30000 || and it disappears by itself after 30 seconds
::

::seq Only one gets it
Worker 1 | Redis | Worker 2
0>1: SET lock ... NX
1+>0: OK, it is yours
2>1: SET lock ... NX
1=>2: no, taken
0: sends invoice 7
0>1: delete my lock
::

### Why must it run out?
Because worker 1 could die with the key in its pocket. Without an end, nobody would ever get in again. A lock with an end is called a **lease**.

### Why the random word?
So that you delete only **your own** lock:

::seq Without the random word you delete somebody else's lock
Worker 1 | Redis | Worker 2
0>1: lock, 30 s
0: very slow today, 35 s
1: run out, lock is gone
2>1: lock, 30 s
1+>2: OK
0=>1: delete the lock || it was already the one of worker 2
::

So before deleting, compare: is this still my word? (Compare and delete must be one step, a small script in Redis.)

## The trap: the worker that fell asleep
Programs sometimes stop for a moment: the memory is being cleaned up, or the machine is overloaded. The worker does not notice that time has passed.

::lanes Worker 1 believes it still has the lock
x: 0, 10 s, 20 s, 30 s, 40 s, 50 s, 60 s
lane Lock :: 0-3 belongs to worker 1:cool; 3-6 belongs to worker 2:ok
lane Worker 1 :: 0-1 works:cool; 1-4 frozen:dim; 4-5 goes on:hot
lane Worker 2 :: 3-5.5 works:ok
mark 3: lock ran out
::

At second 40 **both** write. A lock with a time limit alone can never prevent this completely.

### The cure: numbered tickets
Each time the lock is given out, it comes with a number that only goes up (a **fencing token**). The storage remembers the highest number and refuses smaller ones.

::seq The storage refuses the late one
Worker 1 (ticket 33) | Storage | Worker 2 (ticket 34)
0: frozen
2>1: write, ticket 34
1+>2: OK, highest is 34
0=>1: write, ticket 33
1=>0: too old, refused
::

## If the work takes longer
::steps A lock that is kept alive
Take it for 30 seconds | not for an hour
Every 10 seconds | "still working": back to 30 seconds
Finished | give it back
Died | nobody renews it, and it is free after at most 30 seconds
::

## Where do you keep the lock?
::stack Three places
cols: | Redis | Your SQL database | etcd, ZooKeeper
{plain} Speed | Very quick (under 1 ms) | Quick | A few ms
{plain} If the machine dies | The lock can get lost during the change to the copy | As safe as your data | Safe, agreed by a [majority](consensus.html)
{plain} Extra effort | None, if you have Redis | None at all | One more system
{good} Good for | "Please not twice", where a rare double does no harm | Most cases | When it must really be exact
::

### In your database
One row per lock. `INSERT INTO locks (name, owner, until) VALUES ('invoice7', 'worker-1', now() + 30 s)`, and `name` must be unique. The second insert fails: taken. It needs nothing new, but somebody must clean up rows that have run out, and with thousands of locks per second the table becomes the bottleneck.

### On five Redis machines: Redlock
One Redis can die, and the lock with it. So ask **five** independent ones, and count:

::cells You have the lock if more than half say yes, quickly enough
row Machine: Redis 1, Redis 2, Redis 3, Redis 4, Redis 5
row Answer: yes:ok, yes:ok, yes:ok, dead:dim, taken:hot
brace 0-2: 3 of 5: worker 1 has the lock
::

If fewer than three say yes, or the asking took too long, it gives all of them back and tries again later. People argue about this recipe: it trusts that the clocks of the five run equally fast, and it gives no ticket number. So: fine for "please not twice", not for money.

### A queue in ZooKeeper
Everybody who wants the lock puts down a small entry with a **running number**. The smallest number has the lock. All others watch only the one directly before them.

::flow Like the numbers at the bakery
Entry 41: worker A:ok@0,0 | Entry 42: worker B:w@1,0 | Entry 43: worker C:w@2,0
Entry 42: worker B > Entry 41: worker A: watches
Entry 43: worker C > Entry 42: worker B: watches
::

If worker A finishes **or dies**, its entry disappears by itself, and B gets a message: your turn. That is fair, nobody is forgotten, and the running number can be used as the ticket. The price: a few milliseconds more, and a system you must look after. How to build a whole service like this: [Design a locking service](design-locking-service.html).

## Do you need a lock at all?
Very often there is something simpler, and safer:

### 1. Let the database say no
::note A rule that cannot be broken
CREATE UNIQUE INDEX ON emails (invoice_id); || only one row per invoice is possible
INSERT INTO emails VALUES (7); || the first worker: fine
INSERT INTO emails VALUES (7); || the second worker: refused, so it stops
::

### 2. Change only if nothing has changed
::seq Optimistic: with a version number
Worker 1 | Database | Worker 2
0>1: read stock
1>0: 5 pieces, version 8
2>1: read stock
1>2: 5 pieces, version 8
0>1: set 4 where version = 8
1+>0: 1 row changed, now version 9
2=>1: set 4 where version = 8
1=>2: 0 rows changed: read again
::

### 3. Let everything about one thing go to one worker
In [Kafka](kafka.html) all messages with the same key land in the same partition, and one partition has only one reader. So two workers never touch the same order.

::stack Which one?
cols: Situation | Take
{good} "Create it only once" | Unique index
{tcp} "Change a number that others change too" | One UPDATE, or version number
{eth} "Always the same worker for one order" | Queue with a key
{ip} "One nightly job, ten machines" | Lock with an end, or a leader
{hot} "Two people must never get the same seat" | Database [transaction](transactions.html), not only a lock
::

## The official words
| They say | It means |
| **Mutual exclusion (mutex)** | Only one at a time |
| **SET NX PX (older: SETNX)** | In Redis: set only if free, with an end time |
| **TTL (lease)** | The lock opens by itself after a while |
| **Watchdog** | A helper that renews the time while the work goes on |
| **Pessimistic, optimistic locking** | Lock first, or check at the end whether somebody was quicker |

!! A lock between machines needs an end, because its owner can die.
!! An owner can be frozen and come back too late. So the storage checks a ticket number that only goes up.
!! First I look for something simpler: a unique index, a conditional update, or a queue with a key.

?? Why does a lock in Redis need a time limit?
If the owner dies, nobody would ever release it.
?? Why do you store a random word as the value?
So that a worker can delete only its own lock and not the one of its successor.
?? What is a fencing token?
A number that grows with each lock. The storage refuses writes with a smaller number than it has already seen.
?? A worker needs 5 minutes. Do you lock for 5 minutes?
Better short, for example 30 seconds, and renew it while the worker is alive.
?? How do you make sure without a lock that an invoice is sent only once?
A unique index on the invoice number: the second insert fails.
