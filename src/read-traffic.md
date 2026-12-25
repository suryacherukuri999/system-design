title: When too many people read
sum: Seven layers between the reader and the database, in the order in which you add them, how old each copy may be, and what happens when a favourite copy runs out.
words: read heavy high read traffic scaling reads index n+1 query replica replication lag read your own writes cache aside hit ratio ttl delete on write write through event invalidation stampede jitter hot key negative caching cdn edge cache-control max-age s-maxage stale-while-revalidate precompute fan out on write materialized view counter
---
Most apps are read far more often than they are written. For each new recipe on a cooking site, a thousand people look at one. So "how do you serve all these readers?" comes in nearly every interview. The answer is always the same: **let as few of them as possible reach the database.**

> ex: The cooking site|800 million pages a day. That is 800,000,000 / 86,400 = about **9,300 per second**. Before dinner it is three times as much: **28,000 per second**. One database answers perhaps 5,000 to 20,000 simple questions per second.

::bars What arrives, and what one database can do (per second)
Dinner time | 28,000 | 28000 | hot
Average | 9,300 | 9300 |
One database, simple questions | about 10,000 | 10000 | good
::

## Step 1: Is the database working too hard for nothing?
Before you buy machines, look at the questions.

::stack Four common mistakes
cols: Problem | Cure
{hot} It reads the whole table to find one row | An [index](indexes.html)
{hot} 20 recipes, and then one question for each author: 21 questions | One question with a [join](joins.html), or all authors at once
{hot} It fetches 10,000 rows, the page shows 20 | `LIMIT 20`
{hot} It adds up a million rows for every visitor | Calculate once and store the result
::

`EXPLAIN` shows what the database really does ([more](query-optimization.html)). Often this step alone is enough for a year.

## Step 2: Remember the answers (cache)
Most people look at the same few recipes. Keep these in memory.

::flow Ask the cache first
App:s@0,0 | Redis:cache@1,0 | Database:db@1,1
App > Redis: 1. is it there?
App > Database: 2. only if not
Database +> Redis: 3. keep it
::

The important number is the **hit rate**: how many questions the cache can answer.

::bars Of 28,000 per second, so many still reach the database
90 of 100 answered by the cache | 2,800 | 2800 | hot
95 of 100 | 1,400 | 1400 |
99 of 100 | 280 | 280 | good
::

From 95 to 99 sounds like little. For the database it is five times less work.

**When the recipe changes:** write it to the database, then **delete** the copy. Plus an end time (say 10 minutes) in case the deleting fails. Why delete and not overwrite? With two changes at the same moment, the older one could win in the cache ([more](cache-invalidation.html)).

**Not for the cache:** your bank balance, the price in the moment of paying, things that nobody asks for twice.

## Step 3: More copies of the database
What the cache does not know goes to *replicas*. All changes go to one leader. The copies follow and answer readers.

::flow One writes, many read
Changes:p@0,1 | Leader:hl@1,1 | Copy 1:db@2,0 | Copy 2:db@2,1 | Copy 3:db@2,2 | Readers:c@3,1
Changes => Leader
Leader > Copy 1
Leader > Copy 2
Leader > Copy 3
Readers +> Copy 1
Readers +> Copy 2
Readers +> Copy 3
::

The copies are a bit late, mostly some milliseconds, under pressure seconds. Then this happens:

::seq "My new photo is gone!"
Anna | Leader | Copy
0>1: here is my new photo
1+>0: saved
0>2: show my page
2=>0: the old photo
1>2: the change arrives now
::

::stack Three cures ([more](replication.html))
cols: Cure | Note
{good} After a change, read from the leader for some seconds | Simple. Only for the person who changed something
{good} Your own things always from the leader, others from the copies | Also simple
{plain} A copy that is too far behind gets no readers | Needs somebody who measures it
::

## Step 4: Do not even let them come to you
Pictures, scripts, and pages that look the same for everybody: put them on a [CDN](cdn.html), near the reader. The browser keeps things too.

