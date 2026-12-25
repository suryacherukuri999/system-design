title: Search: finding words in millions of texts
sum: The inverted index turns "read everything" into "look it up". How texts become words, how the best match gets to the top, and how suggestions work while you type.
words: search full text inverted index elasticsearch opensearch lucene token stemming stop words synonym tf idf bm25 ranking relevance phrase fuzzy edit distance autocomplete typeahead trie shard segment refresh vector embedding semantic facet
---
A shop has 10 million products, and Anna types "red lamp". In SQL you could write `WHERE text LIKE '%lamp%'`. But then the database must read **every** text from beginning to end.

::bars Searching 10 million texts
scale: log
LIKE '%lamp%' | about 30 seconds | 30000 | hot
Inverted index | about 10 ms | 10 | good
::

## The inverted index
At the end of a thick book there is a list: "lamp: pages 12, 81, 204". A search engine makes exactly this for all texts: from **text to words**, it turns to **word to texts**.

::tables Turned around
[texts] id, text
1, Red lamp for the desk
2, Blue lamp
3, Red shoes
4, Lamps in red and blue
op becomes
[inverted index] word, found in
blue, 2 + 4
desk, 1
lamp, 1 + 2 + 4 !cool
red, 1 + 3 + 4 !ok
shoe, 3
::

Now "red lamp" is: take the list of *red*, take the list of *lamp*, and keep what is in both. The lists are sorted, so two fingers walk along them.

::cells Both lists together: texts 1 and 4
row red: 1:ok, 3, 4:ok
row lamp: 1:ok, 2, 4:ok
row both: 1:ok, 4:ok
::

### What else stands in the list
For each text the list also notes how often the word is in it, and at which places. The first helps to sort the results, the second to find words that stand side by side.

::cells The entry for "lamp"
row Text: 1, 2, 4
row How often: 1, 1, 2
row Places: 2nd word, 2nd word, 1st and 6th
::

## How a text becomes words
Text 4 says "Lamps", but it was stored under "lamp". Before storing, each text goes through a small factory. **The question goes through the same one**, otherwise nothing would fit.

::steps "The Lamps in RED!"
Cut into words | The, Lamps, in, RED | 4 words
Small letters | the, lamps, in, red | 4 words
Leave out very common words | lamps, red | 2 words
Back to the stem | lamp, red | "lamps" becomes "lamp"
Add words with the same meaning | lamp, light, red | optional
::

This is different for each language. German has long compound words, Chinese has no spaces.

### Not every field is cut into words
A part number like `AB-1200-X` must stay in one piece. So you say for each field what shall happen:

::stack Three ways to store a field
cols: Field | Stored | Used for
{tcp} Name, description | Cut into words | Searching
{ip} Part number, brand, colour | In one piece | Exact match, filter, counting
{app} Price, date | As a number | From ... to ..., sorting
::

## The best one first
A thousand texts contain "red" and "lamp". Which one comes first? The best known formula is **BM25**. It asks three simple questions:

::stack What makes a text a good match?
cols: Question | More points if | Why
{good} **How often is the word in this text?** | Often, but the tenth time counts little | A text that says "lamp" 3 times is probably about lamps
{tcp} **How rare is the word in general?** | Rare | "the" is everywhere and says nothing. "chandelier" says a lot
{ip} **How long is the text?** | Short | One hit in a title is worth more than one hit in a book
::

Then come things that have nothing to do with words: how often it is bought, how new it is, whether it is in stock, what this user likes. Large search pages take the best 1,000 by a quick formula, and let a cleverer and slower model sort only those.

::flow First quick, then clever
10 million texts:db@0,0 | Inverted index and BM25:s@1,0 | Best 1,000:cache@2,0
Clever model:hl@2,1 | Best 10:ok@1,1
10 million texts > Inverted index and BM25
Inverted index and BM25 > Best 1,000: 10 ms
Best 1,000 > Clever model
Clever model > Best 10: 30 ms
::

