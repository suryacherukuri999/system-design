title: Searching, and suggestions while you type
sum: Two different tasks that look alike. Finding the right recipes among 30 million, best ones first, and answering each key press in under a tenth of a second.
words: search inverted index posting list tokenising lowercase stop words stemming synonyms fuzzy edit distance bm25 relevance ranking signals two-stage ranking candidates rerank elasticsearch opensearch lucene shard replica scatter gather coordinating node refresh near real time cdc typeahead autocomplete prefix trie top k precomputed prefix table query logs trending debounce client cache cdn prefix range personal suggestions
---
A website with 30 million recipes has a small box at the top. Two things happen there:

::stack Two tasks that look alike
cols: Point | Search | Suggestions while typing
{plain} You give | Some words | The first letters
{plain} You get | Recipes, best first | What **others** have typed often
{warm} It may take | Half a second | Under a tenth of a second
{plain} How often? | Once per search | At nearly every key press
{good} Works with | A list of words | A list of beginnings
::

## Part 1: searching
### Why not simply ask the database?
```
SELECT * FROM recipes WHERE title LIKE '%tomato soup%';
```

::stack Three reasons
cols: Problem | Why
{hot} Slow | The text may stand anywhere, so an index does not help. All 30 million titles are read
{hot} Too strict | "Soup of tomatoes" is not found, "tomatoe soup" neither
{hot} No order | The best recipe may come as number 4,000
::

### Turn it around
Not "which words are in recipe 2?", but "**in which recipes** is the word soup?" This is the [inverted index](search.html).

::tables From the text to the list
[recipes] id, title
1, Quick tomato soup
2, Cold tomato salad
3, Potato soup
4, Tomato soup with rice
[words] word, in
potato, 3
rice, 4
salad, 2
soup, 1 + 3 + 4 !hot
tomato, 1 + 2 + 4 !hot
::

"tomato soup" means: take both lists, and keep what stands in both. The lists are sorted, so you walk through them once, side by side.

::cells Both lists have 1 and 4
row tomato: 1:ok, 2, :gap, 4:ok
row soup: 1:ok, :gap, 3, 4:ok
::

### Make words equal first
People write "Soups", "soup", "SOUP". So every text goes through the same mill, **when it is stored and also when somebody asks**:

::steps "The Quick Soups of Grandma"
Cut into words | The, Quick, Soups, of, Grandma
Small letters | the, quick, soups, of, grandma
Leave out filler words | quick, soups, grandma
Only the root | quick, soup, grandma
Same meaning | grandma = granny
::

A typing mistake? The search also takes words that are **one or two letters** away:

::cells One letter too many
row Typed: t, o, m, a, t, o, e:hot
row Known: t, o, m, a, t, o
note: Short words must fit exactly. "rice" and "nice" are one letter apart, but mean something else.
::

### The best ones first
60,000 recipes have the word soup. Nobody looks at more than twenty. What makes one better?

- **The words:** a rare word says more than a frequent one. "Saffron" says a lot, "quick" says nearly nothing. This is what the formula BM25 calculates.
- **Everything else:** good ratings, often cooked, new, in season, near you, in stock. It depends on what you search in.

::stack Other shops, other signs
cols: Search in | Also important
{warm} A shop | Often sold, in stock, price
{ip} Restaurants | How far, open now, stars
{plain} News, posts | How new, who wrote it
{good} Company chat | Rooms you are in, how new
::

Calculating all this for 60,000 recipes is too slow. So in two steps:

::flow First quickly, then carefully
60,000 hits:p@0,0 | Simple points:s@1,0 | Best 500:q@2,0 | Careful points:hl@2,1 | Best 20:ok@1,1
60,000 hits > Simple points
Simple points > Best 500
Best 500 > Careful points: ratings, season
Careful points > Best 20
::

### Too large for one machine
Tools like [Elasticsearch](elasticsearch.html) cut the index into parts. Each part has some of the recipes, with its own complete list of words.

::flow Ask all, then put together
Question:p@0,1 | Leader:hl@1,1 | Part 1:s@2,0 | Part 2:s@2,1 | Part 3:s@2,2
Question > Leader
Leader <> Part 1: best 20
Leader <> Part 2: best 20
Leader <> Part 3: best 20
::

The leader gets 3 × 20 and keeps the best 20. The catch: the **slowest** part decides how long you wait.

- **More questions?** More copies of each part.
- **More recipes?** More parts. But you cannot easily change their number later, so choose it with the future in mind.

### New recipes
The truth stands in the normal database. The search is only a copy, and changes flow into it through a [stream](keeping-in-sync.html). There they become visible about once per second.

If something must be found at once, as with news, keep a **small** extra index for today, and ask both:

::flow Small and fresh, large and quiet
Question:p@0,1 | Today:ok@1,0 | Everything older:db@1,2 | Put together:hl@2,1
Question > Today
Question > Everything older
Today > Put together
Everything older > Put together
::

## Part 2: suggestions while you type
Anna types `tom`. Under the box appear: "tomato soup", "tomato sauce", "tom yum". They are not recipes. They are **what other people often search for**.

::cells Six letters, six questions
row Typed: t, to, tom, toma, tomat, tomato
note: So there are many times more questions than searches, and each must be answered in under 100 ms.
::

### A tree of letters
::tree Each step down is one more letter
t
  te
    tea
    ten
  to*
    tom*
      tomato
      tom yum
    toa
      toast
::

Walking to `tom` takes three steps. But below it there may be 40,000 endings, and sorting them each time is far too slow. So **every place already has its best ten ready**.

Or even simpler, without a tree: a table with the beginnings. One look, finished.

::tables The answer is there before the question
[beginnings] beginning, best answers
to, tomato soup + toast + tomato sauce
tom, tomato soup + tomato sauce + tom yum !hot
toma, tomato soup + tomato sauce + tomato salad
::

It takes more memory, because "tomato soup" stands there many times. So only ten per beginning, and very rare searches are left out.

### Where do they come from?
::flow Nobody changes the table while people ask
Searches of the last days:db@0,0 | Count, clean:s@1,0 | New table:ok@2,0 | Servers:s@2,1 | Last 10 minutes:q@1,1
Searches of the last days > Count, clean
Count, clean > New table: every hour
New table > Servers: swap
Last 10 minutes > Servers: suddenly popular
::

- Count what people searched, and give **newer searches more weight**.
- Throw out what is insulting, and what contains names or addresses.
- Build a **new** table and swap it in one go. Changing the old one at each search would be constant writing.
- For "suddenly everybody wants pumpkin soup" there is a second, quick way ([top lists](design-top-k.html)).

### Ask less often
::flow Four sieves
Key press:c@0,0 | Wait 100 ms:s@1,0 | Phone memory:cache@2,0 | CDN:cache@2,1 | Servers by letter:s@1,1
Key press > Wait 100 ms
Wait 100 ms > Phone memory: pause?
Phone memory > CDN: not known
CDN > Servers by letter: not known
::

- **Wait** a tenth of a second. Who types quickly causes one question instead of five (*debouncing*).
- **Remember** on the phone. If Anna deletes a letter, the answer is there already.
- **CDN:** for `t` or `to` everybody in the world gets the same answer.
- **Split the servers by the first letters**, but by **traffic**, not by the alphabet:

::cells As many questions, not as many letters
row Server 1: a, b
row Server 2: c:hot
row Server 3: d, e, f, g, h
row Server 4: i, ..., o
row Server 5: p, q, r, s
row Server 6: t, ..., z
note: Very many searches begin with c (chicken, chocolate, cake), so c has a server of its own.
::

And Anna's **own** last searches? They lie on her phone and are simply mixed in at the top.

## The official words
| They say | It means |
| **Tokenising, stemming, stop words** | Cut into words, make them alike, leave out "the" |
| **Edit distance (fuzzy)** | How many letters must change |
| **Relevance, reranking** | First a quick choice, then a careful order for the best |
| **Scatter gather (coordinating node)** | One asks all shards and puts the answers together |
| **Near real time (refresh)** | New texts are found after about a second |
| **Trie, top k** | A tree of letters, with the best few kept at each |
| **Debounce** | Ask only when the typing stops for a moment |

## In the interview
::steps Say it in this order
Ask | What is searched, how much, how fresh? Suggestions too?
Turn it around | Word to list of texts, and make the words equal
Order | The words plus other signs, in two steps
Large | Cut by text, ask all, put together
Fresh | Changes flow in, about one second late
Suggestions | Ready answers for each beginning, built from past searches, and four sieves
::

!! A LIKE with a leading wildcard scans every row. An inverted index goes from the word straight to the documents.
!! Ranking has two stages: a cheap score picks a few hundred candidates, and a better model reorders only those.
!! For typeahead I precompute the top ten completions for each prefix from the query logs, so every key press is one key lookup.

?? Why does an ordinary index not help with LIKE '%soup%'?
The text can begin anywhere. The index is sorted by the beginning, so every row must be read.
?? Why must the question go through the same mill as the texts?
Otherwise "Soups" in the question would not fit "soup" in the index.
?? You have three parts and want the best 20. How many does each part send?
20 each. All of the best 20 could lie in one single part.
?? Why does each beginning already store its best ten?
Below "to" there may be thousands of endings. Sorting them at each key press would be too slow.
?? How do you avoid a question for every letter?
Wait a short moment after the last key, remember answers on the phone, and let the CDN answer the shortest beginnings.
