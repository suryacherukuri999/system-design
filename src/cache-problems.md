title: When caches go wrong
sum: Stampede, penetration, avalanche, hot keys and old data. What each accident looks like, and the usual protection.
words: cache stampede thundering herd dogpile single flight lock penetration bloom filter avalanche jitter ttl hot key big key stale data race cold start warm up stale while revalidate negative caching
---
A cache makes a system quick, and the system gets used to it. The database is then only built for the small rest. If the cache suddenly does not help, everything falls on the database at once.

::stack Five accidents
cols: Name | What happens | What helps
{hot} **Stampede** | One popular entry ends, and a thousand requests run to the database | Only one may fetch
{eth} **Penetration** | People ask for things that do not exist | Remember "does not exist"
{app} **Avalanche** | Very many entries end at the same moment | Different lifetimes
{tcp} **Hot key** | One entry is too popular for one machine | Several copies
{ip} **Old data** | Cache and database disagree | Delete on change, short lifetime
::

## 1. Stampede: everybody runs at once
The start page is in the cache and is read 1,000 times per second. Its lifetime ends. Fetching it anew takes 1 second. In that second 1,000 requests find nothing, and all of them ask the database.

::flow A thousand times the same heavy question
1,000 requests:c@0,0 | Cache, empty:bad@1,0 | Database, overloaded:bad@2,0
1,000 requests > Cache, empty: start page?
Cache, empty => Database, overloaded: 1,000 times
::

### Help 1: only one may fetch
The first one takes a lock, the others wait for its result. This is called **single flight**.

::seq One fetches, the others wait a moment
Request 1 | Request 2 | Cache | Database
0>2: start page?
2=>0: nothing, but you get the lock
1>2: start page?
wait 1: somebody is fetching it
0>3: start page
3>0: here it is
0>2: keep it
2+>1: here it is
::

### Help 2: give the old one, fetch a new one in the background
Nobody waits. Browsers and CDNs know this as `stale-while-revalidate`.

::lanes The lifetime has a soft end and a hard end
x: 0, 1 min, 2 min, 3 min, 4 min, 5 min, 6 min
lane Entry :: 0-5 fresh:ok; 5-6 old, but still used:warm
lane Background :: 5-6 fetch a new one:cool
mark 5: soft end
mark 6: hard end
::

### Help 3: renew early
Shortly before the end, a few requests chosen by chance already fetch a new copy. So the end is never reached.

## 2. Penetration: asking for what is not there
Somebody asks for product -1, or for random numbers. It is not in the cache. It is not in the database either, so nothing is stored, and the next request goes all the way again. Attackers do this on purpose.

::seq The cache never helps
Attacker | Cache | Database
0>1: product 99999?
1=>2: I do not have it, do you?
2=>0: does not exist || nothing is stored
0>1: product 99999?
1=>2: I do not have it, do you?
::

| Help | How |
| **Remember "nothing"** | Store "99999 does not exist" for one minute |
| **Check first** | Refuse ids that cannot be right (negative, wrong form) |
| **Bloom filter** | A tiny list that knows "surely not there". See [storage](storage-engines.html) |

::flow A Bloom filter in front
Request:c@0,0 | Bloom filter:hl@1,0 | Cache, then database:cache@2,0
Does not exist:x@1,1
Request > Bloom filter
Bloom filter > Cache, then database: maybe there
Bloom filter => Does not exist: surely not
::

## 3. Avalanche: everything ends together
At 9:00 you fill the cache with 100,000 products, each for exactly one hour. At 10:00 all of them end in the same second.

::plot Questions per second that reach the database
x: time
y: per second
xt: 0=9:00, 60=10:00, 120=11:00
yt: 0, 2000, 4000, 6000, 8000
line all end together [hot]: 0 300, 58 300, 60 8000, 64 7000, 68 300, 118 300, 120 8000
line lifetimes differ: 0 300, 20 450, 40 500, 60 550, 80 520, 100 500, 120 520
::

Help: give every entry a **slightly different** lifetime, for example 60 minutes plus or minus 10. This random part is called **jitter**.

