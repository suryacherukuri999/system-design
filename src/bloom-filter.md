title: Bloom filter: "surely not" or "maybe"
sum: A row of zeros and ones that remembers a billion things in 1.2 GB. Adding, asking, why it can be wrong only one way, and how to choose its size.
words: bloom filter bit array hash functions false positive false negative probability counting bloom filter scalable bloom filter lsm tree cassandra rocksdb one hit wonder cdn cache penetration username taken union size formula k hashes
---
A shop has 100 million products. Bots ask for products that do not exist: number 999999999, number 888888888 ... None of them is in the [cache](caching.html), so each question goes to the database, for nothing. Can something small say at once: "That does not exist"?

A list of all 100 million numbers in memory would do it, but it needs several GB. A **Bloom filter** does it with 120 MB. It allows itself one weakness: sometimes it says "maybe" although the thing is not there.

> ex: The doorman with a bad memory|He does not remember faces, only three things: hat, coat, shoes. Has anybody with a red hat, a blue coat and white shoes gone in? If not: you were surely not here. If yes: you were **probably** here, or three different people wore these things.

## How it works
It is only a long row of zeros, and a few [hash functions](consistent-hashing.html). A hash function turns a word into a number that always comes out the same.

### Adding
::flow "apple" turns on three lamps
apple:c@0,1
Hash 1:s@1,0 | Hash 2:s@1,1 | Hash 3:s@1,2
place 2:ok@2,0 | place 5:ok@2,1 | place 11:ok@2,2
apple > Hash 1
apple > Hash 2
apple > Hash 3
Hash 1 > place 2
Hash 2 > place 5
Hash 3 > place 11
::

::cells After "apple" (green) and "pear" (blue)
row Place: 0:dim, 1:dim, 2:dim, 3:dim, 4:dim, 5:dim, 6:dim, 7:dim, 8:dim, 9:dim, 10:dim, 11:dim
row Bit: 0, 0, 1:ok, 0, 1:cool, 1:ok, 0, 0, 1:cool, 0, 0, 1:ok
note: "pear" wanted the places 4, 8 and 11. Place 11 was already 1, so nothing changes there
::

The word itself is **not** stored. Only the lamps are on.

### Asking
Calculate the same three places and look:

::stack Three questions
cols: Word | Its places | Bits | Answer
{good} "plum" | 2, 6, 9 | 1, **0**, 0 | Surely not here
{tcp} "apple" | 2, 5, 11 | 1, 1, 1 | Maybe. (It is here)
{hot} "fig" | 4, 5, 8 | 1, 1, 1 | Maybe. (It is **not** here)
::

"fig" was never added. Its three lamps were turned on by others, by chance. This is a **false alarm** (*false positive*).

### Why "no" is always right
If "plum" had been added, all its three lamps would be on, because nobody ever turns one off. One lamp is off. So it was never added. There is no way around it.

::cells What the two answers mean
row Filter says: no:ok, maybe:warm
row Truth: surely not there:ok, probably there:warm
row Then you: stop here:ok, look it up:warm
::

So a false alarm never gives a wrong **result**. It only costs one look that was not needed.

## How large must it be?
Three things decide how often there is a false alarm: how many bits, how many things, how many hash functions.

::stack For each thing you add you need about
cols: False alarms | Bits per thing | Hash functions | For 1 billion things
{plain} 10% | 5 | 3 | 0.6 GB
{good} 1% | 10 | 7 | 1.2 GB
{plain} 0.1% | 14 | 10 | 1.8 GB
{plain} 0.01% | 19 | 13 | 2.4 GB
::

It does not matter how long the words are. A web address with 200 letters also needs 10 bits.

::bars Remember 1 billion web addresses
All addresses as text | about 80 GB | 80 | hot
Bloom filter, 1% false alarms | 1.2 GB | 1.2 | good
::

### Why not 50 hash functions?
- Too **few**: a single lamp that is on by chance is already a false alarm.
- Too **many**: each word turns on so many lamps that soon all are on.
- The best is when about **half** of the lamps are on.

::plot False alarms with 10 bits per thing
x: number of hash functions
y: false alarms in %
xt: 1, 3, 5, 7, 10, 14
yt: 0, 4, 8, 12
line False alarms: 1 9.5, 2 3.3, 3 1.7, 4 1.2, 5 0.94, 7 0.82, 10 1.0, 12 1.4, 14 2.0
mark 7 0.82 a: best near 7
::

The hash must be quick, and it must give the same result on every machine and after every restart. In practice two hashes are enough: the others are mixed from these two.

