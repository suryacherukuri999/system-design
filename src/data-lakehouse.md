title: Data lakehouse: a lake with the safety of a warehouse
sum: One copy of the data in cheap storage, and still safe changes, quick questions and yesterday's version. How a table format does it with a diary.
words: data lakehouse delta lake iceberg hudi table format transaction log snapshot manifest acid object storage time travel schema evolution copy on write merge on read compaction clustering partition medallion bronze silver gold concurrent writers optimistic
---
Many companies have both: a [lake](data-lake.html) with everything raw, and a [warehouse](data-warehouse.html) with the clean tables for the reports. So everything lies there twice, jobs copy from one to the other all night, and the two never quite agree.

::flow Before: two copies, and jobs between them
Sources:db@0,0 | Lake:st@1,0 | Warehouse:db@2,0
AI training:s@1,1 | Reports:s@2,1
Sources > Lake
Lake => Warehouse: copy
Lake > AI training
Warehouse > Reports
::

::flow After: one copy for everybody
Sources:db@0,0 | Lakehouse:hl@1,0
AI training:s@0,1 | Reports:s@1,1 | Live numbers:s@2,1
Sources > Lakehouse
Lakehouse > AI training
Lakehouse > Reports
Lakehouse > Live numbers
::

A **lakehouse** keeps the cheap files of the lake, and adds what was missing: changes that happen completely or not at all, single rows that can be changed, fixed columns, and quick questions.

> ex: A library with a list at the entrance|The books stand on the shelves in any order. What counts is the list at the entrance. A new book is brought in quietly, and only when it is written into the list does it exist for the visitors.

## What goes wrong in a plain lake
::seq A job dies in the middle
Job | Files | Reader
0>1: file 1 of 3
0>1: file 2 of 3
0!: crash
2>1: give me the whole folder
1=>2: 2 of 3 files || two thirds of the day
2!: a wrong report, and nobody notices
::

## The idea: a diary beside the files
The data files are never changed. Beside them lies a small **diary** (the table format). It says which files belong to the table **right now**. Readers always look into the diary first.

::tables The diary of the table "orders"
[diary] version, what happened, files that count now
1, first load, A; B
2, new day, A; B; C !cool
3, one order corrected, A; B2; C !ok
::

::flow What lies in the folder
Reader:c@0,1 | Diary, version 3:hl@1,1
A.parquet:ok@2,0 | B2.parquet:ok@2,1 | C.parquet:ok@2,2
B.parquet, old:x@1,2
Reader > Diary, version 3
Diary, version 3 > A.parquet
Diary, version 3 > B2.parquet
Diary, version 3 > C.parquet
::

### Writing: first the files, then one line in the diary
::seq Now a crash does no harm
Job | Files | Diary | Reader
0>1: D1, D2, D3 are written
3>2: which files count?
2>3: version 3 || the new ones are not mentioned yet
0>2: version 4: D1 to D3 also count || one single step
3>2: which files count?
2+>3: version 4, all of them
::

If the job dies before the last step, a few files lie around that nobody looks at. They are cleaned up later. So each reader sees **everything or nothing** of a change.

### Two writers at the same time
Both read version 4 and both want to write version 5. Only one can be the first.

::seq The second one looks again
Job A | Diary | Job B
0>1: version 5, please
1+>0: done
2>1: version 5, please
1=>2: exists already
2: did A change the same files? No
2>1: then version 6
1+>2: done
::

If both changed the same files, B must calculate again. (This is [optimistic locking](transactions.html): work first, check at the end.)

## Changing one row
A Parquet file cannot be changed, only written again. For one corrected order in a file of 250 MB there are two ways:

::stack Two ways to change a row
cols: | Copy on write | Merge on read
{plain} What is written | The whole file again, with the new row | A small extra file: "row 7 is now this"
{plain} Writing | Slow | Quick
{plain} Reading | Quick | Slower: put both together each time
{good} Good for | Few changes, many readers | Changes all the time, for example from [CDC](change-data-capture.html)
::

