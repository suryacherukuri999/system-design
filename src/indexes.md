title: Indexes: finding one row in millions
sum: An index is a sorted list with pointers, built as a wide, flat tree. It turns seconds into milliseconds, and it has a price.
words: index b-tree b+ tree btree page split composite covering unique partial hash gin brin full scan selectivity leftmost left-most clustered secondary heap binary search
---
At the back of a cookbook there is a list: "Apple cake ... page 112". Without it you would have to turn every page. A database **index** is exactly that: the values of a column in **sorted** order, each with a pointer to its row.

::tables The index is a second, sorted list
[index on name] name, place
Anna, 3 !ok
Ben, 1
Cara, 4
Dev, 2
op "Anna is at place 3"
[customers, in any order] place, name, city
1, Ben, Austin
2, Dev, NULL
3, Anna, Dallas !ok
4, Cara, Dallas
::

::bars Finding one customer among 1 million: pages to read
scale: log
Without an index | 25,000 pages | 25000 | hot
With an index | 4 pages | 4 | good
::

## Why sorted? Because you can halve
In a sorted list you look in the middle, throw one half away, and repeat. This is **binary search**. For 1 million names you need only 20 looks.

::cells Binary search for 42
row Look 1: 5, 9, 17, 23, 30:hot, 42, 58, 71, 90
ptr 4: 30 is too small, go right
row Look 2: 5:dim, 9:dim, 17:dim, 23:dim, 30:dim, 42, 58:hot, 71, 90
ptr 6: 58 is too large, go left
row Look 3: 5:dim, 9:dim, 17:dim, 23:dim, 30:dim, 42:ok, 58:dim, 71:dim, 90:dim
ptr 5: found
::

But a plain sorted list has two problems on a disk. Each look may be another page to read, so 20 looks are slow. And a new name in the middle would push everything behind it along.

## The B+ tree: hundreds of signposts on one page
Nearly every database solves this with a **B+ tree**. Each box is one page. The upper pages hold only signposts, the bottom pages (**leaves**) hold all values with their pointers.

::tree Looking for 42
[30, 60]*
  [15]
    [3, 9]
    [15, 22]
  [42, 50]*
    [30, 38]
    [42, 47]*
    [50, 55]
  [80]
    [60, 71]
    [80, 95]
leaves linked
::

1. Top page: 42 is between 30 and 60, so take the middle way.
2. Next page: 42 is not below 42, and it is below 50. The middle way again.
3. Leaf: here is 42, with the place of its row.
4. Read the page with the row.

### Why it stays so flat
In the drawing a page holds 2 values. In real life about **300** fit on one page. Each level multiplies by 300:

::bars How many rows fit into a tree of this height
scale: log
1 level | 300 | 300
2 levels | 90,000 | 90000
3 levels | 27 million | 27000000 | good
4 levels | 8.1 billion | 8100000000 | good
::

So even in a table with a billion rows, the way down is only 4 pages, plus one page for the row itself. The top levels are always in memory, so there are only one or two real reads from the disk.

## Ranges: go down once, then walk
"All customers between 38 and 55 years." The tree leads to 38, and then you follow the links along the bottom.

::cells The leaves, read from left to right
row Leaves: 30:dim, 38:ok, 42:ok, 47:ok, 50:ok, 55:ok, 60:dim, 71:dim
ptr 1: the tree leads here
brace 1-5: just keep reading until 55
::

That helps with `BETWEEN`, `<`, `>`, `LIKE 'An%'` and `ORDER BY`, because the leaves are already sorted.

## A page is full: it splits
::tree Before: 45 wants to go into the full page in the middle
[30, 60]
  [15, 22]
  [42, 47, 49]*
  [71, 80]
::

::tree After: the page became two, and the page above got a new signpost
[30, 47, 60]*
  [15, 22]
  [42, 45]*
  [47, 49]*
  [71, 80]
::

If the page above is full too, it also splits, and so on up to the top. So the tree grows **from the top**, and all leaves are always equally deep. That is what "balanced" means.

> tip: Why rising ids are popular|New ids 101, 102, 103 always go to the last page: quick. Random ids (UUID v4) go to a different page each time: many splits, and many pages must be in memory. Ids that begin with the time (UUID v7) solve this. See [unique ids](unique-ids.html).

## Where does the pointer lead?
There are two designs, and interviewers like the difference.

::flow PostgreSQL: the rows lie in any order (a heap), every index points to the place
Index on email:s@0,0 | Rows in any order:db@1,0
Index on id:s@0,1
Index on email > Rows in any order: place
Index on id > Rows in any order: place
::

::flow MySQL: the rows lie inside the tree of the primary key (clustered)
Index on email:s@0,0 | Tree of the id, with the whole rows:hl@1,0
Index on email > Tree of the id, with the whole rows: gives the id, then search once more
::

| | Heap (PostgreSQL) | Clustered (MySQL InnoDB) |
| Search by id | Index, then row | One tree, and the row is there |
| Search by email | Index, then row | Two trees, one after the other |
| Rows with neighbouring ids | May lie anywhere | Lie next to each other |
| Take care of | Cleaning up old rows | A long primary key makes every other index larger |

## An index on two columns
`CREATE INDEX ON customers (city, name);` works like a phone book: first sorted by city, and inside each city by name.

