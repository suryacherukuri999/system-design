title: Cache eviction: who must leave?
sum: The cache is full and something new comes. LRU, LFU, FIFO and friends, each with a small picture, a fair comparison, and how to see whether your choice works.
words: eviction policy lru lfu fifo mru random ttl least recently used least frequently used approximated lru redis maxmemory allkeys volatile admission tinylfu cache pollution scan resistance hash map linked list
---
Memory is small and expensive. So one day the cache is full, and a new entry wants in. Then there are two ways: refuse the new one, or throw an old one out. The rule for that is the **eviction policy**.

> ex: Your desk|The desk is full and you need space for a new book. Do you put away the one you have not touched for longest? The one you have opened least often? Or simply the one that lies at the bottom? A good guess means you will not have to fetch it again tomorrow.

## Two reasons to go
::stack Expired or evicted?
cols: | Expired | Evicted
{tcp} Why | Its time is over (TTL) | The memory is full
{ip} Was the value still good? | No, perhaps too old | **Yes!** It just had bad luck
{app} You want | That it happens on time | That it happens rarely
::

## LRU: out goes what was not used for longest
**L**east **r**ecently **u**sed. Whatever is asked for moves to the front. Whoever is last must go.

::cells Room for three. Newest use on the left
row Start: C, B, A
row Ask for A: A:ok, C, B
row Put in D: D:new, A, C, B:hot
row Ask for C: C:ok, D, A
row Put in E: E:new, C, D, A:hot
brace 3: has to leave
::

Why it works: what you used a minute ago, you will probably use again soon.

**How is it built?** With two things that know each other, so that every step takes the same tiny time, no matter how large the cache is:

::flow A table to find, and a chain to know the order
Table, key to place:db@0,1
Front, newest:ok@1,0 | Middle:s@1,1 | End, oldest:bad@1,2
Table, key to place > Front, newest
Table, key to place > Middle
Table, key to place > End, oldest
Front, newest <> Middle
Middle <> End, oldest
::

**Its weak spot:** somebody reads everything once, for example a nightly report over a million products. Each of these is "just used", and all the good entries fly out.

::cells One long walk through rarely used things
row Before: hit 1:ok, hit 2:ok, hit 3:ok, hit 4:ok
row Report runs: x901:hot, x902:hot, x903:hot, x904:hot
note: the four favourites are gone, for things nobody asks for again
::

Better systems let new entries wait in a small front room first. Only who is asked for a **second** time gets into the good room.

## LFU: out goes what was used least often
**L**east **f**requently **u**sed. Each entry has a counter.

::cells Room for three. The number is how often it was asked for
row Start: A 90, B 12, C 3
row Ask for C: A 90, B 12, C 4:ok
row Put in D: A 90, B 12, D 1:new, C 4:hot
brace 3: has to leave
::

A nightly report does no harm here: things with one use are the first to go. **Its weak spot** is old fame. The star of last month has 90 points and stays, although nobody wants it any more. So good systems let the counters **shrink** with time.

## Which one wins? A fair race
I let a program ask 200,000 times for 10,000 things, some popular, most not. The cache holds 500.

::bars Hits when the favourites stay the same
LFU | 54% | 54 | good
LRU | 45% | 45
First in, first out | 41% | 41
Random | 41% | 41
::

::bars Hits when halfway through all favourites change
LRU | 45% | 45 | good
First in, first out | 41% | 41
Random | 41% | 41
LFU, counters never shrink | 35% | 35 | hot
::

So: **LFU** if the same things are popular for a long time, **LRU** if fashion changes quickly. In doubt LRU.

## The simple ones
::stack Three more rules
cols: Rule | Who leaves | When
{tcp} **FIFO** | Who came first, no matter how popular | Very simple, little to remember
{ip} **Random** | Anybody | Surprisingly good, and costs nothing
{app} **MRU** | Who was used **last** | You walk through a list from start to end again and again
::

Redis takes a clever middle way. Keeping a perfect order for millions of keys costs memory, so it picks **five at random** and throws out the oldest of the five. That is nearly as good as real LRU.

## And the lifetime (TTL)?
A TTL is not a rule for a full cache. It makes sure that nothing gets too old. Use **both**: a TTL for freshness and LRU for a full memory. In Redis you also say **who may be thrown out**:

| Setting in Redis | Who may leave | Rule |
| `allkeys-lru` | Any key | Not used for longest |
| `allkeys-lfu` | Any key | Used least often |
| `volatile-lru` | Only keys that have a TTL | Not used for longest |
| `volatile-ttl` | Only keys that have a TTL | Who would end soonest |
| `noeviction` | Nobody: writes fail | Good if Redis is your store, not a cache |

> warn: A trap|With `volatile-lru` and no TTL on your keys, nothing may be thrown out. The memory is full, and every write fails.

## Size matters too
One entry of 10 MB takes the place of 10,000 small ones.

::cells The same memory
row One large thing: 10 MB report:hot
row Many small ones: 1 KB:ok, 1 KB:ok, 1 KB:ok, 1 KB:ok, ... 10000 of them:ok
::

So set the limit in bytes, not in entries, and keep very large things somewhere else (a [CDN](cdn.html) or [object storage](object-storage.html)).

## Should it come in at all?
The other half of the question. If a rarely wanted thing pushes out a favourite, the cache gets **worse**. A clever door keeper compares: "Is the new one asked for more often than the one it would push out?" If not, it stays outside. For this it counts roughly with very little memory ([count-min sketch](count-min-sketch.html)).

## Does it work? Look at two numbers
::plot The hit rate is what counts, but look at both
x: hour of the day
y: percent, or thousand evictions per minute
xt: 0, 4, 8, 12, 16, 20, 24
yt: 0, 25, 50, 75, 100
line Hit rate [good]: 0 94, 2 93, 3 72, 4 74, 5 85, 7 92, 12 94, 16 95, 20 95, 24 95
line Evictions [hot]: 0 5, 2 6, 3 42, 4 36, 5 15, 7 8, 12 6, 16 5, 20 6, 24 6
mark 3 42 r: the nightly report
::

- **Hit rate:** the higher the better. Look at each kind of key on its own.
- **Evictions per minute:** many evictions and a low hit rate mean the cache is too small, or the wrong things come in.

## The official words
| They say | It means |
| **LRU (least recently used)** | Throws out what nobody has asked for the longest time |
| **LFU (least frequently used)** | Throws out what was asked for the fewest times |
| **Hash map and linked list** | The two parts that make LRU quick: find at once, move at once |
| **Approximated LRU** | Redis looks at a few entries by chance and throws out the oldest of them |
| **maxmemory policy** | The setting in Redis for what happens when the memory is full |
| **Admission policy** | Decides who may come in at all. TinyLFU works this way |
| **Cache pollution** | Things asked for only once push out the good ones |
| **Scan resistance** | One long read through everything does not push out the good ones |

!! I start with LRU, because what was used just now is likely to be used again.
!! LFU is better when the same things stay popular, but its counters must shrink with time.
!! A TTL is for freshness and eviction is for full memory. I use both.
?? What is the difference between expired and evicted?
Expired: the time is over. Evicted: the memory was full, although the value was still good.
?? How can LRU find and move an entry in the same tiny time every time?
A table points to each entry, and the entries form a chain that knows the order.
?? A nightly report reads a million rows. What does it do to an LRU cache?
It pushes all the favourites out for things nobody asks for again.
?? Why must LFU counters shrink?
Otherwise yesterday's stars stay for ever, although nobody asks for them.
?? Redis has the rule volatile-lru, and your keys have no TTL. What happens when the memory is full?
Nothing may be thrown out, so writes fail.