::stack What the server writes on the answer
cols: Thing | `Cache-Control` | Meaning
{good} `logo.8f3a.png` | `max-age=31536000, immutable` | Keep it a year. A new logo gets a new name
{ip} Recipe page | `max-age=30, s-maxage=300` | Browser 30 seconds, CDN 5 minutes
{hot} "My shopping list" | `private, no-store` | Nobody may keep it
::

Is only a small corner personal ("Hello Anna")? Then keep the page for all and load the corner separately.

## Step 5: Do the work before anybody asks
If a page needs much calculation, do it when something is **written**, not each time it is read.

::flow The start page is ready before you open the app
New recipe:p@0,0 | Worker:s@1,0 | List of Cara:cache@2,0 | List of Ben:cache@1,1 | Ben opens the app:c@0,1
New recipe > Worker
Worker > List of Cara
Worker > List of Ben
Ben opens the app +> List of Ben: one read
::

The same with counts: do not count 90,000 likes for every visitor. Keep the number and add one ([counting](counting.html)). For people with millions of followers it needs a mix ([fan-out](fanout.html)).

## All layers together
::steps 28,000 per second start, 300 arrive
Browser and CDN | 70 of 100 are answered here. **8,400** go on | very near
Memory of the app server | A few hundred favourites, for 2 seconds. **6,300** go on | no network
Redis | 95 of 100 of the rest. **315** go on | under 1 ms
Copies of the database | The rest | some ms
Leader | Only what must be exactly right |
::

Each layer is one more place where something **old** may lie. So say for each one how old it may be:

::stack How old, and how it gets new
cols: Layer | At most so old | It gets new by
{plain} Browser | `max-age` | End of time, or a new name
{tcp} CDN | `s-maxage` | End of time, or you delete it there
{plain} App memory | 2 seconds | End of time
{good} Redis | Mostly nothing | Deleting after a change, plus an end time
{ip} Copy of the database | Milliseconds, sometimes seconds | The leader sends it
::

## Three traps of the cache
::stack When the cache itself is the problem ([more](cache-problems.html))
cols: Trap | Cure
{hot} The favourite runs out, and 5,000 ask the database at once | Only one may fetch it, the others get the old one. Refresh favourites early
{hot} A thousand entries run out in the same second | Add a random part to each end time
{hot} One star is on one cache server, and this server burns | [Hot key](hot-keys.html): several copies, or keep it in the app for a second
{plain} Somebody asks for things that do not exist | Remember also "not there", for a short time
::

## The official words
| They say | It means |
| **Read heavy** | Far more reading than writing |
| **Replication lag** | The copy is a little behind |
| **N+1 problem** | One question for the list, and one more for each line |
| **Negative caching** | Also remember "there is nothing" |
| **Stale while revalidate** | Give the old copy now, fetch the new one behind it |
| **Precomputation (materialized view)** | Work it out before anybody asks |
| **Event driven invalidation** | A change sends a message, and the copy goes |

## In the interview
::steps Say it in this order
Ask | How many reads for one write? How many per second at the peak? How old may it be? Is it the same for everybody?
Calculate | Is one database enough?
Cache | What, for how long, how do you delete it, and which hit rate do you expect?
Copies of the database | And what you do about "my photo is gone"
CDN | For everything that is the same for all
The traps | Stampede and hot key
::

!! At 28,000 reads per second with a 95% hit rate, only 1,400 reach the database. That fits on one leader with two replicas.
!! After a user writes, I read that user's data from the leader for a few seconds, so nobody sees an old version of the own change.
!! For each layer I say how stale it may be: the CDN five minutes, the app memory two seconds, the profile not at all.

?? Why do you check the queries first, before adding a cache?
A missing index or 21 questions instead of one can be cured without any new machine, and the cache would only hide it.
?? The hit rate falls from 99% to 98%. Is that important?
Yes. Twice as many questions reach the database.
?? Why delete the copy after a change and not write the new value into it?
When two changes meet, the older value could be written last and stay. After deleting, the next reader fetches what is really in the database.
?? A user changes the own name and still sees the old one. Why?
The page was read from a copy that was a bit behind. Read own data from the leader for a moment.
?? What must never lie on a CDN?
Anything that differs from person to person, like a cart or an account page.