With the second way a cleaning job must merge the small files from time to time, otherwise reading gets slower and slower.

## Gifts of the diary
**Look back.** Old files stay for some days. So you can ask for yesterday's table, find out when a number went wrong, or go back.

::note Three questions that a plain lake cannot answer
SELECT * FROM orders VERSION AS OF 3 || how did the table look then?
SELECT * FROM orders TIMESTAMP AS OF '2026-12-23' || how did it look yesterday?
RESTORE TABLE orders TO VERSION AS OF 3 || go back, today was a mistake
::

(The words differ a little between the tools.)

**Columns with rules.** The diary knows the columns. A job that suddenly sends text instead of a number is refused. New columns can be added, and old files simply count as "empty" there.

**Quick questions.** For each file the diary notes the smallest and the largest value. So most files are never opened:

::cells "Order 7,310, please": one file of four
row File: A:dim, B:dim, C:ok, D:dim
row Order from: 1:dim, 2501:dim, 5001:ok, 7501:dim
row Order to: 2500:dim, 5000:dim, 7500:ok, 9900:dim
::

That works best if similar rows lie in the same file. So a cleaning job sorts them (*clustering*) and packs tiny files together (*compaction*).

**Night jobs and streams on the same table.** A stream adds a version every minute, the night job corrects a whole day, and readers always see a complete state.

## In practice
::flow Three layers in one house
Bronze: raw:st@0,0 | Silver: clean:st@1,0 | Gold: numbers:ok@2,0
Spark:s@0,1 | AI training:s@1,1 | Reports:s@2,1
Spark > Bronze: raw
Bronze: raw > Silver: clean
Silver: clean > Gold: numbers
AI training > Silver: clean
Reports > Gold: numbers
::

::stack The three known table formats
cols: Name | Good to know
{plain} Delta Lake | From the makers of Spark. Very common with Databricks
{plain} Apache Iceberg | Works with nearly all tools: Spark, Flink, Trino, Snowflake
{plain} Apache Hudi | Made for many small changes to rows
::

::stack Lake, warehouse, lakehouse
cols: | Lake | Warehouse | Lakehouse
{plain} Price of storage | Low | Higher | Low
{plain} Pictures, raw data | Yes | Hardly | Yes
{plain} All or nothing | No | Yes | Yes
{plain} Change a row | No | Yes | Yes
{plain} Speed of reports | Slow | Very quick | Quick, if you tidy up
{plain} Work for you | Little | Little | More: tidying, catalogue, rights
::

**Take it** when you have a lot of data, and both reports and AI training need the same data. **Do not** take it if a warehouse with 500 GB does everything you need. It is simpler.

## The official words
| They say | It means |
| **Open table format** | Delta Lake, Iceberg, Hudi: rules that make files behave like a table |
| **Transaction log** | The list of which files belong to the table now |
| **Snapshot** | The table as it was at one moment |
| **Time travel** | Reading an older moment |
| **ACID on files** | All or nothing, also in the lake |
| **Schema enforcement, evolution** | Wrong columns are refused, new ones are added in order |
| **Optimistic concurrency** | Two writers: the second one checks and tries again |

!! A lakehouse keeps cheap files in object storage, and a diary says which files belong to the table now.
!! A job writes its files first and then one line in the diary. So readers see all of a change or nothing.
!! The diary also gives me old versions, fixed columns, and lets a question skip most files.

?? Why did companies have lake and warehouse side by side?
The lake was cheap but unsafe, the warehouse safe but expensive and only for tables.
?? What happens if a job dies before the line in the diary?
Nothing for the readers. Its files are not mentioned anywhere and are deleted later.
?? What do two jobs do that write at the same time?
The second one is refused, looks whether the first changed the same files, and tries again with the next version.
?? Copy on write or merge on read for a table with constant changes?
Merge on read. Writing is quick, and a cleaning job merges the small files later.
?? How can you see yesterday's table?
The diary still has the old version, and its files are kept for some days.
