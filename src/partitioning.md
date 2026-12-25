title: Partitioning: one large table in many small pieces
sum: Cut a table by month, by country or by a hash, inside one database. Questions skip whole pieces, and old data disappears in a moment.
words: partitioning partition pruning range list hash horizontal vertical partition key drop partition retention hot data maintenance sharding difference
---
The table `orders` has 2 billion rows. The index is larger than the memory. Deleting the orders of 2019 takes all night, and everything is slow meanwhile. But nearly every question is about this month. So why keep everything in one pile?

> ex: The filing cabinet|You do not throw all letters of ten years into one drawer. You take one drawer per year. "The letter from last week" is in the top one. And in January you carry the oldest drawer to the cellar, as a whole.

**Partitioning** cuts one large table into smaller ones, inside the **same** database. For your program it is still one table called `orders`.

::flow You see one table, the database sees many
Your program:c@0,1 | orders:hl@1,1
2026, October:db@2,0
2026, November:db@2,1
2026, December:db@2,2
Your program > orders
orders > 2026, October
orders > 2026, November
orders > 2026, December
::

## Two directions to cut
**By rows** (horizontal): each piece has all columns, but only some of the rows. This is what people normally mean.

::tables Cut by rows: October here, November there
[orders, October] id, date, customer, total
901, 10-03, Anna, 30
902, 10-17, Ben, 12
[orders, November] id, date, customer, total
950, 11-02, Cara, 80
951, 11-20, Anna, 25
::

**By columns** (vertical): each piece has all rows, but only some of the columns. The wide ones that are rarely read go away, and the other piece gets slim and quick.

::tables Cut by columns: the heavy ones go into their own table
[products] id, name, price
1, lamp, 30
2, desk, 200
[product details] id, long description, big picture
1, 4 pages of text, 3 MB
2, 2 pages of text, 5 MB
::

## Three rules: who goes where?
::stack Range, list, hash
cols: Rule | Example | Good for | Danger
{tcp} **Range** | Each month its own piece | Dates, "last week" | All new rows go into the newest piece
{ip} **List** | Germany + Austria, France, the rest | Countries, kinds | One country may be huge
{app} **Hash** | hash(customer) modulo 8 | Spreading evenly | Ranges are spread over all
::

```
CREATE TABLE orders (id bigint, created_at date, total numeric)
PARTITION BY RANGE (created_at);

CREATE TABLE orders_2026_12 PARTITION OF orders
FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
```

## The great win: whole pieces are skipped
"All orders from 10 to 20 December." The database compares the dates with the borders and opens only one piece. This is called **pruning**.

::cells One of twelve pieces is opened
row orders: Jan:dim, Feb:dim, Mar:dim, Apr:dim, May:dim, Jun:dim, Jul:dim, Aug:dim, Sep:dim, Oct:dim, Nov:dim, Dec:ok
ptr 11: only here
::

But only if the question **contains** the key. "All orders of Anna" has no date, so all twelve pieces must be opened, and that is slower than before.

::stack So the key must fit your questions
cols: Most questions are | Cut by
{good} "The last 24 hours", "this month" | Date
{tcp} "Everything of customer 7" | Customer (hash)
{eth} Both | Date, plus a normal index on the customer in each piece
::

Partitioning does not replace [indexes](indexes.html). Every piece has its own, smaller index: first choose the piece, then use its index.

## The second win: throwing old data away
::lanes Deleting the orders of one month
x: 0, 1 hour, 2 hours, 3 hours
lane DELETE, row by row :: 0-2.8 50 million rows, each one logged, indexes updated:hot
lane DROP the piece :: 0-0.5 one moment:ok
::

A piece is a file. Dropping it means removing the file. Or you take it out of the table and put it onto cheap storage.

Other jobs get smaller too: a new index, a backup, a clean-up can run piece by piece. Old pieces never change, so they need no more care.

## What can go wrong
### One piece is much larger
You cut by customer, and one customer makes 60% of all orders.

::bars Rows per piece
Big customer | 1.2 billion | 1200 | hot
Customers A to H | 300 million | 300
Customers I to P | 280 million | 280
Customers Q to Z | 220 million | 220
::

Take another key, or cut the large one again, for example by month.

### Too many pieces
For each question the planner must look at the list of pieces. A thousand tiny ones cost more than they save.

::bars Pieces per year
One per hour | 8,760 | 8760 | hot
One per day | 365 | 365
One per month | 12 | 12 | good
::

Start with months. Take days only when each day has many millions of rows.

### Tomorrow's piece is missing
If nobody has made the piece for January, writes on 1 January fail. Let a small job make the next ones in advance, and set an alarm for it.

### Unique across all pieces
Each index knows only its own piece. So a unique rule must contain the key: "id **and** date".

## Is this sharding?
Nearly. The difference is where the pieces live.

::flow Left: one machine. Right: many machines
Program:c@0,0 | One database^12 pieces:db@0,1
Program#2:c@2,0 | Machine 1:db@1,1 | Machine 2:db@2,1 | Machine 3:db@3,1
Program > One database^12 pieces
Program#2 > Machine 1
Program#2 > Machine 2
Program#2 > Machine 3
::

| | Partitioning | Sharding |
| The pieces are | In one database | On many machines |
| Helps with | Large tables, old data | Too much for one machine |
| More writes per second? | Hardly, it is the same machine | Yes |
| Joins and transactions | As always | Hard |

Often partitioning is the first step, and [sharding](sharding.html) comes much later, or never.

## When does it pay?
When a table has more than about 100 million rows, **and** most questions name the date (or another clear key), **or** old data must go regularly. For a table with a million rows a good index is enough.

## The official words
| They say | It means |
| **Partition pruning** | Only the parts that can hold the answer are read |
| **Retention** | Old parts are thrown away whole, which takes no time |
| **Horizontal, vertical partitioning** | Cutting by rows, or cutting by columns |
| **Partition maintenance** | Making the part for next month in time |

!! Partitioning splits one table inside one database. The two gains are skipping whole pieces and dropping old ones in a moment.
!! It helps only when the questions contain the partition key. Otherwise every piece must be opened.
!! Partitioning is one machine, sharding is many machines.
?? What is pruning?
The database compares your condition with the borders of the pieces and opens only those that can contain hits.
?? Why is dropping a piece so much quicker than DELETE?
It removes one file, instead of deleting, logging and updating indexes for millions of single rows.
?? You cut by month. Is "all orders of customer 7" quicker now?
No, slower. It must look into every month. Add an index on the customer in each piece, or a date in the question.
?? Name one danger of too many pieces.
The planner must look through the whole list for each question, and each tiny piece costs some memory.
?? Does partitioning let you write more per second?
Hardly. All pieces are still on the same machine.
