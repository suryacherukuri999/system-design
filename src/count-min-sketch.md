title: Count-min sketch: how often, with very little memory
sum: Counting billions of events in a small table. Why the smallest number is the best one, how large the mistake can be, and how to find the top 10 with it.
words: count-min sketch frequency counter hash rows columns overestimate minimum width depth epsilon delta heavy hitters top k conservative update sliding window merge streaming trending ddos tinylfu caffeine
---
A search engine wants to know: how often was each word searched today? There are 100 million **different** words. A normal list "word and number" needs about 5 GB, on each machine. But for "what is popular right now" nobody needs exact numbers.

> ex: A wall with few hooks|1,000 guests hang their coats on 50 hooks. At the end you count the coats on the hook of Anna's family. Other coats hang there too, so you count a bit too many. Never too few.

## The table
Only a few rows of counters, for example 5 rows with 27,000 places each. Every row has its own [hash function](consistent-hashing.html), so the same word lands on a different place in each row.

### Adding: plus 1 in every row
::flow "tea" goes to one place in each row
tea:c@0,1
Hash A:s@1,0 | Hash B:s@1,1 | Hash C:s@1,2
row A, place 2:ok@2,0 | row B, place 6:ok@2,1 | row C, place 0:ok@2,2
tea > Hash A
tea > Hash B
tea > Hash C
Hash A > row A, place 2
Hash B > row B, place 6
Hash C > row C, place 0
::

::cells After 5 times "tea" and 3 times "bread"
row Row A: 0, 0, 8:warm, 0, 0, 0, 0, 0
row Row B: 0, 3:cool, 0, 0, 0, 0, 5:ok, 0
row Row C: 5:ok, 0, 0, 0, 3:cool, 0, 0, 0
note: in row A both words share place 2, so there stands 5 + 3 = 8
::

### Asking: take the smallest
How often "tea"? Look at its three places: 8, 5, 5. The smallest is **5**. Right!

::cells "tea": three numbers, and the smallest one counts
row Row: A:dim, B:dim, C:dim
row Number: 8:hot, 5:ok, 5:ok
note: answer: 5
::

## Why the smallest?
Other words can land on the same place and make the number **larger**. Nothing ever makes it smaller. So each of the numbers is right or too high. The smallest was disturbed the least.

- The answer is **never too low**.
- It is sometimes too high.

### Why several rows?
One other word on the same place is quickly found. But that in **all** rows somebody disturbs you is rare, because each row mixes the words differently.

::bars Chance that you are disturbed in every row (if it is 1 in 4 for one row)
1 row | 25% | 25 | hot
2 rows | 6% | 6.25
3 rows | 1.6% | 1.6
5 rows | 0.1% | 0.1 | good
::

## How large must it be?
Two wishes decide:
- **How far off may it be?** That decides how **wide** the rows are.
- **How sure do I want to be?** That decides **how many** rows.

::stack Examples
cols: At most too high by | Sure to | Rows × places | Memory
{plain} 1% of everything | 99% | 5 × 272 | 5 KB
{good} 0.01% of everything | 99% | 5 × 27,183 | 0.5 MB
{plain} 0.001% of everything | 99.9% | 7 × 271,828 | 7.6 MB
::

Look at that: half a megabyte, no matter whether there are a thousand or a billion different words.

### "Of everything" is the catch
The mistake is a part of **all** events, not a part of your word. With 1 billion searches, 0.01% is 100,000.

::stack Good for the big ones, bad for the small ones
cols: Word | Really | The table may say | Useful?
{good} "weather" | 12,000,000 | 12,060,000 | Yes, nearly exact
{plain} "bicycle" | 400,000 | 450,000 | Roughly
{hot} "zither repair" | 3 | 52,000 | **Useless**
::

So use it to find the **frequent** things, never for the rare ones.

### A small trick makes it better
When adding, do not raise all places, only those that are as low as the smallest. The others are already too high anyway.

