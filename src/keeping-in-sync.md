title: Many copies of the same data
sum: The price is in the database, in the search, in the cache and in the reports. How all of them learn about a change, in the right order, and how you find the one that is wrong.
words: keep data in sync source of truth derived data dual write transactional outbox change data capture cdc debezium write-ahead log binlog kafka partition key ordering idempotent version number external versioning replication lag consumer lag snapshot backfill reindex alias reconciliation checksum offline sync conflict last write wins conflicted copy merge
---
A plant shop sells a cactus for 8 euros. This number stands in four places:

::flow One truth, three copies
Database:hl@0,1 | Search:s@2,0 | Cache:cache@2,1 | Reports:db@2,2
Database > Search
Database > Cache
Database > Reports
::

Why four times? Because each one is good at something else:

::stack Nobody can do everything
cols: Place | Very good at | Bad at
{good} [Database](postgres.html) | Being right | Searching with typing mistakes
{ip} [Search](search.html) | Finding "cactsu" | Being the only copy of your data
{warm} [Cache](redis.html) | Answering in under 1 ms | Holding everything: memory is expensive
{plain} [Warehouse](data-warehouse.html) | "Sales per month since 2015" | Answering a customer quickly
::

> tip: One is right|Decide which one is the *source of truth*. All others are copies. A copy can be thrown away and made again. That sentence solves most quarrels.

Now the cactus costs 6. **How do the others learn it?**

## The obvious way, and why it fails
The program writes to the database, and then to the search. Two lines. What can go wrong?

::seq Wrong 1: it dies in between
Shop | Database | Search
0>1: cactus = 6
1+>0: saved
0!: dies
2!: still says 8, for ever
::

::seq Wrong 2: two people change it at the same time
Anna | Ben | Database | Search
0>2: cactus = 6
1>2: cactus = 7
2: 7 is the last
1>3: cactus = 7
0=>3: cactus = 6 || a bit slower on the way
3!: 6 is the last
::

Database says 7, search says 6. Both have done exactly what they were told. And nobody gets an error message.

This is the *dual write*. Trying again helps against the first, but **not** against the second.

## The good way: one stream of changes
Write only **once**, into the database. Everything else follows from there.

### Variant A: the outbox
::flow Price and note in one transaction
Shop:s@0,0 | Prices + notes:db@1,0 | Helper:s@2,0 | Kafka:q@2,1 | Search:s@1,1
Shop > Prices + notes: together
Helper > Prices + notes: new notes?
Helper > Kafka
Kafka > Search
::

The note "cactus now costs 6" is saved together with the price ([outbox](outbox.html)). But the programmer must remember to write a note, **at every place** in the program.

### Variant B: read the diary of the database
Every database writes down each change in its own log first. A tool like Debezium reads along ([change data capture](change-data-capture.html)).

::flow Nobody can forget anything
Shop:s@0,0 | Someone by hand:c@0,1 | Database:db@1,0 | Its log:hl@1,1 | Debezium:s@2,1 | Kafka:q@2,0
Shop > Database
Someone by hand > Database
Database > Its log
Its log > Debezium
Debezium > Kafka
::

Even a change that somebody makes by hand at night is seen. And the log has the **true order**.

::stack Three ways side by side
cols: Point | Write twice | Outbox | Read the log
{hot} Can a change get lost? | Yes | No | No
{hot} Right order? | Not sure | Yes | Yes
{plain} Changes by hand | Forgotten | Forgotten | Seen
{plain} Work in the program | At each place | A note at each place | None
{warm} The catch | It is simply wrong | Easy to forget a note | One more system. If a column gets a new name, all readers feel it
::

Many take B for copies (search, cache, reports), and A for messages that other **teams** rely on, because there they can choose the form of the message themselves.

## At the receiver: three rules
::steps So that every copy ends up right
Same plant, same lane | In [Kafka](kafka.html) the number of the plant is the key. So all changes of one plant stay in order
Say the result, not the way | "The price is 6", not "2 less". Then a second time does no harm
Look at the version | Take a change only if its number is higher than the one you have
::

::cells The version number protects against late guests
row Arrives: v4 = 8, v6 = 7, v5 = 6
row Search does: take:ok, take:ok, ignore:hot
row Search shows: 8, 7, 7:ok
note: v5 comes too late. 5 is smaller than 6, so it is ignored.
::

