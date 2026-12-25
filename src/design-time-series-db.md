title: Design a time-series database
sum: 100,000 servers send their numbers every ten seconds. We build the database that swallows 8 million points per second and still draws a chart in less than a blink.
words: design time series database tsdb prometheus influxdb mimir cortex gorilla head block wal write ahead log inverted index labels cardinality compaction downsampling object storage replication quorum query cache out of order
---
What is special about such data, how it is packed to one or two bytes per point, and why old points get thinner, is in the lesson about [time-series databases](time-series-databases.html). Here we build one: first a single machine, then thirty.

> ex: A weather diary|Every hour you write one line at the end. You never change old lines. When the book is full, it goes onto the shelf with a label "January to March". If somebody asks about February, you take exactly one book. That is the whole idea.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{hot} Take in points | 8 million per second, all day
{plain} Lose nothing that was accepted | Even if a machine burns
{plain} A chart of the last hour | In 100 ms
{plain} A chart of the last year | In a few seconds
{plain} Old data | Fine for 15 days, then coarser, for 2 years
::

## Rough numbers

::steps Much to write, little to read
Points | 100,000 servers × 800 numbers every 10 s | 8 million per second
Different series | 100,000 × 800 | 80 million
One day, not packed | 691 billion × 16 bytes | 11 TB
One day, packed | × 1.4 bytes | 1 TB
Memory for the newest 2 hours | 80 million × 4 KB × 3 copies | 960 GB, so 30 machines
::

## 1. The long name only once
A point looks like this: `cpu{service="shop", server="web-7"} 61.5`. The name is 40 bytes long, the value 8. So each series gets a short number when we see it for the first time.

::tables The name is written once, the points only carry the number
[names] number, series
4711, cpu service=shop server=web-7
4712, cpu service=shop server=web-8
op number
[points] series, time, value
4711, 10:00:20, 61.5
4712, 10:00:20, 44.0
4711, 10:00:30, 61.5
::

## 2. Writing: memory, and a safety note
We cannot open 80 million places on the disk every ten seconds. So the newest points stay in memory, in the **head**. And because memory forgets when the power is gone, each point is also added to the end of a file, the **log** ([write-ahead log](lsm-trees.html)). Adding at the end is the quickest thing a disk can do.

::lanes One machine at 15:00
x: 6:00, 8:00, 10:00, 12:00, 14:00, 16:00
lane On the disk :: 0-1 block:ok; 1-2 block:ok; 2-3 block:ok; 3-4 block:ok
lane In memory :: 4-4.5 head:hot
lane Safety log :: 4-4.5 log:warm
mark 4.5: now
::

Every two hours the head is packed and written as one **block**, and the old log is thrown away. A block is never changed again. After a crash the machine reads the log and has its head back.

## 3. Inside a block

::cells One file for two hours
row Block: series 1, series 2, series 3, ..., index:warm, 12 to 14:cool
brace 0-3: points, packed, 1 KB for each series
ptr 4: who lies where?
ptr 5: which hours?
::

All points of one series lie next to each other. A chart needs a few series over some hours, so it reads a few small pieces, one after the other. It never reads what it does not need.

## 4. Which series do you mean?
"Show me the shop in Austin." For each label there is a list of numbers, like the index at the end of a book:

::cells The numbers that are in both lists
row service = shop: 3, 7:ok, 12, 19:ok, 25
row city = Austin: 2, 7:ok, 19:ok, 30, 41
row Both: 7:ok, 19:ok
::

The lists are sorted, so two fingers move through them once, and that is all. It is the same trick as in [search](search.html).

## 5. A question, step by step

::steps "Average CPU of the shop, last hour, one dot per minute"
Which blocks? | 1 of 180 (15 days × 12) | the rest stays closed
Which series? | 500 of 8 million | from the lists
Read | 500 pieces, unpack | 180,000 points
Calculate | the average for each minute | 60 dots
::

The speed does not come from calculating quickly. It comes from **not reading** nearly everything.

## 6. Thirty machines
Which machine gets which series?

::stack Two ways to spread the series
cols: Choose by | Writing | Asking
{good} a hash of the name **and all** labels | Even. Each machine gets its share | Each question must ask all machines
{warm} a hash of the name only | "cpu" alone has 10 million series, one machine burns | Only one machine is asked
::

We take the first one, with a trick: each team gets only **6 of the 30** machines. So its questions go to 6, and if one team does something silly, the others do not suffer.

::flow Three copies, two answers are enough
Entrance:lb@0,1
Machine 4:db@1,0 | Machine 9:db@1,1 | Machine 17:bad@1,2
Entrance +> Machine 4: ok
Entrance +> Machine 9: ok
Entrance => Machine 17: down
::

Each point goes to three machines. As soon as **two** have it in their log, the sender hears "done". So one machine may be down, or be updated, and nobody notices.