### Fields may count differently
A hit in the name of a product is worth more than a hit somewhere in a long description. So you give the name a weight, for example 3 times as much (**boost**).

## Filters, and the numbers beside them
Search for "lamp" in a shop, and on the left you see "Red (120), Blue (80), White (310)". These numbers are called **facets**. The engine counts them in the same moment.

::flow One question, two results
"lamp", under 50 euros, in stock:c@0,0
Search words:s@1,0 | Filters:s@1,1
Best 10 lamps:ok@2,0 | Red 120, blue 80:ok@2,1
"lamp", under 50 euros, in stock > Search words
"lamp", under 50 euros, in stock > Filters
Search words > Best 10 lamps
Filters > Best 10 lamps
Filters > Red 120, blue 80
::

There is a difference: **search words** decide how good a hit is. A **filter** only says yes or no. It needs no points, and its result can be kept in memory and used again.

## Words side by side
For the question "new york" in quotation marks, the two words must stand next to each other. So the index also stores the **place** of each word in the text.

::cells "new" and "york" stand side by side: a match
row Text 9: a, trip, to, new:ok, york:ok, in, new:warm, shoes
brace 3-4: next to each other
brace 6: here not
::

## Typing mistakes
Anna types "lapm". How far is that from "lamp"? Count the smallest number of changes (add a letter, remove one, replace one, or swap two neighbours): this is the **edit distance**.

::cells One swap: distance 1
row Typed: l:ok, a:ok, p:hot, m:hot
row Meant: l:ok, a:ok, m:hot, p:hot
brace 2-3: these two are swapped
::

The engine also accepts words with a distance of 1 or 2. For short words only 1, otherwise everything fits everything.

## Suggestions while you type
After "la" the box shows "lamp, laptop, ladder". This must take less than 100 ms, at every letter. The structure for that is a **trie**: a tree of letters.

::tree Each step down adds one letter
l*
  la*
    lad
      ladder
    lam*
      lamb
      lamp*
    lap
      laptop
  li
    light
::

So that you do not have to collect thousands of words under "la", each node already keeps its **best five** suggestions. These lists are worked out in the background, for example every hour, from what people really search for.

::tables Ready-made answers
[suggestions] typed so far, best first
l, laptop + lamp + light
la, laptop + lamp + ladder !ok
lam, lamp + lamb
::

Two more tricks: the browser waits about 100 ms after the last letter before it asks (**debounce**), and it keeps the answers for "l" and "la" for a while.

## How a large search engine is built
The index is cut into [shards](sharding.html), and each shard has copies. A question goes to **all** shards. Each one gives its best 10, and these are merged.

::flow Ask all, merge the best
Question:c@0,1 | Coordinator:lb@1,1 | Best 10 of all:ok@3,1
Shard 1:db@2,0
Shard 2:db@2,1
Shard 3:db@2,2
Question > Coordinator
Coordinator > Shard 1
Coordinator > Shard 2
Coordinator > Shard 3
Shard 1 +> Best 10 of all: its best 10
Shard 2 +> Best 10 of all
Shard 3 +> Best 10 of all: its best 10
::

Inside a shard, new texts are collected and written as small files that never change (**segments**), which are merged later, like in an [LSM tree](storage-engines.html). A new text can be found after about **1 second**, not at once.

::lanes Why a new text needs a second
x: 0, 1 s, 2 s, 3 s
lane In memory :: 0-1 new texts are collected:warm; 1-2 the next ones:warm; 2-3 the next ones:warm
lane Small file 1 :: 1-3 the first ones can be found now:ok
mark 1: refresh
::

A changed text is a new text plus a note that the old one is gone. The merging in the background throws the old ones away.

### Page 1,000 is expensive
For page 1 each shard sends its best 10. For page 1,000 nobody knows which shard has the right ones, so **each** must send its best 10,000.

::bars What 5 shards send, only to show 10 results
scale: log
Page 1 | 50 | 50 | good
Page 1,000 | 50,000 | 50000 | hot
::

