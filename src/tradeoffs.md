title: Both sides of a choice
sum: The twelve choices that come up in nearly every interview, each with a picture, and one sentence pattern that always works.
words: tradeoffs tradeoff cap latency throughput read write optimisation sql nosql strong eventual consistency sync async push pull normalization denormalization vertical horizontal scaling monolith microservices cache aside write through write behind batch stream how to discuss
---
"Which database is the best?" There is no such thing. Each choice wins something and gives something up. In the interview they listen for exactly that.

::note One sentence that always works
"I take A, || the choice
because we need X more than Y. || the reason, from **this** task
The price is Z, || what you give up
and that is fine here, because ..." || why you can live with it
::

> ex: Car or train|The train is faster into the city, the car is better with five suitcases. Nobody asks "which is better?" without saying where you want to go.

## 1. Correct or always there
::stack If the line between the copies is cut
cols: Choose | You get | Take it for
{hot} **Correct** | Sometimes "try later" | Money, seats, stock
{good} **Always there** | Sometimes something old | Feeds, likes, product pages
::
More: [CAP](cap.html).

## 2. Quick for one, or much for all
Collecting things into packets makes the whole quicker, and each single one slower.

::plot Larger packets: more per second, but longer waiting
x: messages in one packet
y: % of the best
xt: 1=1, 2=10, 3=100, 4=1000
yt: 0=0, 50=50, 100=100
line [good]: 1 8, 2 45, 3 85, 4 97
line [hot]: 1 2, 2 6, 3 25, 4 95
mark 2 45 al: messages per second
mark 3 25 r: waiting time
::

A click by a person: quick. A report at night: much. And one more rule: if a server is busier than about 70 to 80%, the waiting time explodes ([why](latency.html)).

## 3. Quick reading or quick writing
::cells The same fact, once or many times
row Quick writing: write once:ok, :gap, :gap, :gap
row Quick reading: write once:warm, + index:warm, + list:warm, + cache:warm
note: Every helper for reading must be kept up to date when you write.
::

People read a feed 100 times more than they write. So the lists are prepared when somebody writes. But for a star with 50 million followers that would be madness, so for them you collect it when somebody reads. Both ways in one system: [news feed](design-news-feed.html).

## 4. SQL or NoSQL
::stack First ask: how do we read it?
cols: | SQL | NoSQL
{plain} Strong in | Relations, questions you do not know yet, transactions | Very many simple reads and writes, spread over many servers
{plain} Weak in | Spreading writes over many servers | Joins, new kinds of questions
{good} Take it for | Orders, accounts, almost every start | Sessions, events, chat messages, huge amounts
::
Often both: orders in Postgres, clicks in Cassandra. More: [which database](database-types.html).

## 5. Strict now, or right in a moment
::seq The same shop, two places
Anna | Cart (loose) | Checkout (strict)
0>1: lamp into the cart
1+>0: done, 5 ms || one copy is enough, the rest follows
0>2: buy
2: locks the last lamp, all copies agree
2+>0: bought, 60 ms
::
Losing a second in the cart hurts nobody. Selling one lamp twice does.

## 6. Wait for it, or do it later
::lanes What Anna waits for
x: 0, 0.5 s, 1 s, 1.5 s, 2 s
lane All at once :: 0-1 save:ok; 1-2.4 email:hot; 2.4-4 invoice:hot
lane With a queue :: 0-1 save:ok; 1-2.4 email:cool; 2.4-4 invoice:cool
mark 1: the answer, with a queue
::
- **Now** (synchronous): simple, you know at once whether it worked. But slow, and if one part is down, everything fails.
- **Later** ([queue](queues.html)): quick, and hard to break. But you must show "in progress", and things can come twice.

## 7. Bring or fetch
::flow Push and pull
Server A:s@0,0 | Phone A:c@1,0
Phone B:c@0,1 | Server B:s@1,1
Server A > Phone A: news!
Phone B > Server B: anything new?
::
- **Push:** there at once. But the server must know everybody, and a slow receiver gets too much.
- **Pull:** simple, everyone at their own speed. But often the answer is "nothing new".

