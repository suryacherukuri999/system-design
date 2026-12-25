title: What happens inside the database
sum: You send one line of SQL. Follow it from the connection, through the plan, down to the blocks on the disk and back.
words: parser planner optimizer executor buffer pool cache page block 8 kb explain analyze seq scan index scan nested loop hash join merge join statistics connection pool dirty page checkpoint slow query
---
A SQL command says **what** you want, never **how** to get it. The database finds the way by itself. Here is the whole journey of one question:

```sql
SELECT name FROM customers WHERE city = 'Dallas';
```

::flow The stations of one question
Your app:c@0,0 | Connection:s@1,0 | Parser:s@2,0
Executor:s@1,1 | Planner:hl@2,1
Pages in memory:cache@1,2 | Files on the disk:st@2,2
Your app > Connection: SQL text
Connection > Parser
Parser > Planner: a tree
Planner > Executor: best plan
Executor <> Pages in memory: pages
Pages in memory <> Files on the disk: if missing
Executor +> Your app: rows
::

> ex: Like a restaurant|You order "a pizza without olives" (SQL). The waiter writes it down (parser), the chef decides on the quickest order of work (planner), the cooks do it (executor). Most things already lie on the counter (memory). Only rarely does somebody have to walk to the cellar (disk).

## 1. The connection
Before the first question, a connection must be opened. Look how much talk that is:

::seq A new connection, only for one question
App | Database
0>1: TCP: hello
1>0: hello back
0>1: TLS: let us agree on a key
1>0: certificate and key
0>1: user name and password
1: start a process for this app
1>0: welcome
0=>1: SELECT name ... || only now the real question
1+>0: rows
::

Each connection also costs memory in the database. PostgreSQL starts a whole process for each one, several megabytes large. So programs keep a **connection pool**: a few open connections that are lent out and given back.

::flow Connection pool: 200 requests share 10 open connections
200 requests:c@0,0 | Pool of 10 connections:hl@1,0 | Database:db@2,0
200 requests > Pool of 10 connections: borrow one
Pool of 10 connections ~> 200 requests: give it back
Pool of 10 connections <> Database: always open
::

> tip: How many connections?|More is not faster. A database with 8 processor cores can only work on about 8 things at the same moment. A usual start is **2 × cores + number of disks**, so 10 to 20 for a small server. The others wait a moment in the pool.

## 2. The parser: is this a proper sentence?
It reads the words, looks up whether the table and columns exist, and checks whether you are allowed to read them. The result is a tree.

::tree From text to a tree
SELECT
  show: name
  from: customers
  where: equal
    city
    'Dallas'
::

Errors like `syntax error at or near "FORM"` or `column "citty" does not exist` come from here.

## 3. The planner: which way is the cheapest?
There are nearly always several ways to the same answer. The planner estimates the price of each one, mostly by counting the **pages** (blocks) it must read, and takes the cheapest.

::bars Finding 40 customers among 1 million: pages to read
scale: log
Read the whole table | 25,000 pages | 25000 | hot
Index on city, then the rows | about 43 pages | 43 | good
::

How does it know that only about 40 live in Dallas? From **statistics**. The database counts in the background: how many rows, how many different cities, which are the most common.

> warn: Old statistics, bad plan|After loading a lot of new data the numbers may be wrong, and the planner picks a slow way. `ANALYZE customers;` counts again.

### Ways to read a table
::stack Four ways to read
cols: Way | What it does | Good when
{bits0} **Sequential scan** | Reads every page | You need a large part, or the table is tiny
{tcp} **Index scan** | Index first, then the row | Few rows are wanted
{ip} **Index only scan** | The index already has the answer | All wanted columns are in the index
{eth} **Bitmap scan** | Notes all places from the index, then reads page by page | A middle number of rows
::

### Ways to join two tables
**Nested loop:** for each row on the left, find the partners on the right. Good when the left side is short and the right side has an index.

::cells Nested loop: customer 1 looks for its orders, then customer 2, then 3
row customers.id: 1:hot, 2, 3
row orders.customer_id: 1:ok, 2:dim, 1:ok, 3:dim, 2:dim
::

**Hash join:** put the smaller table into a hash table in memory (find anything in one step). Then run over the larger table once. Good for large tables.

::flow Hash join
customers:db@0,0 | Hash table in memory:cache@1,0 | Result:ok@2,0
orders:db@1,1
customers > Hash table in memory: 1. fill by id
orders => Hash table in memory: 2. look up each one
Hash table in memory +> Result: pairs
::

**Merge join:** both lists are already sorted, so two fingers walk along them, only forwards. Good when an index delivers both in order.

::cells Merge join: two fingers on two sorted lists
row customers.id: 1, 2:hot, 3, 4, 5
ptr 1: finger 1
row orders.customer_id: 1, 1, 2:hot, 4, 5
ptr 2: finger 2
::

## 4. The executor: do the work
The plan is a tree of small workers. The top one asks the one below: "next row, please". The wish goes down, the rows come up, one after another.

