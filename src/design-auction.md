title: Design an online auction
sum: An old radio, two people bidding at the same moment, and a clock that runs out. How each thing gets its own line, how the computer bids for you, and how an auction ends exactly once.
words: design online auction system ebay bid proxy bidding maximum increment sniping soft close extension reserve price concurrency partition websocket pubsub scheduler sorted set exactly once
---
An auction looks harmless: the highest bid wins. But the price changes while you look at it, many people press at the same moment, and at the end there must be **one** winner, not two and not none.

> ex: The auction hall|100 people raise their hands. There is one person with a hammer who hears one hand after the other: "110, 120 ... once, twice, sold." Nobody asks how two bids at the same moment are handled, because one single person puts them in order. We do the same: **one hammer for each thing**.

## What should it do?

::stack Agree on this first
cols: What people can do | How well
{plain} Offer a thing | Start price, end, perhaps a secret lowest price
{plain} Bid | Answer in 100 ms, the order of bids is fair
{plain} Let the computer bid up to a maximum | Nobody else sees the maximum
{plain} Watch | A new price is on all screens after a second
{hot} End | On time, with exactly one winner
::

Paying and sending the thing is done by other services.

## Rough numbers

::steps Quiet on average, wild in the last minute
Open auctions | 2 million |
Bids | 30 million per day | 350 per second
One famous thing | in its last minute | 3,000 per second
People who watch | 20 for each auction | 40 million open lines
Storage | 30 million × 200 bytes | 6 GB per day
::

350 bids per second is easy. The difficulty is that 3,000 of them can go to **the same row**.

## 1. A bid

A bid counts if the auction is still open and the bid is high enough. The smallest step grows with the price, otherwise a car would go up cent by cent:

::stack The smallest step
cols: Price now | Next bid at least
{plain} up to 50 | 1 more
{plain} up to 200 | 5 more
{plain} up to 1,000 | 10 more
{plain} above | 25 more
::

### Two bids at the same moment

The price is 100. Anna and Ben both press "110". If two servers read "100" at the same time, both say "you are in front". That must never happen. There are three ways out:

::stack Three ways to put bids in order
cols: Way | How | Good for
{plain} Change only if it still fits | the database changes the row only if the price is still lower | normal auctions
{plain} Lock the row | one after the other, all others wait | few, expensive things
{good} One line for each auction | all bids for one thing go to the same worker | large systems
::

The first way is one single step in the database:

```sql
UPDATE auction
SET    price = 110, leader = 'Anna'
WHERE  id = 77 AND state = 'open'
AND    ends_at > now() AND price + 5 <= 110;
```

One row changed: Anna is in front. No row changed: somebody was quicker.

The third way is our hammer. The number of the auction decides which line a bid joins:

::flow Different things at the same time, one thing one after the other
Bids:c@0,1 | Door:lb@1,1
Line 1:q@2,0 | Line 2:q@2,1 | Line 3:q@2,2
Worker 1:s@3,0 | Worker 2:s@3,1 | Worker 3:s@3,2
Bids > Door
Door > Line 1
Door > Line 2: auction 77
Door > Line 3
Line 1 > Worker 1
Line 2 > Worker 2
Line 3 > Worker 3
::

A worker takes one bid, checks it, writes it, takes the next one. There is no lock and no race, and who came first is served first. In [Kafka](kafka.html) such a line is called a partition.

## 2. The computer bids for you

Nobody wants to sit in front of the screen for a week. So you say: "I pay up to 100, but take as little as possible." The maximum stays **secret**.

::stack An old radio, start price 20, step 5
cols: What happens | Highest maximum | Second highest | Price shown | In front
{plain} Anna: up to 100 | 100 | none | 20 | Anna
{plain} Ben bids 30 | 100 | 30 | 35 | Anna
{plain} Ben again: up to 60 | 100 | 60 | 65 | Anna
{good} Cara: up to 120 | 120 | 100 | 105 | Cara
::

The rule behind it is short: **the price is the second highest maximum plus one step**, but never more than the highest maximum.

::bars Cara pays 105, although she would pay 120
Cara's maximum | 120 | 120 | good
Price | 105 | 105 | warm
Anna's maximum | 100 | 100
Ben's maximum | 60 | 60
::

```python
STEP = 5

def bid(a, who, top):                 # top: the secret maximum
    if who == a["leader"]:            # the leader only raises the own maximum
        a["max"] = max(a["max"], top)
    elif a["leader"] is None and top >= a["price"]:
        a.update(leader=who, max=top) # first bid: the start price stays
    elif top < a["price"] + STEP:
        return "too low"
    elif top > a["max"]:
        a.update(price=min(a["max"] + STEP, top), leader=who, max=top)
    else:                             # same maximum: the earlier one stays
        a["price"] = min(top + STEP, a["max"])
    return f'{a["leader"]} leads with {a["price"]}'

radio = {"price": 20, "leader": None, "max": 0}
print(bid(radio, "Anna", 100))   # Anna leads with 20
print(bid(radio, "Ben", 30))     # Anna leads with 35
print(bid(radio, "Ben", 60))     # Anna leads with 65
print(bid(radio, "Cara", 120))   # Cara leads with 105
```

If two people have the same maximum, the earlier one is in front.

## 3. The bid in the last second

At 14:59:58 somebody bids 5 more. Two seconds later it is over, and nobody could answer. This is called **sniping**. It is no fun, and the seller gets less.

The cure: a bid in the last 5 minutes moves the end by 5 minutes.

::lanes Everybody gets time to answer
x: 14:50, 14:55, 15:00, 15:05, 15:10
lane Planned :: 0-2 open:ok
lane First late bid :: 2-3 5 more:warm
lane Second late bid :: 3-4 5 more:warm
mark 1.8: bid at 14:59
mark 2.6: bid at 15:03
::

