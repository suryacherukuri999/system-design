title: Denormalization: repeating data on purpose
sum: A copy of the name here, a ready counter there: reading gets quick, writing gets harder. When it pays, and how the copies stay true.
words: denormalization normalized redundant copy duplicate counter precomputed aggregate snapshot embed drift write amplification trigger reconciliation read heavy
---
In a [good schema](schema-design.html) each fact stands in exactly one place. That is clean. But to show one list of posts, the database must collect the pieces from four tables, 50,000 times per second. **Denormalization** means: we write some facts twice, on purpose, so that reading needs less work.

> ex: Your phone and the phone book|The full truth is in the phone book of the city. But you have written the five numbers that you need every day on a paper at the door. That is quick. The price: when your friend moves, you must correct the paper too.

## The clean way first
::tables Each fact once
[users] id, name
7, Anna
[posts] id, user_id, text
51, 7, Snow today
[likes] post_id, user_id
51, 8
51, 9
51, 12
::

To show the post with the name and "3 likes": read the post, look up the user, count the likes. For 20 posts on a page this is 20 look-ups and 20 counts.

## The same, prepared for reading
::tables One row has it all
[posts] id, user_id, user_name, text, like_count
51, 7, Anna, Snow today, 3 !ok
::

One read, no join, no counting.

::bars Rows touched to show 20 posts with 500 likes each
scale: log
Clean tables | 10,040 | 10040 | hot
With copies | 20 | 20 | good
::

## Three kinds of copies
### 1. Copy a column
`user_name` is now also in `posts`. But stop and think: should this copy **follow** the original, or **stay** as it was?

::stack Two copies that look the same but are not
cols: Example | If the original changes | Name
{tcp} Name of the writer on a post | The copy must change too | Synced copy
{good} Price of the lamp **in an old order** | The copy must **not** change. Anna paid 30 | Snapshot
::

A snapshot is not even denormalization. It is a new fact: "what was paid on that day".

### 2. Store a ready result
A counter (`like_count`), a sum (`order_total`), or a table with one row per day for reports.

### 3. Store the whole thing together
A recipe with all its steps and comments in one [document](document-databases.html), or one table for each question, as in [wide-column databases](wide-column-databases.html).

## The price: more to write
Anna changes her name. In clean tables this is **one** row. Now it is one row and all of her 3,000 posts:

::flow One change, many writes
Anna changes her name:c@0,1 | users, 1 row:db@1,0
posts, 3,000 rows:db@1,1 | search index:db@1,2
Anna changes her name > users, 1 row
Anna changes her name => posts, 3,000 rows
Anna changes her name => search index
::

So look at the numbers: how often is it read, how often is it changed?

::bars A name in the post: is the copy worth it?
scale: log
Read per day | 50 million | 50000000 | good
Changed per day | 2,000 | 2000 | hot
::

25,000 reads for each change: yes, it pays. A bank balance that changes with every payment: no.

## The danger: copies that lie
Extra writes are not the worst. Worse is when copy and original quietly stop being equal (**drift**).

::seq How a counter gets wrong
App | Database
0>1: like_count + 1
1+>0: done (lost on the way) || the app never hears it
0>1: like_count + 1, again
1!: 101, but only 100 people liked it
::

Other reasons: an old change arrives after a newer one, or a new colleague changes the original and does not know about the copy.

## Four ways to keep them equal
::stack From strict to loose
cols: How | Good | Bad
{good} **In the same transaction** | Never different | Only in one database, makes writing slower
{tcp} **Trigger** in the database | Nobody can forget it | Hidden, hard to find when it is slow
{ip} **By event**, a moment later | Writing stays quick, works for many copies | The copy is old for some seconds
{eth} **Check at night** | Finds and repairs everything that slipped through | Only once a day. Use it **in addition**
::

::flow The usual mix
Shop:c@0,0 | Original:db@1,0 | Events:q@2,0
Nightly check:s@1,1 | Copy:db@2,1
Shop > Original
Original > Events
Events > Copy
Nightly check > Original: compare
Nightly check +> Copy: repair
::

And one rule: write down who the **original** is. When two numbers differ, everybody must know which one is right.

## What to copy, and what not
| Good to copy | Bad to copy |
| Changes rarely: names, titles, pictures | Changes all the time: stock, balance |
| Read on every page | Read once a week |
| May be a few seconds old | Must be exact at each moment |

## First try the cheaper things
::flow Before you copy anything
Is an index missing?:hl@0,0 | Add it:ok@2,0
Is the question badly written?:s@0,1 | Rewrite it:ok@2,1
May the answer be a bit old?:s@0,2 | Cache or view:ok@2,2
Copy the data:hl@0,3
Is an index missing? +> Add it: yes
Is an index missing? > Is the question badly written?: no
Is the question badly written? +> Rewrite it: yes
Is the question badly written? > May the answer be a bit old?: no
May the answer be a bit old? +> Cache or view: yes
May the answer be a bit old? > Copy the data: no
::

::stack Three cousins
cols: | Where is the copy? | Who keeps it fresh?
{tcp} [Cache](caching.html) | In memory, beside the database | Your program, or a lifetime
{ip} [Materialized view](materialized-views.html) | In the database, as a ready answer | The database, when it refreshes
{app} Denormalization | In your normal tables | You, with every write
::

## The official words
| They say | It means |
| **Normalized** | Each fact stands in one place only |
| **Redundant data (duplicate)** | The same fact in several places, on purpose |
| **Precomputed aggregate** | A number that is ready, like the count of likes |
| **Write amplification** | One change means many writes |
| **Read heavy** | Far more reading than writing. Here it pays |
| **Reconciliation** | A job that checks whether all copies still agree |

!! Denormalization moves work from reading to writing. It pays when something is read far more often than changed.
!! I say clearly which place is the original, and how the copies follow it.
!! Before I copy data I check the index, the query and the cache.
?? Why is the price in an old order not a bad copy?
It is a snapshot, the price that was really paid. It must not change when the shop raises its prices.
?? A counter shows 101, but there are 100 likes. How can that happen?
The answer got lost, the program tried again, and the like was counted twice.
?? What are the ways to keep copies equal?
Same transaction, trigger, events a moment later, and a regular check that repairs.
?? Would you copy the stock number of a product into ten places?
No. It changes with each sale and must be exact.
?? What is the difference to a materialized view?
The view is refreshed by the database. With denormalization you keep the copies right yourself, with every write.
