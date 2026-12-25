title: HyperLogLog: how many different ones?
sum: Counting a billion different visitors with 12 KB. From coin flips to registers, with a small example you can follow by hand.
words: hyperloglog hll cardinality distinct count unique visitors leading zeros registers harmonic mean hash pfadd pfcount pfmerge redis approx_count_distinct bigquery elasticsearch cardinality hll++ linear counting merge error 0.81
---
"How many **different** people visited our page today?" Anna came 20 times, but she counts once. So you must remember who was there already. And that is expensive:

::bars 100 million different visitors, one day, one page
A list of all of them | 800 MB | 800 | hot
A Bloom filter with a counter | 120 MB | 120
HyperLogLog | 0.012 MB (12 KB) | 1 | good
::

With 10,000 pages and 30 days the list becomes 240 TB. HyperLogLog needs 3.6 GB for all of it, and is off by less than 1%.

## The idea: coins
> ex: Who flipped more?|Two friends flipped coins. One says: "My best row was 2 heads in a row." The other one: "Mine was 15 heads in a row." Who has flipped longer? Surely the second one. A rare thing happens only if you try very often.

::steps How rare is it?
1 head | 1 of 2 tries | common
3 heads in a row | 1 of 8 tries | seldom
10 heads in a row | 1 of 1,024 tries | rare
20 heads in a row | 1 of a million tries | very rare
::

So from the **longest row** you can guess how many tries there were. And you only have to remember **one small number**: the longest row so far.

## From people to coins
A [hash function](consistent-hashing.html) turns each name into a random-looking row of 0 and 1. The same name always gives the same row. So Anna's 20 visits count like one!

::cells Count the zeros at the beginning
row Anna: 0:warm, 0:warm, 0:warm, 1, 0, 1, 1, 0
row Ben: 1, 0, 1, 1, 0, 0, 1, 0
row Cara: 0:warm, 1, 0, 0, 1, 0, 1, 1
row Anna again: 0:warm, 0:warm, 0:warm, 1, 0, 1, 1, 0
note: longest row of zeros so far: 3, so there were perhaps 2 × 2 × 2 = 8 people
::

### One lucky name ruins it
If by chance the very first visitor has 20 zeros, you think a million people were there. One single guess is far too rough. So make **many** guesses and take a kind of average.

## Many small boxes
Make the hash a little longer. Its first two bits choose a **box** (a *register*). After them come the eight bits you saw above, and only there the zeros are counted. Each box remembers its own record.

::cells The longer hash of Anna, cut in two
row Hash: 0:cool, 1:cool, 0:warm, 0:warm, 0:warm, 1:ok, 0, 1, 1, 0
brace 0-1: box 01 = 1
brace 2-5: 3 zeros, then a 1: the record is 4
::

(The record is the place of the first 1, so "zeros plus one".)

### Five people, four boxes
| Who | Box | First 1 at place | What happens |
| Anna | 1 | 4 | box 1: 4 |
| Ben | 2 | 1 | box 2: 1 |
| Cara | 1 | 2 | 2 is smaller than 4: nothing |
| Dev | 3 | 3 | box 3: 3 |
| Eve | 0 | 1 | box 0: 1 |
| Anna again | 1 | 4 | already 4: nothing |

::cells That is all that is stored
row Box: 0:dim, 1:dim, 2:dim, 3:dim
row Record: 1, 4:ok, 1, 3:ok
::

### From boxes to a number
A normal average would be spoiled by one lucky box. So a special one is used (the *harmonic* mean) that hardly listens to the very large ones:

::steps The calculation for our four boxes
For each box | 1 divided by 2, as often as the record says | 1/2, 1/16, 1/2, 1/8
Add them | 0.5 + 0.0625 + 0.5 + 0.125 | 1.19
Boxes × boxes, divided by this | 16 / 1.19 | 13.5
Times a fixed correction | 0.53 for four boxes | about 7
::

It says 7, the truth is 5. With four boxes that is rough. With **16,384** boxes it is off by less than 1%.

