title: ETL: from many sources to one clean table
sum: Fetch, clean, load. How the nightly job works, how to run it twice without damage, and why many now load first and clean later.
words: etl elt extract transform load pipeline full refresh incremental change data capture airflow dag orchestration idempotent backfill data quality schema change upsert append partition overwrite batch streaming dbt
---
The boss asks: "How much did we earn last month with customers who also wrote to support?" The orders are in PostgreSQL, the payments at a payment company, the support letters in another tool, the clicks in log files. **No single place knows the answer.**

An **ETL** job brings everything together: **E**xtract (fetch), **T**ransform (clean and reshape), **L**oad (put it into one place).

::flow Many sources, one clean place
Orders:db@0,0 | Payments:x@0,1 | Clicks:st@0,2
Fetch, clean, load:hl@1,1 | Warehouse:db@2,1
Orders > Fetch, clean, load
Payments > Fetch, clean, load
Clicks > Fetch, clean, load
Fetch, clean, load > Warehouse
::

> ex: Cooking|Buy the things in three shops, wash and cut them, put them into the pot. Nobody throws unwashed carrots with the shop's sticker on them into the soup.

## E: fetch
::stack Four ways to fetch
cols: How | Good | Bad
{plain} Everything, each time | Very simple, never wrong | Slow with large tables
{good} Only what is new (`changed_at > last run`) | Small, quick | Misses deleted rows
{good} [Read the database log](change-data-capture.html) | Sees everything, little load | One more system
{plain} Ask another company's API | Often the only way | Pages, limits, errors
::

When you ask somebody else's API, three things are always needed:

::seq Page by page, politely, and again after errors
Job | Payment company
0>1: page 1, please
1>0: 100 payments, next: page 2
0>1: page 2, please
1=>0: 429, too many questions
wait 0: 30 seconds
0>1: page 2, please
1+>0: 100 payments, no next page
::

> tip: Never from the busy one|Do not read 200 million rows from the database that serves your customers in the evening. Take a [copy](replication.html), and the quiet hours.

## T: clean and reshape
### Cleaning
::tables One customer is there twice, one row is broken
[raw] name, email, country, sum
Anna B., ANNA@mail.com, US, 30
anna b, anna@mail.com, USA, 30 !dim
Ben, , Germany, -5 !hot
op clean
[clean] customer, email, country, sum
42, anna@mail.com, US, 30 !ok
::

- Write everything the same way: small letters, `US` for USA and America, one time zone (UTC).
- Remove doubles.
- What is missing or impossible? Not simply delete it. Put it into a separate list that somebody looks at.

### Reshaping
Now the raw facts become what people ask for: "earned per day and country". Here you must **agree on words**: Is an order money earned when it is placed or when it is paid? Do returned goods count? If every team decides that alone, there are three different "earnings" in the same meeting.

## L: load
::stack Four ways to write it down
cols: How | Meaning | Twice by accident?
{plain} Replace everything | Empty the table, fill it again | Harmless
{hot} Append | Put new rows below | **Everything is there twice**
{good} Replace a day | Delete the 24th, write the 24th | Harmless
{good} Update or insert (*upsert*) | Same key: change it. New key: add it | Harmless
::

## The most important rule: twice must be harmless
Jobs fail at night. Then they are started again. Perhaps the first one had already written half.

::seq A job that may run as often as you like
Scheduler | Job for Dec 24 | Warehouse
0>1: start
1>2: delete Dec 24, write Dec 24
2!: crash in the middle
0>1: start again
1>2: delete Dec 24, write Dec 24
2+>1: done, exactly once in the table
::

So a job always works on **a fixed day**, given from outside, and never on "now". Then you can also repeat old days: if you find a mistake in the calculation, you let the job run again for the last 90 days (a **backfill**).

## Many jobs, one plan
The report needs the clean orders, which need the raw orders. So the jobs form a plan with arrows, and no circle (in books: a **DAG**).

::flow The night of the 24th
Fetch orders:s@0,0 | Clean orders:s@1,0 | Earnings per day:s@2,0
Fetch payments:s@0,1 | Clean payments:s@1,1 | Email to the boss:ok@2,1
Fetch orders > Clean orders
Fetch payments > Clean payments
Clean orders > Earnings per day
Clean payments > Earnings per day
Earnings per day +> Email to the boss
::

A tool such as **Airflow** starts them at the right time and in the right order, repeats what failed, and calls somebody if it does not help. If "Fetch payments" fails, "Clean orders" still runs, but the report waits.

## Check before you show it
A wrong report is worse than none. After each step, ask a few simple questions:

::steps A gate in front of the report
Is anything there? | 48,201 rows, yesterday 47,900 | fine
Is each order there only once? | 0 doubles | fine
Is something empty that must not be? | 3 orders without a country | fine, under 1%
Is the sum believable? | 0 dollars? Yesterday 1.2 million | **stop, call somebody**
::

### And when the source changes
| Change | What happens |
| A new column | Mostly harmless. Take it or leave it |
| A column renamed or gone | The job must stop loudly, not load empty values |
| Same name, new meaning (cents instead of dollars) | The worst one. Only the check on sums finds it |

## First load, then clean: ELT
Modern [warehouses](data-warehouse.html) are so strong that they can clean the data themselves, with SQL. So load everything raw first, and reshape it there.

::stack ETL or ELT
cols: | ETL | ELT
{plain} Order | Clean, then load | Load raw, then clean inside
{plain} Raw data kept? | Mostly not | Yes, so you can calculate again later
{plain} Who can change it | People who write programs | Everybody who knows SQL
{hot} Private data | Can be removed **before** it is loaded | Lies in the warehouse in raw form
{good} Today | When data must be cleaned first (health, cards) | The normal case
::

## Each night, or all the time?
Reports for the morning: once a night is simple and cheap. If you need numbers that are a minute old, the same steps run all the time as a [stream](batch-stream.html): fetch from Kafka, clean, load. That costs more and is harder to repair. So ask first: "What would you do differently if the number were from one minute ago?"

## The official words
| They say | It means |
| **Full load, incremental load** | Everything again, or only what is new |
| **Staging area** | The place for raw data in between |
| **Orchestration (Airflow)** | Starts the steps in order and again after a failure |
| **Idempotent load** | Run twice, same result. Mostly by replacing one whole day |
| **Data quality checks** | No empty names, no lost rows, no strange numbers |

!! ETL fetches from many sources, cleans, and loads into one place. With strong warehouses I load raw first and clean there.
!! Each job works on a fixed day and replaces that day. So it can run twice without damage, and I can repeat old days.
!! Before anybody sees the report, I check the number of rows, doubles, empty values and whether the sum is believable.

?? What do the three letters stand for?
Extract, transform, load: fetch, clean and reshape, write into the target.
?? Why is appending dangerous?
If the job runs twice, all rows are there twice. Replacing a day or updating by key is safe.
?? What is a backfill?
Letting the job run again for old days, for example after a mistake was corrected.
?? Why load raw data first?
The warehouse is strong enough to clean it, and you can calculate again later because the raw data is still there.
?? A source suddenly sends cents instead of dollars. What finds it?
Only a check of the values, for example comparing the sum with yesterday.
