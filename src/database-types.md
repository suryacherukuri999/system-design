title: Eight kinds of databases
sum: Tables, keys, documents, columns, graphs, time, words and meaning. A small picture for each kind, what it is good at, and how to choose.
words: database types relational key-value document wide column graph time series search engine vector polyglot persistence choose sql nosql postgres redis mongodb cassandra neo4j influxdb elasticsearch pinecone
---
Why is there more than one kind of database? Because the questions are so different. "What is Anna's balance?" must be right to the cent. "Is this visitor logged in?" must be answered in a millisecond. "Show me something like this photo" is not even a normal question.

> ex: The kitchen drawer|You can cut bread with a small knife, and soup can be eaten with a fork, slowly. Good cooks have a few tools and know what each is for. But they start with one good knife.

## 1. Relational: tables that know each other
::tables Two tables, connected by a number
[customers] id, name
7, Anna
8, Ben
[orders] id, customer, total
51, 7, 40 !hot
52, 7, 15 !hot
53, 8, 22
::

- **Good:** any question is possible ([SQL](sql.html)), strict rules, [transactions](transactions.html) for money.
- **Bad:** spreading the writes over many machines is hard work.
- **Examples:** PostgreSQL, MySQL.

This is the normal choice. You need a reason to take something else.

## 2. Key-value: a huge dictionary
::cells One name, one thing behind it
row Key: session:a91:cool, cart:7:cool, visits:home:cool
row Value: user 7, 3 things, 88120
::

- **Good:** a fraction of a millisecond, easy to spread over many machines.
- **Bad:** you can only ask by the exact name.
- **Examples:** Redis, DynamoDB. [More](key-value-stores.html)

## 3. Document: everything about one thing in one place
::note One product is one document
"_id": "lamp-7" || the name
"price": 30 || simple fields
"colours": ["red", "white"] || a list inside
"size": {"height": 40, "width": 20} || something nested
::

- **Good:** one read brings the whole thing. Each document may look different.
- **Bad:** weak when everything is connected with everything.
- **Examples:** MongoDB, Firestore. [More](document-databases.html)

## 4. Wide column: made for endless writing
::tables All messages of one chat lie together, sorted by time
[messages] chat, time, from, text
room 5, 10:01, Anna, hi !cool
room 5, 10:02, Ben, hello !cool
room 9, 10:01, Cara, who is there? !warm
::

- **Good:** hundreds of thousands of writes per second, on many machines, in many countries.
- **Bad:** you must know your questions before you build the table.
- **Examples:** Cassandra, ScyllaDB, HBase. [More](wide-column-databases.html)

## 5. Graph: the lines matter most
::flow Who could Anna know?
Anna:c@0,0 | Ben:c@1,0 | Cara:c@2,0
Dev:c@1,1 | Eve:c@2,1
Anna > Ben: knows
Ben > Cara: knows
Anna > Dev: knows
Dev > Cara: knows
Dev > Eve: knows
::

- **Good:** "friends of friends of friends", rings of cheaters, the shortest way.
- **Bad:** hard to spread, and not for simple lists.
- **Examples:** Neo4j, Neptune. [More](graph-databases.html)

## 6. Time series: numbers with a clock
::plot The heat of one processor
x: minutes
y: degrees
xt: 0, 10, 20, 30, 40, 50, 60
yt: 0, 20, 40, 60, 80
line : 0 41, 10 43, 20 42, 25 58, 30 71, 35 66, 40 49, 50 44, 60 43
::

- **Good:** millions of measurements per second, squeezed to a tenth of the size.
- **Bad:** nothing else than measurements.
- **Examples:** Prometheus, InfluxDB, TimescaleDB. [More](time-series-databases.html)

## 7. Search engine: from the word to the text
::tables The table is turned around
[words] word, found in texts
lamp, 2 + 7 + 31 !hot
red, 7 + 12 !hot
table, 4 + 12
::

- **Good:** finds words in millions of texts, puts the best first, forgives typing mistakes.
- **Bad:** always a little behind, so it is a second copy and not the original.
- **Examples:** Elasticsearch, OpenSearch. [More](search.html)

## 8. Vector: close in meaning
::flow Near means similar
"warm for my feet":hl@0,1
Slippers:ok@1,0 | Wool socks:ok@1,1 | Tent:s@1,2
"warm for my feet" +> Slippers: very near
"warm for my feet" +> Wool socks: near
"warm for my feet" ~> Tent: far
::

- **Good:** search by meaning, "more like this", memory for an AI.
- **Bad:** the answer is "nearly the best", and you need a model that turns things into numbers.
- **Examples:** pgvector, Pinecone, Qdrant. [More](vector-databases.html)

## How to choose
::flow Follow the first "yes"
Money, orders, or not sure?:hl@0,0 | Relational:ok@2,0
Only by an exact name, very quick?:s@0,1 | Key-value:ok@2,1
Things that all look different?:s@0,2 | Document:ok@2,2
Endless writes, known questions?:s@0,3 | Wide column:ok@2,3
Measurements over time?:s@0,4 | Time series:ok@2,4
Following connections?:s@0,5 | Graph:ok@2,5
Words, or meaning?:s@0,6 | Search or vector:ok@2,6
Money, orders, or not sure? > Relational: yes
Money, orders, or not sure? > Only by an exact name, very quick?: no
Only by an exact name, very quick? > Key-value: yes
Only by an exact name, very quick? > Things that all look different?: no
Things that all look different? > Document: yes
Things that all look different? > Endless writes, known questions?: no
Endless writes, known questions? > Wide column: yes
Endless writes, known questions? > Measurements over time?: no
Measurements over time? > Time series: yes
Measurements over time? > Following connections?: no
Following connections? > Graph: yes
Following connections? > Words, or meaning?: no
Words, or meaning? > Search or vector: yes
::

## Several at the same time
Large systems use more than one. A shop for example:

::flow One original, and specialists around it
Shop:s@0,1
PostgreSQL^orders, payments:db@1,1 | Redis^sessions, carts:cache@1,0 | Elasticsearch^search:w@2,1 | Prometheus^measurements:w@1,2
Shop > PostgreSQL^orders, payments
Shop > Redis^sessions, carts
Shop > Prometheus^measurements
PostgreSQL^orders, payments > Elasticsearch^search: changes
::

> warn: Each one costs you|Every further database must be watched, backed up, updated and kept in step. A small team is happiest with one. PostgreSQL alone can also do documents (JSON), simple search and vectors.

## The official words
| They say | It means |
| **NoSQL** | All the kinds that are not tables with SQL |
| **OLTP, OLAP** | Many small quick changes, or few big questions about everything |

!! I start with a relational database and name the reason when I take something else.
!! I choose by the questions: how do I look things up, how much is written, must it be exact?
!! Search engines and caches are copies. One database stays the original.
?? Why is a relational database the usual start?
It answers any question, keeps strict rules, and has transactions. Most systems never outgrow it.
?? Which kind fits "all messages of a chat, newest first", with a huge number of writes?
Wide column: messages of one chat lie together, sorted by time.
?? Why should a search engine not be the only place for your orders?
It is a little behind, and it has no transactions. It is a copy made for searching.
?? What does "polyglot persistence" mean?
Using several kinds of databases in one system, each for what it does best.
?? You need "customers who bought this also bought". Which two kinds could help?
A graph database (follow the lines) or a vector database (similar things lie close).
