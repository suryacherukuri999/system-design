title: Transactions: all or nothing
sum: Money leaves one account and must arrive at the other, even if the power fails in between. How a database keeps that promise.
words: transaction acid atomicity consistency isolation durability commit rollback wal write ahead log crash recovery redo undo fsync checkpoint savepoint group commit autocommit outbox idempotency
---
Anna sends Ben 100 dollars. In the database these are **two** changes:

```sql
UPDATE accounts SET balance = balance - 100 WHERE name = 'Anna';
UPDATE accounts SET balance = balance + 100 WHERE name = 'Ben';
```

What if the computer crashes right between the two?

::tables The crash in the middle: 100 dollars have vanished
[before: 700 in total] name, balance
Anna, 500
Ben, 200
op minus 100 is saved, then the power fails
[after: 600 in total] name, balance
Anna, 400 !hot
Ben, 200 !hot
::

## BEGIN and COMMIT
A **transaction** ties several commands into one package. Either all of them happen, or none.

```sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE name = 'Anna';
UPDATE accounts SET balance = balance + 100 WHERE name = 'Ben';
COMMIT;     -- only now it counts
```

::flow A transaction has only two possible ends
BEGIN:c@0,0 | Your changes:s@1,0 | COMMIT:ok@2,0 | All saved for good:ok@3,0
ROLLBACK:bad@2,1 | As if nothing had happened:x@3,1
BEGIN > Your changes
Your changes +> COMMIT: all fine
Your changes => ROLLBACK: error
COMMIT > All saved for good
ROLLBACK > As if nothing had happened
::

- **ROLLBACK** forgets everything since BEGIN. It also happens by itself after a crash or a lost connection.
- Until COMMIT, other users do not see your changes.
- Without BEGIN, each command is its own small transaction. This is called **autocommit**.

## ACID: the four promises
::stack ACID
cols: Letter | Promise | In our example
{app} **A**: atomicity | All or nothing | Never only the "minus 100"
{tcp} **C**: consistency | The rules stay true | A balance below 0 is refused, and the whole package with it
{ip} **I**: isolation | Others do not get in the way | Nobody sees the moment when the 100 are nowhere
{eth} **D**: durability | Saved is saved | After "done", not even a power cut loses it
::

> warn: Two meanings of "consistency"|In ACID it means: the rules of your tables hold. In the [CAP theorem](cap.html) it means: all copies show the same newest value. Interviewers like to ask this.

The I is a big topic of its own: [isolation](isolation.html). Here we look at A and D.

## The trick: a log
Changing the table files directly would be slow, because the pages lie all over the disk. And it would be dangerous, because a crash could leave half a change. So the database first writes down **what it is going to do**, at the end of one file: the **write-ahead log (WAL)**.

> ex: The waiter's notepad|The waiter first writes your order on the pad, and only later types it into the till. If the till breaks, everything is still on the pad.

::seq First the log, then the table
App | Database, in memory | Log file | Table files
0>1: BEGIN, two UPDATEs
1: change the pages in memory
0>1: COMMIT
1=>2: "Anna 400, Ben 300, COMMIT" || forced onto the disk (fsync)
2>1: it is on the disk
1+>0: done, it is safe
1~>3: later: the changed pages || checkpoint
::

The iron rule: **a change must be in the log before it may reach the table.**

::lanes Why the log is quicker: five changes to save
x: 0, 1 write, 2 writes, 3 writes, 4 writes, 5 writes
lane Into the tables :: 0-1 page 7:hot; 1-2 page 812:hot; 2-3 page 31:hot; 3-4 page 5500:hot; 4-5 page 94:hot
lane Into the log :: 0-1 all five, at the end:ok
::

## After a crash
When the database starts again, it reads the log. Every transaction with a COMMIT counts. Every one without does not.

::stack The log at the moment of the crash
cols: Line | What was written | After the restart
{tcp} 1 | T1: Anna from 500 to 400 | Do it again (redo)
{eth} 2 | T2: Cara from 80 to 30 | Take it back (undo)
{tcp} 3 | T1: Ben from 200 to 300 | Do it again (redo)
{good} 4 | T1: COMMIT | So T1 counts
{eth} 5 | T2: Dev from 10 to 60 | Take it back (undo)
{hot} 6 | crash | T2 has no COMMIT
::

So COMMIT is nothing more than **one small line in the log**. The moment it is on the disk, the transaction has happened.

A **checkpoint** is the moment when all changed pages have been written into the table files. Everything before it is safe, so after a crash the database only reads the log from the last checkpoint on. That keeps the restart short.

