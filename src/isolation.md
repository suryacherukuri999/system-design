title: Isolation: many people at the same time
sum: What goes wrong when two transactions touch the same rows, drawn step by step, and how locks and versions prevent it.
words: isolation level read committed repeatable read serializable read uncommitted dirty read non-repeatable phantom lost update write skew lock deadlock mvcc version snapshot optimistic pessimistic select for update vacuum two phase locking race condition
---
A database serves thousands of people at the same time. The safest way would be one after another, but then everybody waits. So transactions run **mixed together**, and that is where strange things can happen.

::lanes Safe but slow, or quick but tricky
x: 0, 1, 2, 3, 4, 5, 6
lane One by one :: 0-2 Anna:cool; 2-4 Ben:warm; 4-6 Cara:ok
lane Mixed 1 :: 0-2 Anna:cool
lane Mixed 2 :: 0.5-2.5 Ben:warm
lane Mixed 3 :: 1-3 Cara:ok
::

## Five accidents
In these pictures time runs from top to bottom. T1 and T2 are two transactions.

### 1. Dirty read: reading something that never counted
::seq T1 believes a number that is taken back
T1 | Database | T2
2>1: set Anna's balance to 900
0>1: Anna's balance?
1=>0: 900 || T2 has not committed yet
2>1: ROLLBACK || it was a mistake
0!: works with 900, which never existed
::

### 2. Non-repeatable read: the same row, two answers
::seq T1 asks twice and gets two different answers
T1 | Database | T2
0>1: Anna's balance?
1>0: 500
2>1: set it to 400, COMMIT
0>1: Anna's balance?
1=>0: 400 || same transaction, another answer
::

### 3. Phantom: a row appears from nowhere
::seq T1 counts twice
T1 | Database | T2
0>1: how many orders today?
1>0: 10
2>1: INSERT a new order, COMMIT
0>1: how many orders today?
1=>0: 11 || a ghost row
::

### 4. Lost update: one change swallows the other
There are 10 lamps in stock. Two people buy one lamp each, so 8 should be left.

::seq Two were sold, but only one is counted
T1 | Stock | T2
0>1: how many?
1>0: 10
2>1: how many?
1>2: 10
0>1: set it to 9
2=>1: set it to 9 || overwrites the change of T1
1!: 9, but it should be 8
::

### 5. Write skew: each one is right alone
Rule of the hospital: at least one doctor must be on duty. Anna and Ben are both on duty, and both want to go home.

::seq Both check the rule, both go home
Anna | Duty list | Ben
0>1: how many are on duty?
1>0: 2
2>1: how many are on duty?
1>2: 2
0>1: take Anna off, COMMIT
2=>1: take Ben off, COMMIT
1!: nobody is on duty
::

They changed **different** rows, so no lock on a single row notices it.

## The four isolation levels
You choose how careful the database must be. More careful means more waiting or more repeated work.

::stack What can still happen?
cols: Level | Dirty read | Other answer | Ghost row | Write skew
{hot} **Read uncommitted** | possible | possible | possible | possible
{eth} **Read committed** | no | possible | possible | possible
{tcp} **Repeatable read** | no | no | possible * | possible
{good} **Serializable** | no | no | no | no
::

\* By the book. In PostgreSQL and MySQL a normal read at this level does not see ghost rows either. And PostgreSQL never shows a dirty read, not even at the lowest level.

And the **lost update**? At read committed it can happen. At repeatable read PostgreSQL stops the second writer with an error, but MySQL does not notice it. So never rely on the level alone. The four safe ways are at the end of this lesson.

| Database | Default level |
| PostgreSQL, Oracle, SQL Server | Read committed |
| MySQL | Repeatable read |

**Serializable** means: the result is as if all transactions had run one after another. If the database sees that this is no longer true, it stops one of them with an error, and your program must repeat it.

## Way 1: locks
Before touching a row, you must hold its lock. Reading needs a **shared** lock, writing an **exclusive** one.

::stack May I come in?
cols: | Somebody is reading | Somebody is writing
{plain} I want to read | Yes, together | Wait
{plain} I want to write | Wait | Wait
::

::seq T2 waits for the lock of T1
T1 | Anna's row | T2
0>1: UPDATE || takes the lock
2=>1: UPDATE
wait 2: must wait
0>1: COMMIT || gives the lock back
1+>2: now it is your turn
::

If every transaction keeps **all** its locks until the end, the result is serializable. This is called **two-phase locking**: first only collect locks, then only give them back.

## Way 2: versions (MVCC)
With locks alone, a long report would block all writers. So modern databases do not overwrite a row. They write a **new version** and keep the old one for a while.

