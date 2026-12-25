title: Which structure for which question?
sum: Sixteen clever ways to keep data, each with its question, a tiny picture and the way to the full lesson.
words: data structures hash table b-tree lsm tree append only log write ahead log skip list heap top k lru cache inverted index trie bloom filter count-min sketch hyperloglog geohash quadtree r-tree h3 merkle tree vector index hnsw cheat sheet
---
Inside every database, cache and search machine sits a small clever structure. You do not have to build them. But you should know **which question each one answers**, because that tells you which product to take.

> ex: Ways to keep recipes|A box sorted by name, a notebook where you only add at the end, a wall with the ten favourites. All hold recipes, but each is good for another question.

::stack The question decides
cols: You ask | Structure | You meet it in
{app} "Give me the thing with this key" | **Hash table** | Redis, every cache
{app} "All from 10 to 20, in order" | **B-tree** | Postgres, MySQL
{app} "Write very much, very quickly" | **LSM tree** | Cassandra, RocksDB
{app} "What happened, in which order?" | **Log** | Kafka, every database
{tcp} "Sorted, and it changes all the time" | **Skip list** | Redis leaderboards
{tcp} "The ten largest" | **Heap** | Top lists, job queues
{tcp} "Throw out what nobody used for long" | **LRU** | Caches
{ip} "Which texts contain this word?" | **Inverted index** | Elasticsearch
{ip} "Words that begin with 'ca'" | **Trie** | Suggestions
{eth} "Have I seen this before?" (about) | **Bloom filter** | Cassandra, crawlers
{eth} "How often?" (about) | **Count-min sketch** | Trending topics
{eth} "How many different ones?" (about) | **HyperLogLog** | Visitor counters
{good} "What is near this point?" | **Geohash, quadtree** | Taxi, maps
{plain} "Where do two copies differ?" | **Merkle tree** | Cassandra, Git
{plain} "What is similar to this?" | **Vector index** | Search by meaning, AI
::

## Exact key: hash table
::cells The key is turned into a place
row Place: 0, 1, 2, 3, 4, 5
row Holds: :dim, lamp, :dim, bag, :dim, cup
ptr 3: hash("bag") = 3
::
One step, however many there are. But "all from b to d" does not work, because neighbours are far apart. More: [hashing](consistent-hashing.html).

## In order: B-tree
::tree Looking for 47: a few steps down, even with millions of numbers
[30, 60]*
  [10, 20]
  [41, 47]*
  [75, 90]
leaves linked
::
Good for one key and for ranges. Each write must find the right place on the disk. More: [B-trees](b-trees.html).

## Much writing: LSM tree
::flow First into memory, then in one go onto the disk
Write:c@0,0 | Memory, sorted:cache@1,0 | File 1:st@2,0
Diary:st@0,1 | File 2:st@1,1 | One large file:ok@2,1
Write > Memory, sorted
Write > Diary
Memory, sorted > File 1: full
File 1 > One large file: tidy up
File 2 > One large file
::
Writing is very quick. Reading may have to look into several files, and somebody must tidy up in the background. More: [LSM trees](lsm-trees.html).

## Only add at the end: the log
::cells Nobody changes the past
row Number: 0, 1, 2, 3, 4, 5:gap
row Entry: ordered, paid, packed, sent, arrived, next:new
::
The simplest and quickest way to write. Databases write a [diary](storage-engines.html) before they change anything, copies follow the leader with it, and [Kafka](kafka.html) *is* one.

## Sorted and always moving: skip list
::cells Express lanes above the normal one
row Express: 5, :gap, :gap, 40, :gap, :gap, 90
row All stops: 5, 12, 23, 40, 58, 71, 90
note: To 58: on the express lane to 40, then down and one further.
::
As good as a tree, but much easier to change. More: [skip lists](skip-list.html).

## The ten largest: heap
To find the ten best of a billion numbers, you do not sort a billion. Keep only ten. The smallest of them sits on top.

::cells Keep the 5 largest
row The five: 71:warm, 75, 80, 92, 88
row New: 78:ok
note: 78 is larger than the smallest (71). So 71 goes out and 78 comes in.
::
More: [the ten most watched](design-top-k.html).

