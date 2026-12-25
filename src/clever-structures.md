title: Small helpers that save huge amounts of memory
sum: "Have I seen this before?" "How many different ones?" "Which are the most frequent?" Four clever structures that answer with a few kilobytes, if a small mistake is allowed.
words: bloom filter hyperloglog count min sketch top k heap skip list merkle tree probabilistic data structures cardinality distinct count sorted set approximate
---
Exact answers need all data in memory. But often "nearly" is enough, and then it costs a thousandth. This page shows all six helpers in short. Each one has its own lesson with every detail.

## 1. Bloom filter: "have I seen this before?"
It is a long row of zeros. To remember a word, you calculate three places from it (with three [hash functions](sharding.html)) and put a 1 there.

::cells Remember "anna": places 1, 4 and 9
row Place: 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11
row Bits: 0:dim, 1:ok, 0:dim, 0:dim, 1:ok, 0:dim, 0:dim, 0:dim, 0:dim, 1:ok, 0:dim, 0:dim
::

::cells Then "ben": places 3, 4 and 7
row Place: 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11
row Bits: 0:dim, 1:ok, 0:dim, 1:cool, 1:ok, 0:dim, 0:dim, 1:cool, 0:dim, 1:ok, 0:dim, 0:dim
::

Now somebody asks for a word. Look at its three places:

::stack Two possible answers
cols: Word | Its places | Answer
{good} "cara" | 1, **5**, 9 | Place 5 is 0: **surely never seen**
{hot} "dave" | 1, 3, 7 | All are 1: **probably seen**, but here it is an accident
::

- "No" is **always** right.
- "Yes" is wrong now and then. With 10 bits per word in about 1% of the cases.
- 1 billion words need about 1.2 GB instead of 50 GB and more.
- You cannot take a word out again (its 1 may belong to others too).

::flow Where it helps: ask it before the expensive place
Request:c@0,0 | Bloom filter:hl@1,0 | Database:db@2,0
"Not there":ok@1,1
Request > Bloom filter
Bloom filter > Database: maybe
Bloom filter +> "Not there": surely not
::

Every detail, and how large it must be: [Bloom filter](bloom-filter.html). If you must also delete: [Cuckoo filter](cuckoo-filter.html).

Used in: databases with [LSM trees](storage-engines.html) (do I have to open this file?), crawlers (did I visit this page?), caches (does this product exist at all?).

## 2. HyperLogLog: "how many different ones?"
How many **different** people visited the page today? The exact way remembers every single one: 100 million × 8 bytes = 800 MB, for each page.

> ex: Coin flips|Somebody says: "I flipped coins, and my longest series was 3 heads at the beginning." Then they tried perhaps 8 times. "It was 20 heads." Then it was probably about a million tries. From one rare event you can guess how many tries there were.

Each visitor becomes a random row of 0 and 1. The more zeros at the beginning, the rarer.

::cells The longest row of zeros at the beginning tells how many there were
row Anna: 1:ok, 0, 1, 1, 0
row Ben: 0:warm, 1, 1, 0, 1
row Cara: 0:warm, 0:warm, 0:warm, 1, 0
brace 0-2: 3 zeros: about 2 × 2 × 2 = 8 visitors
::

One such guess is rough. So it makes 16,384 of them, and takes a kind of average.

::bars Memory to count 100 million different visitors
Exact list | 800 MB | 800 | hot
HyperLogLog | 0.012 MB (12 KB) | 0.4 | good
::

The mistake is only about 0.8%. Two of them can be put together: Monday and Tuesday give "both days" without counting anybody twice. In Redis: `PFADD` and `PFCOUNT`. A small example to follow by hand: [HyperLogLog](hyperloglog.html).

## 3. Count-min sketch: "how often?"
How often was each of 1 billion search words used? A small table with a few rows is enough. Each row has its own hash function.