::tables One row, two versions
[accounts] name, balance, made by, ended by
Anna, 500, T5, T9 !dim
Anna, 400, T9, nobody !ok
::

::seq The reader is not disturbed (repeatable read)
T8 reads | Database | T9 writes
0>1: Anna's balance?
1>0: 500
2>1: set it to 400, COMMIT || a new version
0>1: Anna's balance?
1+>0: 500 || the version from when T8 began
::

- **Who reads never waits for somebody who writes, and the other way round.** That is the great gain of **MVCC** (multi-version concurrency control). PostgreSQL, MySQL and Oracle all work like this.
- With *read committed* each command gets a fresh picture. With *repeatable read* the picture is taken once, at the beginning.
- Old versions must be cleaned up. PostgreSQL calls this **VACUUM**. A transaction that stays open for hours stops the cleaning, and the table grows.
- Two **writers** of the same row still wait for each other.

## Deadlock: both wait for each other
::seq T1 has A and wants B. T2 has B and wants A
T1 | Row A | Row B | T2
0>1: lock A
3>2: lock B
0=>2: lock B? must wait
3=>1: lock A? must wait
---! Nobody can go on
::

::flow The circle of waiting
T1:c@0,0 | Row B:db@1,0
Row A:db@0,1 | T2:c@1,1
T1 => Row B: waits for
Row B > T2: held by
T2 => Row A: waits for
Row A > T1: held by
::

The database notices the circle, stops one of the two with an error, and the other goes on. Your program repeats the stopped one. To make it rare: **always lock in the same order** (for example the smallest id first), and keep transactions short.

## Two people want the last seat
Four correct ways:

### 1. Let the database do the sum
```sql
UPDATE shows SET seats_left = seats_left - 1
WHERE  id = 7 AND seats_left > 0;
-- 1 row changed: you have it. 0 rows changed: sold out
```
One command, no gap between reading and writing. Use this whenever you can.

### 2. Pessimistic: lock first, then think
::seq SELECT ... FOR UPDATE
Anna | Seat 12 | Ben
0=>1: SELECT ... FOR UPDATE
1>0: free, and locked for you
2>1: SELECT ... FOR UPDATE
wait 2: must wait
0>1: UPDATE to "Anna", COMMIT
1=>2: taken
::

### 3. Optimistic: think first, check at the end
The row carries a version number. The change only works if nobody was quicker.

::seq A version number instead of a lock
Anna | Seat 12 | Ben
0>1: read
1>0: free, version 3
2>1: read
1>2: free, version 3
0+>1: UPDATE ... WHERE version = 3
1+>0: 1 row changed || now it is version 4
2=>1: UPDATE ... WHERE version = 3
1=>2: 0 rows changed || too late, read again
::

### 4. Serializable, and repeat on error
The database watches everything, and you write a loop that tries again.

::stack Pessimistic or optimistic?
cols: | Pessimistic | Optimistic
{plain} Idea | "Somebody will surely disturb me" | "It will probably go well"
{plain} Good when | Many want the same thing: seats of a concert | Clashes are rare: editing a profile
{plain} Price | Waiting, risk of deadlock | Repeated work when there is a clash
::

> tip: Holding a seat for 10 minutes while the user pays|Never keep a database lock that long. Write it into the row: `status = 'held', held_until = 18:10`. When the time is over, the seat counts as free again.

## The official words
| They say | It means |
| **Non repeatable read, phantom read** | The same row reads differently, or new rows appear |
| **Snapshot isolation** | You see the data as it was when you began |
| **Race condition** | The result depends on who is quicker |

!! The default in PostgreSQL is read committed. For "read, think, write" I need more: one atomic UPDATE, SELECT FOR UPDATE, or a version number.
!! MVCC keeps old versions of rows, so readers and writers do not block each other.
!! Deadlocks are normal. The database stops one, I repeat it. Locking in the same order makes them rare.

?? What is the difference between a non-repeatable read and a phantom?
Non-repeatable read: a row you already read has changed. Phantom: a new row appeared that fits your question.
?? Two people each add 1 to a counter by reading, adding and writing. What can go wrong?
A lost update. Use `UPDATE ... SET n = n + 1`, which does it in one step.
?? Why does a long report not block the writers in PostgreSQL?
Because of MVCC. The report reads old versions while the writers create new ones.
?? What is optimistic locking?
No lock at all. You remember a version number and write only if it has not changed. If it has, you start again.
?? How do you avoid deadlocks?
Always take locks in the same order, keep transactions short, and repeat if one is stopped.
