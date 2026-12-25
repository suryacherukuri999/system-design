title: Vector databases: searching by meaning
sum: Texts and pictures become lists of numbers, and near means similar. How the search finds the nearest among millions without looking at all of them.
words: vector database embedding similarity cosine dot product euclidean nearest neighbour ann hnsw ivf product quantization recall metadata filter hybrid search rag chunk pinecone qdrant milvus weaviate pgvector faiss
---
A customer types "something warm for my feet". No product contains these words. The right answer is slippers. A normal [search](search.html) looks for words. Here we need a search for **meaning**.

> ex: The market|On a market, apples lie next to pears, and fish is far away at the other end. If you stand at the apples and look around, everything near you is similar. A vector database gives every thing a place in such a market, only with hundreds of directions instead of two.

## From a text to numbers
A trained model reads a text (or looks at a picture) and answers with a list of numbers, the **embedding** or vector. Things with a similar meaning get similar numbers. Real ones have 300 to 3,000 numbers. Here is a toy with three:

::tables What the numbers might say (a toy example)
[products] name, warm?, for feet?, for outside?
slippers, 0.9, 0.9, 0.1 !ok
wool socks, 0.8, 1.0, 0.3 !ok
winter jacket, 0.9, 0.1, 0.9
sandals, 0.1, 0.9, 0.7
tent, 0.2, 0.0, 1.0
[question] text, warm?, for feet?, for outside?
"warm for my feet", 0.9, 0.8, 0.1 !hot
::

In a real model nobody can say what a single number means. But the idea is the same.

## How near is near?
The usual measure is the **angle** between two lists (cosine similarity). 1 means the same direction, 0 means nothing in common.

::bars How well do they fit "warm for my feet"?
Slippers | 1.00 | 100 | good
Wool socks | 0.98 | 98 | good
Winter jacket | 0.64 | 64
Sandals | 0.64 | 64
Tent | 0.23 | 23 | hot
::

There are two other measures (dot product, and the straight distance). Take the one your model was made for. The description of the model tells you.

## What is stored
::note One entry
id: 88 || which product
vector: [0.9, 0.9, 0.1, ...] || the numbers
price: 30, in_stock: true || **details** to filter by
source: products/88 || where to find the original
::

## Why not just compare with all?
With 100 million products and 768 numbers each, one question means 77 billion multiplications, over 300 GB of numbers. Seconds per question. So we give up a little: we do not want **the** nearest, only **nearly always** the nearest. This is called approximate search.

How good it is, is measured by the **recall**: of the ten truly nearest, how many did we find? 9 out of 10 is a recall of 90%.

## Way 1: a network with floors (HNSW)
Each point is connected with some neighbours. The top floor has only a few points and long roads. Every floor below has more points and shorter roads. You begin at the top and always walk to the neighbour that is nearest to your goal.

::flow Down three floors to the goal
Start:s@0,0 | Far point:s@2,0
P1:s@0,1 | P2:s@1,1 | P3:s@2,1
Q1:s@0,2 | Q2:s@1,2 | Goal:ok@2,2
Start => Far point: long jump
Far point => P3: one floor down
P3 => Goal: one floor down
P1 -- P2
P2 -- P3
Q1 -- Q2
Q2 -- Goal
::

It is like travelling: the plane first, then the train, then on foot. Out of 100 million points only some thousand are looked at.

- Good: very quick and very exact.
- Bad: all of it must be in memory, and building it takes long.
- Three screws: how many roads per point, how carefully it is built, how widely it searches. More means better, but slower.

## Way 2: groups (IVF), and rounding (PQ)
Sort all 100 million points into, say, 10,000 groups, each with a centre. For a question, find the 20 nearest centres and look only into these 20 groups. That is 200,000 points instead of 100 million.

::flow Only the nearest groups are opened
Question:hl@0,1
Group 1, warm things:ok@1,0 | Group 2, shoes:ok@1,1 | Group 3, camping:x@1,2
Compare only^these points:s@2,0
Question +> Group 1, warm things
Question +> Group 2, shoes
Question ~> Group 3, camping: skipped
Group 1, warm things > Compare only^these points
Group 2, shoes > Compare only^these points
::

And to save memory, the vectors are rounded very roughly: cut each into 96 pieces, and store for each piece only "looks most like pattern 17".

::bars Memory for one vector with 768 numbers
Exact | 3,072 bytes | 3072 | hot
Rounded, 96 pieces | 96 bytes | 96 | good
::

::stack Which way?
cols: | Network (HNSW) | Groups + rounding
{tcp} Speed and quality | Best | Good
{ip} Memory | A lot | Little
{app} New points every second | Works well | Groups get out of shape, rebuild now and then
{plain} Take it for | Up to some ten millions | Hundreds of millions
::

## "Similar, but under 50 euros and in stock"
Where does the filter go?

::steps Three ways
Search first, then filter | Of the 10 nearest, 9 cost more than 50 euros. One is left. Bad
Filter first, then search | Exact, but the network falls apart if only a few remain
Filter while walking | Good databases do this: walk through the network, count only what fits
::

## Words and meaning together
Meaning is weak with exact things: "error E4012" or a model name. So good systems ask **both**, the word search and the vector search, and mix the two lists ([hybrid search](search.html)).

## The memory of an AI
A language model does not know your company's papers. So you look up the right passages first and give them to it. This is called RAG:

::flow Prepare once, then for each question
Documents:s@0,0 | Pieces of text:s@1,0 | Vector database:db@2,0
Question:c@0,1 | Best 5 pieces:ok@2,1 | Language model:hl@1,2 | Answer:ok@0,2
Documents > Pieces of text: cut
Pieces of text > Vector database: as numbers
Question > Vector database: as numbers
Vector database > Best 5 pieces
Best 5 pieces > Language model
Question > Language model
Language model > Answer
::

## Things that surprise people
- **A new model means: calculate everything again.** Numbers of two models cannot be compared.
- Changing and deleting is work. Some databases only mark deleted points and clean up later.
- It is **a copy**. The original is in your normal database.
- Growing works as always: [split it up](sharding.html), copy it, or round more.

## Which one?
| Kind | Examples | When |
| Added to your database | pgvector for PostgreSQL | Up to a few million, and you have PostgreSQL anyway |
| Added to your search | Elasticsearch, OpenSearch | You need words and meaning |
| Made only for this | Pinecone, Qdrant, Milvus, Weaviate | Very many vectors, very many questions |
| A library | FAISS | You build everything yourself |

## The official words
| They say | It means |
| **Cosine similarity, Euclidean distance** | Compare the directions, or how far apart the ends are |
| **ANN (approximate nearest neighbour)** | Finds nearly the best ones, but very much quicker |
| **Quantization** | Rounder numbers, so that more of them fit into memory |
| **Chunk** | A piece of a long text with its own list of numbers |
| **Metadata filter** | Search only among the rows of this customer or this year |

!! An embedding turns meaning into numbers, and similar things lie close together.
!! Exact search over everything is too slow, so I use an approximate index like HNSW and measure its recall.
!! If the embedding model changes, all vectors must be calculated again.
?? What is an embedding?
A list of numbers from a trained model. Similar meanings get similar lists.
?? What does a recall of 90% mean?
Of the ten truly nearest things, the quick search found nine.
?? How does HNSW find the goal quickly?
It starts on a floor with few points and long jumps, and goes down to floors with more points and short steps.
?? Why is "search first, then filter" bad?
The filter may throw out nearly all of the few results, so too little is left.
?? Why combine vector search with word search?
Meaning is weak with exact names and numbers. Word search finds those.