::cells Only the part after the checkpoint must be repeated
row Log: T4:dim, T5:dim, T6:dim, check:cool, T7:ok, T8:ok, T9:ok, crash:hot
brace 0-2: already in the tables
brace 3: checkpoint
brace 4-6: repeat these
::

> note: PostgreSQL does it a little differently|It never needs to undo. A change makes a new version of the row and leaves the old one. Versions of a transaction without COMMIT are simply never shown.

### Group commit: one trip for many
Forcing data onto the disk takes time: about 0.1 to 1 ms on an SSD. If many transactions finish at the same moment, the database writes all their COMMITs together.

::lanes One forced write for four transactions
x: 0, 1, 2, 3, 4
lane One by one :: 0-1 T1:hot; 1-2 T2:hot; 2-3 T3:hot; 3-4 T4:hot
lane Group commit :: 0-1 T1 to T4:ok
::

## Only half of the way back: SAVEPOINT
```sql
BEGIN;
INSERT INTO orders ...;
SAVEPOINT before_voucher;
UPDATE vouchers ...;            -- this fails
ROLLBACK TO before_voucher;     -- only the voucher step is undone
COMMIT;                         -- the order is saved
```

## What a transaction cannot take back
Emails, card payments and calls to other services are outside the database. They do not know about ROLLBACK.

::seq The email cannot be rolled back
App | Database | Mail service
0>1: BEGIN, save the order
0=>2: "Thank you for your order!"
2>0: sent
0>1: COMMIT
1=>0: error, everything undone
---! No order, but Anna got an email
::

Better: write the wish "send this email" into a table, **in the same transaction**. A small worker reads that table after the COMMIT and sends the mail. This is the **outbox** pattern.

::flow Outbox: the order and the wish are saved together
Order service:c@0,0
orders:db@1,0 | outbox:db@1,1 | Worker:hl@2,1 | Mail service:x@3,1
zone One transaction@1,0,1,1
Order service > orders
Order service > outbox
outbox > Worker: reads
Worker > Mail service: sends
::

## Did it work or not?
The network breaks exactly after you sent COMMIT. Was it saved? You cannot know.

::seq A request key makes "try again" safe
App | Database
0>1: pay 100, key 7f3a, COMMIT
1: saved
1x>0: done
---! The app does not know what happened
0=>1: pay 100, key 7f3a, COMMIT || the same key again
1+>0: 7f3a exists already, nothing to do
::

The key has a `UNIQUE` rule, so the second try cannot pay twice. This is called an **idempotency key**. See also [retries](retries-breakers.html).

## Keep them short
As long as a transaction is open, it holds locks, and others wait. Never wait for a person or a slow service in the middle of one.

::lanes The row is locked only in the red time
x: 0, 1 s, 2 s, 3 s
lane One long transaction :: 0-3 locked while the card is charged:hot
lane Two short ones :: 0-0.6 reserve:hot; 0.6-2.4 charge the card, nothing locked:ok; 2.4-3 confirm:hot
::

## What it costs, and when you need it
Safety is not free: every COMMIT waits for the disk, locks make others wait, and old versions need space. So use it where a mistake hurts:

::stack Where do I need the full promise?
cols: Needs it | Does not need it
{plain} Payments, transfers | Counting views
{plain} Stock of a product, seats | "Anna was here 5 minutes ago"
{plain} An order with its lines | Log lines, measurements
::

This all works inside **one** database. If a change touches two databases or two services, you need [two-phase commit](two-phase-commit.html) or a [saga](saga.html).

!! ACID: all or nothing, rules stay true, no disturbance, and saved is saved. The write-ahead log gives atomicity and durability.
!! The COMMIT is one line in the log. After a crash the database repeats what has a COMMIT and forgets what has none.
!! I keep transactions short, and I never call another service inside one. For that I use an outbox.

?? The power fails after both UPDATEs but before COMMIT. What do you find after the restart?
The old balances. Without a COMMIT in the log nothing counts.
?? Why is writing into the log quicker than writing into the tables?
The log is one file and every write goes to its end. The changed table pages lie all over the disk.
?? What is a checkpoint for?
All changed pages are written into the tables, so after a crash only the log after it must be repeated.
?? How do you send an email exactly when an order was saved?
Save the order and the wish to send an email in the same transaction (outbox). A worker sends it afterwards.
?? What does the C in ACID mean?
The rules of the tables (checks, foreign keys, unique) are true before and after each transaction.
