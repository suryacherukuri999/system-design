title: Data warehouse: a database for questions, not for orders
sum: Why your shop's database is bad at reports, how storing by column makes them a hundred times faster, and how the tables are arranged.
words: data warehouse olap oltp columnar storage row storage compression zone maps block skipping mpp massively parallel star schema snowflake schema fact table dimension grain slowly changing dimension snowflake bigquery redshift materialized view storage compute separation
---
Your shop's database answers small questions all day: "Order 7, please." Then somebody asks: "Earnings per country and month, for the last five years." The database reads 400 million rows, takes 20 minutes, and meanwhile the shop is slow for everybody.

Two kinds of work, two kinds of database:

::stack Running the shop, and understanding the shop
cols: | Daily work (OLTP) | Questions (OLAP)
{plain} Example | "Save order 7" | "Earnings per month since 2021"
{plain} Touches | 1 to 100 rows | Millions to billions of rows
{plain} Columns | All of them | 3 of 80
{plain} Changes | All the time | Loaded in the night or every few minutes
{plain} Users | All customers | 50 people in the office
{good} Database | PostgreSQL, MySQL | Snowflake, BigQuery, Redshift
::

A **data warehouse** collects the data of all systems in one place, cleaned, with their whole history, and made for the right column of this table.

> ex: Kitchen and archive|In the kitchen of a restaurant everything lies ready for one plate at a time. How many tomatoes were used in the last five years? For that you do not go into the kitchen at lunch time. You go to the archive.

## The secret: store by column
A normal database stores **row by row**: everything about order 1, then everything about order 2.

::cells By row: to add up the sums you must read everything
row Disk: 1, Anna, US, 30:ok, 2, Ben, DE, 12:ok, 3, Cara, US, 55:ok
::

::cells By column: all sums lie side by side
row Number: 1, 2, 3
row Name: Anna, Ben, Cara
row Country: US, DE, US
row Sum: 30:ok, 12:ok, 55:ok
note: only this last row is read
::

If a table has 80 columns and the question needs 3, that is 27 times less to read. (For "give me the whole order 7" it is the other way round: 80 places instead of one.)

### And it gets much smaller
Values of one column look alike, so they can be packed very well:

::cells "Country", sorted: three notes instead of eight words
row As it is: DE, DE, DE, US, US, US, US, IN
row Packed: 3 × DE:ok, 4 × US:ok, 1 × IN:ok
::

### And whole blocks are skipped
For each block of, say, a million rows the warehouse notes the smallest and the largest value.

::cells "Only December": three of four blocks are never opened
row Block: 1:dim, 2:dim, 3:dim, 4:ok
row From: Jan 1:dim, Apr 2:dim, Aug 1:dim, Nov 20:ok
row To: Apr 1:dim, Jul 31:dim, Nov 19:dim, Dec 24:ok
::

::bars Earnings of December, 1 TB table
Row by row | 1,000 GB read | 1000 | hot
Only 3 columns | 40 GB | 40
Packed | 8 GB | 8
Only the right blocks | 1 GB | 1 | good
::

## Many machines at once
::flow One question, cut into pieces
Question:c@0,0 | Boss:hl@1,0
Machine 1:s@0,1 | Machine 2:s@1,1 | Machine 3:s@2,1
Files of all tables:st@1,2
Question > Boss
Boss > Machine 1
Boss > Machine 2
Boss > Machine 3
Machine 1 > Files of all tables
Machine 2 > Files of all tables
Machine 3 > Files of all tables
::

Each machine adds up its part, and the boss adds the partial sums. In modern warehouses the data lies in an [object store](object-storage.html), **apart** from the machines that calculate. So you can switch on 50 machines for the monthly report and none at night. Two teams can use their own machines on the same data and do not disturb each other.

## How the tables are arranged: a star
In the middle stands what **happened**, with numbers. Around it stands what **describes** it.

::flow A star: one fact table, four descriptions
Sales:hl@1,1
Customer:db@1,0 | Product:db@0,1
Date:db@2,1 | Shop:db@1,2
Sales > Customer
Sales > Product
Sales > Date
Sales > Shop
::

