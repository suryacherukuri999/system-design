title: Design a distributed cache
sum: One terabyte of memory, spread over 20 machines, answering in less than a millisecond. How does a program find the right machine, and what happens when one of them dies?
words: design distributed cache redis memcached lru eviction consistent hashing slots client library proxy cluster map replication failover split brain hot key stampede lease ttl jitter cache aside
---
Everywhere in this course we said "put a [cache](caching.html) in front". Now we build that cache ourselves. One machine is easy: a table in memory. The interesting part begins when one machine is not enough.

> ex: Twenty shelves near the counter|A pharmacy keeps the most wanted boxes on shelves right behind the counter, everything else is in the cellar. With one shelf everybody knows where to look. With twenty shelves you need a rule that tells you **at once** which shelf it is. Nobody may search all twenty.

## What should it do?
::stack Only three commands
cols: Command | What it does
{good} get(key) | Gives the value, or "I do not have it"
{good} set(key, value, 10 min) | Keeps it, but not longer than 10 minutes
{good} delete(key) | Throws it away now
::

Three promises: an answer in **less than 1 ms**, it grows by adding machines, and the loss of one machine must not bring down the database behind it.

What it does **not** promise: that a value is still there. A cache may forget. The truth lives in the database.

## Rough numbers
::steps How many machines?
Entries | 600 million, each 1.5 KB, plus 100 bytes for the table around it
Memory | 600 million × 1.6 KB | about 1 TB
Per machine | 64 GB, of which 48 GB are for entries, the rest is reserve | 20 machines
Requests | 800,000 per second ÷ 20 | 40,000 per machine, easy
Behind it | 95% hits, so 5% go to the database | 40,000 per second
::

So here the **memory** decides how many machines we need, not the requests.

## Inside one machine
Two things live together. A **table** finds an entry at once. A **chain** knows which entry was used last.

::cells Room for four. Newest use on the left
row Before: A, B, C, D:hot
row get(C): C:ok, A, B, D:hot
row set(E): E:new, C, A, B
note: D was not used for the longest time, so it had to go when E came
::

This rule is called LRU. The table and the chain together make all three commands equally fast, no matter how many entries there are. You find it built step by step in [who has to leave?](cache-eviction.html).

**Expired entries** are removed in two ways: when somebody asks for one and it is too old, and by a small worker that looks at some random entries again and again.

::stack Why not simply look through all?
cols: Way | Trouble
{hot} Look through all 30 million every minute | The machine is busy with cleaning
{warm} Only when somebody asks | Things nobody asks for stay forever
{good} When asked, plus 20 random ones ten times per second | Nearly everything old goes, and it costs almost nothing
::

> tip: One worker per table|A machine has many processor cores. If they all work on one table, they must wait for each other. So start several small caches on one machine, each with one worker and its own part of the keys. Nobody waits, no locks.

## Which machine has my key?
The first idea: turn the key into a number and take the rest after dividing by 20. It works, until machine 21 comes.

::bars One machine more. How many keys are suddenly in the wrong place?
Rest of the division | 95% | 95 | hot
Ring | 5% | 5 | ok
::

95% in the wrong place means: for some minutes, nearly every question goes to the database. That would be the end of it. With the [ring](consistent-hashing.html) only the part that the new machine takes over is moved.

::ring Machine D is new. Only one key moves
nodes: A@20, B@140, C@260, D@200
new: D
keys: user:7@60>B, user:9@175>D, user:3@235>C, user:5@320>A
::

Redis does it a little differently: it cuts all keys into **16,384 boxes** and has a list that says which machine holds which boxes. Moving a machine means moving boxes. The idea is the same.

## Who does the finding?
::stack Three places for the rule
cols: Place | Good | Not so good
{good} In the program that asks | One direct way, the fastest | Every program needs the current list
{warm} A helper in between (proxy) | Programs stay simple | One more stop, about 0.3 ms
{plain} Any machine, it sends you on | Nothing to install | Often two trips
::

For less than 1 ms we take the first one. A small library in every program knows the list of machines.

::flow The list comes from one place, the questions go directly
List of machines:db@1,0
Program:c@0,1 | Library:hl@1,1
Cache 1:cache@2,0 | Cache 2:cache@2,1 | Cache 3:cache@2,2
List of machines ~> Library: news
Program > Library
Library > Cache 1
Library > Cache 2
Library > Cache 3
::

What if a library still has the old list? Then the machine says "this key is not mine any more, the new list is version 8". The library fetches it and asks again. Nothing wrong is ever answered.

## One machine dies
Without preparation: 5% of all keys are gone. These questions now all go to the database.

::bars Questions that reach the database, per second
All 20 machines work | 40,000 | 40000 | ok
One machine is lost | 78,000 | 78000 | hot
::

So one dead cache machine **doubles** the work of the database. That is why each machine gets a copy.

