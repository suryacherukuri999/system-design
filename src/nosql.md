title: NoSQL: four other ways to store data
sum: Key-value, document, wide column and graph. What each one looks like, what it is good at, and when plain SQL is still better.
words: nosql key value document wide column graph redis dynamodb mongodb cassandra neo4j partition key sort key denormalize base schema single table design embed reference time series vector
---
SQL databases keep every fact once, in neat tables, and join them when you ask. When websites became huge, two things got hard: more writes than one machine can take, and joins over many machines. So other kinds of databases were built. **NoSQL** means "not only SQL".

::stack The main difference
cols: | SQL | NoSQL
{plain} Data lies | Each fact once, in many tables | Everything for one question, together
{plain} You start with | The things | The questions
{plain} Joins | Yes | Mostly not. You store copies instead
{plain} Shape of the data | Fixed, checked by the database | Free, checked by your program
{plain} Growing | First a bigger machine | More machines from the start
{plain} Transactions | Over many rows and tables | Often only inside one item
::

There are four families.

## 1. Key-value: a huge dictionary
You give a name (**key**), you get what was stored under it (**value**). The database does not look inside the value.

::tables A key-value store
[store] key, value
session:81f3, user 7 until 18:30 !cool
cart:7, 1 lamp + 2 pens
views:photo:12, 2413902
::

It is so quick because it calculates **where** the value lies, instead of searching.

::flow From the key to the value in one step
key cart 7:c@0,0 | Hash function:hl@1,0 | Shelf 3 of 8:cache@2,0 | lamp and pens:ok@3,0
key cart 7 > Hash function
Hash function > Shelf 3 of 8: 3
Shelf 3 of 8 +> lamp and pens
::

- **Good for:** logins (sessions), shopping carts, counters, [caches](caching.html).
- **Not for:** "show me all carts with a lamp". It would have to open every value.
- **Known ones:** Redis, Memcached, DynamoDB.

## 2. Document: one thing, one file
A document holds everything that belongs together, usually written as JSON.

```json
{
  "_id": 101,
  "customer": {"id": 1, "name": "Anna"},
  "items": [
    {"product": "pen",  "price": 2,  "amount": 2},
    {"product": "book", "price": 15, "amount": 1}
  ],
  "status": "paid"
}
```

::flow The page of one order: four tables, or one document
orders:db@0,0 | JOIN:hl@1,0 | Order page#1:ok@2,0
order_items, products, customers:db@0,1
Order 101 as a document:db@0,2 | Order page#2:ok@2,2
orders > JOIN
order_items, products, customers > JOIN
JOIN > Order page#1
Order 101 as a document +> Order page#2: one read
::

You can search inside: an index on `customer.id` finds all orders of Anna.

### Inside, or only a pointer?
::stack The most important question for documents
cols: | Put it inside | Store only its id
{plain} When | It belongs to this one thing, and you always read them together | Many things share it, or it changes often, or it grows without end
{plain} Example | The items of an order | The customer; the comments under a famous photo
{plain} Danger | The document grows and grows (MongoDB: at most 16 MB) | A second question is needed
::

- **Good for:** things with a changing shape: products with very different details, profiles, content of a website.
- **Known ones:** MongoDB, Firestore, Couchbase.

## 3. Wide column: made for endless writing
Think of chat messages: millions per second, and nearly always the same question: "the newest messages of this chat".

::tables Rows of one chat lie together, sorted by time
[chat 42, on machine B] time, from, text
18:05, Anna, Coming? !ok
18:03, Ben, Hello !ok
18:02, Anna, Hi!
[chat 43, on machine D] time, from, text
09:12, Dev, Morning
09:10, Cara, Good day
::

Two parts of the key do two jobs:
- The **partition key** (chat id) decides on **which machine** the rows lie.
- The **sort key** (time) decides **in which order** they lie there.

So "the newest 20 messages of chat 42" is: go to one machine, read 20 rows that lie side by side. Perfect. But "all messages Anna ever wrote" would have to ask every machine. The answer of this family: a **second table** for the second question.

::flow One message is written twice, on purpose
New message:c@0,0 | messages_by_chat:db@1,0 | What was said in chat 42?:ok@2,0
messages_by_person:db@1,1 | What did Anna write?:ok@2,1
New message > messages_by_chat
New message > messages_by_person
messages_by_chat > What was said in chat 42?
messages_by_person > What did Anna write?
::

- **Good for:** chats, sensor data, activity logs: very many writes, questions known in advance.
- **Known ones:** Cassandra, ScyllaDB, HBase, Google Bigtable.

## 4. Graph: the connections matter most
"Which friends of my friends do I not know yet?" In SQL, every step from friend to friend is one more join. A **graph database** gives each thing direct pointers to its neighbours, so a step is only following a pointer.

::flow Anna does not know Cara and Eve yet
Anna:hl@0,0 | Ben:s@1,0 | Cara:ok@2,0
Dev:s@1,1 | Eve:ok@2,1
Anna <> Ben: friend
Ben <> Cara: friend
Anna <> Dev: friend
Dev <> Eve: friend
::

