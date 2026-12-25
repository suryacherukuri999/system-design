title: Cache invalidation: getting rid of old copies
sum: The price has changed, but the cache still shows the old one. Lifetimes, deleting, version names and events, and why the order of two small steps matters.
words: cache invalidation stale ttl delete update order race condition key versioning event driven cdc pub sub multi layer browser cdn redis tags surrogate keys freshness safety net
---
A copy is quick, but a copy gets old. The price in the database is 25 now, and the cache still says 30. Making the old copy go away at the right time is called **invalidation**, and it is one of the classic hard things in computing.

::flow The truth has moved on, the copies have not
Database, price 25:db@0,1 | Redis, 30:bad@1,0 | Server memory, 30:bad@1,1 | CDN, 30:bad@1,2 | Browser, 30:bad@2,2
Database, price 25 -- Redis, 30
Database, price 25 -- Server memory, 30
Database, price 25 -- CDN, 30
CDN, 30 -- Browser, 30
::

> ex: The menu in the window|The cook changes a price. The menu on the table is new, but the one in the window, the one at the hotel next door and the photo on your phone still show the old one. The more copies, the harder it gets.

## Why is it hard?
::steps Four reasons
Two separate steps | Database and cache are two systems. Between the two steps anything can happen
Many at the same time | One reads while another one writes
Many copies | In each server, in Redis, in the CDN, in each browser
Many forms | The price is also inside "all lamps, page 1" and inside "today's offers"
::

## Way 1: a lifetime (TTL)
Every entry ends by itself, for example after 60 seconds. Nobody has to do anything. The only question: **how long?**

A longer life means more hits, but the gain gets small very quickly. For one entry that is read twice per second:

::plot Hits for different lifetimes, two reads per second
x: lifetime in seconds
y: hits in percent
xt: 0, 10, 20, 30, 40, 50, 60
yt: 0, 25, 50, 75, 100
line : 0 0, 1 67, 2 80, 5 91, 10 95, 20 97.6, 30 98.4, 45 98.9, 60 99.2
mark 20 97.6 b: 5 seconds give 91%, 20 seconds give 98%
::

So even a **few seconds** help a lot for popular things. That is a very useful sentence in an interview.

| Data | Typical lifetime |
| List of countries | 1 day |
| Product text | 10 minutes |
| News page | 30 seconds |
| Sports score | 2 seconds |

## Way 2: delete it when it changes
Whoever changes the database also deletes the entry. The next reader fetches the new value.

### Delete, do not update
::seq Why writing the new value is risky
App 1 | App 2 | Cache | Database
0>3: price 25
1>3: price 20 || the last one, so 20 is right
1>2: price 20
0=>2: price 25 || was slower on the way
2!: 25 stays, but 20 is right
::

With two **deletes** the order does not matter: gone is gone.

### The database first, then the cache
The other way round goes wrong easily:

::seq Wrong order: cache first
Writer | Reader | Cache | Database
0>2: delete the price
1>2: price?
2>1: nothing here
1>3: price?
3>1: 30 || still the old one
1=>2: keep 30
0>3: price 25
2!: 30 stays in the cache
::

If the database is changed first, a reader who comes in between sees 30 for a few milliseconds more, and then the entry is deleted. That is harmless. (A very rare race is left, see [cache problems](cache-problems.html). The lifetime heals it.)

> tip: Always both|Delete on change **and** a lifetime. If one delete gets lost because the network hiccups, the lifetime repairs it.

## The price is in more than one place
Product 7 changes. Which entries contain it?

::flow One change, many entries
Product 7:hl@0,1
"product 7":cache@1,0 | "lamps, page 1":cache@1,1 | "offers today":cache@1,2 | "search: lamp":cache@1,3
Product 7 > "product 7": easy
Product 7 > "lamps, page 1"
Product 7 > "offers today"
Product 7 ~> "search: lamp": who thinks of this?
::