## More boxes, smaller mistake
::stack Size and mistake
cols: Boxes | Memory | Usual mistake
{plain} 1,024 | 0.75 KB | 3.3%
{plain} 4,096 | 3 KB | 1.6%
{good} 16,384 | 12 KB | 0.8%
{plain} 65,536 | 48 KB | 0.4%
::

::plot Four times the memory halves the mistake
x: memory in KB
y: mistake in %
xt: 3, 12, 24, 48
yt: 0, 1, 2, 3
line Mistake: 0.75 3.25, 1.5 2.3, 3 1.6, 6 1.15, 12 0.81, 24 0.57, 48 0.41
mark 12 0.81 b: Redis is here
::

Each box holds a number up to 63, so 6 bits are enough. And it stays **12 KB**, whether 1 million or 10 billion people come.

**Only a few visitors?** Then most boxes are still empty, and the formula is bad. So for small numbers another way is used: count the empty boxes and calculate from that. A newer version (**HyperLogLog++**) does this change smoothly, and stores nearly empty ones in even less space.

## The best thing: two can become one
How many different people came on Monday **or** Tuesday? You cannot add 100 and 80, because many came on both days. But with the boxes it is simple: for each box take the **larger** record.

::cells Monday and Tuesday together, nobody counted twice
row Monday: 1, 4:ok, 1, 3
row Tuesday: 2:cool, 3, 1, 5:cool
row Both days: 2:cool, 4:ok, 1, 5:cool
::

That is exactly what you would have if all people had gone through **one** counter. So each server can count alone, each day has its own 12 KB, and a week or a month is put together in a moment.

::flow Every server counts for itself
Server 1:s@0,0 | Server 2:s@0,1 | Server 3:s@0,2
Take the larger ones:hl@1,1 | 48 million people:ok@2,1
Server 1 > Take the larger ones: 12 KB
Server 2 > Take the larger ones: 12 KB
Server 3 > Take the larger ones: 12 KB
Take the larger ones +> 48 million people
::

## What it cannot do
- "Was Anna there?" No idea. For that: [Bloom filter](bloom-filter.html).
- "Who was there?" Nothing is stored about anybody.
- "Take Ben out again." Not possible, the record may come from somebody else.
- "How many came on **both** days?" You can calculate it (Monday + Tuesday less both together), but then the mistake can be larger than the result.

## Where you meet it
::note In Redis
PFADD visitors:monday anna ben cara || note these three (Anna may come again)
PFCOUNT visitors:monday || about how many different ones?
PFMERGE visitors:week visitors:monday visitors:tuesday || put days together
::

Every one takes at most 12 KB. In analytic databases it hides behind a function: `APPROX_COUNT_DISTINCT` in BigQuery and Snowflake, `approx_distinct` in Trino, `cardinality` in Elasticsearch. The exact `COUNT(DISTINCT ...)` often takes minutes there, this one seconds.

> tip: When not|If only a few thousand things are counted, take a normal set. If the number is on an invoice or in a law case, count exactly.

## The official words
| They say | It means |
| **Cardinality estimation** | About how many different ones |
| **Leading zeros** | A long row of zeros at the start is rare, so many must have come |
| **Registers (buckets)** | Many small counters, so that luck evens out |
| **Standard error** | About 0.81% in Redis with 12 KB |
| **Harmonic mean** | A way to take the middle that is not fooled by one huge number |
| **Merge** | Two of them make one, and nobody is counted twice |

!! HyperLogLog counts how many different things there are, with 12 KB and less than 1% mistake.
!! It looks at the longest row of zeros in the hash values. Long rows are rare, so they mean many visitors.
!! Two counters are put together by taking the larger record in each box. So days and servers can be combined without counting anybody twice.

?? Why does somebody who comes 20 times count only once?
The same name always gives the same hash, so the record does not change any more.
?? Why many boxes and not only one record?
One lucky hash would ruin the result. Many boxes together make a good average.
?? How large is it for 10 billion visitors?
Still about 12 KB.
?? How do you get the number for a week from seven days?
For each box take the largest record of the seven days, then calculate.
?? Can you ask whether Anna was there?
No. Only records are stored, no people. A Bloom filter can answer that.
