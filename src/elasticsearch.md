title: Elasticsearch: find anything in a moment
sum: The word index, text or keyword, how results are ranked, shards, why a new document appears one second later, and how to keep it equal to your database.
words: elasticsearch opensearch lucene inverted index analyzer tokenizer stemming synonym text keyword mapping dynamic mapping explosion bm25 relevance query filter match term bool fuzzy phrase autocomplete edge ngram geo shard replica routing refresh translog segment merge flush query then fetch search_after point in time aggregation doc values facets seq_no alias reindex data stream rollover ilm hot warm cold frozen elk kibana logstash vector hybrid rrf
---
Your database is good at "give me product 42". It is bad at "waterproof hiking shoes, under 100 euros, best first, and please forgive my typing errors". That is the job of Elasticsearch. It is a second home for a **copy** of your data, built only for searching.

> ex: The last pages of a thick book|To find "volcano" you do not read 600 pages. You look at the word list at the end: volcano, pages 12, 87, 340.

Good for: shop search, "sushi near me", log search ("this error, last hour"), suggestions while you type.

## The trick: a list from word to documents
::tables Three products, turned around (inverted index)
[products] number, name
1, Green Garden Hose
2, Long Garden Table !ok
3, Green Table Lamp !ok
[index] word, found in
garden, 1 + 2
green, 1 + 3
lamp, 3
table, 2 + 3 !ok
op search "table": 2 and 3
::

A normal database would have to read every name. Here it is one look into the list. The full story is in [Search](search.html).

## First the text is prepared
::flow What happens to "The Runner's <b>SHOES</b>"
Clean:s@0,0 | Cut into words:s@1,0 | Change words:s@2,0 | runner, shoe:ok@3,0
Clean > Cut into words
Cut into words > Change words
Change words > runner, shoe
::

- **Clean:** remove the HTML.
- **Cut:** at spaces and signs.
- **Change:** all small letters, back to the basic form (shoes becomes shoe), and other words for the same thing (sneaker = shoe).

The words you *search* for go through the same machine. That is why "SHOES" finds "shoe".

### Text or keyword?
::stack The same word, two ways to keep it
cols: Type | Kept as | Good for
{tcp} **text** | "new", "york" | Search inside descriptions
{good} **keyword** | "New York", in one piece | Filter, sort, count: brand, status, colour
::

Very often you keep a field in both ways.

## Documents and their plan
- A **document** is a piece of JSON. Many of them form an **index** (like a table).
- The **mapping** is the plan: which field has which type.
- If you give no plan, Elasticsearch **guesses** from the first document. The first product code is `1024`, so it thinks "number". Then comes `A-1024`, and it is refused.
- If every log line brings new field names, the plan grows without end. So there is a limit of 1,000 fields. Better: write the plan yourself.
- The type of an existing field cannot be changed. You build a new index (see below).

## Who comes first?
The rule is called **BM25**. Three simple ideas:

::steps Points for a result
The word is there often | More points, but the tenth time adds almost nothing
The word is rare | "waterproof" says much, "the" says nothing
The text is short | One hit in a title of 3 words counts more than one in 300 words
::

You can add your own ideas: a hit in the title counts three times, products that sell well go up.

### Query or filter?
::stack Two kinds of questions
cols: Kind | Question | Speed
{tcp} **Query** | How **well** does it fit? Gives points | Slower
{good} **Filter** | Yes or no: in stock, under 100 euros | Fast, and can be remembered
::

Everything that does not change the order goes into the filter.

::stack The searches you should know
cols: Name | Example
{plain} **match** | "running shoes": the normal text search
{plain} **term** | exactly `ORDER-77`, for keyword fields
{plain} **bool** | must have, should have, must not have, filter, all together
{plain} **fuzzy** | "headphnes" finds "headphones"
{plain} **phrase** | "noise cancelling": the words side by side
{plain} **prefix** | "hea" suggests "headphones": word beginnings are already in the index
{plain} **geo** | within 2 km from me, nearest first
::

## Many machines
::flow Each machine has its task
You:c@0,0 | Any node:s@1,0 | 3 masters:hl@2,0 | Data node 1:db@0,1 | Data node 2:db@1,1 | Data node 3:db@2,1
You > Any node: search
3 masters ~> Any node: who keeps what
Any node > Data node 1
Any node > Data node 2
Any node > Data node 3
::

- **Data nodes** keep the documents and do the hard work.
- **Three small masters** decide who keeps what. For every decision, two of three must agree, so there are never two bosses ([consensus](consensus.html)).
- The node that gets your question asks the others and joins the answers.
- *Ingest nodes* can change documents before they are stored (cut a log line into fields).

### Shards and copies
::cells One index in 4 shards, each with one copy
row Node 1: shard 1:ok, shard 2:ok, copy 3:cool
row Node 2: shard 3:ok, shard 4:ok, copy 1:cool
row Node 3: copy 2:cool, copy 4:cool
note: A shard and its copy never lie on the same node. Copies also answer searches.
::

- The document number decides on the shard ([hash](sharding.html)). So the number of shards is fixed. Changing it means splitting or building the index new.
- **How many?** One shard should have 10 to 50 GB. Example: 300 GB at 30 GB each = 10 shards. With one copy: 20.
- You can also send all documents of one customer to one shard (*routing*). Then a search asks only that shard. But a giant customer makes it hot.

