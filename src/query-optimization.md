title: Making a slow question quick
sum: The database makes a plan for each question. Learn to read this plan, find the expensive part, and fix it: index, better wording, less data.
words: query optimization slow query explain plan planner optimizer cost sequential scan index scan n+1 select star pagination offset keyset cursor nested loop hash join merge join statistics analyze batch insert
---
One page of a shop needs 800 ms. The server is new, the network is quick. The reason is one line of SQL that reads 5 million rows to find 10. With one small change it takes less than 1 ms. Finding and fixing such questions is often cheaper than buying ten more servers.

> ex: Looking for a book|"Bring me the red cookbook." You can walk along every shelf of the library. Or you look into the catalogue first and go straight to shelf 14. The book is the same. The **way** is different, and the database has to choose the way.

## What happens to your question
::flow From text to rows
SQL text:c@0,0 | Parser:s@1,0 | Planner:hl@2,0
Rows:ok@0,1 | Executor:s@1,1 | Plan:p@2,1
SQL text > Parser
Parser > Planner
Planner > Plan
Plan > Executor
Executor > Rows
::

- The **parser** checks the grammar: do the table and the columns exist?
- The **planner** thinks about several ways and guesses the cost of each one: read all, or use the index? Which table first?
- The **executor** walks the cheapest way.

SQL says **what** you want. The planner decides **how**.

## Step 1: Find the right question to fix
The slowest question is often not the most expensive one. What counts is **time × how often**:

::bars Time per day
scale: log
Report, 10 s, once a day | 10 s | 10
Small question, 20 ms, 1 million times | 5.5 hours | 20000 | hot
::

Every database can keep a list of this: the *slow query log* in MySQL, `pg_stat_statements` in PostgreSQL. Take the line with the largest **total** time.

## Step 2: Look at the plan
Write `EXPLAIN ANALYZE` in front of the question, and the database shows its way:

```
EXPLAIN ANALYZE
SELECT id, total FROM orders WHERE customer_id = 7;
```

::note The answer, line by line
Seq Scan on orders || it reads the **whole table**. Bad sign
Filter: customer_id = 7 || it looks at each row and asks "is this a 7?"
Rows Removed by Filter: 4999960 || nearly 5 million rows were read **for nothing**
rows=10 (guess), 40 (real) || the planner guessed well enough
Execution Time: 812 ms || the price
::

After `CREATE INDEX ON orders (customer_id)` the first line becomes `Index Scan`:

::bars The same question
Reads the whole table | 812 ms | 812 | hot
Uses the index | 0.3 ms | 0.3 | good
::

::stack Signs in a plan
cols: You see | It means | Try
{hot} Seq Scan on a large table | Everything is read | An [index](indexes.html)
{hot} Many rows removed | Read much, needed little | A better index
{eth} Guess 10, real 500,000 | The planner's numbers are old | `ANALYZE` the table
{eth} Sort on disk | Too much for the memory | An index in the right order, or fewer rows
::

## Step 3: Fix it
### Do not hide the column
An index on `email` knows emails. It does not know `lower(email)`.

::stack Same meaning, other way
cols: Slow | Quick
{plain} `WHERE year(created_at) = 2026` | `WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01'`
{plain} `WHERE name LIKE '%son'` (the beginning is unknown) | An index on the name written backwards, or a [text search](search.html)
{plain} `WHERE phone = 5551234`, but phone is text | `WHERE phone = '5551234'`
::

### Take only what you need
`SELECT *` brings all 40 columns, also the long description. Name the columns that you show. With a bit of luck they are all in the index, and the table is not touched at all.

### One question instead of 51
The program asks for 50 orders, and then 50 times for the customer of each one. This is the [N+1 trap](joins.html). Ask once, with a join.

### Page 10,000
`OFFSET 100000 LIMIT 10` sounds cheap: only 10 rows. But the database must walk over the first 100,000 rows and throw them away.

::cells OFFSET walks, "after" jumps
row OFFSET: 1:hot, 2:hot, 3:hot, ...:hot, 100000:hot, 100001:ok, ...:ok
row After id 100000: 1:dim, 2:dim, 3:dim, ...:dim, 100000:dim, 100001:ok, ...:ok
brace 0-4: read and thrown away, or skipped with the index
::

Better: remember the last row that was shown, and ask for what comes after it: `WHERE id > 100000 ORDER BY id LIMIT 10`.

### Sums over millions of rows
No index makes "revenue of the whole year" quick, because every row is needed. Calculate it beforehand: a [materialized view](materialized-views.html), a table with one line per day, or a [cache](caching.html).

## How two tables are joined
You do not choose this. But you see these names in the plan, and you should know when each one is good.

::stack Three ways to find pairs
cols: Name | How | Good when
{tcp} **Nested loop** | For each order, look up the customer in the index | Few rows on the left, an index on the right
{ip} **Hash join** | Put all customers into a table in memory, then walk once through the orders | Many rows, no order
{app} **Merge join** | Both lists are sorted. Two fingers walk along them | Both are large and already sorted
::

::flow Hash join: build once, then only look up
Customers, the small table:db@0,0 | Table in memory:hl@1,0
Orders, the large table:db@0,1 | Look up each one:s@1,1 | Pairs:ok@2,1
Customers, the small table > Table in memory: build
Orders, the large table > Look up each one: read once
Table in memory > Look up each one
Look up each one > Pairs
::

## When the planner is wrong
It does not count, it **guesses**, from small notes about each table: how many rows, which values are frequent.
- The notes are old, because a million rows arrived an hour ago. Then run `ANALYZE`.
- The values are uneven: one customer has 2 million orders, all others have 10. The same plan cannot be good for both.

## Writing quicker
- **Many rows in one command.** 1,000 single INSERTs make 1,000 trips. One INSERT with 1,000 rows makes one.
- Keep [transactions](transactions.html) short, so nobody waits for a lock.
- Drop indexes that nobody reads. Each one slows down every write.

## My order of work
::steps One change at a time
Measure | Which question costs the most in total?
EXPLAIN ANALYZE | Where are many rows read and few needed?
Fix one thing | Index, wording, fewer columns, one question instead of many
Measure again | Is it really better? With real amounts of data, not with 100 test rows
::

## The official words
| They say | It means |
| **Query optimizer** | The part that chooses the way |
| **Sequential scan** | Reading the whole table from start to end |
| **Offset pagination** | Skipping rows each time. The later the page, the slower |
| **Keyset pagination (cursor)** | Going on after the last row you saw |
| **Statistics** | What the database knows about how many rows and which values there are |
| **Batching** | Many rows in one statement |

!! I look for the question with the most total time, not only the slowest one.
!! EXPLAIN ANALYZE shows the way the database takes. "Read a lot, kept a little" means an index is missing.
!! For deep pages I use "after this id" and not OFFSET.
?? A question takes 20 ms but runs a million times a day. Is it worth fixing?
Yes, very much. That is 5.5 hours of work per day.
?? Why is OFFSET 100000 slow?
The database walks over the first 100,000 rows only to throw them away.
?? The plan guesses 10 rows, but 500,000 come. What do you do?
The planner's notes are old. Run ANALYZE so that it counts again.
?? When is a hash join better than a nested loop?
When many rows must be joined and there is no useful index or order.
?? Why does an index on created_at not help with year(created_at) = 2026?
The index holds the full dates, not the calculated year. Write it as "from ... to ...".