We allow this 12 times at most, so one hour. And both times are shown: the planned end and the new one.

## 4. The end

### Two million alarm clocks

Asking the database every second "which ones are over?" would read millions of rows. Better: a list in [Redis](redis.html) that is always sorted by the end time. Only the front is looked at:

::cells It is 15:00:01, so the first two are due
row Ends at: 14:59:58:hot, 15:00:00:hot, 15:00:03, 15:05:00, 15:07:30
row Auction: 812:hot, 77:hot, 90, 5, 341
note: If an end moves, only its number in the list changes
::

### Closed exactly once

Two workers may see the same alarm. And a bid may arrive in the same moment. Both problems disappear with one trick: **"close" is put into the same line as the bids.**

::cells The line of auction 77
row Message: bid 105:ok, bid 110:ok, close:hot, bid 115:dim, close:dim
row Answer: in front, in front, sold, too late, already closed
::

What stands before "close" counts. What comes after it is too late. A second "close" finds the state "sold" and does nothing.

> tip: Whose clock counts?|The clock at our door, not the one on the phone. Each bid gets its time stamp when it arrives.

### Sold or not?

::flow The life of an auction
Open:s@0,0 | Closed:p@1,0 | Sold:ok@2,0 | Paid:ok@3,0
Not sold:x@1,1 | Second chance:w@2,1
Open > Closed: end
Closed +> Sold: lowest price reached
Closed => Not sold: too low, or no bid
Sold > Paid
Sold ~> Second chance: not paid after 3 days
::

The seller may have set a **secret lowest price**. If the last bid is under it, the radio is not sold. If the winner does not pay, the second highest bidder gets the offer.

## 5. Everybody sees the new price

The people who watch auction 77 hang on many different servers with open lines ([WebSockets](websockets.html)). Each auction is a channel, and a server listens only to channels that somebody on it is watching:

::flow Only servers with viewers of 77 hear about it
Worker:s@0,1 | Channel 77:q@1,1
Server A:s@2,0 | Server B:s@2,1 | Server C:x@2,2
Anna and 40 others:c@3,0 | Ben and 12 others:c@3,1
Worker > Channel 77: price 110
Channel 77 > Server A
Channel 77 > Server B
Server A > Anna and 40 others
Server B > Ben and 12 others
::

If 100,000 people watch a famous guitar and 100 bids come in each second, not every bid is sent. We collect for half a second and send only the last price:

::bars Messages per second for one famous guitar
Every bid to everybody | 10 million | 10000000 | hot
Twice a second | 200,000 | 200000 | good
::

A phone that lost its line asks for the full state when it comes back, and does not try to find out what it missed.

In search results the price may be some seconds old. It comes from a [cache](caching.html). Only the auction page itself is live.

## 6. People who cheat

::stack Three tricks
cols: Trick | What helps
{plain} The seller bids on the own radio to push the price | same address, card or phone; accounts that bid only at this seller
{plain} A program sends 1,000 bids | one bid in 3 seconds per person
{plain} Bid high to scare others, then take it back | bids cannot be taken back, or only with a good reason
::

Every bid is kept for ever and never changed. If there is a quarrel, the list shows who bid what, and when.

## The whole picture

::flow Above the clock, in the middle the bids, below the viewers
End times:cache@1,0 | Clock service:s@2,0
Bidder:c@0,1 | Door:lb@1,1 | Bid lines:q@2,1 | Bid worker:hl@3,1
Viewers:c@0,2 | Line servers:s@1,2 | Channels:q@2,2 | Bids and prices:db@3,2
Clock service <> End times
Clock service > Bid lines: "close"
Bidder > Door
Door > Bid lines
Bid lines > Bid worker
Bid worker > Bids and prices
Bid worker > Channels
Channels > Line servers
Line servers > Viewers
::

## When something fails

| What happens? | What do we do? |
| A worker dies | Another one takes over its lines and reads price and leader from the database |
| A bid is processed twice | Each bid has its own number. The second time it is ignored |
| The clock service is late | No harm: a bid after the end time is refused in any case |
| The sorted list in Redis is lost | Build it again from the open auctions in the database |
| A line server dies | The phones connect to another one and fetch the state |
| We ourselves are down at 15:00 | Move the end of all these auctions. It must not be the bidders' loss |

## The official words
| They say | It means |
| **Optimistic concurrency** | Save the bid only if the highest one is still the same |
| **Bid increment, reserve price** | The smallest step up, and the secret lowest price |
| **Soft close (anti sniping)** | A bid in the last seconds gives everybody more time |
| **Pub/sub** | All who watch hear the new price |
| **Strong consistency** | There is only one highest bid |
| **Delayed job (scheduler)** | Ends the auction at the right second |

!! All bids for one auction go through one partition and one worker, so there are no races and first come is first served.
!! With proxy bidding the price is the second highest maximum plus one step, and the maximum is never shown.
!! Closing is a message in the same queue as the bids, and it only works from the state "open", so an auction ends exactly once.

?? Anna and Ben both bid 110 at the same moment. Who wins, and why?
The one whose bid is first in the line of this auction. One worker handles one bid after the other, so the second one finds the price at 110 already and is refused.

?? Anna's maximum is 100, Ben's is 60, the step is 5. What is the price?
65: the second highest maximum plus one step. Anna is in front.

?? What helps against bids in the last second?
The end moves by 5 minutes if a bid comes in the last 5 minutes. So everybody can answer.

?? How do we find the auctions that end now, without reading all of them?
A list sorted by end time. We only look at its front.

?? Why is "close" put into the same line as the bids?
Then the order is clear: bids before it count, bids after it are too late. A second "close" changes nothing.
