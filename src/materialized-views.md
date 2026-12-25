title: Materialized views: calculated once, read a thousand times
sum: The database stores the finished answer of an expensive question like a table. Quick to read, but only as fresh as the last refresh.
words: materialized view view precomputed aggregate refresh full incremental concurrently stale freshness cdc cqrs dashboard report read model
---
Every morning 300 people open the page "revenue per day". Each time the database adds up 200 million order lines. That takes 40 seconds, and the answer is the same for everybody. So calculate it **once** and keep the answer. That is a **materialized view**.

> ex: The soup of the day|The cook does not start a new soup for each guest. In the morning there is one large pot, and each plate is filled in seconds. At noon it is a bit less fresh. In the evening a new pot is made.

::flow Many rows go in, a small table comes out
orders^200 million rows:db@0,0 | add up^per day:s@1,0 | revenue_per_day^365 rows:ok@2,0
Dashboard:c@2,1
orders^200 million rows > add up^per day: 40 s, once
add up^per day > revenue_per_day^365 rows
Dashboard > revenue_per_day^365 rows: 1 ms, very often
::

```
CREATE MATERIALIZED VIEW revenue_per_day AS
SELECT date(created_at) AS day, sum(total) AS revenue
FROM orders
GROUP BY date(created_at);
```

::tables What is now stored
[revenue_per_day] day, revenue
2026-12-22, 48,200
2026-12-23, 51,900
2026-12-24, 20,300
::

It is a real table. You can ask it with `SELECT`, and you can put an [index](indexes.html) on it.

## View or materialized view?
The names are similar, but a normal view stores **no data**, only the question.

::stack A saved question, or a saved answer
cols: | View | Materialized view
{plain} Stores | The text of the question | The finished rows
{plain} Each reading | Calculates again: 40 s | Reads the rows: 1 ms
{plain} Always up to date? | **Yes** | No, only as of the last refresh
{plain} Good for | Shorter SQL, hiding columns | Expensive questions that are asked often
::

## The catch: how old is it?
::lanes Refreshed every hour
x: 9:00, 10:00, 11:00, 12:00
lane Orders :: 0-3 new orders all the time
lane The view shows :: 0-1 as of 9:00; 1-2 as of 10:00; 2-3 as of 11:00
mark 1.8: Anna looks here and sees numbers from 10:00
::

So ask the people who read it: is one hour old all right? For a report nearly always yes. For the stock of a product no. And write it on the page: "As of 10:00".

> warn: "Today" stands still|A view with `WHERE day = today` keeps the day on which it was refreshed. If nobody refreshes it after midnight, "today" is yesterday. Better store all days, and pick the day when you read.

## Way 1: calculate everything again
`REFRESH MATERIALIZED VIEW revenue_per_day;`

Simple, and always right, because it starts from the original. But it takes 40 seconds again, also if only three orders are new. In PostgreSQL readers must wait during that time, unless you add `CONCURRENTLY` (then the old rows stay visible until the new ones are ready; it needs a unique index).

## Way 2: only what has changed
::cells Three new orders today: two ways to refresh
row All again: Dec 20:hot, Dec 21:hot, Dec 22:hot, Dec 23:hot, Dec 24:hot
row Only the change: Dec 20:dim, Dec 21:dim, Dec 22:dim, Dec 23:dim, Dec 24:ok
::

This is **incremental**: take the old sum and add the new order. Very cheap. But you must think of everything that can happen:

::tables An order can also change afterwards
[what happens] event, what to do in the view
new order of 30 on Dec 24, Dec 24 plus 30 !ok
order of 30 from Dec 22 is cancelled, Dec 22 minus 30 !hot
date was wrong: Dec 23 not Dec 24, Dec 24 minus 30 and Dec 23 plus 30 !warm
the same event comes twice, notice it and do nothing !cool
::

Sums and counts are easy to correct. "The largest order" is hard: if exactly this one is cancelled, you must look at all of them again.

Many systems do both: small steps during the day, and everything again at night.

## Following the stream of changes
The changes can come from the log of the database ([change data capture](change-data-capture.html)). Then the view lives a second behind the original, and it can live **anywhere**, also in another database.

::flow One page needs data from three services
Order service:db@0,0 | Product service:db@0,1 | Rating service:db@0,2
Events:q@1,1 | Ready table^for the page:ok@2,1 | Page "My orders":c@2,2
Order service > Events
Product service > Events
Rating service > Events
Events > Ready table^for the page
Page "My orders" > Ready table^for the page: one read
::

Without it the page would have to ask three services each time. This idea, one side for writing and another one ready for reading, is called [CQRS](cqrs.html).

## When it fits, and when not
::stack Good soup, bad soup
cols: Fits | Does not fit
{plain} Sums over many rows, large joins | The question is quick anyway
{plain} Asked very often, always the same way | Every person asks something different
{plain} May be some minutes old | Must be exact right now
{plain} The data changes slowly | It changes faster than you can refresh
::

And count them: twenty views on one busy table mean twenty refreshes. Each view must be worth its place.

::stack Not to mix up
cols: | What it is | Take it for
{plain} View | A saved question | Tidy SQL
{tcp} **Materialized view** | A saved answer in the database | Reports, dashboards, lists
{ip} [Denormalization](denormalization.html) | A copied column in your own table | Avoiding a join on each page
{app} [Cache](caching.html) | An answer in memory for a short time | The same request again and again
::

## The official words
| They say | It means |
| **Precomputed** | Worked out before anybody asks |
| **Aggregate** | A number made of many rows, like a sum |
| **Stale** | Not renewed yet, so a little old |
| **CDC (change data capture)** | Every change is passed on as a message |
| **Read model** | A form of the data made only for reading |

!! A materialized view stores the result, a normal view only the query.
!! The question is always freshness: how old may the answer be, and who refreshes it?
!! A full refresh is simple and right. An incremental one is cheap but must handle corrections, late and double events.
?? What does a normal view store?
Nothing but the question. The rows are calculated again at each reading.
?? Why is an incremental refresh harder?
It must undo cancelled orders, move corrected ones and ignore double events.
?? A view with "today" shows yesterday's numbers. Why?
"Today" was worked out at the last refresh, before midnight.
?? What does CONCURRENTLY do in PostgreSQL?
Readers can go on with the old rows while the new ones are calculated.
?? A page collects data from three services at each visit. What would you do?
Let each service send events, and build one ready table for this page.