```
MATCH (me {name: 'Anna'})-[:FRIEND]-(f)-[:FRIEND]-(x)
WHERE x <> me  RETURN x.name        -- Cara, Eve
```

- **Good for:** social networks, "people also bought", finding fraud rings, maps.
- **Known ones:** Neo4j, Amazon Neptune.

## Special kinds
| Kind | Made for | Known ones |
| Time series | Numbers over time: temperature, prices, server load | InfluxDB, TimescaleDB |
| [Search](search.html) | Words in texts, best match first | Elasticsearch, OpenSearch |
| Vector | "What means nearly the same?", used for AI | pgvector, Pinecone |
| [Object storage](file-storage.html) | Photos, videos, backups | Amazon S3 |

## Design from the questions: a small shop
In SQL you design the tables first. Here you write the **questions** first:

1. The profile of a user.
2. All orders of a user, newest first.

::tables One table answers both (DynamoDB style)
[shop] partition key, sort key, data
USER 1, PROFILE, Anna from Dallas !cool
USER 1, ORDER 2026-12-20, 50 dollars !ok
USER 1, ORDER 2026-12-01, 30 dollars !ok
USER 2, PROFILE, Ben from Austin
::

- Question 1: partition key `USER 1`, sort key `PROFILE`.
- Question 2: partition key `USER 1`, sort key begins with `ORDER`, read backwards.

If a new question comes later, for example "all orders over 40 dollars", this table cannot answer it. You need another index or another copy. That is the price.

## ACID and BASE
| ACID (typical for SQL) | BASE (typical for NoSQL) |
| All or nothing, always correct | **B**asically **a**vailable: it always gives an answer |
| After COMMIT everybody sees it | **S**oft state: copies may differ for a moment |
| | **E**ventually consistent: soon all copies are equal |

The border is not so sharp any more: MongoDB and DynamoDB have transactions too, and PostgreSQL stores JSON.

## Which one do I take?
::flow Ask from top to bottom
Rules, joins, money?:hl@0,0 | SQL:ok@1,0
Only get by key, very quick?:s@0,1 | Key-value:ok@1,1
One thing of any shape, read as a whole?:s@0,2 | Document:ok@1,2
Endless writes, known questions?:s@0,3 | Wide column:ok@1,3
From friend to friend to friend?:s@0,4 | Graph:ok@1,4
Rules, joins, money? +> SQL: yes
Rules, joins, money? > Only get by key, very quick?: no
Only get by key, very quick? +> Key-value: yes
Only get by key, very quick? > One thing of any shape, read as a whole?: no
One thing of any shape, read as a whole? +> Document: yes
One thing of any shape, read as a whole? > Endless writes, known questions?: no
Endless writes, known questions? +> Wide column: yes
Endless writes, known questions? > From friend to friend to friend?: no
From friend to friend to friend? +> Graph: yes
::

### Two systems, two choices
::stack Payments and chat are opposites
cols: | Payments | Chat
{plain} Data | Accounts and bookings with fixed fields | Short messages
{plain} Writes | Some hundred per second | Hundreds of thousands per second
{plain} Questions | New ones all the time: by day, by customer, by country | Nearly always: "the newest 50 of this chat"
{hot} A mistake means | Money is wrong | A message comes a second later
{good} So | SQL with transactions | Wide column, cut by chat
::

And one company may use both, each for its own part of the data.

> warn: Three things people say that are not true|"SQL cannot grow": it can, with [copies](replication.html) and [sharding](sharding.html), and one good machine already takes thousands of writes per second. "NoSQL has no schema": it has one, but it is hidden in your program. "NoSQL is always quicker": only for the question it was built for.

## The official words
| They say | It means |
| **Access pattern** | The questions the app will ask. The data is laid out for them |
| **Denormalize** | Keep the same fact in several places, so that one read is enough |
| **Embed, reference** | Put the small thing inside the big one, or only its number |
| **Single table design** | All kinds of things in one table, found by clever keys |
| **Schema on read** | The app, not the database, knows which fields to expect |

!! I start with SQL. I choose NoSQL for a clear reason: huge write load, simple access by key, or a very flexible shape.
!! In NoSQL I design from the questions. The partition key decides the machine, the sort key the order.
!! Without joins I store copies on purpose, and I say how they are kept up to date.

?? What is the difference between a partition key and a sort key?
The partition key decides on which machine the data lies. The sort key orders the rows inside that partition.
?? Would you put the comments inside the document of a photo?
No, not if there may be very many. The document would grow without end. Store them separately with the photo's id.
?? Why is a key-value store so quick?
It calculates the place from the key with a hash function, so it does not search.
?? A chat app has to save a million messages per second. Which family?
Wide column, with the chat id as partition key and the time as sort key.
?? When would you still take PostgreSQL?
When data belongs together with rules and transactions, questions change often, and the size fits on a good machine or a few shards.
