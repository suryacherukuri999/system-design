title: Apache Spark: a hundred computers, one sum
sum: Data in pieces, a plan that waits until the end, why moving data between machines is the expensive part, one giant key, and streams in tiny steps.
words: apache spark distributed processing rdd dataframe dataset lazy transformation action narrow wide shuffle job stage task driver executor cluster manager yarn kubernetes catalyst optimizer predicate pushdown column pruning broadcast join sort merge join hash join adaptive query execution aqe partition coalesce repartition bucketing skew salting cache lineage structured streaming micro batch watermark output mode trigger checkpoint parquet mapreduce trino flink databricks
---
You have 2 TB of sales data and want the takings per country. One computer needs hours, if the data fits at all. With Spark you write it as if it was one table, and a hundred computers do the work together.

> ex: Counting votes|One person would count for weeks. So every village counts its own box, and then only small slips of paper with the sums travel to the capital.

Good for: cleaning and joining very large data every night, preparing data for training AI, reports from a [data lake](data-lake.html).

Spark **calculates**. It does not store anything, and it is no database for your app.

## Data in pieces
::flow Takings per country
2 TB in S3:st@0,1 | Piece 1:s@1,0 | Piece 2:s@1,1 | Piece 3:s@1,2 | NO, SE:ok@2,0 | DE, FR:ok@2,2
2 TB in S3 > Piece 1
2 TB in S3 > Piece 2
2 TB in S3 > Piece 3
Piece 1 > NO, SE
Piece 2 > NO, SE
Piece 2 > DE, FR
Piece 3 > DE, FR
::

You see one table (a **DataFrame**). In reality it lies in many pieces (*partitions*), and each piece can be worked on alone.

```
sales = spark.read.parquet("s3://shop/sales")
(sales.filter("year = 2026")
      .groupBy("country").sum("price")
      .write.parquet("s3://shop/result"))
```

- Older and lower level: **RDD**, single rows of anything. Spark cannot look inside and cannot help you.
- With **DataFrames** and SQL it knows the columns and makes a better plan. Take this one.
- (In Scala and Java there is also the *Dataset*, where the compiler checks the types.)

## It is lazy, and that is clever
::steps Nothing happens until the last line
`filter`, `groupBy`, `join` | Spark only writes down what you want
`write`, `count`, `show` | Now it must deliver. It looks at **everything** and makes one good plan
Then it calculates | And reads only what is really needed
::

::flow The same question, before and after the plan
Read all 80 columns:bad@0,0 | Join:s@1,0 | Only 2026:s@2,0
Only 2026, 3 columns:ok@0,1 | Join#1:s@1,1 | Result:ok@2,1
Read all 80 columns => Join: 2 TB
Join > Only 2026
Only 2026, 3 columns +> Join#1: 30 GB
Join#1 > Result
::

With files stored by column (**Parquet**), Spark skips columns and whole blocks while reading ([why](data-warehouse.html)). During the work it looks again: if a table became small, it changes the plan (*adaptive execution*).

## Who does what?
::flow One plans, many work
Driver:hl@1,0 | Cluster manager:s@2,0 | Executor 1:s@0,1 | Executor 2:s@1,1 | Executor 3:s@2,1
Driver > Cluster manager: 3 machines please
Driver > Executor 1
Driver > Executor 2
Driver > Executor 3
::

- **Driver:** your program. It makes the plan and hands out the tasks.
- **Cluster manager:** gives machines (Kubernetes, YARN).
- **Executors:** do the work, and keep pieces in memory if you want.
- If the data lies on a machine already, the work goes there. Moving code is cheaper than moving data.
- If an executor dies, its pieces are calculated again. Spark remembers how each piece was made.

> warn: Never call everything home|`collect()` brings the whole result to the driver. With 2 TB that is the end of it. Write it to files.

## Cheap steps and expensive steps
::stack The most important picture in Spark
cols: Kind | Example | Data travels?
{good} **Narrow** | Filter, change a column | No. Each piece alone
{hot} **Wide** | Group, join, sort, remove doubles | Yes. Everything with the same key must meet (*shuffle*)
::

::flow One shuffle
Piece 1:s@0,0 | Piece 2:s@0,1 | Write to disk:st@1,0 | Through the network:hl@1,1 | All of Norway:ok@2,0 | All of Germany:ok@2,1
Piece 1 > Write to disk
Piece 2 > Write to disk
Write to disk > Through the network
Through the network > All of Norway
Through the network > All of Germany
::

The parts between two shuffles are called **stages**. One stage = many **tasks**, one per piece. If a job is slow, count the shuffles first.