::lanes With jitter the ends are spread out
x: 9:00, 9:20, 9:40, 10:00, 10:20
lane Lamp :: 0-2.6 52 minutes:ok
lane Pen :: 0-3.4 68 minutes:ok
lane Book :: 0-3 60 minutes:ok
::

The other avalanche: **the cache itself dies.** Protection: copies of the cache (Redis with followers), a limit on how many requests may reach the database, and a simple answer for the rest ("try again in a moment").

## 4. Hot key: one entry is too popular
The final of the world cup. One key, `score:final`, is read a million times per second. All these requests hit the **one** cache machine that holds it. More machines do not help, because a key lives on only one.

::flow Several copies under slightly different names
Server 1:s@0,0 | score:final copy 1:cache@1,0
Server 2:s@0,1 | score:final copy 2:cache@1,1
Server 3:s@0,2 | score:final copy 3:cache@1,2
Server 1 > score:final copy 1
Server 2 > score:final copy 2
Server 3 > score:final copy 3
::

Even simpler: each server keeps this one value in its **own memory** for one second. Then 200 servers ask only 200 times per second, not a million times.

**Big key:** a cousin of this problem. One entry of 50 MB blocks the cache for a moment each time it is read. Cut it into small parts.

## 5. Old data: a race between reader and writer
Even with "change the database, then delete the entry" an old value can sneak in, if the reader is very slow:

::seq The slow reader puts the old price back
Reader | Cache | Database | Writer
0>1: price?
1>0: nothing here
0>2: price?
2>0: 30
3>2: new price 25
3>1: delete the price
0=>1: keep 30 || too late, 30 is old
::

It is rare, but in a large system it happens every day. So:
- Always set a lifetime. Then the mistake heals by itself.
- Delete a second time, some seconds later.
- Or let the database's stream of changes (**CDC**) do the deleting, in the right order.

## 6. Cold start
After a restart the cache is empty, and for a while everything is a miss.

::plot The hit rate climbs back slowly
x: minutes after the restart
y: hits in percent
xt: 0, 5, 10, 15, 20
yt: 0, 25, 50, 75, 95
line : 0 0, 1 20, 3 45, 5 62, 8 77, 12 88, 16 93, 20 95
::

Help: **warm up**. Fill the most wanted entries before the first user comes, and let traffic in step by step. How that works: [cache warming](cache-warming.html).

## How do you notice it?
- The hit rate falls **suddenly**, not slowly.
- The database gets many **identical** questions in the same second.
- The slowest 1% of the answers get much slower, in waves that fit your lifetimes, for example every 10 minutes.

## A short checklist
::steps For every cache you draw in an interview
Lifetime | How long? With a little chance in it (jitter)
Change | Who deletes the entry?
Miss | What if 1,000 requests miss at the same moment?
Nothing found | Do I remember that too?
Cache dead | Does the database survive?
::

## The official words
| They say | It means |
| **Cache stampede (thundering herd, dogpile)** | A popular copy runs out, and thousands ask the database at once |
| **Cache penetration** | Questions for things that do not exist pass the cache every time |
| **Cache avalanche** | Very many copies run out together, or the whole cache is gone |

!! Against a stampede: only one request fetches, the others wait or get the old value.
!! I add jitter to every TTL, so that entries do not end together.
!! I always say what happens when the cache is down: limit the requests, serve a simple answer, protect the database.

?? What is the difference between a stampede and an avalanche?
Stampede: one popular entry ends and everybody fetches it. Avalanche: very many entries end together, or the whole cache dies.
?? How do you protect against questions for things that do not exist?
Store "does not exist" for a short time, check the input, or put a Bloom filter in front.
?? Why does adding more cache machines not help with one hot key?
One key lives on one machine. You need copies of that key, or a small cache inside each server.
?? What is jitter?
A small random part in a time, so that many things do not happen at the same moment.
?? Why should a cache entry always have a lifetime?
Because one day a wrong or old value will get in. The lifetime removes it by itself.