## Saving: safe at once, findable a second later
::seq A new product
Shop | Main shard | Copy
0>1: save product 9
1: into memory, and into a diary on the disk
1>2: the same for you
2>1: done
1+>0: safe
--- not findable yet
1: refresh: memory becomes a small index file
0>1: search
1+>0: product 9 is there
::

The **refresh** comes once per second. So a new document appears up to a second later. If a person must see their own new advert at once: ask for it by its number (that always works), or let the save wait for the next refresh.

> tip: Loading millions of documents|Send them in large packs (*bulk*), and refresh only every 30 seconds while you load. Each refresh costs work.

### Small files that never change
::flow Many small files (segments) become one
new files:t@0,0 | one larger file:ok@1,0 | old versions gone:p@2,0
new files > one larger file: joined quietly
one larger file > old versions gone
::

Each refresh makes a small file (*segment*). These files are never changed. So:

- **Delete** = only a mark "is gone".
- **Update** = mark the old one, write the **whole** document again, even for one tiny field.

That is why a counter ("seen 4,812 times") does not belong here. Keep it in [Redis](redis.html) or the database.

## A search in two rounds
::seq The best 10 of 4 shards
You | Node | Shards 1 to 4
0>1: garden table, first 10
1>2: your 10 best, only numbers and points
2>1: 4 × 10 numbers
1: choose the best 10 of 40
1>2: now the full documents of these 10
2>1: 10 documents
1+>0: the page
::

- The answer is as slow as the **slowest shard**. One more reason for not too many shards.
- **Page 500** is expensive: each shard must sort 5,000 results only to throw them away. After 10,000 results it stops. Use "continue after the last one" (`search_after`), like in [Pagination](rest.html). A *point in time* keeps the list still while you turn pages.

## Counting: the boxes at the side
"Brand A (120), Brand B (87)". For that there is a second form of the data: all brands in one **column** ([row or column](data-warehouse.html)). Some counts are only nearly right, because each shard sends only its own best ones. Good for a shop, not for a bill.

## Not your main database
- No [transactions](transactions.html) over several documents.
- You always see the state of a moment ago.
- Two people change the same document: send the number you have read (`if_seq_no`). If it is old, you get a 409 and try again.

So the truth lives in the database, and Elasticsearch gets a copy. If it breaks, you build it new.

### How the copy stays equal
::flow The database tells what has changed
Shop:s@0,0 | Database:db@1,0 | Kafka:q@2,0 | Writer:s@2,1 | Elasticsearch:db@1,1
Shop > Database: save
Database ~> Kafka: changes
Kafka ~> Writer
Writer > Elasticsearch
::

Writing to both from the shop looks easier, but if the second one fails, they are different forever. With [change data capture](change-data-capture.html), nothing is lost: if Elasticsearch is down, the changes wait in Kafka.

### A new plan without a break
::steps The name is only a sign on the door (alias)
The shop always asks for `products` | It points to `products_1`
Build `products_2` in the background | With the new plan, until it has everything
Turn the sign | `products` now points to `products_2`, in one step
Something wrong? | Turn it back
::

## Logs: new ones hot, old ones cold
::lanes An index for each day, and it moves on
x: day 0, day 7, day 14, day 21, day 28
lane Machine :: 0-1 fast disk:hot; 1-2 cheaper:warm; 2-4 S3, slow:cool
mark 4: delete the whole index
::

Removing a whole index is one step. Removing a billion single lines is torture. Collector + Elasticsearch + the screens of Kibana is called the **ELK stack** ([Logging](logging.html)).

## Search by meaning
"Cheap laptop" does not find "affordable notebook": no word is the same. With [vectors](vector-databases.html) it does. Elasticsearch can do both, and mixes the two lists (**hybrid search**). Words are better for product codes and names, meaning is better for normal sentences.

## When not to use it
::stack Take something simpler
cols: Your case | Better
{hot} Orders and payments | A normal database, and here only a copy
{hot} Numbers that change every second | [Redis](redis.html)
{hot} Simple search in 200,000 rows | The text search inside [Postgres](postgres.html)
{hot} Nobody has time to look after it | A managed one (Elastic Cloud, OpenSearch)
::

## The official words
| They say | It means |
| **Analyzer (tokenizer, filters)** | Cuts the text into words and makes them alike |
| **Stemming, synonyms** | "Runs" becomes "run", and "sofa" also finds "couch" |
| **Mapping explosion** | Too many different fields, because everybody adds new ones |
| **Relevance score (BM25)** | Points for how well a text fits |
| **Edge n gram** | The beginnings of words are kept, for suggestions while typing |
| **Refresh, flush, merge** | Make it findable, make it safe on disk, put small files together |
| **Translog** | The notebook for a power cut |
| **Query then fetch (scatter gather)** | Ask all shards for the best, then get those texts |
| **Aggregation (facets)** | Counting by group, like "red (12)" |
| **ILM, data stream** | Old days move to cheaper machines by themselves |

!! The database is the truth. Elasticsearch gets a copy through change data capture, so search is a second or two behind.
!! Conditions like price and stock are filters, only the text gets points.
!! I choose 10 to 50 GB per shard and one copy, and I never put fast counters in it.

?? What is an inverted index?
A list that says for every word in which documents it stands.
?? What is the difference between text and keyword?
Text is cut into words for searching. Keyword stays in one piece for filtering, sorting and counting.
?? Why is a new document not found at once?
It must first be written into a small index file. This refresh happens once per second.
?? Why is an update expensive?
The files never change, so the whole document is written again and the old one is only marked.
?? How do you change the type of a field without a break?
Fill a second index quietly, and when it is complete, let the alias point to it.