::cells "tea" was searched: add 1 in each row at its place
row Hash 1: 4, 9:ok, 2, 7, 0, 3
row Hash 2: 1, 5, 0, 12:hot, 6, 2
row Hash 3: 9:ok, 3, 8, 1, 4, 0
note: smallest of 9, 12 and 9 = 9
::

To ask, look at all its places and take the **smallest** number. Others may have landed on the same place and made it larger, but never smaller. So the answer is never too low, only sometimes a bit too high. More: [Count-min sketch](count-min-sketch.html).

## 4. The top 10 with a small heap
Do not sort a billion words to find the 10 best. Keep only 10, with the **smallest on top**:

::steps For each new word
Look at the smallest of my ten | say "bread" with 80
New word has 75? | Forget it
New word has 95? | Throw "bread" out, put it in
::

::tree A heap with the smallest on top
[80]
  [95]
    [310]
    [120]
  [88]
    [900]
    [130]
::

Count-min sketch + this heap = "the most popular searches right now", in a few megabytes. More: [design top K](design-top-k.html).

## 5. Skip list: sorted, and quick to change
Redis keeps its [leaderboards](redis.html) in a sorted list with express lines on top. Looking for 70:

::cells Look for 70: ride the express first, then change down
row Express: 10:ok, :gap, :gap, 50:ok, :gap, :gap, 90:hot
row Middle: 10, :gap, 30, 50:ok, :gap, 70:ok, 90
row All: 10, 20, 30, 50, 60, 70, 90
::

Express: 10, 50, then 90 is too far. One floor down: 50, 70. Found, in 4 looks instead of 6. With a million entries: about 20 to 40 looks instead of 500,000. How a coin builds the express lines: [Skip list](skip-list.html).

## 6. Merkle tree: "where do two copies differ?"
Two machines each hold a million rows. Are they equal? Do not send all rows. Make a hash for each block, then a hash of the hashes, up to one single one.

::tree Only follow the branches that differ
[root]*
  [left half]~
    [block 1]~
    [block 2]~
  [right half]*
    [block 3]~
    [block 4]*
::

1. Compare the top hash. Equal? Then everything is equal, finished.
2. Different? Compare the two below it. The left one is equal, so forget it.
3. After a few steps you know: only block 4 differs. Send only that.

Used by Cassandra to repair copies, by Git, and by file sync. How it also proves things: [Merkle tree](merkle-tree.html).

And one more question, "which texts are nearly the same?", is answered by [MinHash](minhash.html).

## All on one page
::stack Question and helper
cols: Question | Helper | Mistake
{good} Seen before? | Bloom filter | "Yes" can be wrong, "no" never
{tcp} How many different ones? | HyperLogLog | About 1% off
{eth} How often? | Count-min sketch | Sometimes a bit too high
{app} The 10 most frequent? | Heap of 10 | None, if the counts are right
{ip} What rank has Anna? | Skip list (sorted set) | None
{plain} Where do two copies differ? | Merkle tree | None
::

## The official words
| They say | It means |
| **Probabilistic data structure** | Small and quick, but only nearly right |
| **Cardinality (distinct count)** | How many different ones |
| **Approximate** | Nearly right, with a known error |
| **False positive, false negative** | Wrongly yes, or wrongly no |
| **Error rate** | How often or how far it is wrong |

!! A Bloom filter says "surely not" or "maybe". I ask it before I go to the disk.
!! For counting different visitors I take HyperLogLog: 12 KB, less than 1% mistake.
!! I say openly that these are estimates, and ask whether that is good enough here.

?? Can a Bloom filter say "not there" although it is there?
No. "Not there" is always right. Only "there" can be wrong.
?? Why can you not delete from a normal Bloom filter?
A 1 may belong to several words. If you clear it, others get lost too.
?? How much memory does HyperLogLog need for a billion different users?
Still about 12 KB.
?? Why do you take the smallest number in a count-min sketch?
Other words can only make a place larger. The smallest one was disturbed the least.
?? Which structure helps to compare two copies of a large table?
A Merkle tree: compare hashes from the top and go down only where they differ.
