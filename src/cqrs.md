title: CQRS: one side for writing, one for reading
sum: Checking a new order and showing a list of a thousand orders are different jobs. Give each its own model, and later perhaps its own database.
words: cqrs command query responsibility segregation read model write model projection projector eventual consistency materialized read your own writes event sourcing rebuild denormalized
---
When Anna orders, the program must check many rules: stock, price, address, limit. When she opens "My orders", it needs a list with pictures, names and the state of each parcel, quickly. With **one** model for both, neither job goes well: the tables are cut finely for safe writing, and each page needs seven joins.

**CQRS** (Command Query Responsibility Segregation) says: separate them.

::flow Two ways through the system
Anna:c@0,1
Orders to do^commands:s@1,0 | Questions^queries:s@1,2
Write side^rules, clean tables:db@2,0 | Read side^ready pages:db@2,2
Anna > Orders to do^commands: buy
Anna > Questions^queries: show my orders
Orders to do^commands > Write side^rules, clean tables
Questions^queries > Read side^ready pages
Write side^rules, clean tables ~> Read side^ready pages: news
::

> ex: The kitchen and the menu board|In the kitchen the cook works with recipes, stock lists and rules. For the guests there is a board with today's dishes, large and easy to read. Nobody shows the guests the stock list. When a dish is sold out, somebody wipes it off the board.

## Commands and queries
::stack Two kinds of requests
cols: | Command | Query
{plain} Says | "Do something": place order, cancel order | "Tell me something": show my orders
{plain} Changes data? | **Yes** | **Never**
{plain} Can be refused? | Yes, by the rules | No, only "not found"
{plain} Answer | Done, or why not | The data
{plain} How often? | Say 1 | Say 100
::

## Step 1: only two models, one database
You do not have to start big. The simplest form: the same database, but two parts in the code. The write part has the rules. The read part has simple SQL made for each page, and does not go through the rules at all.

::flow Small CQRS
Place order:s@0,0 | Order with all rules:hl@1,0
My orders page:s@0,1 | One simple SQL:ok@1,1
Database:db@2,0
Place order > Order with all rules
My orders page > One simple SQL
Order with all rules > Database
One simple SQL > Database
::

For most programs this is enough, and nothing can get out of step.

## Step 2: two databases
If reading is a hundred times more than writing, or needs quite another kind of database, the read side gets its own store. Each question can have **its own**:

::flow One truth, several ready answers
Write side^PostgreSQL:db@0,1 | Events:q@1,1
My orders^Redis:cache@2,0 | Search^Elasticsearch:s@2,1 | Report^warehouse:db@2,2
Write side^PostgreSQL > Events
Events > My orders^Redis
Events > Search^Elasticsearch
Events > Report^warehouse
::

A small program, the **projector**, listens to the news and brings the read side up to date.

::tables One event changes a ready page
[event] what
parcel 51 was delivered !hot
op the projector writes
[my_orders of customer 7] order, picture, state, when
51, lamp.jpg, delivered, today !ok
48, desk.jpg, delivered, May 2
::

## The gap in between
The read side is some milliseconds behind, sometimes seconds. This leads to a classic complaint:

::seq "Where is my order?"
Anna | Write side | Read side
0>1: buy
1+>0: thank you, order 51
0>2: show my orders
2=>0: order 48 || 51 is not here yet
1~>2: news: order 51
0>2: show my orders (again)
2+>0: 51 and 48
::

Four ways to deal with it:
- Show the new order at once on Anna's screen, from the answer to "buy".
- For some seconds read **her** list from the write side.
- Give her a version number ("you have seen 17"), and let the read side wait until it has reached 17.
- Say it: "Your order is being processed."

::stack What must be exact, and what not?
cols: Question | Read from
{hot} Is there still one lamp, for this purchase? | The **write** side, with its rules
{good} Show "3 left" on the product page | The read side. A second old is fine
::

## Keeping the read side right
- The same news may come twice. So write "state is delivered" (harmless twice) and not "plus one".
- News may come in the wrong order. Keep a version for each order and ignore older ones.
- Never write into the two databases one after the other by hand. Use an [outbox](outbox.html) or [change data capture](change-data-capture.html).
- And the best thing: the read side can be **thrown away and built again**. If there was a mistake in the projector, fix it and let it run from the start.

::lanes A new read side is built beside the old one
x: Mon, Tue, Wed, Thu
lane Old one :: 0-2 answers the questions:ok; 2-3 can go:dim
lane New one :: 0-1.4 reads all the old news:warm; 1.4-2 up to date:cool; 2-3 answers:ok
mark 2: switch
::

## With event sourcing?
Often both names are said in one breath, but they are two things. [Event sourcing](event-sourcing.html) is about **how you store**: all changes instead of the last state. CQRS is about **having two sides**. You can use CQRS without it. The other way round is hard, because a long list of events is bad for reading.

## The price
More code, more moving parts, and a new question on each page: "how old may this be?" Therefore:
- **Not everywhere.** Take it for the one part where reading and writing really differ, for example orders. The page "change my password" does not need it.
- **Not at once in the large form.** First two models in one database. Only when the numbers force you, the second database.

| Good for | Not for |
| Many complicated rules when writing, and quite different lists when reading | Simple forms: save, show, change |
| A hundred times more reading than writing | Reading and writing look the same |
| Several views of the same data | A small team at the start |

## The official words
| They say | It means |
| **Projection** | The program that builds the reading form from the changes |
| **Read model, write model** | The form for reading, and the form for changing |
| **Eventual consistency** | The reading form is a little late |
| **Rebuild** | Throwing the reading form away and making it anew |

!! CQRS separates commands, which change something, from queries, which only read. Each side gets the model it needs.
!! The small form uses one database. The large form has its own read stores that are filled by events.
!! The price is a small delay, so I say where I need the exact value and read that from the write side.
?? What is the difference between a command and a query?
A command changes something and can be refused. A query only reads.
?? Does CQRS need two databases?
No. Two models in the code over one database is already CQRS.
?? A user does not see their own new order. What can you do?
Show it from the answer, read from the write side for a few seconds, or wait for the right version.
?? Why is it good that a read side can be built again?
After a mistake, or for a new page, you simply run through all the news again.
?? Is CQRS the same as event sourcing?
No. One is about separate sides for reading and writing, the other about storing every change.
