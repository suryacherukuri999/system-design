title: Graph databases: when the lines matter
sum: Friends of friends, rings of cheaters, and "others also bought". How a graph is stored, why following a line is cheap, and why one star with a million followers is not.
words: graph database node edge relationship property label neo4j neptune cypher gremlin index free adjacency traversal hop shortest path pagerank community supernode partitioning recommendation fraud knowledge graph
---
"Which people are friends of friends of Anna, but not yet her friends?" In tables, friendships are rows in a list. For each step you must search the list again:

::tables Friendships in a relational database
[friends] person, friend
Anna, Ben !cool
Anna, Dev !cool
Ben, Cara !warm
Dev, Cara !warm
Dev, Eve !warm
::

One step is one [join](joins.html). Three steps are three joins, over a table with billions of rows. In a **graph database** the friendships are not rows to search. They are **lines to walk along**.

::flow The same facts as a graph
Anna:hl@0,1 | Ben:c@1,0 | Dev:c@1,2 | Cara:ok@2,0 | Eve:ok@2,2
Anna -- Ben
Anna -- Dev
Ben -- Cara
Dev -- Cara
Dev -- Eve
::

> ex: The city on foot|To find the way from the church to the park, you could search a list of all streets for each corner. Or you just stand on the corner and look which streets begin here.

## Dots, lines, and notes on both
::flow Everything can carry details
Anna^age 29:c@0,0 | Shop:s@2,0
Lamp^30 euros:s@2,1
Anna^age 29 > Shop: WORKS_AT, since 2021
Anna^age 29 > Lamp^30 euros: BOUGHT, on 2 May
::

- **Node:** a thing. It has a kind (person, product) and details (age 29).
- **Relationship** (edge): a line with a **name**, a **direction**, and details too (since 2021).

That is the great difference to a table: the line itself is a real thing.

## Why walking is cheap
Each node knows its own lines: "my first line is over there". So one step means following a pointer. It does not matter how large the rest of the graph is.

::stack One step further, with a billion friendships
cols: | Relational table | Graph
{tcp} Find Anna | Search the index | Search the index
{ip} Each further step | Search the index again, once for **every** person found so far | Follow the lines that lie right there
{good} If the whole network gets 10 times larger | Each search gets a bit slower | The step costs the same
::

::bars People you touch, if everybody has 50 friends
1 step | 50 | 50
2 steps | 2,500 | 2500
3 steps | 125,000 | 125000
4 steps | 6 million | 6250000 | hot
scale: log
::

You see: also in a graph, more than three or four steps get expensive. Always set a limit.

## How to ask
You **draw** the pattern with letters. In the language Cypher, round brackets are nodes and arrows are lines:

```
MATCH (a:Person {name: "Anna"})-[:FRIEND]-(b)-[:FRIEND]-(c)
WHERE c <> a AND NOT (a)-[:FRIEND]-(c)
RETURN c.name, count(b) AS shared
ORDER BY shared DESC
```

::steps What the database does with it
Find Anna | With an index. The only search in the whole question
Walk one step | Ben, Dev
Walk another step | Cara (from Ben), Cara and Eve (from Dev)
Throw out Anna herself and her friends | Nobody here
Count and sort | Cara: 2 shared friends. Eve: 1
::

The answer: "Anna, do you know Cara?"

## What graphs are good at
### Others also bought
::flow Three steps from Anna to an idea
Anna:c@0,0 | Lamp:s@1,0 | Ben:c@1,1 | Desk:ok@2,1
Anna > Lamp: bought
Ben > Lamp: bought
Ben > Desk: bought
Anna +> Desk: you may like
::

### Rings of cheaters
Five accounts look normal, each on its own. But they share a phone and a card:

::flow What no single row shows
Account 1:s@0,0 | Account 2:s@0,1 | Account 3:s@0,2
Phone 555:bad@1,0 | Card 4711:bad@1,2
Account 4:s@2,0 | Account 5:s@2,2
Account 1 -- Phone 555
Account 2 -- Phone 555
Account 4 -- Phone 555
Account 2 -- Card 4711
Account 3 -- Card 4711
Account 5 -- Card 4711
::

Follow the lines, and all five turn out to be one group.

### And also
| Question | Name of the method |
| Shortest way from A to B | Shortest path |
| Who is the most important here? | Centrality, for example PageRank |
| Which groups belong together? | Communities |
| "If this machine fails, what else fails?" | Follow all lines from it |
| Who may open this file, through which group? | Follow the rights |

## Where it hurts
### Cutting it into pieces
A table can be cut by customer number. But where do you cut a net? Wherever you cut, lines run across, and each such step must go over the network, a thousand times slower.

::flow Every line across the cut is a slow step
Anna:c@0,0 | Ben:c@0,1 | Cara:c@2,0 | Dev:c@2,1
Anna -- Ben
Cara -- Dev
Anna => Cara: over the network
Ben => Dev: over the network
zone Machine 1@0,0,0,1
zone Machine 2@2,0,2,1
::

So most graph databases keep the **whole** graph on each machine and only add copies for reading.

### Stars
A singer with 80 million followers is one node with 80 million lines. Every walk that comes past gets stuck there.
- Walk only along certain kinds of lines, or only the newest 1,000.
- Leave out such nodes ("everybody lives in the USA" tells you nothing).
- Work out the common answers beforehand.

## When yes, when no
**Yes,** if your most important questions follow lines over several steps, and nobody knows beforehand how many.

**No,** for simple lists, for sums over everything, for very many writes. And if you only need **one** step ("who are Anna's friends?"), a normal table with an index is perfectly fine. Even large social networks store their friendships in simple tables with a cache.

## The official words
| They say | It means |
| **Property graph** | Points and lines that both carry facts |
| **Label** | The kind of a point, like Person or Film |
| **Traversal, hop** | Walking along the lines. One line is one hop |
| **Index free adjacency** | Each point knows its neighbours, so no search is needed |
| **Cypher, Gremlin** | Two languages for asking a graph |
| **Knowledge graph** | Facts about the world as points and lines |
| **Graph partitioning** | Cutting a graph over machines, which is hard |
| **Neo4j, Neptune** | Two well known ones |

!! In a graph database relationships are stored as real things, so following one costs the same in a small and in a huge graph.
!! It shines when I walk several steps: recommendations, fraud rings, permissions.
!! Hard parts are splitting the graph over machines and nodes with millions of lines.
?? What are the two building blocks of a graph?
Nodes (things) and relationships (lines with a name, a direction and details).
?? Why does a relational database get slow with "friends of friends of friends"?
Every step is a join, with a new search for every person found so far.
?? Why is a graph hard to spread over machines?
Lines run across every cut, and each step across goes over the network.
?? What is a supernode?
A node with a huge number of lines, such as a star with millions of followers.
?? You only need "all friends of Anna". Do you need a graph database?
No. One step is one simple lookup in a table with an index.
