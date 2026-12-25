title: Design a live leaderboard
sum: Who is first, and which place do I have among 20 million players? A sorted set answers it in a moment. The harder part is showing every change to millions of viewers.
words: design leaderboard ranking game score top 10 top 100 my rank redis sorted set zadd zrevrank ties realtime websocket fan out batching sharding score ranges
---
A game shows a list: the best ten, and "you are on place 241,233". After every round it changes. Three questions must be answered quickly:

- Who are the **first ten**?
- Which place do **I** have?
- Who is **just before and just after** me?

> ex: Lining up by height|A school class lines up by height. If a new child comes, it walks along the line and squeezes in at the right place. Everybody else keeps standing. Nobody sorts the whole line again.

## What should it do?

::stack Agree on this first
cols: What it does | How well
{plain} Take in the result of a round | Saved in under 50 ms
{plain} Show the first 100 | Under 100 ms
{plain} Show my place and my neighbours | Under 100 ms, exact
{plain} Several lists: today, this week, my country, my friends | Each one starts anew at the right time
{hot} Live final: millions watch the list | A change is seen within a second
{good} Same points | Who had them first is in front
::

## Rough numbers

::steps Small data, many eyes
Players | 20 million, 10 rounds a day | 200 million results per day
Results per second | 2,300 on average | 10,000 at the peak
One list in memory | 20 million × 100 bytes | 2 GB
Viewers of a big final | 2 million at the same time | the real problem
::

## Why a normal table is slow

`ORDER BY points DESC LIMIT 10` is fine with an [index](indexes.html). But "which place do I have?" means: **count everybody who is better**.

```sql
SELECT count(*) + 1 FROM scores WHERE points > 8200;
```

::bars Steps to find the place of one average player
scale: log
Table: count all who are better | 10 million | 10000000 | hot
Sorted set: jump | 25 | 25 | good
::

Even an index has to walk past millions of entries for that. 10,000 times per second is hopeless.

## The sorted set

Redis has a structure that is made for this: the **sorted set**. Every player is in it once, with a number, and it is always in order. Inside is a [skip list](skip-list.html), a line with fast lanes. On each fast lane stands how many people you jump over. So the place is known after about 25 jumps.

::note Five commands do almost everything
ZADD week 8200 anna || Anna has 8,200 points now (new or changed)
ZREVRANGE week 0 9 WITHSCORES || the first ten, best first
ZREVRANK week anna || Anna's place, counted from 0
ZSCORE week anna || only her points
ZINCRBY week 150 anna || 150 more points
::

> tip: Only the best round counts?|`ZADD week GT 8200 anna` changes the entry only if the new number is greater. So a bad round does no harm, and an old message that arrives late does no harm either.

### Me and my neighbours

First ask for my place, then for the piece around it.

::cells Three before me, three after me
row Place: 241230:dim, 241231:dim, 241232:dim, 241233:ok, 241234:dim, 241235:dim, 241236:dim
row Player: Finn, Gil, Hana, Anna:ok, Ben, Cara, Dev
row Points: 8210, 8205, 8201, 8200:ok, 8200, 8195, 8190
note: Anna and Ben have the same points, but Anna had them first
::

### Same points: who is first?

A sorted set with equal numbers sorts by name. That would be unfair. So we hide the **time** in the number, behind the points:

::tables The number for sorting = points, then the time that is left
[week] player, points, second, number for sorting
Anna, 8200, 100, 8200 999899 !ok
Ben, 8200, 160, 8200 999839
Cara, 8195, 20, 8195 999979
::

We write 999,999 minus the second. Earlier means larger, so Anna stands before Ben. And points always win over time, because they stand in front.

> warn: 15 digits are the limit|Redis keeps this number as a floating point number. Up to about 9,000,000,000,000,000 it is exact. If points and time need more digits, the last ones are rounded and the order becomes wrong.

## From the game to the list

::seq A round is over
Game server | Score service | Kafka | Redis
0>1: round 77, Anna, 8200
1: possible? right event? not seen before?
1>2: saved for ever || the truth
1>3: ZADD ... GT 8200 anna
3+>1: place 241,233
1+>0: up by 1,204 places
::

Two rules:

- The result comes from the **game server**, never from the player's phone. A phone can be made to say anything.
- Every round has a number. If it comes twice, it counts once ([idempotency](idempotency.html)).

Redis holds the list, but it is not the truth. All results lie in [Kafka](kafka.html) and in a database. If Redis loses everything, we read the results again and the list is back after some minutes.

### Many lists at the same time

::flow One result goes into several lists
Result of Anna:hl@0,1 | Today:cache@1,0 | This week:cache@1,1 | Italy:cache@1,2
Result of Anna > Today
Result of Anna > This week
Result of Anna > Italy
::

Each list is a key with a date in its name, like `day:2026-12-25`. At midnight nobody has to delete anything: the new day simply starts with a new, empty key. The old one disappears by itself after some days, and the final result is saved in the database.

**My friends** need no list of their own. Anna has 80 friends: ask for 80 numbers and sort them. That takes a millisecond.

## Too large for one machine

2 GB is no problem. But a giant game with 500 million players needs 50 GB and too many writes for one machine. Dividing by name ([sharding](sharding.html)) would destroy the order: every machine would only know places among its own players.