## It is always a little late
::lanes From the change to the search
x: 0 ms, 50 ms, 100 ms, 600 ms, 1.1 s
lane Database :: 0-1 saved:ok
lane Debezium, Kafka :: 1-2 on the way
lane Search :: 2-3 takes it in:warm; 3-4 visible:ok
::

Customers do not notice one second. But Anna, who just changed the price, does: she looks, sees 8, and thinks it did not work.

- Show people **their own** things straight from the database.
- Or say it: "Changes can take a few seconds."
- **Watch the delay**, and set off an [alarm](alerts.html) when it grows. "40,000 changes waiting, the oldest is 6 minutes old" is a clear sign.

## A new copy: photo first, then the film
You build a new search. The stream only tells what changes **from now on**. But there are 3 million plants already.

::lanes No gap, no hole
x: log 0, log 700, log 760, log 800
lane Database :: 0-3 changes all the time
lane New search :: 1-2 load the photo of 700:cool; 2-3 read everything after 700:ok
::

1. Take a photo of all data, and write down the place in the log: **700**.
2. Load the photo.
3. Read the log **from 700 on**. What was changed meanwhile is all in there.

In the same way you build a copy **new** without any break:

::flow The new one grows beside the old one
Customers:c@0,0 | Sign:lb@1,0 | Search old:s@2,0 | Search new:ok@2,1 | Kafka:q@1,1
Customers > Sign
Sign > Search old: today
Sign ~> Search new: tomorrow
Kafka > Search new: catching up
::

When the new one has caught up, turn the sign. If something is wrong, turn it back.

## Trust, but check
A mistake in the program jumps over some messages. Somebody writes into the search by hand. After a year some copies are wrong, and nobody knows which.

So a job compares every night. Not each of the 3 million, but in **portions**:

::cells One number for 100,000 plants
row Database: a7, 3c, 91:hot, e2
row Search: a7, 3c, 5f:hot, e2
note: Only in the third portion do you have to look at each plant.
::

This is called *reconciliation*. For money it is a must.

## Phones without a network
The same problem, but with people. Ben changes a note on the phone in the plane, and the same note on the laptop.

::seq The server notices it by the version
Phone | Server | Laptop
2>1: my change, based on 12
1+>2: fine, now 13
0>1: my change, based on 12
1=>0: stop, we are at 13 already
::

::stack And now?
cols: Way | Good | Bad
{warm} The last one wins | Very easy | One change is lost, silently
{plain} Keep both | Nothing is lost | Ben must sort it out ("conflicted copy")
{good} [Put together](design-google-docs.html) | Both changes stay | Much work to build
::

## The official words
| They say | It means |
| **Source of truth, derived data** | The one that is right, and what is made from it |
| **CDC (WAL, binlog)** | Every change is read from the log of the database |
| **Consumer lag** | How far the second store is behind |
| **External versioning** | An older change can never overwrite a newer one |
| **Snapshot, backfill** | First everything once, then only the changes |
| **Reindex, alias switch** | Build a new one beside it, then change the name over |

## In the interview
::steps Say it in this order
Where? | Name all places with the same data, and which one is the truth
Not twice | Why writing to both does not work: crash and order
The stream | Outbox or reading the log, with a queue
The receiver | Same key same lane, version numbers
Late | Who notices it, and what they see
New and wrong copies | Photo plus place in the log, nightly compare
::

!! Postgres is the source of truth. Everything else is derived and can be rebuilt from it.
!! I avoid dual writes. I capture changes from the write-ahead log with Debezium and send them through Kafka, keyed by product ID to keep the order.
!! Consumers check a version number, so late or repeated events cannot overwrite newer data. A nightly reconciliation finds drift.

?? Two people change a price at the same time. How can the database and the search differ although nothing failed?
The two changes reach the search in another order. So each has another "last" value.
?? What does reading the log see that an outbox does not?
Changes made by hand or by other programs that wrote no note.
?? Version 6 is stored, and now version 5 arrives. What happens?
It is ignored, because 5 is smaller.
?? Why do you write down the place in the log before you load the photo?
To read from there afterwards. Changes made while loading are then not lost.
?? How do you find 20 wrong plants among 3 million quickly?
Compare one checksum for each portion, and look closely only where they differ.
