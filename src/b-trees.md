title: B-trees: one out of a billion in four steps
sum: The tree inside nearly every database. Why it is flat and wide, how it stays in balance when pages split and merge, and what a B+ tree does better.
words: b-tree b+ tree btree page block fan-out root leaf internal node split merge borrow balanced height range scan linked leaves clustered secondary index write amplification random uuid sequential key fill factor
---
A table has a billion rows, and you want number 712,004,119. Reading from the start would take many minutes. The database needs four small steps. The trick is a tree that is very **flat**.

> ex: The library|At the door a sign says: A to F left, G to P in the middle, Q to Z right. In that room each shelf has a sign, and on the shelf each box has one. Four signs, and you hold the right book, although the library has a billion.

## Why not something simpler?
::stack Two first ideas and their problem
cols: | Finding | Putting in something new
{ip} **A sorted list** | Quick: halve it again and again | Terrible: everything behind it must move
{hot} **A tree with two arms** | 30 steps for a billion | Easy
{good} **A B-tree** | 4 steps for a billion | Easy
::

Why does the number of steps matter so much? Because of the **disk**. A disk never gives you one number. It always gives a whole **page**, usually 8 or 16 KB. So whether you want 1 number or 500 numbers from the same page costs the same.

::bars Pages to read for one row out of a billion
Tree with two arms | 30 | 30 | hot
B-tree, 500 arms | 4 | 4 | good
::

So: make each knot of the tree exactly as large as one page, and put **hundreds** of signs on it.

## How it looks
::tree Looking for 47
[30, 60]*
  [15]
    [5, 9]
    [18, 25]
  [45]*
    [36, 41]
    [47, 52]*
  [75]
    [66, 71]
    [82, 90]
::

At the top: 47 is between 30 and 60, so take the middle. Next page: 47 is more than 45, so go right. Last page: found. (Here each page holds only one or two numbers, so that it fits on your screen. In a real tree there are hundreds.)

The rules that keep it healthy:
- Everything on a page is **sorted**.
- All lowest pages are on the **same level**. No way is longer than another.
- Each page (except the top) is at least **half full**.

## Why it stays flat
With 500 arms per page:

::bars Rows you can reach
1 level | 500 | 500
2 levels | 250,000 | 250000
3 levels | 125 million | 125000000
4 levels | 62 billion | 62500000000 | good
scale: log
::

And the first two levels are read all the time, so they stay in memory. In practice **one or two** real disk reads are enough.

## Putting something in: the page splits
Usually there is room: read the page, put the number in its place, write the page. But sometimes the page is full. Here three numbers fit on a page, and 45 wants to come in:

::tree Before: the middle page is full
[40, 50]
  [31, 36, 39]
  [41, 44, 47]*
  [52, 55, 59]
::

::tree After: two pages, and the middle number moves up as a new sign
[40, 45, 50]
  [31, 36, 39]
  [41, 44]*
  [45, 47]*
  [52, 55, 59]
::

If the page above is full as well, it splits too. If this goes up to the very top, the top page splits and a **new top** is put on it. So a B-tree grows at the root, not at the leaves, and that is why all ways stay equally long.

## Taking something out: borrow or merge
If a page gets less than half full:
- It **borrows** a number from its neighbour, if the neighbour has enough.
- Otherwise the two are **merged** into one page, and one sign above disappears.

Many databases are lazy here and simply leave the page half empty for a while. New rows will come.

## B-tree or B+ tree?
Nearly every database uses the second one:

::stack The small plus makes a difference
cols: | B-tree | B+ tree
{tcp} Where is the data? | On every level | **Only in the lowest pages**
{ip} The pages above hold | Signs and data | Only signs, so many more fit in
{app} The lowest pages | Stand alone | Are **linked** to their neighbours
{good} So | Sometimes found earlier | Flatter, and great for "from ... to"
::

::tree A B+ tree: signs above, data below, and a chain at the bottom
[30, 60]
  [10, 20, 29]
  [30, 41, 47]*
  [60, 75, 90]*
leaves linked
::

"All from 41 to 80": go down **once** to 41, then walk along the chain to the right until you pass 80. No need to go up again. That also makes `ORDER BY` free, because everything already is in order.

## Where is the row itself?
Two ways, more in [indexes](indexes.html):
- **MySQL:** the rows lie inside the tree of the primary key. Every other index holds the primary key, so a search by email walks down two trees.
- **PostgreSQL:** the rows lie anywhere, and every index points to their place.

## What writing costs
You change 100 bytes, but the database writes the whole 8 KB page, plus a line in its [log](storage-engines.html). That is about 80 times more than you wanted. This is called **write amplification**.

And the order of the new keys matters a lot:

::stack Rising numbers or random ones?
cols: | 1, 2, 3, 4 ... | Random (UUID version 4)
{tcp} A new row goes to | Always the last page | Any page of the tree
{ip} Pages in memory | One is enough | Nearly all are needed
{app} Splits | Only at the end | Everywhere
{plain} Pages are | Nearly full | About 70% full
::

::plot New rows per second while the table grows
x: rows in the table, millions
y: thousand rows per second
xt: 0, 100, 200, 300, 400
yt: 0, 20, 40, 60
line Rising keys [good]: 0 56, 100 55, 200 54, 300 54, 400 53
line Random keys [hot]: 0 55, 50 52, 100 38, 150 22, 200 14, 300 9, 400 8
mark 100 38 r: memory is full
::

(The curve is a drawing of what usually happens, not a measurement.) If you want ids that nobody can guess **and** that rise, take [UUID version 7 or Snowflake](unique-ids.html).

## Where you meet it
PostgreSQL, MySQL, SQL Server, Oracle, SQLite, MongoDB, and also the file systems of your computer. The other great family is the [LSM tree](lsm-trees.html): it is quicker at writing.

## The official words
| They say | It means |
| **Page (block)** | The piece that is read from the disk at once, often 8 or 16 KB |
| **Fan out** | How many children a page has, often several hundred |
| **Root, internal node, leaf** | The top, the signposts in between, and the bottom |
| **Height** | The number of steps from the top to the row, mostly 3 or 4 |
| **Range scan** | Walking along the leaves, because each leaf knows the next |
| **Clustered index** | The rows themselves lie in the tree, in the order of the key |
| **Secondary index** | A second tree whose leaves lead to the row |
| **Fill factor** | How full pages are made, so that there is room for later |

!! A B-tree is flat because each page holds hundreds of signs. Four levels are enough for billions of rows.
!! In a B+ tree the data is only in the leaves, and the leaves are linked. That makes ranges cheap.
!! Random keys touch pages everywhere, so I prefer ids that rise with time.
?? Why does a B-tree use hundreds of arms and not two?
The disk gives a whole page at once. More signs per page mean fewer levels and fewer reads.
?? What happens when a page is full?
It splits in two, and the middle key goes up as a new sign. If needed, the page above splits too.
?? Why are all ways from the top to the bottom equally long?
The tree grows at the top: a new root is put on when the old one splits.
?? What makes a B+ tree good for "from 41 to 80"?
You go down once and then follow the links between the leaves.
?? Why are random ids slow in a large table?
Each new row goes to a different page. Those pages must be read from disk, and they split everywhere.