So engines set a limit (often 10,000 results). To go on, do not ask for "page 1,001" but for "the next 10 **after this one**".

### Keep it in step with the database
The search engine is only a **copy** made for searching. The truth is in the database.

::flow Changes flow into the search index
Shop:c@0,0 | Database, the truth:db@1,0 | Stream of changes:q@2,0
Search question:c@0,1 | Search index, a copy:db@1,1
Shop > Database, the truth: new price
Database, the truth > Stream of changes
Stream of changes > Search index, a copy
Search question > Search index, a copy
::

Why not simply write into both from the shop? Because one of the two writes may fail, and then they say different things for ever. With the stream of changes there is only one place where things are written.

### Building it again
New rules for cutting words need a new index. It is built beside the old one, and then a name is switched over. Nobody notices.

::flow The name points to the new index
Search:c@0,0 | Name "products":lb@1,0 | Index 1, old rules:x@2,0
Database:db@0,1 | Index 2, new rules:ok@2,1
Search > Name "products"
Name "products" ~> Index 1, old rules: before
Name "products" +> Index 2, new rules: now
Database > Index 2, new rules: all texts again
::

## Searching by meaning
"cheap phone" should also find "affordable mobile", although no word is the same. For this an AI model turns each text into a long list of numbers (an **embedding**). Texts with a similar meaning get similar numbers.

::flow Meaning as numbers
cheap phone:c@0,0 | AI model:hl@1,0 | 0.21, 0.83, 0.10 ...:s@2,0
affordable mobile:ok@1,1 | Nearest neighbours:db@2,1
cheap phone > AI model
AI model > 0.21, 0.83, 0.10 ...
0.21, 0.83, 0.10 ... > Nearest neighbours: who is close?
Nearest neighbours +> affordable mobile
::

::stack Words or meaning?
cols: | By words | By meaning
{plain} Finds | Exactly these words | Similar ideas
{plain} Good for | Names, numbers, error codes | Questions in normal language
{plain} Weak at | Other words for the same thing | Exact part numbers
{good} Best | Both together ("hybrid"), then sort the two lists into one |
::

## When to take a search engine, and when not
**Yes:** people type words and expect the best hit first; you need suggestions, typing mistakes, filters with counts; or you search through [logs](log-aggregation.html).

**No,** as the only database: it has no transactions over several texts, new things appear a moment later, it does not join well, and it wants much memory. And for a small site the text search inside PostgreSQL is enough.

## The official words
| They say | It means |
| **Token, tokenizer** | One piece of text, and the part that cuts the text into pieces |
| **Stemming** | "Running" and "runs" both become "run" |
| **Stop words** | Very common words like "the" that may be left out |
| **TF IDF, BM25** | Points: more for a rare word, more when the text holds it often |
| **Relevance ranking** | Putting the best text on top |
| **Phrase search, fuzzy search** | Words side by side, or words with a typing mistake |
| **Autocomplete (typeahead)** | Suggestions while you type |
| **Vector search (semantic search)** | Finds the same meaning in other words |
| **Lucene, Elasticsearch, OpenSearch** | The library inside, and two servers built on it |

!! An inverted index is a list per word: in which texts does it stand? The question goes through the same steps as the texts.
!! The database stays the truth. The search index is a copy that follows its stream of changes, about a second behind.
!! For suggestions I prepare the best answers for each beginning, so that typing only needs one lookup.

?? Why does LIKE '%lamp%' not use a normal index?
The index is sorted by the beginning of the text. With an unknown beginning everything must be read.
?? Why must the question go through the same steps as the texts?
The text was stored under "lamp". If you searched for "Lamps" unchanged, you would find nothing.
?? "the" and "chandelier" are both in the question. Which counts more?
"chandelier", because it is rare.
?? A product was just changed and the search still shows the old price. Why?
The search index is a copy and follows a moment later. The product page reads from the database.
?? How do you give suggestions within 100 ms?
Prepare the best suggestions for each beginning in advance, keep them in memory, and let the browser wait a moment before asking.