::tables Facts are long and narrow, descriptions short and wide
[sales (facts)] date, customer, product, pieces, sum
20261224, 42, 5, 1, 30 !ok
20261224, 7, 9, 2, 24
[customer] id, name, city, since
42, Anna, Dallas, 2023 !ok
7, Ben, Berlin, 2025
::

| | Fact table | Description (dimension) |
| Contains | Numbers that can be added | Words to group and filter by |
| Rows | Billions | Thousands to millions |
| Grows | Every second | Slowly |

A question always looks the same: join the star, filter, group, add up.

::note Earnings per city in December
SELECT c.city, sum(s.sum) || the city, and the money added up
FROM sales s JOIN customer c ON s.customer = c.id || facts with one description
WHERE s.date BETWEEN 20261201 AND 20261231 || only December
GROUP BY c.city; || one line per city
::

If the descriptions are split further (city, then country, in their own tables), the picture looks like a **snowflake**. It saves a little space and costs more joins. Most people take the simple star.

### What is one row?
The first question for each fact table, called the **grain**. One row per **order**? Then you can never ask which product sold best. One row per **product in the order**? Then you can add up both. Take the finest one you can pay for: adding up later is easy, splitting is impossible.

### When a description changes
Anna moves from Dallas to Austin. To which city do her old purchases belong?

::tables Keep both, with a time
[customer] key, id, name, city, from, to
901, 42, Anna, Dallas, 2023-02-01, 2026-06-30 !dim
902, 42, Anna, Austin, 2026-07-01, open !ok
::

Old sales point to 901, new ones to 902. So the report for 2024 still says Dallas. (If you simply write over it, all her history moves to Austin.) Books call it a *slowly changing dimension*, type 2.

## How data gets in
::flow Every night or every few minutes
Sources:db@0,0 | Raw:st@1,0 | Clean:st@2,0
Star tables:ok@2,1 | Reports:c@1,1
Sources > Raw: load
Raw > Clean: check
Clean > Star tables: arrange
Star tables +> Reports
::

- Loading a day twice must do no harm ([ETL](etl.html)).
- Check before you show: number of rows, doubles, believable sums.
- Results that are asked for each morning are calculated once and kept ([materialized view](materialized-views.html)).

## Warehouse or lake?
::stack Two places, often both
cols: | [Lake](data-lake.html) | Warehouse
{plain} Holds | Everything, raw | Only what was cleaned
{plain} Used by | Engineers, AI people | Everybody who makes reports
{plain} Price per TB | Low | Higher
{plain} Speed | Depends | Quick
::

There is also a way to have both in one: the [lakehouse](data-lakehouse.html).

**When?** If reports disturb your shop, if the answer lies in several systems, or if you need history. With 50 GB a [copy](replication.html) of your PostgreSQL is enough for a long time.

## The official words
| They say | It means |
| **Columnar storage** | Each column lies together, so only the needed ones are read |
| **Fact table, dimension table** | What happened, and who, what, where and when |
| **Star schema, snowflake schema** | Facts in the middle, dimensions around, and those split again |
| **MPP (massively parallel processing)** | Many machines work on one question |
| **Zone maps** | Smallest and largest value of each block, to skip it |
| **Separation of storage and compute** | Keep much, and rent the thinking only when needed |

!! The shop's database is for small, quick changes. For questions over millions of rows I take a warehouse that stores by column.
!! It is quick because it reads only a few columns, they are packed well, and whole blocks are skipped.
!! I arrange the tables as a star: facts with numbers in the middle, descriptions around them. First I decide what one row means.

?? Why is storing by column good for reports?
A report needs few columns of very many rows. Only these columns are read, and they can be packed very well.
?? Why is it bad for a shop?
Saving one order would mean writing to 80 different places.
?? What is the difference between a fact and a dimension?
Facts are events with numbers, such as sales. Dimensions describe them, such as customer, product and date.
?? What does "grain" mean?
What exactly one row stands for, for example one product in one order. The finer, the more questions can be answered.
?? Anna moves. Why keep her old row?
So that old sales still belong to the old city, and old reports do not change.
