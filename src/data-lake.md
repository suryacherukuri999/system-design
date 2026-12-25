title: Data lake: keep everything, decide later
sum: Cheap storage for raw data of every kind. Zones, file formats, folders by day, the catalogue, and how a lake turns into a swamp.
words: data lake object storage s3 schema on read schema on write parquet orc avro csv partition bronze silver gold medallion raw zone curated catalog glue hive metastore small files compaction data swamp athena trino spark delta iceberg hudi privacy
---
A music app collects 20 TB a day: which song was played, which was skipped, what people search for, error messages, pictures of albums. What will you need later? You do not know yet. In a [warehouse](data-warehouse.html) you would have to decide the tables first, and storing there is expensive.

A **data lake** turns it round: **keep everything as it comes, cheaply. Think about its form when you read it.**

> ex: The attic|You put boxes up there because you may need them one day. Cheap and quick. But if nobody writes on the boxes what is in them, after five years nobody finds anything.

## Where does it lie?
In an [object store](object-storage.html) such as Amazon S3: nearly endless, very safe, about 2 cents per GB and month. It takes everything:

::flow Everything goes into the lake
Databases:db@0,0 | Clicks:q@0,1 | Pictures, sound:c@0,2
Lake (S3):st@1,1
Reports:s@2,0 | AI training:s@2,1 | Search for errors:s@2,2
Databases > Lake (S3)
Clicks > Lake (S3)
Pictures, sound > Lake (S3)
Lake (S3) > Reports
Lake (S3) > AI training
Lake (S3) > Search for errors
::

## When is the form decided?
::stack Two orders of work
cols: | Warehouse | Lake
{plain} The form is decided | **Before** writing (*schema on write*) | **When reading** (*schema on read*)
{plain} What fits in | Tables only | Tables, JSON, pictures, sound
{plain} Loading | Slow and careful | Just drop it in
{plain} Reading | Quick and safe | You must know what is in it
{plain} Price per TB | High | Low
::

## File formats: do not keep it as text
A text file (CSV, JSON) must be read completely, even for one column. **Parquet** stores each column together ([why this is quick](data-warehouse.html)), pressed small, with notes about the smallest and largest value.

::bars The same billion rows. "What is the average length?" must read
JSON | 1,000 GB | 1000 | hot
CSV | 600 GB | 600
Parquet, only one column | 8 GB | 8 | good
::

| Format | Stored by | Good for |
| CSV, JSON | Row, as text | Exchange with others, a first look |
| Avro | Row, packed | Messages on their way, writing quickly |
| Parquet, ORC | Column, packed | Everything that is read for reports |

## Folders by day
Most questions are about a time: "last week". So put each day into its own folder. Then all others are never opened.

::note The folder name is part of the question
s3://lake/plays/day=2026-12-23/part-01.parquet || Wednesday
s3://lake/plays/day=2026-12-24/part-01.parquet || Thursday
WHERE day = '2026-12-24' || opens only one of 1,000 folders
::

Do not overdo it. A folder for each **user** would make 50 million folders with tiny files. A good folder holds at least some 100 MB.

## Three zones
Raw data is not for everybody. So the lake has areas, and data gets better from one to the next. Many call them bronze, silver and gold.

::flow From raw to ready
Bronze: as it came:st@0,0 | Silver: clean:st@1,0 | Gold: ready numbers:ok@2,0
Bronze: as it came > Silver: clean: check, no doubles
Silver: clean +> Gold: ready numbers: add up
::

::tables The same data in the three zones
[bronze] user, song, time
U42, 991, 24/12 9:01
u42, 991, 24/12 9:01 !dim
null, 17, ?? !hot
op clean
[silver] user, song, time
42, 991, 2026-12-24 09:01 !ok
op add up
[gold] day, song, plays
2026-12-24, 991, 1204330 !ok
::

- **Bronze** is never changed. If you find a mistake in the cleaning, you calculate silver again.
- **Silver** is for people who dig in data.
- **Gold** is for reports and for the boss.

## Asking questions
The lake itself is only files. Programs read them: **Spark** for large jobs, **Trino** or **Amazon Athena** for quick questions in [SQL](sql.html).

### The catalogue
How does Athena know which files are the table `plays`, and what the columns are called? From a **catalogue**:

::tables One line per table
[catalogue] table, where, columns, folders by
plays, s3://lake/plays/, user; song; time, day !ok
searches, s3://lake/search/, user; words; time, day
::

::seq A question to the lake
Person | Athena | Catalogue | S3
0>1: plays on the 24th?
1>2: where is "plays"?
2>1: this folder, these columns
1>3: read day=2026-12-24, column song
3>1: 8 GB instead of 20 TB
1+>0: 41 million
::

## The trouble with tiny files
A stream writes a small file every second. After a day a folder has 86,400 files with 200 KB each. For each file there is a separate request, so opening takes longer than reading.

::flow At night the small ones are packed together
86,400 tiny files:bad@0,0 | Packing job:w@1,0 | 70 files of 250 MB:ok@2,0
86,400 tiny files > Packing job
Packing job +> 70 files of 250 MB
::

## The swamp
A lake where nobody writes anything down becomes a **swamp**: files without a name, three copies of the same table, tables that stopped a year ago, and nobody dares to delete anything.

What helps:
- Each table has an **owner** and one sentence that says what it is.
- The catalogue shows when it was last filled.
- Old raw data moves to a cheaper shelf, and after some time it is deleted by itself.

### Private data
Copies of everything also means: copies of names, addresses, payments. So: encrypt it, let only a few people into bronze, hide names in silver, note who has read what. And if Anna says "delete me", you must find her in **all** files. That is hard in a plain lake.

## Where the plain lake ends
::stack What simple files cannot do
cols: Missing | What happens
{hot} All or nothing | A job dies in the middle, and readers see half a day
{hot} Two writers | They overwrite each other's files
{hot} Changing one row | A file cannot be changed, only written again
{hot} Going back | "How did the table look yesterday?" Nobody knows
::

New **table formats** (Delta Lake, Apache Iceberg, Hudi) put a small diary beside the files and solve exactly this. Then it is called a [data lakehouse](data-lakehouse.html).

**Take a lake** for very much data of all kinds, for AI training, and to keep raw data for years. **Do not** take one for 50 GB of neat tables. There a normal database is enough.

## The official words
| They say | It means |
| **Raw zone, curated zone** | As it came, and cleaned |
| **Bronze, silver, gold (medallion)** | The same idea in three steps |
| **Data catalog (Glue, Hive metastore)** | The list of what is there and who owns it |
| **Partitioning** | Folders for each day, so that less must be read |
| **Small files problem, compaction** | Too many tiny files, and merging them |
| **Data swamp** | A lake in which nobody finds anything |

!! A lake keeps everything raw and cheap in object storage. The form is decided when reading.
!! I store Parquet, in folders by day, and in three zones: raw, clean, ready.
!! Without owners and a catalogue it becomes a swamp. And for safe changes I need a table format such as Iceberg.

?? What does "schema on read" mean?
The data is stored as it comes, and only the reading program decides how to understand it.
?? Why Parquet and not JSON?
It stores columns together and packed, so a question reads only the columns it needs.
?? What do folders by day bring?
A question about one day opens only that folder and none of the others.
?? Why is the raw zone never changed?
If the cleaning had a mistake, everything can be calculated again from it.
?? What is the problem with many tiny files?
Each file needs its own request, so opening takes longer than reading. They are packed together at night.
