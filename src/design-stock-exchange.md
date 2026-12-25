title: Design a stock exchange
sum: Buyers on one side, sellers on the other, and a program that brings them together in microseconds. Why it uses only one thread, how it stays fair, and how it comes back after a crash without losing a single trade.
words: design stock exchange matching engine order book limit order market order bid ask spread price time priority sequencer event sourcing snapshot replay multicast market data circuit breaker risk check low latency lmax disruptor
---
At a stock exchange people buy and sell small parts of companies: **shares**. The exchange itself does not own anything. It only has one job: bring a buyer and a seller together, quickly, and in a fair order.

> ex: A market with a board|On a market everybody calls: "I sell apples for 3!" "I buy for 2!" One person writes all offers on a board: the sellers sorted from cheap to expensive, the buyers from high to low. As soon as both sides meet, the bell rings. This board is the heart of our design.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Buy and sell, or take an order back | Less than a millisecond inside the exchange
{plain} Best price first, then who came first | Always, it is the law
{plain} Tell everybody the new prices | Thousands of listeners at once
{plain} Nobody spends money twice | Checked before each order
{hot} Never lose an order or a trade | Not even in a crash
::

## Rough numbers

::steps Small messages, but very many
Orders at the opening bell | 60,000 per second |
Time for each order | 1 second ÷ 60,000 | 17 microseconds
Trades | one order in four | 15,000 per second
Storage | 300 million orders × 100 bytes | 30 GB per day
Telling everybody | 60,000 news × 20,000 listeners | 1.2 billion per second
::

17 millionths of a second for each order. In this time you cannot ask a database, not even another machine in the same building. So everything important happens **in the memory of one machine**.

## 1. The order book

The board from our market is called the **order book**. Each share has its own.

::stack Shares of the Lamp company, right now
cols: Price | Somebody sells | Somebody buys
{hot} 10.30 | 500 |
{hot} 10.20 | 150 |
{hot} 10.10 | 200, the cheapest seller |
{plain} | nobody in between: the gap is 0.10 |
{good} 10.00 | | 100, the best buyer
{good} 9.90 | | 300
::

As long as there is a gap, nothing happens. Both sides wait. There are two kinds of orders:

- **Limit order:** "Buy 100, but pay at most 10.05." If nobody sells at this price, the order goes into the book and waits.
- **Market order:** "Buy 100, whatever it costs." It takes the best offers at once.

### Somebody buys 250 at any price

::steps The order eats its way upwards
Cheapest seller | 200 pieces at 10.10 | 50 still missing
Next price | 50 pieces at 10.20 | done
Together | 200 × 10.10 + 50 × 10.20 = 2,530 | 10.12 on average
::

The last 50 were more expensive. That is why large orders are often cut into many small ones.

### Who is first at the same price?

::cells All sell at 10.10. The oldest order is served first
row Line at 10.10: Ben 50:ok, Cara 100:ok, Dev 50:ok, Eve 80
note: A buyer of 200 takes Ben, Cara and Dev. Eve waits for the next one
::

This rule is called **price-time priority**: first the best price, then the time.

## 2. How the book lies in memory

::flow Three things that are found at once
Order numbers:cache@0,0 | Order 4711:hl@1,0
Best price:p@0,1 | Price 10.10:s@1,1 | Line of orders:q@2,1
Price 10.20:s@1,2 | Next line:q@2,2
Order numbers > Order 4711: take back
Best price > Price 10.10: next trade
Price 10.10 > Line of orders
Price 10.20 > Next line
Price 10.10 > Price 10.20: sorted
::

- The **prices** are sorted, and a finger always points to the best one.
- Each price has a **line** (first in, first out).
- A small table knows for each **order number** where it stands in its line. So it can be taken out at once, without searching. Most orders are taken back before they ever trade.

```python
from collections import deque

sells = {1010: deque([["Ben", 200]]), 1020: deque([["Cara", 150]])}   # prices in cents

def buy(pieces, limit):
    trades = []
    while pieces and sells and min(sells) <= limit:
        price = min(sells)                    # cheapest seller
        first = sells[price][0]               # who came first
        n = min(pieces, first[1])
        trades.append((first[0], n, price))
        pieces -= n
        first[1] -= n
        if first[1] == 0:
            sells[price].popleft()
            if not sells[price]:
                del sells[price]
    return trades, pieces                     # the rest waits in the book

print(buy(250, 1030))    # ([('Ben', 200, 1010), ('Cara', 50, 1020)], 0)
```

