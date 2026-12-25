title: Five ways to fill a cache
sum: Who fetches the data on a miss, and where does a change go first? Two questions, five answers, and what each one costs you.
words: cache aside lazy loading read through write through write behind write back write around strategies database consistency stale dirty entries flush combine
---
You have a [cache](caching.html) and a database. Now somebody must decide two things:

- **Reading:** if the cache has nothing, who goes to the database? The program, or the cache itself?
- **Writing:** where does a new price go first? Into the database, the cache, or both?

> ex: The kitchen shelf|Oil and salt stand on the shelf, everything else is in the cellar. Do you go down yourself when something is missing (cache aside), or does somebody do it for you (read through)? And after shopping: do you fill the shelf and the cellar (write through), only the shelf and carry it down in the evening (write back), or straight to the cellar (write around)?

## Reading, way 1: cache aside
The program does everything itself. This is the most used way of all.

::seq A miss. The program does the walking
App | Cache | Database
0>1: product 7?
1=>0: nothing here
0>2: product 7?
2>0: lamp, 30
0+>1: keep it for 10 minutes || for the next one
::

```
value = cache.get("product:7")
if value is None:
    value = database.read(7)
    cache.set("product:7", value, ttl=600)
return value
```

And for a change: first the database, then **delete** the entry. The next reader fetches the new value ([why delete and not update](cache-invalidation.html)).

- Good: only things that somebody asked for are stored. If the cache dies, the program still works, only slower. Any simple store will do.
- Bad: the first one always waits. And these lines are needed in every place that reads.

## Reading, way 2: read through
The program talks only to the cache. On a miss the **cache** goes to the database.

::seq The program does not even know that there is a database
App | Cache | Database
0>1: product 7?
1>2: product 7?
2>1: lamp, 30
1: keeps it
1+>0: lamp, 30
::

Good: clean, short programs, and the cache can make sure that only one question goes to the database even if a thousand wait. Bad: the cache must know how to read **your** data, so you need a library or a product that can do it.

## Writing, way 1: write through
A change goes through the cache into the database, and you wait for both.

::seq Both are always equal
App | Cache | Database
0>1: price 25
1>2: price 25
2+>1: saved
1+>0: done
::

Good: what was just written is already in the cache, and it is right. Bad: every write waits for two, and you also store things that nobody will ever read.

## Writing, way 2: write back (also called write behind)
The cache says "done" at once and carries the changes to the database **later**, many together.

::seq 250 likes become one write
App | Cache | Database
0>1: plus 1 like
1+>0: done || in under a millisecond
0>1: plus 1 like
1+>0: done
wait 1: collects for one second
1=>2: plus 250 likes
::

Good: the quickest writes, and the database breathes. Bad: if the cache dies within that second, the changes are **gone**, although the user has seen "done". So never for money or orders.

## Writing, way 3: write around
The change goes only to the database. The cache hears nothing about it.

::flow Past the cache
App:s@0,0 | Cache:cache@1,0
Database:db@1,1
App ~> Cache: only for reading
App > Database: writes
::

Good for things that are written once and hardly read again, such as logs or old invoices: they do not push useful entries out. Bad: right after a write the first read is a miss, and if an old copy was in the cache, it stays there until its time is over.

## All five in one look
The price changes from 30 to 25. Just after that somebody reads it, and later somebody pulls the plug of the cache:

::stack What happens in the same story
cols: | How long the write takes | The next read shows | Plug pulled
{good} **Cache aside**, with delete | Database | 25, after a miss | Nothing lost
{ip} **Write through** | Cache + database | 25, at once | Nothing lost
{hot} **Write back** | Cache only | 25, at once | The last changes are lost
{plain} **Write around** | Database | Perhaps still 30 | Nothing lost
::

::bars Time until the program hears "done" (cache 1 ms, database 10 ms)
Write back | 1 ms | 1 | good
Cache aside, write around | 10 to 11 ms | 11
Write through | 11 ms | 11
::

## You combine one of each
A reading way and a writing way make a pair. Common pairs:

| Pair | For |
| Cache aside + delete on change | Nearly every web app |
| Read through + write through | You want simple programs and fresh data |
| Read through + write back | Counters, views, likes, game scores |
| Cache aside + write around | Logs, archives: written often, read rarely |

## How to choose
::flow Look at how the data is used
Are the last seconds allowed to get lost?:hl@0,0 | Write back:ok@2,0
Is it read right after it was written?:s@0,1 | Write through:ok@2,1
Is it hardly ever read?:s@0,2 | Write around:ok@2,2
Cache aside:ok@0,3
Are the last seconds allowed to get lost? > Write back: yes, and many writes
Are the last seconds allowed to get lost? > Is it read right after it was written?: no
Is it read right after it was written? > Write through: yes
Is it read right after it was written? > Is it hardly ever read?: no
Is it hardly ever read? > Write around: yes
Is it hardly ever read? > Cache aside: no
::

And always ask: **what if the cache is down?** With cache aside the program goes to the database by itself. With the others the cache stands in the way, so it needs a second machine.

## The official words
| They say | It means |
| **Cache aside (lazy loading)** | The app asks the cache, then the database, and fills the cache itself |
| **Stale data** | A copy that is no longer right |
| **Dirty entry** | Changed in the cache, not yet saved in the database |
| **Flush** | Saving the dirty entries |

!! I start with cache aside and delete on change. It is simple, and a dead cache does not stop the app.
!! Write through is always fresh but slow to write. Write back is quick but can lose the last changes.
!! Before I choose, I ask how often it is read, how often written, and how much may get lost.
?? What is the difference between cache aside and read through?
Who fetches on a miss: the program itself, or the cache.
?? Why is write back dangerous for payments?
The user hears "done" before the database knows it. If the cache dies then, the payment is gone.
?? When does write around make sense?
For data that is written often and read rarely. It keeps the cache free for useful things.
?? After "write through", why is the next read a hit?
Because the new value went into the cache on its way to the database.
?? Your cache is down for five minutes. Which way of reading still works without extra effort?
Cache aside. The program simply asks the database, slower but correct.
