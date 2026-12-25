title: Design "top 10", trends and ad clicks
sum: The most watched videos of the last hour, out of a million events per second. And how to count clicks when each one is worth money.
words: design top k trending leaderboard heavy hitters ad click aggregator count min sketch heap flink kafka window real time analytics hot key two stage aggregation exactly once lambda reconciliation
---
## What should it do?
::stack Agree on this first
cols: What it does | How well
{plain} The 10 most watched videos: last hour, day, month | At most 1 minute old
{plain} The number of clicks per advert and minute | Exactly right in the end, because it is billed
{plain} Very many events | 1 million per second
::

Two sisters with one difference: for **trends** "nearly" is enough. For **money** it is not.

## The first idea, and why it breaks
::flow Every click changes a row
Players:c@0,0 | Service:s@1,0 | Database, count + 1:bad@2,0
Players > Service
Service => Database, count + 1: 1 million per second
::

A database does perhaps 10,000 such changes per second. And if everybody watches the **same** video, all of them wait for one single row.

## Collect, then write
Do not write each event. Add them up for a minute, and write one line.

::flow The way of an event
Players:c@0,0 | Kafka:q@1,0 | Counters (Flink):hl@2,0 | Sums per minute:db@3,0
Cheap archive:x@1,1 | Top 10, ready:cache@3,1
Players > Kafka
Kafka > Counters (Flink)
Counters (Flink) > Sums per minute
Counters (Flink) > Top 10, ready
Kafka > Cheap archive
::

::tables 60 million events of one minute become one row per video
[sums] video, minute, views
v7, 12:01, 48,210 !hot
v9, 12:01, 5,120
v3, 12:01, 17
::

## One counter is not enough
1 million per second is too much for one machine. So we cut by video: each counter is responsible for a part of the videos.

::flow First each one its ten best, then the best of all
Kafka:q@0,1 | Counter A:s@1,0 | Its 10 best:cache@2,0 | The 10 best of all:ok@3,1
Counter B:s@1,1 | Its 10 best#2:cache@2,1
Counter C:s@1,2 | Its 10 best#3:cache@2,2
Kafka > Counter A
Kafka > Counter B
Kafka > Counter C
Counter A > Its 10 best
Counter B > Its 10 best#2
Counter C > Its 10 best#3
Its 10 best > The 10 best of all
Its 10 best#2 > The 10 best of all
Its 10 best#3 > The 10 best of all
::

This is right only because **all** views of one video land at the same counter. If they were spread, a video that is number 11 everywhere could be forgotten, although it is number 3 altogether.

Each counter finds its ten best with a small [heap](clever-structures.html).

### The famous video
One video gets half of all views. Then its counter gets 500,000 per second, and the others are bored.

::flow Spread the hot one over several, then add up
v7, very hot:bad@0,1 | v7 part 1:s@1,0 | Sum for v7:hl@2,1
v7 part 2:s@1,1
v7 part 3:s@1,2
v7, very hot > v7 part 1
v7, very hot > v7 part 2
v7, very hot > v7 part 3
v7 part 1 > Sum for v7: 160,000
v7 part 2 > Sum for v7: 175,000
v7 part 3 > Sum for v7: 165,000
::

The second step gets only a few sums per second, that is easy.

## "The last hour"
The last hour moves on every minute. Do not count 60 minutes again each time. Keep one box per minute, and add and take away:

::cells One new box in front, the oldest one out
row Minutes: 11:01:dim, 11:02:ok, 11:03:ok, ...:ok, 12:00:ok, 12:01:new
brace 0: out: - 900
brace 1-4: stays
brace 5: in: + 1,200
::

For the day take 24 boxes of an hour, for the month 30 boxes of a day. A question over a long time adds up few large boxes instead of 43,000 small ones.

## "Nearly" is much cheaper
For trends over a billion different things (all search words), exact counters need tens of GB. A [count-min sketch](clever-structures.html) needs a few MB and is perhaps 0.1% too high. Nobody notices in a trend list.

::stack Exact or nearly?
cols: | Exact | Nearly (sketch)
{plain} Memory for 1 billion things | tens of GB, many machines | some MB
{plain} Result | Right | Sometimes a bit too high
{good} Take it for | Money, or only a few million things | Trends, search words, hashtags
::

## When it is about money: ad clicks
Every click costs the advertiser something. Counted twice means charged twice. Three things can go wrong:

::steps Three mistakes and their cures
The phone sends the click twice | Each click has a number. Known already? Ignore it
The counter crashes and counts again | Save the sums together with the place in Kafka ([checkpoint](batch-stream.html))
The click arrives late | Count by the time when it **happened**, and wait 2 minutes before closing
::

::seq After a crash: neither lost nor double
Kafka | Counter | Storage
0>1: events up to 5,000
1>2: sums + "read up to 5,000", in one step
0>1: events up to 5,300
1!: crash
2>1: sums, and "you were at 5,000"
0>1: from 5,001 again
::

### And at night once more
All raw clicks also lie in the cheap archive. Every night a batch job counts everything again, slowly and exactly, and also finds robots. The bill is made from **this** number. The quick one is only for the screen.

::flow Two numbers, two purposes
Kafka:q@0,1 | Stream: seconds:s@1,0 | Screen of the advertiser:ok@2,0
Archive:st@1,1 | Night job: exact:s@2,1 | Bill:hl@3,1
Kafka > Stream: seconds
Stream: seconds > Screen of the advertiser
Kafka > Archive
Archive > Night job: exact
Night job: exact > Bill
::

## A leaderboard for a game
If there are "only" some million players, it is much simpler: one [sorted set in Redis](redis.html). `ZINCRBY` for points, `ZREVRANGE` for the top 10, `ZREVRANK` for "my place". No streams needed. Say so: the simple solution is a good answer.

## When something fails
| What happens? | What do we do? |
| A counter dies | Another one takes over from the last checkpoint |
| Kafka gets longer and longer | More counters, and an alarm on the delay |
| The top 10 store is empty | Calculate it from the sums per minute |

## The official words
| They say | It means |
| **Heavy hitters** | Those that come most often |
| **Min heap** | A small heap that always gives away its smallest |
| **Tumbling, sliding window** | One hour after the other, or always the last hour |
| **Pre aggregation** | Each machine adds up its own part first |
| **Lambda architecture (reconciliation)** | Quick now, and exactly again at night |

!! I never write each event into the database. A stream adds them up per minute.
!! I cut by video, so each counter can find its own ten best, and then I merge. A very hot video is spread over several counters.
!! For trends an estimate is enough. For money I also count again exactly from the raw data at night.

?? Why must all views of one video go to the same counter?
Otherwise no counter knows its true number, and a good one could be missing in every partial list.
?? One video has half of all views. What do you do?
Spread it over several counters and add up their sums in a second step.
?? How do you calculate "the last hour" cheaply?
One sum per minute: add the new one and take away the oldest.
?? How do you prevent double counting after a crash?
Sums and position in the queue are saved together, and work goes on from there.
?? Why count again at night when a stream already counts?
The stream is quick but can miss late clicks or count robots. The bill must be exact.
