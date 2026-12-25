title: Cache warming: filling it before the guests come
sum: An empty cache helps nobody. What happens in the first minutes, how to fill it in time, and how not to break the database while doing so.
words: cache warming cold cache warm preload static historical predictive new node scale out thundering herd coalescing ttl refresh hit ratio fill rate readiness launch
---
A cache is only useful when the right things are in it. After a restart it is empty: every question is a miss, and everything goes to the database. This is a **cold cache**. Filling it on purpose beforehand is called **warming**.

> ex: The bakery at six in the morning|If the baker only starts when the first customer orders, everybody waits. So the ovens run from four o'clock, with the bread that sold best last week.

## How bad is a cold cache?
Your shop gets 8,000 requests per second, and 98% are normally answered by the cache.

::bars Questions that reach the database, per second
Warm, 98% hits | 160 | 160 | good
Cold, 0% hits | 8,000 | 8000 | hot
::

**Fifty times more**, from one second to the next. A database made for 1,000 questions per second does not survive that. And it gets worse: because it is slow now, the cache fills slowly, so it stays cold for longer.

::plot The same restart, cold and warmed
x: minutes after the restart
y: questions per second at the database
xt: 0, 2, 4, 6, 8, 10
yt: 0, 2000, 4000, 6000, 8000
line Cold [hot]: 0 8000, 1 6100, 2 4600, 3 3500, 4 2700, 6 1700, 8 1100, 10 1000
line Warmed before [good]: 0 700, 1 480, 2 350, 4 220, 6 180, 8 160, 10 160
::

## When does it pay?
If you can **guess** what will be wanted:

- A shop: the 1,000 best sellers before the sale begins.
- News: the front page and its articles.
- Films: the ones that come out today.

If everybody asks for something different, warming helps little.

## Where do you get the list from?
::stack Three ways to know what to load
cols: Way | The list is | Good when | Danger
{tcp} **Fixed** | Written by hand: start page, settings, top categories | These things hardly change | Gets old and nobody notices
{ip} **From yesterday** | The most asked keys of the last day, from the logs | Every day is similar | Today is different
{app} **From the calendar** | What will be wanted: "concert tickets, 10 o'clock" | You know the event | The guess is wrong
::

## How it runs
::steps First fill, then open the door
The new server starts | It does not take visitors yet
It reads the list | For example the 5,000 most wanted keys
It loads them, slowly | 200 per second, so that the database hardly notices
It says "ready" | Only now the load balancer sends people
The rest fills by itself | With every normal miss
::

::seq The door stays closed until it is warm
Load balancer | New server | Cache | Database
0>1: are you ready?
1=>0: not yet
1>3: the 5,000 favourites, 200 per second
3>1: here
1>2: keep them
0>1: are you ready?
1+>0: yes
0+>1: visitors || and most of them are hits
::

## A new machine joins the cache
You go from 8 cache machines to 9. With [consistent hashing](consistent-hashing.html) the new one takes over about one ninth of the keys. But it is **empty**, so all of these are misses at once.

::cells Who holds which keys?
row Before: 1:ok, 2:ok, 3:ok, 4:ok, 5:ok, 6:ok, 7:ok, 8:ok
row After: 1:ok, 2:ok, 3:ok, 4:ok, 5:ok, 6:ok, 7:ok, 8:ok, 9 empty:hot
note: 11% of all questions suddenly miss
::

Three ways to help it:
- Copy the keys over from the old owners before it takes part.
- Let it take part slowly: first 10% of its share, then 30%, then all.
- For some minutes, ask the **old owner** on a miss before asking the database.

And add machines one by one, not five at the same time.

## Keep it warm
Popular entries end too, when their [lifetime](cache-invalidation.html) is over. Then a thousand requests miss at the same moment ([stampede](cache-problems.html)). So a small program renews the most wanted ones **before** they end:

::lanes Renewed at 80% of its life, so it is never missing
x: 0, 2 min, 4 min, 6 min, 8 min, 10 min, 12 min
lane Not renewed :: 0-5 there:ok; 5-6 missing!:hot
lane Renewed :: 0-4 there:ok; 4-6 fresh copy:cool
::

When you load thousands of entries together, give each a slightly different lifetime. Otherwise they all end together, too.

## Do not overdo it
::flow Warming with too much makes things worse
Warm-up job:s@0,1 | Database, overloaded:bad@1,0
Cache:cache@1,1 | Real favourites thrown out:bad@2,1
Warm-up job => Database, overloaded: 1 million reads
Warm-up job > Cache: hardly wanted
Cache => Real favourites thrown out
::

- Load only what is really asked for. The first 1% of the keys often gets more than half of the questions.
- Load it slowly.
- Stop the warm-up when the database gets slower.

## Did it help?
| Look at | Good sign |
| Hit rate in the first minutes | Starts high instead of at zero |
| Questions at the database after a restart | No mountain |
| How many warmed entries were really read | Most of them. If only 5%, the list is bad |
| How long the warm-up takes | Shorter than you can wait for a new server |

## The official words
| They say | It means |
| **Preloading** | Filling the cache before the first user comes |
| **Thundering herd** | Thousands of misses run to the database at the same moment |
| **Request coalescing** | Many people with the same question wait for one answer |
| **Predictive warming** | Guessing what will be asked, from what was asked before |
| **Refresh ahead** | Renewing a popular copy shortly before its time is over |
| **Readiness check** | A new server gets users only when its cache is warm |

!! After a restart the cache is cold and everything hits the database. So I load the favourites before the server takes traffic.
!! The list comes from yesterday's most asked keys, and I load them slowly.
!! A new cache machine is empty as well. I let it take its share step by step.
?? 8,000 requests per second, 98% hits. How many reach the database when the cache is empty, and how many when it is warm?
8,000 when empty, 160 when warm. Fifty times more.
?? Where can the list of favourites come from?
A fixed list, yesterday's logs, or the calendar of coming events.
?? Why should the warm-up be slow?
It reads from the database itself. Too fast, and it causes the very problem it should prevent.
?? Why does adding a new cache machine cause misses?
It takes over a part of the keys but holds none of them yet.
?? Why give the warmed entries slightly different lifetimes?
Otherwise they all end at the same moment, and everything is cold again.