### Fewer and smaller shuffles
1. **Filter first**, and take only the columns you need.
2. **Small table? Give it to everybody.** 2 TB of sales with a list of 200 countries: every executor gets the list. The large table does not move at all.
3. **The same join every night?** Store both tables already sorted into the same boxes (*bucketing*).

::stack Three ways to join
cols: Way | When
{good} **Broadcast** | One side is tiny (under 10 MB by itself, more if you say so). No shuffle
{tcp} **Sort and merge** | Both are large. Both travel, are sorted, and run side by side ([Joins](joins.html))
{plain} **Hash** | One side fits into memory piece by piece
::

### How many pieces?
About 100 to 200 MB each. 100 GB = about 700 pieces. Too few: some do not fit into memory. Too many: more administration than work, and thousands of tiny files.

## One giant key
Shop "Mega" has half of all sales. After the shuffle, one task has half of the work.

::lanes 199 tasks are finished, one is not
x: 0 min, 10 min, 20 min, 30 min, 40 min
lane Task 1 :: 0-1 done:ok
lane Task 2 :: 0-1 done:ok
lane Task Mega :: 0-4 still working:hot
::

::tables Salt: make ten small keys out of one large one
[before] key, rows
Mega, 1,000,000 !hot
Tiny, 1,000
[after] key, rows
Mega_0, 100,000 !ok
Mega_1, 100,000 !ok
..., ...
Mega_9, 100,000 !ok
op the other table must be repeated ten times, once for each number
::

Newer versions cut giant pieces by themselves. For a really extreme key you do it by hand.

## Keep it only if you use it again
A result that three later steps need can stay in memory (`cache`). That was Spark's great idea against the old [MapReduce](mapreduce.html), which wrote to disk after every step. But memory is limited: keep only what is used again and was expensive.

## Streams in tiny steps
The same program can run on data that keeps coming. Spark sees it as a table that grows at the bottom, and works every few seconds on the new rows.

::lanes Tiny batches
x: 0 s, 5 s, 10 s, 15 s
lane Events :: 0-1 collect; 1-2 collect; 2-3 collect
lane Spark :: 1-1.7 batch 1:ok; 2-2.7 batch 2:ok
::

- So there is always a small delay: from about a tenth of a second to some seconds.
- **Late data:** "wait 10 minutes for latecomers, then forget the window" ([watermark](streaming-engines.html)).
- It notes in S3 how far it has read, so after a crash it goes on there. The end must bear it if something is written twice.
- What to write out: only new rows, only changed rows, or the whole table each time.

## Spark or something else?
::stack Choose by the task
cols: Task | Take
{good} Large nightly jobs, many joins, data for AI | **Spark**
{tcp} Answer within milliseconds, exact counting | [Flink](flink.html)
{tcp} Somebody types SQL and wants an answer now | Trino, Athena
{plain} Fits on one machine (up to some 100 GB) | DuckDB, Polars, or just a [database](postgres.html). Quicker and simpler
{hot} An answer for one user in the app | Never Spark. Put the result into a database
::

::flow A typical place for Spark
Apps:c@0,0 | Kafka:q@1,0 | Data lake (Parquet):st@2,0 | Spark, at night:hl@2,1 | Tables for reports:db@1,1 | Screen:c@0,1
Apps > Kafka
Kafka > Data lake (Parquet)
Data lake (Parquet) > Spark, at night
Spark, at night > Tables for reports
Tables for reports > Screen
::

## The official words
| They say | It means |
| **Transformation, action** | Only planned, or really done now |
| **Lazy evaluation** | Nothing runs before a result is needed |
| **Catalyst optimizer** | Finds a better plan for what you wrote |
| **Predicate pushdown, partition pruning** | Filter while reading, and skip whole folders |
| **AQE (adaptive query execution)** | The plan is improved while it runs |
| **Repartition, coalesce** | Share out anew, or just put pieces together |
| **Data skew** | One piece is far bigger than the others |
| **Lineage** | How each piece was made, so that a lost one can be made again |
| **Structured Streaming** | Very small heaps, one after the other |

!! Events land as Parquet files in S3, sorted by date. A nightly Spark job joins them with the small product table by broadcast.
!! The expensive thing is the shuffle, so I filter early and take only the columns I need.
!! If one task runs ten times longer than the others, one key is too large, and I salt it.

?? What does "lazy" mean?
Spark only writes down the steps and starts when a result is really needed. So it can plan everything together.
?? What is a shuffle?
Rows with the same key are sent through the network to the same machine.
?? When is a join possible without a shuffle?
When one table is so small that every machine gets a full copy.
?? How do you notice a key that is too large?
Nearly all tasks are finished and one keeps running.
?? Why not use Spark for a page in the app?
It takes seconds just to start. It is made for large amounts, not for quick single answers.