## What nobody used: LRU
::cells The one that was used goes to the front
row Before: D, B, A, C
row Somebody reads A: A:ok, D, B, C
row New one, full: E:new, A, D, B
note: C was at the end, so C goes out.
::
More: [who has to leave the cache](cache-eviction.html).

## Which texts contain the word? Inverted index
::tables From the word to the texts
[Texts] no., text
1, red lamp
2, blue lamp
3, red bag
[Index] word, texts
bag, 3
blue, 2
lamp, 1 and 2 !ok
red, 1 and 3 !ok
op "red lamp" = in both lists: text 1
::
More: [search](search.html).

## Beginnings of words: trie
::tree Type "ca" and take what hangs below
[c]*
  [ca]*
    [car]*
    [cat]*
  [co]
    [cow]
::
Best keep the ten most popular words right at each node. More: [suggestions while typing](design-autocomplete.html).

## "About" is often enough
Three small wonders. They are a little wrong, and need almost no memory.

::bars Memory for 1 billion different things
scale: log
The exact list, 20 bytes each | 20 GB | 20000 | hot
Bloom filter, 1% false alarms | 1.2 GB | 1200
HyperLogLog, 0.8% off | 12 KB | 0.012 | good
::

- **[Bloom filter](bloom-filter.html):** "definitely new" or "probably seen". Never says "new" to something it knows.
- **[Count-min sketch](count-min-sketch.html):** how often did it come? May say a little too much, never too little.
- **[HyperLogLog](hyperloglog.html):** how many *different* ones? Two counters can be joined, so days become a month.

## What is near? Geohash and quadtree
::map Small boxes where there are many points
size: 100, 60
px: 420
area 0 0 50 30
area 0 30 50 30
area 50 30 50 30
area 50 0 25 15
area 75 0 25 15
area 50 15 25 15
area 75 15 25 15
dot 15 12
dot 30 48
dot 80 44
dot 56 6
dot 67 9
dot 81 5
dot 92 10
dot 60 22
dot 90 25
::
- **[Geohash](geohash.html):** each box has a name, and near boxes often begin with the same letters. Works in every database.
- **[Quadtree](quad-tree.html):** boxes split where it is crowded. Good in memory.
- **[S2, H3](s2-h3.html), [R-tree](r-tree.html):** better cells, and areas instead of points.

## Where do two copies differ? Merkle tree
::tree Compare the top. If it differs, go down only there
[top: differs]*
  [left: same]
    [1]
    [2]
  [right: differs]*
    [3: same]
    [4: differs]*
::
Two copies with a billion rows, and after about 30 steps down you know which row is different. More: [Merkle trees](merkle-tree.html).

## What is similar? Vector index
A picture or a sentence becomes a list of numbers. Similar things are close together. Comparing with all is too slow, so you walk through a network of neighbours (**HNSW**) and find *almost* always the closest ones.

::map From neighbour to neighbour towards the question
size: 100, 50
px: 460
path: 10 40, 34 26, 58 32, 78 18
dot 10 40 b: start
dot 34 26
dot 58 32
dot 78 18 [ok] a: closest
dot 20 14
dot 46 10
dot 70 42
dot 90 36
dot 86 8 [hot] r: question
::
More: [vector databases](vector-databases.html).

## The official words
| They say | It means |
| **Append only log** | Only write at the end. The quickest way to write |
| **WAL (write ahead log)** | The notebook that is written first |
| **Space complexity, time complexity** | How much memory, and how many steps |

!! The question decides about the structure: one key, a range, a word, a place, or only "about how many".
!! B-tree for reading and ranges, LSM tree for very much writing. That is the main difference between Postgres and Cassandra.
!! Exact counting of a billion visitors needs gigabytes. HyperLogLog needs 12 KB and is less than 1% off.

?? Why can a hash table not answer "all from 10 to 20"?
Neighbouring keys lie in completely different places.
?? What is an LSM tree good at, and what is the price?
Writing very much. Reading may touch several files, and tidying up costs work.
?? A Bloom filter says "new". Can it be wrong?
No. Only "seen before" can be wrong.
?? Which structure finds the ten best without sorting everything?
A heap of ten entries, with the smallest on top.
?? How do two servers find out quickly where their copies differ?
They compare Merkle trees: the top first, then only the branches that differ.