The prices are **whole numbers in cents**. With numbers like 10.10 the computer makes tiny rounding mistakes, and with money that is forbidden.

## 3. One thread is faster than many

The machine has 64 cores, and we use **one** for each book. That sounds wrong. But look at what many would do:

::lanes Four workers on one book mostly wait for each other
x: 0, 1, 2, 3, 4, 5, 6
lane Worker 1 :: 0-1 work:ok; 1-4 wait for the lock:dim; 4-5 work:ok
lane Worker 2 :: 0-1 wait:dim; 1-2 work:ok; 2-5 wait:dim; 5-6 work:ok
lane Worker 3 :: 0-2 wait:dim; 2-3 work:ok; 3-6 wait:dim
lane Worker 4 :: 0-3 wait:dim; 3-4 work:ok; 4-6 wait:dim
::

At any moment only one works, because all of them want the same best price. Passing the lock around costs more time than the work itself. A single worker needs no lock, and all its data stays close to its core.

More speed comes from **more books**, not from more workers on one book. The Lamp share has nothing to do with the Tea share:

::flow Each share has exactly one home
Orders:c@0,1 | Router:lb@1,1
Engine 1:hl@2,0 | Engine 2:hl@2,1 | Engine 3:hl@2,2
Orders > Router
Router > Engine 1: A to F
Router > Engine 2: G to M
Router > Engine 3: N to Z
::

### No waiting for memory

Even making a new object costs time, and cleaning up old ones costs more. So the engine takes all its boxes in the morning and uses them again and again, in a circle:

::cells A ring of eight boxes: write in front, read behind
row Box: 9:ok, 10:ok, 11:ok, 12:ok, 5:dim, 6:ok, 7:ok, 8:ok
ptr 3: writer
ptr 5: reader
note: Green waits to be read. Number 13 goes into the grey box and simply writes over number 5
::

This idea is known as the **Disruptor**. A London exchange handled 6 million orders per second with it, on one thread.

## 4. Fair: the giver of numbers

Orders come in through many doors. Who was first? Clocks on different machines never agree exactly. So there is **one** place that gives each order a number:

::cells From here on only the number counts
row Order: Ben buys, Anna sells, Ben takes back, Cara buys
row Number: 1001:ok, 1002:ok, 1003:ok, 1004:ok
note: No number is left out, and no number is given twice
::

What counts is the arrival at the exchange, not the moment of the click. That is why big traders put their computers into the same building. And many exchanges give all of them cables of **exactly the same length**.

## 5. Before an order may enter

::stack Four quick questions
cols: Question | Why
{plain} Is there enough money, or enough shares? | nobody can sell what is not there
{plain} Is the number of pieces sensible? | 1,000,000 instead of 1,000 is a slip of the finger
{plain} Is the price close to the current one? | nobody wants to sell for 0.10 instead of 10.00
{plain} Does one person own too much? | rules of the exchange
::

The money for the order is **held** at once:

::stack Anna has 1,000
cols: What she does | Free | Held | Answer
{plain} Before | 1,000 | 0 |
{good} Order for 600 | 400 | 600 | ok
{hot} Another order for 600 | 400 | 600 | not enough money
{plain} Takes the first one back | 1,000 | 0 | free again
::

Without this step she could spend the same money ten times in one millisecond.

## 6. After a crash

The book lies only in memory. If the machine dies, it is gone. Still nothing may be lost. The answer: **before** the engine works on an order, the order is written into a [log](event-sourcing.html), in the order of the numbers.

::cells A photo from time to time, then play the rest again
row Log: photo 1000:ok, 1001, 1002, 1003, 1004, 1005:new
brace 1-4: play again
ptr 5: go on here
note: The same orders in the same sequence always give exactly the same book
::

This works only if the program never uses the clock or a random number in between. It must always do the same with the same input.