## 8. Everything once, or copied
::tables The customer's name
[Once] order, customer
101, 7
102, 7
[Copied] order, customer, name
101, 7, Anna !ok
102, 7, Anna !ok
op Copied: no second table when reading. But if Anna changes her name, many rows must change.
::
Start with "once". Copy only where a slow page proves that you need it. More: [copying on purpose](denormalization.html).

## 9. Larger, or more
::plot What does it cost to grow?
x: power
y: price
xt: 0=0, 1=1, 4=4, 8=8, 16=16
yt: 0=0, 50=50, 100=100
line One larger server [hot]: 0 0, 1 2, 4 10, 8 30, 12 65, 15 100
line Many small ones [good]: 0 0, 1 3, 4 13, 8 25, 16 50
::
Up is simple: nothing in the program changes. But it ends somewhere, and if it dies, everything is dead. Out has no end, but the program must be ready for it. Usual way: first up, then out. More: [growing](scaling.html).

## 10. One program, or many
::cells What you have to run
row One program: 1 program:ok, 1 database:ok, :gap, :gap, :gap, :gap
row Ten services: 10 programs:warm, 10 databases:warm, gateway:warm, queue:warm, traces:warm, 10 pipelines:warm
::
One program for a small team, always. Many when ten teams stand in each other's way. In between: one program with **clean borders inside**. More: [monolith](monolith.html), [microservices](microservices.html).

## 11. How to fill the cache
::stack Three ways
cols: Way | Good | Price
{good} **When somebody asks** (cache-aside) | Simple, only what is needed | The first one waits, can be old
{tcp} **With every write** (write-through) | Always fresh | Writing is slower, also for things nobody reads
{hot} **Cache first, database later** (write-behind) | Very quick writing | Cache dies: data lost
::
More: [ways to fill it](caching-strategies.html).

## 12. All at night, or at once
::lanes When do you know today's sales?
x: 0:00, 6:00, 12:00, 18:00, 24:00, 6:00
lane Once a night :: 0-4 collect:cool; 4-5 count:ok
lane All the time :: 0-5 counted within seconds:ok
::
At night: simple, exact, cheap. All the time: fresh, but harder to build and to repair. If nobody decides anything at 14:00, the night is enough. More: [batch and stream](batch-stream.html).

## How to say it well
::steps In four steps
Name two ways | "We could prepare the lists when writing, or collect them when reading"
Hold them against the task | "Here people read 100 times more than they write"
Decide | "So I prepare them"
Say the price | "Writing gets more expensive. For stars with millions of followers I do it the other way"
::

- Never say "always" or "the best". Say "here" and "for this".
- Then ask: "Does that fit what you have in mind?" It is a talk.

## The official words
| They say | It means |
| **Latency, throughput** | How quick one is, and how many go through |
| **Strong, eventual consistency** | Always right, or right a little later |
| **Synchronous, asynchronous** | Wait for it, or go on |
| **Normalization, denormalization** | Each fact once, or again on purpose |
| **Vertical, horizontal scaling** | A bigger machine, or more machines |
| **Stateful, stateless** | It remembers you, or anybody can answer |

!! I take A, because here X matters more than Y. The price is Z, and we can live with it because...
!! Different parts of one system may choose differently: a loose cart, a strict checkout.
!! I start with the simple side, and I say at which number I would change to the other one.

?? What is missing in "I take Redis, because it is fast"?
The price and the reason from the task: what is given up, and why speed matters here.
?? Cart and checkout: which one is strict?
The checkout. There the last lamp must not be sold twice.
?? When is a nightly job better than a stream?
When nobody needs the number earlier. It is simpler, cheaper and easy to repeat.
?? What does copying a name into every order cost?
More work when the name changes, and the danger that some rows stay old.
?? Why begin with one larger server?
Nothing in the program has to change, and it is often enough for years.