Better: divide by **points**.

::stack Three machines, cut by points
cols: Machine | Points | Players | Who is there
{good} 1 | 9,000 and more | 200,000 | the best
{plain} 2 | 5,000 to 8,999 | 3,000,000 | Anna, 8,200 points
{plain} 3 | below 5,000 | 16,800,000 | most players
::

::steps Anna's place, with one single question
Look only at machine 2 | her place there | 41,233
Add everybody on machine 1 | the machine knows its size | + 200,000
Done | place among all | 241,233
::

The first ten are always on machine 1. If a player moves from 8,990 to 9,010 points, the entry changes the machine: first put in the new one, then take out the old one.

> tip: Must it be exact?|Place 9,113,402 or 9,113,377 makes no difference to anybody. For the lower half "you are better than 54%" is enough. For that we only count how many players there are for every 100 points.

## The live final

Now 2 million people watch the first 100. In the last minutes 100 results per second change this list.

::bars Messages per second
scale: log
Every change to every viewer | 200 million | 200000000 | hot
One packet twice a second | 4 million | 4000000 | warm
Only if something in the first 100 changed | 2 to 4 million | 3000000 | good
::

People cannot read 100 changes per second anyway. So we **collect for half a second** and send only the end result.

::lanes Many changes, one packet
x: 0 s, 0.5 s, 1 s, 1.5 s
lane Changes :: 0.1-0.2 ·:warm; 0.35-0.45 ·:warm; 0.6-0.7 ·:warm; 1.15-1.25 ·:warm; 1.5-1.6 ·:warm; 2.3-2.4 ·:warm
lane Packets :: 0.9-1.1 1:ok; 1.9-2.1 2:ok; 2.9-3.1 3:ok
::

And one server cannot talk to 2 million people. So the news runs down a **tree**:

::flow Each step multiplies
Redis list:cache@0,1 | Collector:hl@1,1
Line server 1:s@2,0 | Line server 2:s@2,1 | Line server 40:s@2,2
50,000 viewers:c@3,0 | 50,000 viewers#2:c@3,1 | 50,000 viewers#3:c@3,2
Redis list > Collector
Collector > Line server 1
Collector > Line server 2
Collector > Line server 40
Line server 1 > 50,000 viewers
Line server 2 > 50,000 viewers#2
Line server 40 > 50,000 viewers#3
::

The collector sends 40 messages. Each line server holds 50,000 open [WebSockets](websockets.html) and copies the packet to its own viewers. More about this: [fan-out](fanout.html).

Somebody only follows one friend on place 50,000? Then only messages about this friend. These are few and cheap.

### Losing the line for a moment

::seq Every packet has a number
Viewer | Line server
1>0: packet 118
0x>1: tunnel, no network
1: 119, 120 and 121 go out without this viewer
0>1: here I am again, my last one was 118
1+>0: 119, 120, 121 || only a few are missing
1>0: from now on live again
::

If more than some seconds are missing, the server sends the whole first 100. That is only 5 KB.

## The whole picture

::flow Writing on the left, watching on the right
Player:c@0,0 | Read service:s@1,0 | Redis lists:hl@2,0 | Collector:s@3,0
Game server:c@0,1 | Score service:s@1,1 | Kafka:q@2,1 | Line servers:s@3,1
Database:db@2,2 | Viewers:c@3,2
Player > Read service: my place?
Read service > Redis lists
Game server > Score service: result
Score service > Redis lists
Score service > Kafka
Kafka > Database: for ever
Redis lists > Collector
Collector > Line servers
Line servers > Viewers
::

## When something fails

| What happens? | What do we do? |
| Redis dies | A copy takes over in seconds. What is missing is read again from Kafka |
| Line servers are full | New viewers ask every 5 seconds by normal request instead |
| Somebody cheats | Impossible points are refused, strange ones are hidden until a person has looked |
| A wrong result must go | Send a new event "round 77 does not count", and set the player's number again |
| The final has just ended | Freeze the list, count everything once more from the stored results, then announce the winner |

## The official words
| They say | It means |
| **Sorted set (ZSET)** | A list in Redis that is always in order |
| **Tie breaking** | Same points, and who is first |
| **Sharding by score** | Each machine holds one range of points |
| **Approximate rank** | "You are about number 40,000" |

!! I use a Redis sorted set: writing a score, the top ten and one player's rank each take about log n steps.
!! If one machine is not enough I split by score range, not by player, because then a rank is the local rank plus the size of the higher machines.
!! For live viewers I collect the changes for half a second and send one packet down a tree of WebSocket servers.

?? Why is "my place" slow in a normal table?
The database must count everybody with more points, often millions of rows.
?? How do we decide between two players with the same points?
The time is hidden behind the points in the sort number, so the earlier one is in front.
?? Why are the points not sent by the player's phone?
A phone can be manipulated. Only the game server knows what really happened.
?? Why do we cut by points and not by player name?
Then the order is kept: place = own place on the machine + all players on higher machines.
?? 100 changes per second, 2 million viewers. How do we survive?
Collect for half a second, send one packet, and let 40 servers copy it to 50,000 people each.
