title: Which kind of question is it?
sum: Four kinds of questions and six problems that come back again and again. If you know which one you have, you know where to spend your time.
words: question types product design infrastructure design api design product architecture data processing real time location feed media search transaction low level design object oriented machine learning system design project deep dive
---
"Design Instagram" or "Design a rate limiter": both are called system design. But if you treat them the same way, you lose your time in the wrong place.

::flow Four kinds
The question:c@0,1
A product:s@1,0 | A building block:hl@1,1 | An API:s@1,2 | A stream of data:db@1,3
The question > A product
The question > A building block
The question > An API
The question > A stream of data
::

::stack How you recognise them
cols: Kind | Sounds like | Spend your time on
{app} **Product** | "Design Instagram", "design Uber" | Choosing 3 functions, then the whole way from user to disk
{hot} **Building block** | "Design a cache", "a message queue", "an ID maker" | How it works inside, many servers, failures
{tcp} **API** | "Design the comments for a news page" | Calls, answers, tables, pages
{ip} **Data stream** | "Count the clicks on ads" | Counting right: late, double, lost events
::

## 1. A product
There are far too many functions. So the first job is **leaving out**. Take a website for recipes:

::cells Three in, the rest out. Say it aloud
row In: write a recipe:ok, search:ok, save to my list:ok
row Out: comments:dim, videos:dim, shopping list:dim
::

Then go through these three from the first click to the database and back. After that come the questions about size: many readers, a famous cook, a search that must be quick.

## 2. A building block
Here you need few questions, because everybody knows what it does. A key-value store can do two things: `put` and `get`. The drawing is small, but the depth is inside.

::flow Small drawing, deep questions
Service:c@0,1 | Store, server 1:db@1,0 | Store, server 2:db@1,1 | Store, server 3:db@1,2
Service > Store, server 1: put
Store, server 1 ~> Store, server 2: copy
Store, server 2 ~> Store, server 3: copy
::

- Which server has which key? ([Consistent hashing](consistent-hashing.html))
- How many copies, and when is "saved" really saved? ([Replication](replication.html))
- What if server 2 dies right now?
- It must be very quick, because everybody else waits for it.
- And if the whole thing is down: let everything through, or stop everything?

## 3. An API
Sometimes this round is called "product architecture". You spend the time on the calls and on the data.

::note Comments for a news page
POST /articles/9/comments || write one
POST /comments/55/replies || answer one
GET /articles/9/comments?after=55&limit=20 || the next 20 after comment 55
::

A typical deep question: *new comments arrive while somebody is reading. What happens on page 2?*

::cells Page numbers slip, a marker does not
row Before: 9, 8, 7, 6, 5, 4
row Page 1: 9:ok, 8:ok, 7:ok, :gap, :gap, :gap
row New one: 10:new, 9, 8, 7, 6, 5
row "Page 2": :gap, :gap, :gap, 7 again!:hot, 6, 5
row "After 7": :gap, :gap, :gap, :gap, 6:ok, 5:ok
::

"Give me page 2" shows comment 7 twice. "Give me what comes after 7" is always right. This is called a [cursor](rest.html).

## 4. A stream of data
Tens of thousands of events per second flow in, and a number has to come out at the other end. If companies pay for that number, it must be right.

::flow From click to number
Clicks:c@0,0 | Log (Kafka):q@1,0 | Counts per minute:s@2,0
Raw copy:st@1,1 | Exact count at night:s@2,1 | Numbers:db@3,0
Clicks > Log (Kafka)
Log (Kafka) > Counts per minute
Log (Kafka) > Raw copy
Raw copy > Exact count at night
Counts per minute > Numbers
Exact count at night > Numbers
::

Four questions always come: at once or once a night? Per minute or per hour? What about events that come **late**? What about events that come **twice**? The answers: [batch and stream](batch-stream.html).

## Six problems that come back
You can also sort the questions by what is hard about them. Then a new question is often an old friend.

::stack If you know one, you know its family
cols: Problem | Appears in | The key
{app} **Live** | Chat, live comments, shared documents | [Open connection](websockets.html), find the right server, order, people who are offline
{tcp} **Places** | Taxi, restaurants, friends nearby | [Geohash, quadtree](geohash.html), positions that change all the time
{ip} **Feeds** | Instagram, news | Prepare lists in advance, [cache](caching.html), people with millions of followers
{eth} **Media** | YouTube, Netflix | [Bucket](object-storage.html), convert, [CDN](cdn.html), quality that fits the line
{good} **Search** | Text search, suggestions | [Word index](search.html), prefix tree, how soon is new content found?
{hot} **Money and seats** | Tickets, hotels, payment | [Transactions](transactions.html), locks, "hold for 5 minutes", [the same request twice](idempotency.html)
::

Taxi and "restaurants near me" look different, but both ask: *what is near this point?* Hotel and cinema look different, but both ask: *how do two people not get the same thing?*

> tip: Not everything must be exact|In a ticket shop only the moment of booking must be strictly right. The list of concerts may be a minute old. Say this, it shows that you understand the price of being exact.

## The same question, three directions
::flow "Design YouTube" can mean three things
Design YouTube:c@0,1
Upload and convert:s@1,0 | Watch without waiting:s@1,1 | Count the views:s@1,2
Design YouTube > Upload and convert
Design YouTube > Watch without waiting
Design YouTube > Count the views
::

So ask early: "Which part interests you most?" And be ready for a turn in the middle: "Now it is ten times as many people." "Now they want to see it live." They want to see how you **change** a design.

## You do not know the product?
::steps That is no problem
What does it do for a person? | Ask, in simple words
Say it as three functions | Until they nod
Look for old friends | Is there something live? A place? A feed? Large files? Money?
Take what you know from there | The parts are the same, only the name is new
::

## Other rounds that sound similar
::stack Ask the recruiter which one it is
cols: Round | What it is
{plain} **Low level design** (object oriented) | "Design a parking lot": classes and their methods, often with real code. No servers
{plain} **Machine learning design** | "Suggest films": data, training, checking the model, and then serving it
{plain} **Your own project** | You explain something you built: why so, what was hard, what would you do differently?
::

!! This is a product question, so let me first agree on three functions with you.
!! This is a building block, so the functions are clear. I would rather spend the time on how the data is spread and what happens when a server dies.
!! The hard part here is the same as in a ticket shop: two people must not get the same thing.

?? What is different in a building block question?
Few questions about functions, much depth: spreading data, copies, failures, speed.
?? Why is "page 2" a problem in a list that grows?
New entries push the old ones down, so you see some twice. Ask for "after entry X" instead.
?? Which two products share the problem "what is near this point"?
For example a taxi app and a restaurant search.
?? You are asked to design something you have never seen. How do you begin?
Find out what it does, name three functions, and look for the known problems inside.
?? What is low level design?
Classes and code for one program, not many servers.
