title: Bulkhead: one leak must not sink the ship
sum: If one slow helper can use up all workers, everything stops. Give each part its own limited share, and only that part suffers.
words: bulkhead pattern isolation thread pool semaphore concurrency limit connection pool tenant noisy neighbour cascading failure cell zone resource limit queue reject fallback
---
The page of a product shows the price, the stock and the reviews. One afternoon the reviews get very slow: 10 seconds instead of 50 ms. Reviews are not important. But after a few seconds the **whole shop** is dead. Why?

::cells 10 workers: how one slow helper takes them all
row Normal: price:ok, stock:ok, review:cool, free, free, free, free, free, free, free
row After 1 s: price:ok, review:hot, review:hot, review:hot, review:hot, review:hot, free, free, free, free
row After 2 s: review:hot, review:hot, review:hot, review:hot, review:hot, review:hot, review:hot, review:hot, review:hot, review:hot
note: each one waits 10 seconds. Nobody is left to answer "what does it cost?"
::

The numbers: 100 requests per second × 0.05 seconds = 5 workers are busy with reviews. With 10 seconds each: 100 × 10 = **1,000** would be needed. The shop has 200. After two seconds all of them are waiting.

> ex: The ship|A large ship has walls inside (bulkheads). If a rock makes a hole, one room fills with water, and the others stay dry. Without the walls one hole is enough to sink everything.

## Give each part its own room
::flow Each helper gets only its own share
Requests:c@0,1
Price, 60 workers:ok@1,0 | Stock, 60 workers:ok@1,1 | Reviews, 20 workers:bad@1,2
Price:s@2,0 | Stock:s@2,1 | Reviews, very slow:x@2,2
Requests > Price, 60 workers
Requests > Stock, 60 workers
Requests > Reviews, 20 workers
Price, 60 workers > Price
Stock, 60 workers > Stock
Reviews, 20 workers => Reviews, very slow
::

Now the slow reviews can take 20 workers, not one more. The 21st request for reviews is **refused at once**, and the page is shown without them. Price and stock do not notice anything.

::seq The 21st is refused at once
Page | Reviews room (20 places) | Price
0>1: reviews of the lamp?
1=>0: all 20 places are taken
0: show the page without reviews
0>2: price?
2+>0: 30 euros
::

## Two ways to build the wall
::stack Own workers, or a counter
cols: | Own group of workers (thread pool) | Counter (semaphore)
{plain} How | Special workers do only this job | Each call takes a ticket and gives it back. No ticket left: refused
{plain} The caller | Can go away after its time limit | Is itself waiting during the call
{plain} Costs | More threads, more switching | Almost nothing
{plain} Good for | Slow or dangerous helpers | Most cases, and programs with async code
::

```
tickets = Semaphore(20)

def reviews(product):
    if not tickets.try_take():
        return []                  # no place: page without reviews
    try:
        return call_reviews(product, timeout=0.5)
    finally:
        tickets.give_back()
```

## The room is full: what then?
- **Not needed** (reviews, ideas): leave it out, or show the last known.
- **Can be done later** (email): put it into a [queue](queues.html).
- **Needed** (payment): say it honestly and quickly: "please try again in a moment". That is better than 30 seconds of nothing.

Do **not** let endless requests wait at the door. A long line hides the trouble and only makes everybody wait. A short line, or none.

## How large?
Again: **requests per second × seconds**. Reviews: 100 × 0.05 = 5. Then some air for bad moments: 20.

| Too small | Too large |
| Good requests are refused in a normal rush | The wall does not protect |

## Walls everywhere
The same thought works on each level:

::stack From small to large
cols: Level | The wall | Protects against
{tcp} In one program | Workers or tickets per helper | One slow helper
{ip} Database | Own [connection pool](connection-pooling.html) for reports | A long report that takes all lines
{app} Customers | A limit per customer | One loud customer who eats everything
{eth} Containers | Limits for memory and processor | One program that takes the whole machine
{plain} Buildings | Several zones, or complete small copies of the system (cells) | A power cut, a bad release
::

::flow Cells: small complete copies
Customers A to H:c@0,0 | Customers I to P:c@0,1 | Customers Q to Z:c@0,2
Cell 1^servers and database:ok@1,0 | Cell 2^servers and database:bad@1,1 | Cell 3^servers and database:ok@1,2
Customers A to H > Cell 1^servers and database
Customers I to P => Cell 2^servers and database: down
Customers Q to Z > Cell 3^servers and database
::

One cell is down: one third of the customers have a problem, not all.

## Together with its brothers
::stack Four small helpers, four questions
cols: Name | Its question
{tcp} Timeout | How long do I wait at most?
{ip} Retry | Shall I try once more?
{hot} [Circuit breaker](retries-breakers.html) | Is it worth asking at all right now?
{good} **Bulkhead** | **How many of us may wait at the same time?**
::

They need each other. Without a timeout the places in the room are never free again.

## The price
Walls also separate what is unused. If the price room is empty and the reviews room is full, nobody may borrow. So you need a bit more in total, and each number must be chosen and looked at from time to time.

Watch: how full is each room? How many are refused? If one refuses all the time, either the number is too small, or the helper behind it is ill.

## The official words
| They say | It means |
| **Bulkhead pattern** | Walls inside, so that one leak does not sink the ship |
| **Isolation** | What happens in one room stays there |
| **Concurrency limit** | How many may be inside at the same time |
| **Cascading failure** | One slow part takes the next ones down |
| **Noisy neighbour (multi tenant)** | One customer takes so much that the others suffer |
| **Fail fast, fallback** | Say no at once, and show something simpler |

!! Each dependency gets its own limited share of workers or connections, so a slow one can only use up its own.
!! When the share is full I refuse at once and show the page without that part.
!! The same idea works for customers, containers, zones and cells.
?? Why can a slow, unimportant service stop the whole shop?
All workers end up waiting for it, and none is left for anything else.
?? 200 requests per second, each 100 ms. How many places are busy?
200 × 0.1 = 20. So a limit of 30 or 40 is sensible.
?? What is the difference between a bulkhead and a circuit breaker?
The bulkhead limits how many wait at the same time. The breaker stops asking when too many calls fail.
?? Why not a long waiting line in front of a full room?
Everybody waits and gets the answer too late. Refusing quickly is better.
?? What is a cell?
A small complete copy of the system for a part of the customers. If it fails, only they are hit.