Playing again takes seconds, which is too long at 10 in the morning. So a **second machine** reads the same log all the time and builds the same book. It only keeps quiet. If the first one dies, the second one starts to speak.

::flow The second one knows everything and says nothing
Numbered orders:q@0,0 | Engine:hl@1,0 | Trades:ok@2,0
Twin engine:s@1,1
Numbered orders > Engine
Numbered orders > Twin engine: the same
Engine > Trades
Twin engine ~> Trades: only after a crash
::

## 7. Telling everybody

60,000 news per second for 20,000 listeners: that cannot be sent one by one. And it would not be fair either: the last one in the line would hear it later.

::stack Three kinds of listeners
cols: Who | How | How fast
{good} Computers in the same building | **multicast**: sent once, the network hands it to all | microseconds
{plain} Banks in other cities | over a queue to servers near them | some ms
{plain} People with an app | open lines, ten times a second is enough | 100 ms
::

With multicast (over [UDP](udp.html)) a message can get lost. But each one has a number, so a listener notices the gap and asks for the missing one.

## 8. The emergency brake

In 2012 a mistake in one company's program cost it 440 million dollars in 45 minutes. So the exchange stops by itself when prices fall too fast. In the USA the rules for the whole market are:

::plot One very bad day: how much the market has lost
x: hours since the opening
y: loss in percent
xt: 0, 1, 2, 3, 4
yt: 0, 7, 13, 20
line [hot]: 0 0, 0.8 2, 1.4 7, 1.7 7, 2.3 13, 2.6 13, 3.4 20
mark 1.4 7 al: 7%: 15 minutes pause
mark 2.3 13 al: 13%: another 15 minutes
mark 3.4 20 l: 20%: closed for today
::

The pause gives people time to think, and to find out if a program has gone mad.

## The whole picture

::flow The middle line is the fast one, everything else may take its time
Trader:c@0,0 | Door:lb@1,0 | Checks:s@2,0 | Money and shares:db@3,0
Numbers:hl@1,1 | Engine:hl@2,1 | Trades:q@3,1
Log:db@1,2 | Twin engine:s@2,2 | Trade store:db@3,2
Listeners:c@0,3 | News servers:s@2,3
Trader > Door
Door > Checks
Checks <> Money and shares
Checks > Numbers
Numbers > Engine
Numbers > Log
Log > Twin engine
Engine > Trades
Trades > Trade store
Trades ~> News servers
News servers > Listeners
::

The engine never waits for a database. It puts each trade into a queue, and others write it down. Money and shares really change hands one working day later.

## When something fails

| What happens? | What do we do? |
| The engine dies | The twin goes on, at the next number |
| The giver of numbers dies | Its copy got every number too, before it was used |
| The trade store is slow | Trades wait in the queue, trading goes on |
| A listener missed news | It sees a gap in the numbers and asks again |
| Something is wrong and nobody knows what | Stop trading for this share. Better a pause than wrong trades |

## The official words
| They say | It means |
| **Bid, ask, spread** | The best buyer, the best seller, and the gap between them |
| **Circuit breaker** | Trading stops when prices fall too fast |

!! The matching engine is one thread per symbol, with the order book in memory: sorted prices, and a first-in-first-out queue at each price.
!! A sequencer gives every order one number. The engine is deterministic, so replaying the numbered log after a snapshot rebuilds exactly the same book.
!! Only the matching path must be fast. Storing trades, updating accounts and sending market data happen behind a queue.

?? The cheapest sellers are 200 at 10.10 and 150 at 10.20. What does somebody pay who buys 250 at any price?
200 at 10.10 and 50 at 10.20, together 2,530, so 10.12 on average.

?? Why does only one thread work on an order book?
All orders want the same best price. Several threads would only wait for each other. One thread needs no lock, and the order is always clear.

?? The engine crashes. How does the book come back?
Load the last photo and play the numbered orders after it again. Or let the twin go on, which did the same work all the time.

?? Why must the engine never look at the clock or use random numbers?
Then the same orders always give the same result. Otherwise the second run could end differently.

?? How do 20,000 listeners get the same news at the same time?
In the building with multicast: sent once, and the network delivers it to everybody.