::seq Written once, copied a moment later
Program | Main | Copy
0>1: set user:9
1+>0: done
1~>2: the same, a moment later
--- the main machine dies
0x>1: get user:9
0>2: get user:9 || the list now names the copy
2+>0: here it is
::

The program does not wait for the copy. So the last few milliseconds can be lost. For a cache that is fine, with one rule: **every entry has an end**. Then even a wrong old value disappears by itself.

> warn: Two bosses|The main machine is not dead, only cut off for a moment. The copy takes over. Now both think they are the boss ([split brain](split-brain.html)). Cure: three watchers vote, and the old boss must stop by itself if it has not heard from most of them for some seconds.

## One key that everybody wants
A star posts a picture. 300,000 questions per second for **one** key. The rule sends them all to one machine, and that machine can do perhaps 150,000.

::flow A tiny cache inside each program
Many visitors:c@0,1
Program 1 keeps it 1 s:s@1,0 | Program 2 keeps it 1 s:s@1,2
Cache 2:cache@2,1
Many visitors > Program 1 keeps it 1 s
Many visitors > Program 2 keeps it 1 s
Program 1 keeps it 1 s > Cache 2: once per second
Program 2 keeps it 1 s > Cache 2: once per second
::

Each program keeps the few hottest entries for one second in its own memory. With 200 programs, only 200 questions per second are left. The other ways are in the lesson about [hot keys](hot-keys.html).

## The old value that comes back
A normal day with cache and database: first ask the cache, on a miss read the database and fill the cache. On a change, write the database and **delete** the entry. This has one nasty hole.

::seq The slow reader brings the old price back
Reader | Cache | Database | Writer
0>1: get price
1x>0: miss
0>2: read
2>0: 10
3>2: price = 12
3>1: delete price
0=>1: set price = 10 || too late, and wrong
::

Now the cache says 10, the truth is 12, until the entry ends. The cure is a **ticket**. On a miss, the cache hands out a number. A delete makes all open tickets worthless.

::seq With a ticket
Reader | Cache | Writer
0>1: get price
1>0: miss, your ticket is 51
2>1: delete price
1!: ticket 51 is now worthless
0>1: set price = 10, ticket 51
1x>0: no, too old
::

The same ticket helps against the crowd: when a famous entry ends, 5,000 programs miss at the same moment. **Only the first gets a ticket.** The others hear "somebody is already fetching it, ask again in 10 ms", or they get the old value for a moment.

> tip: Do not let all end together|Entries that were written at the same time would also end at the same time. So add a little luck to each lifetime: 10 minutes plus up to 60 seconds.

## The whole picture
::flow Twenty times this pair
Watchers:s@1,0 | List of machines:db@2,0
Program + library:c@0,1 | Main:cache@1,1 | Copy:cache@2,1
Database:db@0,2
Watchers > List of machines: who is the boss
Watchers <> Main: are you there?
Program + library > Main: get, set, delete
Main ~> Copy
Program + library > Database: only on a miss
::

## When something fails
| What breaks | What happens |
|---|---|
| A main machine | After about 5 seconds its copy is the boss |
| The main machine and its copy | 5% of the keys are empty. The programs ask the database, but only so many at a time |
| The list service | Every library goes on with the list in its memory |
| The whole cache | Without protection the database falls too. So limit the questions to it, and fill the cache slowly ([warming](cache-warming.html)) |
| The memory is full | The oldest uses go. If too much goes too early, add machines |

## The official words
| They say | It means |
| **Consistent hashing, hash slot** | Two ways to say which machine has a key |
| **LRU eviction** | The longest unused goes first |
| **Cluster map** | The list of which machine has what |
| **Asynchronous replication** | The copy follows a moment later |
| **Failover** | The copy takes over |
| **Cache stampede** | A popular copy is gone, and all run to the database |

!! "Memory decides the number of machines here: about 1 TB of entries, 48 GB usable each, so 20 machines plus a copy of each."
!! "I use consistent hashing, so a new machine moves only its own share, about 5% of the keys, instead of nearly all of them."
!! "On a miss the cache gives out a lease. That stops old values from being written back, and it lets only one caller go to the database."

?? Why not use the rest of a division to choose the machine?
When the number of machines changes from 20 to 21, about 95% of the keys belong to another machine. Nearly every question would miss and fall on the database.
?? One of 20 machines dies, and there is no copy. The hits were 95%. What does the database notice?
Its work nearly doubles. Before, 5% of the questions came through. Now another 5% of the remaining 95% are missing too: 78,000 instead of 40,000 per second.
?? Why is it fine that the copy gets the news a moment later?
It is only a cache. If a few entries are lost, they are read from the database again. Waiting for the copy would make every write slower.
?? How can a cache show an old price although it was deleted after the change?
A slow reader had read the old price before the change and writes it into the cache after the delete. A ticket that becomes worthless with the delete prevents this.
?? One key gets 300,000 questions per second. Does an extra machine help?
No, the key lives on one machine. Keep it for a second inside each program, or make several copies of this one key.