::tree A plan: Dallas customers with their orders, largest first
Sort by total
  Hash join
    Read orders
    Hash table
      Index scan: customers in Dallas
::

## 5. Pages: never only one row
Disks work in blocks, and so do databases. A **page** has 8 KB in PostgreSQL and 16 KB in MySQL. If you need one row, its whole page is read.

::cells One page of 8 KB
row Page: header:dim, list:cool, free, free, row 3:ok, row 2:ok, row 1:ok
brace 0: page number
brace 1: where each row starts
brace 2-3: room for new rows
brace 4-6: the rows, filled from the back
::

::steps From one row to a whole table
One row | A customer with name, city, email | about 200 bytes
One page | 8 KB / 200 bytes | about 40 rows
One million rows | 1,000,000 / 40 = 25,000 pages | 200 MB
::

Now you see why reading the whole table is slow: 25,000 pages for 40 rows.

## 6. The buffer pool: memory first
Pages that were used lately stay in memory, in the **buffer pool**. Before going to the disk, the database looks there.

::flow Is the page already in memory?
Executor:s@0,0 | In memory?:hl@1,0 | Use it:ok@2,0
Read from the disk:bad@1,1 | Keep it in memory:cache@2,1
Executor > In memory?: page 812
In memory? +> Use it: yes
In memory? => Read from the disk: no
Read from the disk > Keep it in memory
Keep it in memory > Use it
::

::bars Fetching one page
scale: log
From memory | 0.1 µs | 0.1 | good
From an SSD | 100 µs | 100
From a spinning disk | 10 ms | 10000 | hot
::

When memory is full, a page that has not been used for a long time must leave. A healthy database finds about 99% of its pages in memory. That is why "more memory" is often the cheapest help.

## 7. And when something changes?
An `UPDATE` does not write into the table's file at once. That would be slow, because the pages lie all over the disk.

::seq How one change is saved
App | Database, in memory | Log on disk | Table files
0>1: UPDATE, COMMIT
1: change the page in memory
1=>2: add one line to the log || quick: always at the end
2>1: it is on the disk
1+>0: done
wait 1: seconds or minutes
1~>3: write the changed pages || a checkpoint
::

A page that was changed in memory but not yet written is called **dirty**. If the power fails now, nothing is lost: the database repeats the lines of the log. More in [transactions](transactions.html).

## See the plan yourself: EXPLAIN
Put `EXPLAIN ANALYZE` in front of any question, and the database shows its plan with real times.

::note Without an index
Seq Scan on customers || reads the whole table
  (cost=0..37500 rows=42) || the guess: price 37500, 42 rows
  (actual time=0.02..95.1 rows=40) || the truth: 95 ms, 40 rows
  Filter: (city = 'Dallas') || looked at each row
  Rows Removed by Filter: 999960 || read for nothing
::

::note After CREATE INDEX ON customers (city)
Index Scan using customers_city_idx || straight to the right rows
  (cost=0..165 rows=42) || a much smaller price
  (actual time=0.03..0.21 rows=40) || 0.2 ms instead of 95 ms
  Index Cond: (city = 'Dallas') || the index did the search
::

Read a plan from the inside out: the line that is moved in the most runs first. Look for three things: a Seq Scan on a large table, a guess far away from the truth, and a step that runs very often (`loops=`).

## Why is my question slow?
| What you see | Likely reason | What helps |
| Seq Scan, many rows removed | No index fits | Add an index |
| Guess and truth far apart | Old statistics | ANALYZE |
| "Sort Method: external merge, Disk" | Sorting does not fit into memory | An index in that order, or more memory for sorting |
| First run slow, second run quick | The pages came from the disk | More memory |
| Quick alone, slow with many users | Waiting for locks or a free connection | Shorter transactions, a pool |
| 100 small questions for one page | N+1 | One [JOIN](joins.html) |

## The official words
| They say | It means |
| **Query optimizer (planner)** | Thinks of several ways and takes the cheapest |
| **Execution plan** | The chosen way, step by step |

!! The database parses the SQL, the planner picks the cheapest plan with the help of statistics, and the executor runs it, page by page, from memory if possible.
!! For a slow query I start with EXPLAIN ANALYZE. I look for a full scan over a large table and for wrong guesses.
!! I use a connection pool, because opening a connection costs several round trips and memory in the database.

?? Why is a sequential scan sometimes the best plan?
If you need a large part of the rows, or the table is tiny, reading everything once is quicker than jumping between index and table.
?? How many pages must be read for one row?
The whole page the row lies in (8 KB in PostgreSQL), plus 3 or 4 index pages, most of them already in memory.
?? What is a dirty page?
A page that was changed in memory but not yet written to the table's file. The log protects it.
?? 200 requests arrive and the pool has 10 connections. What happens?
Ten work, the others wait a moment for a free one. That is better than 200 connections fighting for 8 processor cores.
?? The plan says rows=1 but the truth is 100,000. What do you do?
Run ANALYZE so that the statistics are fresh, and look at the plan again.