## When it gets too full
You planned for 1 million things and add 5 million. Then most lamps are on, and it says "maybe" to nearly everything. It does not break. It just becomes useless.

- **Build a new, larger one** from the real data.
- Or a **growing** filter: when the first one is full, put a second one beside it. Ask all of them.

## Taking something out
You cannot. If you turn off the lamps of "apple", place 11 goes dark, and "pear" is lost too. Then the filter would say "surely not" about something that is there. That must never happen.

A **counting** filter has small counters instead of lamps:

::cells Counters: plus 1 when adding, minus 1 when removing
row Before: 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 2:warm
row "apple" out: 0, 0, 0:hot, 0, 1, 0:hot, 0, 0, 1, 0, 0, 1:ok
::

"pear" is still there. The price: about 4 times the memory. Often a [cuckoo filter](cuckoo-filter.html) is the better choice then.

## Where it is used
### Databases that write in files
Cassandra, RocksDB and others keep data in many sorted files ([LSM trees](storage-engines.html)). To find one key, they would have to look into each file. So each file has a small Bloom filter in memory:

::flow Only one of three files is opened
Key 42?:c@0,1
Filter of file 1:s@1,0 | Filter of file 2:s@1,1 | Filter of file 3:s@1,2
not opened:x@2,0 | File 2:db@2,1 | not opened#2:x@2,2
Key 42? > Filter of file 1
Key 42? > Filter of file 2
Key 42? > Filter of file 3
Filter of file 1 > not opened: no
Filter of file 2 +> File 2: maybe
Filter of file 3 > not opened#2: no
::

### In front of a database
The bots from the beginning: the filter knows all product numbers. "Surely not" gets its answer at once, without the cache and without the database ([cache problems](cache-problems.html)).

### Do not keep what nobody asks for twice
Most pictures on the internet are asked for only **once**. A [CDN](cdn.html) that stores each of them fills its disks with rubbish. So: at the first request only note it in the filter. Store the picture at the second one.

::seq Only the second request puts it into the cache
Browser | CDN | Bloom filter
0>1: photo 77
1>2: seen before?
2>1: no. Noted
1: deliver, do not store
0>1: photo 77
1>2: seen before?
2+>1: maybe
1+: deliver and store
::

### Many machines
Two filters of the same size with the same hash functions can be put together: turn on every lamp that is on in one of them (a simple OR). So each machine fills its own filter, and at the end you have one for all.

::cells Two filters become one
row Machine 1: 1:ok, 0, 0, 1:ok, 0, 0, 1:ok, 0
row Machine 2: 0, 0, 1:cool, 1:cool, 0, 0, 0, 0
row Together: 1:ok, 0, 1:ok, 1:ok, 0, 0, 1:ok, 0
::

## When not to use it
- A "maybe" is not good enough, and there is nothing behind it that you could ask.
- You need a list of what is in it. It cannot give one.
- Things are taken out often.
- There are only 10,000 things. A normal set is exact and small enough.

| Question | Structure |
| Is it there? | Bloom filter |
| Is it there, and I also delete? | [Cuckoo filter](cuckoo-filter.html) |
| How often? | [Count-min sketch](count-min-sketch.html) |
| How many different ones? | [HyperLogLog](hyperloglog.html) |

## The official words
| They say | It means |
| **Bit array** | A long row of zeros and ones |
| **Hash functions (k)** | How many places each word marks |
| **False positive rate** | How often it says "maybe" for something new |
| **No false negatives** | A "no" is always true |
| **Cache penetration** | Questions for things that do not exist. The filter stops them |
| **Counting, scalable Bloom filter** | One that can delete, and one that can grow |
| **One hit wonder** | Asked for only once. Not worth a place in the cache |

!! A Bloom filter says "surely not" or "maybe". A "no" is always right, so I save the expensive look.
!! 10 bits per thing give 1% false alarms, however long the things are.
!! Nothing can be taken out. For that I take a counting filter or a cuckoo filter.

?? Can the filter say "not there" about something that was added?
No. All its bits were set to 1 and none is ever set back.
?? Where does a false alarm come from?
All bits of the word were set by other words, by chance.
?? How much memory do 100 million things need at 1%?
About 10 bits each: 1 billion bits, that is about 120 MB.
?? Why does each file of an LSM database have a Bloom filter?
So that a search does not open files that surely do not contain the key.
?? What happens if you add far more than planned?
Most bits become 1 and it answers "maybe" to nearly everything. Then build a larger one.