::cells Add one "tea" (its places say 8, 5, 5)
row Normal: 9:hot, 6, 6
row Careful: 8:ok, 6:ok, 6:ok
note: the 8 was too high already, so it stays
::

This is called *conservative update*. The price: afterwards you can neither subtract nor simply put two tables together.

## The top 10
The table cannot tell you **which** words are in it. So keep a small list of the 10 best beside it ([a heap](which-structure.html)):

::flow For every search
Word:c@0,0 | Table:hl@1,0 | Larger than the smallest of my 10?:p@1,1
Into the top 10:ok@2,1 | Forget it:x@0,1
Word > Table: plus 1
Table > Larger than the smallest of my 10?: now 812
Larger than the smallest of my 10? +> Into the top 10: yes
Larger than the smallest of my 10? > Forget it: no
::

More about it: [design top K](design-top-k.html).

## "In the last hour"
Counters only grow. So take one table for each minute, and add up the last 60.

::lanes One table per minute, the oldest is thrown away
x: 9:00, 9:01, 9:02, 9:03, 9:04, 9:05
lane Table 1 :: 0-1 counts:cool; 1-4 is still used:dim; 4-5 deleted:hot
lane Table 2 :: 1-2 counts:cool; 2-5 is still used:dim
lane Table 3 :: 2-3 counts:cool; 3-5 is still used:dim
lane Table 4 :: 3-4 counts:cool; 4-5 is still used:dim
::

Adding means: place by place. The sum of two tables is again a table.

## Many machines
For the same reason each server can count alone. At the end you add the tables, place by place:

::cells Server 1 + server 2 = both (one row shown)
row Server 1: 4, 0, 8, 1, 0, 2
row Server 2: 1, 3, 5, 0, 0, 7
row Together: 5:ok, 3:ok, 13:ok, 1:ok, 0:ok, 9:ok
::

Condition: the same size and the same hash functions everywhere.

## Where it is used
- **Trends:** the most searched words, the most watched videos.
- **Networks:** which address sends us the most packets? That may be an attack.
- **Caches:** a clever cache keeps things that are asked for often. It counts with such a table (Caffeine for Java does this, it is called TinyLFU).
- **Databases:** to guess how often a value occurs, before planning a [query](query-optimization.html).

::stack Three relatives, three questions
cols: | [Bloom filter](bloom-filter.html) | Count-min sketch | [HyperLogLog](hyperloglog.html)
{plain} Question | Is it there? | How often? | How many different ones?
{plain} Made of | Bits | Counters | The longest rows of zeros
{plain} Mistake | "Maybe" can be wrong | Too high, never too low | Up or down by 1%
{plain} Typical size | 1.2 GB for a billion | 0.5 MB | 12 KB
::

**Not for:** money, votes, invoices, and everything that must be exact. And not if there are only 10,000 different things: a normal list is exact and small enough.

## The official words
| They say | It means |
| **Frequency estimate** | About how often it came |
| **Width, depth** | More columns make the error smaller, more rows make it surer |
| **Overestimate** | The number may be too big, never too small |
| **Heavy hitters (top k)** | Those that come most often |
| **Merge** | Add two tables, field by field |

!! It is a small table of counters. Each word raises one counter in every row, and I take the smallest one as the answer.
!! It never says too little, only sometimes too much, and the mistake is a part of the total. So it is good for the frequent things.
!! With a small heap beside it I get the top 10. Tables of several servers can simply be added.

?? Why can the answer be too high but never too low?
Other words can raise the same counter, but nothing ever lowers it.
?? What do more rows bring?
More certainty: it gets less likely that a word is disturbed in every row.
?? Why is it bad for rare words?
The mistake is a part of all events. With a billion events it can be 100,000, which is far more than the 3 real ones.
?? How do you get the last hour?
One table per minute. Add the last 60 and throw older ones away.
?? How do you find the top 10 if the table does not know the words?
Keep a small heap with the 10 best beside it and compare after each count.