::tables Sorted by city, then by name
[index (city, name)] city, name, place
Austin, Ben, 2
Dallas, Anna, 1 !ok
Dallas, Cara, 3 !ok
Paris, Anna, 9 !warm
Paris, Zoe, 5
::

::stack Which questions can use it?
cols: Question | Helps? | Why
{good} city = 'Dallas' | Yes | All of Dallas is side by side
{good} city = 'Dallas' and name = 'Cara' | Yes, best | Straight to one line
{good} city = 'Dallas', sorted by name | Yes | It is already sorted
{hot} name = 'Anna' | No | The Annas are spread over all cities
{plain} city > 'D' and name = 'Anna' | Only for city | After a range the names are not in order
::

This is the **left-most rule**: an index helps from the left, without gaps. So put the columns you compare with `=` first, and the range or the sorting last.

> note: A small exception|Newer versions can sometimes jump from city to city ("skip scan"), if there are only a few cities. Do not build on it.

## Covering: the index alone has the answer
If all wanted columns are in the index, the rows need not be visited at all.

```sql
CREATE INDEX ON orders (customer_id) INCLUDE (total);
SELECT total FROM orders WHERE customer_id = 7;   -- never touches the table
```

::lanes 100 orders of one customer
x: 0, 25 pages, 50 pages, 75 pages, 100 pages
lane Normal index :: 0-0.5 index:cool; 0.5-4 up to 100 pages with rows:hot
lane Covering index :: 0-0.5 index:ok
::

## Other kinds of indexes
| Kind | Good for | Example |
| B-tree | `=`, `<`, `>`, ranges, sorting. This is the normal one | id, date, name |
| Hash | Only `=` | Long keys |
| GIN (inverted) | Words in a text, tags, JSON | Search |
| GiST, R-tree | "Near me", overlapping times | Maps, bookings |
| BRIN | Huge tables in natural order. Notes only smallest and largest per block | Logs by time |
| Vector (HNSW) | "What is similar?" | AI search |

Three useful special forms:
- **Unique index:** also makes sure that no value comes twice.
- **Partial index:** only some rows, so it stays small: `... ON orders (created_at) WHERE status = 'open'`.
- **Index on a calculation:** `... ON users (lower(email))`.

## The price
::flow One new order, five writes
New order:c@0,1 | Table orders:db@1,0
Index on id:s@1,1
Index on customer_id:s@1,2
Index on created_at:s@2,1
Index on status:s@2,2
New order > Table orders
New order > Index on id
New order > Index on customer_id
New order > Index on created_at
New order > Index on status
::

Every index must be kept up to date with each new row, and it needs space on the disk and in memory. So: as many as needed, as few as possible.

## When the index is not used
::stack You have an index, and still the whole table is read
cols: You write | Problem | Better
{hot} lower(email) = 'a@b.com' | The index knows email, not lower(email) | An index on lower(email)
{hot} name LIKE '%na' | The beginning is unknown | Text search
{hot} year(created_at) = 2026 | The column is hidden in a calculation | created_at >= '2026-01-01' and < '2027-01-01'
{plain} active = true, for 95% of the rows | Nearly everything fits, so reading all is quicker | A partial index for the rare case
{plain} A table with 50 rows | It is one page | Nothing, all is well
::

### Is the column worth it?
An index helps when it leaves **few** rows. This is called selectivity.

::bars Rows left, out of 10 million orders
scale: log
WHERE id = 77 | 1 | 1 | good
WHERE customer_id = 7 | 40 | 40 | good
WHERE city = 'Austin' | 200,000 | 200000
WHERE status = 'paid' | 9 million | 9000000 | hot
::

With 9 of 10 million rows, going back and forth between index and table is slower than reading the table from start to end. So the database ignores such an index.

## How to choose
::steps My order of work
Write down the questions | The ones that run most often
Index the foreign keys | PostgreSQL does not do it by itself
Choose the order of columns | First those with =, then the range or the sorting
Check with EXPLAIN | Is it really used?
Remove what nobody uses | The database counts how often each index was read
::

## The official words
| They say | It means |
| **Composite index** | One index over several columns |
| **Leftmost prefix rule** | An index on (a, b) helps for a, and for a with b, not for b alone |
| **Secondary index** | Every index beside the one of the primary key |
| **Full table scan** | Reading every row, because no index helps |

!! An index is a B+ tree: wide and flat, so any row of a billion is about 4 pages away, and ranges are read along the linked leaves.
!! For an index on two columns the order matters: equal first, then range or sorting. It works only from the left.
!! Each index makes reading quicker and writing slower. I add them for real questions and check with EXPLAIN.

?? Why a B+ tree and not a simple binary tree?
A binary tree with 1 million rows is 20 levels deep, so up to 20 reads. A B+ tree has hundreds of values per page and is 3 to 4 levels deep.
?? The index is on (city, name). Does it help with WHERE name = 'Anna'?
No. It is sorted by city first, so the Annas are spread all over it.
?? Why does a hash index not help with BETWEEN?
A hash mixes the order up on purpose. Neighbouring values lie anywhere.
?? What happens when a page of the tree is full?
It splits into two, and the page above gets one more signpost.
?? Why not put an index on every column?
Each one must be updated with every write, and all of them need space and memory.
