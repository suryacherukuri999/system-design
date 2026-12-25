title: Changing tables while the shop is open
sum: Why you cannot simply rename a column, the plan with add, move, remove, and how a harmless command can stop a whole database.
words: schema migration zero downtime expand contract parallel change backfill batch lock timeout access exclusive concurrently index constraint not valid flyway liquibase alembic backward compatible down migration roll forward online ddl gh-ost
---
In the table `users` the column is called `name`. You want `first_name` and `last_name`. One command, a second, done?

::seq The rename in the evening
Database | Version 1 (still running) | Version 2 (being installed)
0: ALTER TABLE users RENAME name TO full_name
1>0: SELECT name FROM users
0=>1: error: there is no column "name"
2>0: SELECT full_name FROM users
0+>2: Anna Berg
::

For some minutes (or hours, with a [canary](canary.html)) both versions of the program run. **There is no moment at which the table can fit only one of them.** And if version 2 is bad, you want to go back to version 1, and its column must still be there.

> ex: Moving a bus stop|You do not take the old one down on Monday and put the new one up on Tuesday. First the new stop is built. Then the bus stops at both. When nobody waits at the old one any more, it is removed.

## A change is a numbered file
Nobody types commands into the live database by hand. Each change is a small file with a number, lies beside the code, and a tool (Flyway, Liquibase, Alembic) does each one exactly once:

::tables The tool remembers what it has done
[files in the project] name
V1_create_users.sql !cool
V2_add_city.sql !cool
V3_add_first_name.sql !ok
[table "done" in the database] number, when
1, 2026-01-10 !cool
2, 2026-05-02 !cool
::

Run this as **one** separate step before the new version is installed. Not at the start of each server, or ten servers try it at the same time.

## The rule: every step must fit both versions
::stack Harmless or dangerous?
cols: Change | In one step? | Why
{good} New table | Yes | Nobody knows it yet
{good} New column that may be empty | Yes | The old version ignores it
{hot} New column that must be filled | No | The old version does not fill it, its writes fail
{hot} Rename a column | No | One of the two versions does not find it
{hot} Remove a column | Only when nobody reads it any more | The old version still asks for it
{hot} Change the type (number to text) | No | Both would need something else
::

## Add, move, remove (*expand and contract*)
A dangerous change becomes several harmless ones:

::steps From "name" to "first_name" and "last_name"
Add the new columns, empty | the old program notices nothing | database
Write both, read the old one | new customers are complete from now on | code
Fill the old rows, bit by bit | "Anna Berg" becomes "Anna" and "Berg" | in the background
Write both, read the new ones | compare first! | code
Write only the new ones | the old column rests | code
Remove the old column | days later, when nothing asks for it | database
::

::lanes At each moment both sides know what they need
x: day 1, day 2, day 3, day 4, day 5, day 6, day 7
lane Column "name" :: 0-3.5 read and written:cool; 3.5-4.5 written:warm; 4.5-5.5 rests
lane New columns :: 0.3-1 empty; 1-3.5 written, old rows filled:warm; 3.5-6 read and written:ok
mark 5.5: remove
::

After each step you can stop and go one step back. That is the whole point. Yes, it is a lot of work for one name. So think twice whether you need it.

## Filling 200 million rows
`UPDATE users SET first_name = ...` for all rows at once: that locks rows for an hour, fills the log, and the [copies](replication.html) fall far behind. So in small bites:

::flow A small loop with pauses
Take 5,000 rows after my bookmark:s@0,0 | Fill them:s@1,0 | Move the bookmark:st@2,0
Copies far behind?:p@1,1 | Wait:w@0,1
Take 5,000 rows after my bookmark > Fill them
Fill them > Move the bookmark
Move the bookmark > Copies far behind?
Copies far behind? > Wait: yes
Wait > Take 5,000 rows after my bookmark
Copies far behind? > Take 5,000 rows after my bookmark: no
::

40,000 bites with a short pause take about two hours, and nobody notices. If the program dies, it goes on from its bookmark. Running twice must do no harm.

## The trap: a harmless command that stops everything
Adding an empty column takes a few milliseconds. But for this moment it needs the table **for itself alone**. If somebody is reading the table for a long time, it has to wait, and **everybody who comes after it waits behind it**.

::seq The queue behind the waiting command
Report (10 minutes) | Table users | ALTER TABLE | Shop
0>1: reads the whole table
2>1: I need it alone, for a moment
1~>2: wait, somebody is reading
3>1: login of Ben
1=>3: wait behind ALTER TABLE
3!: nobody can log in, for 10 minutes
::

**Way out:** tell the command to give up quickly, and try again later:

::note Better to fail than to block
SET lock_timeout = '2s'; || wait at most 2 seconds for the table
ALTER TABLE users ADD COLUMN first_name text; || otherwise error, and try again
::

### An index
Building an [index](indexes.html) on 200 million rows takes 20 minutes, and normally nobody can write during that time. PostgreSQL has a polite way:

```
CREATE INDEX CONCURRENTLY idx_users_last ON users (last_name);
```

It takes longer, but writing goes on. If it breaks off, a broken index stays behind. Delete it and start again.

### A new rule for a column
"`last_name` must not be empty" makes the database check every row first, and the table is locked meanwhile. Better in two steps: "from now on for new rows" (`NOT VALID`), and later "now check the old ones" (`VALIDATE`), which does not lock.

## And back?
Many tools offer a way back for each step. But if a column was removed, its content is gone, and no command brings it back. So in the live system you usually go **forward**: a new small step that repairs. As long as you only add, the old program can always come back.

## Try it on real size
On your laptop with 1,000 rows everything takes a second. So try each change on a copy with the real number of rows, and measure: how long, which locks?

> note: Databases without fixed columns|In [MongoDB](document-databases.html) you do not need a command for a new field. But then old and new forms lie side by side, and your **program** must understand both. The problem has moved, it has not disappeared.

## The official words
| They say | It means |
| **Expand and contract (parallel change)** | Add the new, use both, then take the old away |
| **Backfill** | Filling the new column in small steps |
| **Access exclusive lock** | Nobody may read or write. It must be very short |
| **Backward compatible** | The old code still works with the new table |
| **Online schema change (gh-ost, pt-osc)** | A copy of the table is filled, then the names are swapped |
| **Forward only** | No way back. The next change repairs it |

!! During a roll-out two versions run, so every change of a table must fit both.
!! I rename in steps: add the new column, write both, fill old rows in small bites, read the new one, remove the old one days later.
!! Even a quick command can block everybody while it waits for a lock. So I set a short lock timeout.

?? Why can you not rename a column in one step?
The old and the new version run at the same time, and one of them would look for a column that is not there.
?? What are the three phases?
Add the new thing, move everything over, remove the old thing.
?? Why fill old rows in small bites?
One huge change locks rows, fills the log and makes the copies fall behind.
?? How can a change of milliseconds stop the shop?
It waits for a long reader, and all others wait behind it.
?? What do you do if a change was wrong?
Usually a new step forward that repairs it. Removed data does not come back by itself.