## 7. The copies have holes
Machine 4 was started again, and machine 17 was down for a minute. Is the chart broken now?

::cells Two of three together have everything
row Minute: 1, 2, 3, 4, 5, 6
row Machine 4: 60, 61, -:hot, -:hot, 63, 62
row Machine 9: 60, 61, 60, 62, 63, 62
row Machine 17: 60, 61, 60, 62, -:hot, 62
row Chart: 60:ok, 61:ok, 60:ok, 62:ok, 63:ok, 62:ok
::

When we read, we ask at least two machines, lay the answers on top of each other and drop the doubles. The same time with the same series is always the same value, so this is easy. No complicated [agreement](consensus.html) is needed.

## 8. Late points
A phone was in a tunnel and sends points from 20 minutes ago. The head takes them: it stays open for points up to one hour late. What comes even later goes into a small extra block, and the merger puts it in its place at night. After one day we refuse.

## 9. Old blocks move out
A finished block is copied to cheap [object storage](object-storage.html). There a **merger** works all day:

::flow Fewer and larger blocks, then fewer points
12 blocks of 2 h:db@0,0 | 1 block of a day:db@1,0 | Dots of 5 min:db@2,0 | Dots of 1 h:db@3,0
12 blocks of 2 h > 1 block of a day
1 block of a day > Dots of 5 min
Dots of 5 min > Dots of 1 h
::

For each dot four numbers are kept: smallest, largest, sum and how many. So the average is still right later, and no peak gets lost.

::bars Points to read for a chart of one year, for one series
Every point | 3.2 million | 3153600 | hot
Dots of one hour | 8,760 | 8760 | good
::

The question chooses by itself: a chart is about 1,000 dots wide, so for a year the hourly ones are more than enough.

## 10. The past never changes
A screen on the wall asks for the last 6 hours, again every 30 seconds. Do we calculate six hours each time?

::cells Only the last piece is new
row Hour: 9, 10, 11, 12, 13, 14, now
row From: cache:ok, cache:ok, cache:ok, cache:ok, cache:ok, cache:ok, count:hot
::

The question is cut into full hours. Finished hours come from the [cache](caching.html), and they can stay there for days. Only the last piece is calculated anew.

## 11. The biggest danger
A programmer adds the user number as a label. Within an hour there are 50 million new series, and the memory is full. So each team has a **limit** for its number of series. If it is reached, only **new** series are refused. The old ones go on, and the alarms still work.

## The whole picture

::flow Left what comes in and what is asked, right what is kept
Servers:c@0,0 | Entrance:lb@1,0 | Merger:w@3,0
Cache:cache@1,1 | 30 machines:hl@2,1 | All blocks (S3):db@3,1
Charts, alarms:c@0,2 | Question service:s@1,2
Block readers:s@2,3
Servers > Entrance
Entrance > 30 machines
30 machines > All blocks (S3)
Merger <> All blocks (S3)
Charts, alarms > Question service
Question service <> Cache
Question service > 30 machines
Question service > Block readers
Block readers > All blocks (S3)
::

The machines answer for the newest hours, the block readers for everything older. The question service puts both together.

## When something fails
| What breaks | What happens |
|---|---|
| One machine | Two others have the same points. It comes back, reads its log and goes on |
| Two of the three copies | New points for these series are refused. The senders keep them for some hours and try again |
| Object storage | New blocks stay on the machines, they have room for a day. Only old charts are missing |
| Someone asks for everything | Limits: at most so many series and points per question, otherwise a clear error |
| This whole system | It must not depend on what it watches. A tiny second one only watches the first |

## The official words
| They say | It means |
| **Delta of delta, XOR (Gorilla)** | Store only what changed. 16 bytes become about 1.4 |
| **Head block, WAL** | The newest hours in memory, and the notebook for them |
| **Compaction** | Small files become large ones |
| **Cardinality explosion** | Far too many rows because of one bad label |
| **Downsampling** | Old numbers become coarser |

!! "New points go to a write-ahead log and to memory. Every two hours the memory becomes one immutable block, cut by time."
!! "A query first throws away blocks by time, then finds series through an inverted index of labels, and only then reads points."
!! "Each point is written to three nodes and acknowledged by two. On read I merge the copies, because points never change."

?? Why is every point written twice, into memory and into the log?
From memory it can be read quickly. The log is there for the case that the machine loses its power.
?? Why are blocks never changed?
Old points do not change. So blocks can be packed tightly, copied easily, cached for long, and deleted in one go.
?? Why do we not need a leader for the copies?
The same series at the same time always has the same value. Two copies can simply be laid on top of each other.
?? What happens at a chart over a whole year?
It uses the dots of one hour, 8,760 instead of 3.2 million points for each series.
?? A team suddenly makes 50 million new series. What do we do?
We refuse new series of this team when its limit is reached. The old series and all other teams go on.