Three cures:
- **Store numbers, not copies.** The list holds only "7, 12, 15", and each product has its own entry. Then only one entry must go.
- **Labels (tags).** Each entry gets labels like `product-7`. Then you say: "delete everything with the label product-7". Many CDNs can do this.
- **Accept it.** Give lists a short life, 30 seconds, and only delete the product itself.

## Way 3: put a version into the name
How do you delete 10,000 entries of a list at once? You do not. You change the **name**:

::cells The number in the name goes up. Nobody asks for the old names any more
row Version 41: lamps:v41:page1:dim, lamps:v41:page2:dim, lamps:v41:page3:dim
row Version 42: lamps:v42:page1:new, lamps:v42:page2:new, lamps:v42:page3:new
note: the old ones are never read again and leave by themselves
::

You keep one small entry, "the current version of lamps is 42". A change only counts it up. The same trick is used for files in the browser: `app.7f3a.js` never changes, a new version gets a new name.

## Way 4: let events do it
In a large system the service that changes the price does not know who keeps copies. So it says "product 7 has changed", and everybody cleans up at home:

::flow The database's own list of changes sets it off
Database:db@0,1 | Changes:q@1,1
Redis:cache@2,0 | Memory of all servers:cache@2,1 | CDN:hl@2,2
Database > Changes: CDC
Changes > Redis: delete
Changes > Memory of all servers: delete
Changes > CDN: purge
::

Best read directly from the database's list of changes ([change data capture](change-data-capture.html)). Then no change is forgotten, even if somebody repairs a price by hand. Two rules: a message may come twice (deleting twice does no harm) and may be late (so keep a lifetime).

## Each layer needs its own way
::stack From near to far
cols: Where | How you get rid of a copy
{tcp} Memory of a server | A very short life, 5 to 30 seconds, plus a message to all servers
{ip} Redis | Delete on change, life of minutes as a safety net
{app} CDN | Purge by address or label, or a new file name
{hot} Browser | **You cannot reach it.** So: short life, or a new file name
::

## How fresh must it be?
Not everything old is a mistake. Ask the business, not the computer:

::stack How bad is an old value?
cols: | Example | Way
{hot} Must be right | Password, blocked account, balance before paying | Do not cache, ask the database
{eth} Some seconds | Stock, price, permissions | Delete on change + short life
{ip} Some minutes | Product text, profile | Delete on change or just a lifetime
{good} Hours | Country list, old articles | A long lifetime
::

> warn: A high hit rate does not mean "correct"|A cache can answer 99% of the questions, and all of them wrong. Take a small sample every minute, compare it with the database, and count the differences.

## The official words
| They say | It means |
| **Stale data** | A copy that is older than the truth |
| **Freshness** | How old a copy may be before it is a problem |
| **Event driven invalidation** | A message about each change tells the cache what to delete |
| **Race condition** | Two things happen at the same time, and the order decides the result |
| **Versioned key** | The number is part of the name, so a new version has a new name |
| **Multi level cache** | Browser, CDN, Redis: every level must hear about the change |
| **Surrogate key (cache tag)** | A label on many pages, to delete them all with one call |

!! When something changes, first the database gets the new value, then I throw the cache entry away. A lifetime helps if that second step gets lost.
!! Even a lifetime of a few seconds catches most reads of a popular entry.
!! For whole groups I put a version into the key, because nobody can delete 10,000 entries at the same moment.
?? Why delete an entry instead of writing the new value?
Two writers can arrive in the wrong order and leave the older value. With deleting, the order does not matter.
?? Why must the database be changed before the cache entry is deleted?
Otherwise a reader can fetch the old value in between and put it back into the cache.
?? How can you make 10,000 entries invalid with one small step?
Put a version number into their names and count it up.
?? You changed a picture, but some users see the old one for a week. Why?
It is in their browsers, which you cannot reach. Give the file a new name.
?? What is the lifetime good for if you delete on every change?
It is the safety net for a lost message or a rare race.
