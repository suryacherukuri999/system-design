title: Document databases: one thing, one page
sum: Products that all look different, stored the way your program sees them. What goes inside, what stays outside, and what "no fixed schema" really means.
words: document database mongodb json bson collection schema flexible embedding referencing aggregation pipeline multikey index atomic replica set write concern shard key router couchbase firestore
---
A shop sells lamps, shoes and books. A lamp has watts, a shoe has a size, a book has pages. How do you put that into one table?

::tables One table for everything: mostly holes
[products] id, name, price, watt, size, sole, pages, author
7, Lamp, 30, 12, , , , !warm
8, Shoe, 80, , 42, rubber, , !warm
9, Book, 15, , , , 320, Lee !warm
::

In a **document database** each thing is a small text of its own (a document), and each may look different:

::stack Three documents in one collection
cols: Id | Document
{tcp} 7 | `{"name": "Lamp", "price": 30, "watt": 12}`
{ip} 8 | `{"name": "Shoe", "price": 80, "size": 42, "sole": "rubber"}`
{app} 9 | `{"name": "Book", "price": 15, "pages": 320, "author": "Lee"}`
::

> ex: Index cards|In the old days every recipe had its own card: name, list of ingredients, steps, a note in the corner. You take out one card and have everything. Nobody spreads the ingredients over four boxes.

## The words
| Relational | Document |
| Table | Collection |
| Row | Document |
| Column | Field |
| Join | Put it inside, or look it up |

A document can hold simple fields, lists, and things inside things:

::note One recipe
"_id": "r-88" || every document has a unique id
"title": "Tomato soup" || a simple field
"tags": ["soup", "quick"] || a list
"ingredients": [{"what": "tomato", "gram": 500}] || a list of small things
"cook": {"id": 7, "name": "Anna"} || something nested
::

## "No fixed schema" does not mean "no order"
You can add a field at any time, without stopping the database. But then **old and new** documents live side by side, and your program must understand both:

::cells The same collection after two years
row Year 1: name: "Anna Lee":cool
row Year 2: first: "Anna":ok, last: "Lee":ok
note: every program that reads must know both forms
::

So write the form down, let the database check it (MongoDB can do that), and repair old documents when you touch them.

## Asking questions
Find by any field, also by one deep inside: "all with the tag `soup` under 30 minutes". For more, you build a line of small steps. Each step gets the result of the one before:

::flow Average rating per tag, as an assembly line
All recipes:db@0,0 | Only this year:s@1,0 | One line per tag:s@2,0
Group by tag, average:s@2,1 | Sort, take 5:ok@1,1
All recipes > Only this year
Only this year > One line per tag
One line per tag > Group by tag, average
Group by tag, average > Sort, take 5
::

And of course you need [indexes](indexes.html), otherwise every document is read. An index on a list makes one entry for **each element**, so `soup` finds the recipe directly.

## The great question: inside or outside?
::flow The same recipe, two ways
Recipe with everything inside:ok@1,0
Cook 7:s@0,1 | Recipe:s@1,1 | Rating 1:s@2,1 | Rating 2:s@2,2
Recipe > Cook 7: only the number
Rating 1 > Recipe
Rating 2 > Recipe
::

::stack Put it inside, or only point to it?
cols: | Inside | Point to it
{tcp} Is it always read together? | Yes | No
{ip} How many? | A few, and the number has an end | May grow without end
{app} Who else needs it? | Nobody | Many others
{eth} Does it change alone? | Rarely | Often
{plain} Our recipe | Ingredients, steps | The cook, the ratings
::

> warn: Lists without an end|A star recipe gets 80,000 ratings. If they are all inside, every read carries megabytes, and MongoDB stops at 16 MB per document.

The best answer is often **both**: keep the three newest ratings and the average inside, and all ratings in a collection of their own. The page needs one read.

::cells Mixed: what the page shows is inside
row Recipe: title, ingredients, average 4.6:ok, 3 newest ratings:ok
row Own collection: rating 1, rating 2, rating 3, ... rating 80000
::

## Changing safely
- You can change one part: "add 1 to `views`", "add this to the list `tags`". No need to read and write the whole text.
- A change to **one** document happens completely or not at all. If the things that belong together are inside one document, you often need no transaction.
- Changes over **several** documents need a transaction. That exists, but it is slower. If you need it all the time, take a relational database.

## Copies and sharing out
::flow One takes the writes, two copy
App:s@0,1 | First machine:hl@1,1
Copy A:db@2,0 | Copy B:db@2,2
App > First machine: writes
First machine > Copy A
First machine > Copy B
::

- If the first machine dies, the copies choose a new one within seconds ([replication](replication.html)).
- You say when a write counts as safe: when the first one has it, or when **most** have it. For important data take "most".
- Reading from a copy is allowed, but it may be a moment behind.

For very much data you split the collection by a **shard key**. A router sends each question to the right part:

::flow With the shard key: one part. Without: all parts
Router:hl@0,1
Part 1, cooks A to H:db@1,0 | Part 2, cooks I to R:db@1,1 | Part 3, cooks S to Z:db@1,2
Router +> Part 1, cooks A to H: recipes of Anna
Router ~> Part 2, cooks I to R: all soups
Router ~> Part 3, cooks S to Z: all soups
::

A bad key: the date. Everything new goes to the last part, and that one glows. More: [sharding](sharding.html).

## Document or relational?
::stack Honest comparison (green: the document is better, red: tables are better)
cols: | Document | Relational
{good} One thing with everything | One read | Several joins
{good} Things that look different | Natural | Holes or extra tables
{hot} Everything is connected | Hard | Natural
{hot} Strict rules, many tables in one change | Possible, not its strength | Its strength
::

Good for: products, articles, profiles, settings, forms. Not so good for: bookkeeping, and reports over everything.

## The official words
| They say | It means |
| **JSON, BSON** | The form you read, and the packed form that MongoDB stores |
| **Embedding, referencing** | Putting the thing inside, or only its number |
| **Aggregation pipeline** | A question made of steps: filter, group, sort |
| **Multikey index** | An index on a list, with one entry for each thing in it |
| **Replica set** | One main copy, and others that can take over |
| **Write concern** | How many copies must confirm a write |
| **Couchbase, Firestore** | Two other document databases beside MongoDB |

!! I put inside what is read together and has an end. I point to what grows without end or belongs to many.
!! A change to one document is atomic. If I need many documents in one transaction, a relational database fits better.
!! Flexible schema means that my program must cope with old and new forms.
?? Why is one table bad for products that all look different?
Most columns are empty for most products, and every new kind needs new columns.
?? When do you put data inside a document?
When it is always read together, has a small number of parts, and belongs to nobody else.
?? A recipe has 80,000 ratings. Where do they go?
Into their own collection. Inside stay only the average and the newest few.
?? What happens if a question does not contain the shard key?
The router must ask all parts, which is slow.
?? What does "no fixed schema" cost you?
Old and new forms live side by side, and every reader must understand all of them.
