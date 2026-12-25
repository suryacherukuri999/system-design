title: Design a ticket shop (and any flash sale)
sum: 50,000 people want the same 500 seats at 10 o'clock. How no seat is ever sold twice, and how the site survives the rush.
words: design ticketmaster bookmyshow movie booking flash sale double booking reservation hold seat lock optimistic pessimistic waiting room queue inventory airbnb hotel booking
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} See films, shows, free seats | Quick, and may be a few seconds old
{plain} Choose seats, 10 minutes time to pay | **Never** the same seat twice
{plain} Pay, get a ticket | Survives a rush of 50,000 people for one show
::

Looking and buying are two different worlds: looking must be **quick**, buying must be **right**.

## The mistake that must not happen
::seq Two people, one seat
Anna | Shop | Ben
0>1: is seat A5 free?
1>0: yes
2>1: is seat A5 free?
1>2: yes
0>1: buy A5
1+>0: sold to you
2=>1: buy A5
1=>2: sold to you too!
::

Between "is it free?" and "buy" somebody else was quicker. The cure: ask and take in **one** step.

::tables The seats of one show
[seats] show, seat, state, by, until
7, A4, sold, Cara, -
7, A5, free, -, - !ok
7, A6, held, Ben, 10:12 !warm
::

::note One step that cannot go wrong
UPDATE seats SET state='held', by=1, until='10:15' || take it
WHERE show=7 AND seat='A5' || this seat
AND (state='free' OR (state='held' AND until < now())) || only if it is free, or somebody's time is over
::

The database answers "1 row changed" (it is yours) or "0 rows changed" (somebody was quicker). It does the two questions one after the other, so both can never win. More about it: [isolation](isolation.html).

If Anna wants **two** seats side by side: both in one [transaction](transactions.html). Both or none.

## Holding a seat for 10 minutes
Paying takes time. During that time nobody else may take the seat. But if Anna closes the page, it must become free again.

::flow The life of a seat
free:ok@0,0 | held:cache@1,0 | sold:hl@2,0
free > held: chosen
held > sold: paid
held ~> free: 10 minutes over
::

::seq A whole purchase
Anna | Shop | Database | Payment
0>1: seat A5
1>2: UPDATE ... if free
2+>1: 1 row: held until 10:15
1>0: you have 10 minutes
0>1: pay
1>3: 12 dollars, key order-77
3+>1: paid
1>2: held by Anna, now sold
1+>0: your ticket
::

### And if the payment comes one second too late?
At 10:15:01 the seat was given to Ben, at 10:15:02 Anna's payment arrives. The last UPDATE asks again: "still held by Anna?" 0 rows. So Anna gets her **money back**. That is why the payment company first only reserves the money, and we take it at the very end ([payments](design-payment.html)).

Nobody has to clean up the old holds: the condition `state='held' AND until < now()` already treats them as free.

## Lock in the database or in Redis?
::stack Two places for the hold
cols: | In the database | In Redis with an end
{plain} Exact? | Yes, always | Nearly always. If Redis loses its memory, holds are gone
{plain} Speed | Thousands per second | 100,000 per second
{good} Take it for | Cinemas, hotels, most shops | The very large rush, and the database still checks at the end
::

The last word always belongs to the database: the seat may exist only once there (`UNIQUE (show, seat)`).

## The picture of the seats
Thousands look at the same plan at once. It comes from a [cache](caching.html) that is a few seconds old. A seat may look free and be taken already. Then the click says "sorry, just gone". That is fine: the plan is only a hint, the UPDATE is the truth.

## 10 o'clock: the rush
50,000 people sit there and press "reload" about once per second:

::plot One famous concert
x: time
y: requests per second
xt: 0=9:50, 10=10:00, 20=10:10, 30=10:20
yt: 0, 10000, 20000, 30000, 40000, 50000
line come to the site [hot]: 0 500, 9 3000, 10 50000, 13 38000, 18 26000, 25 17000, 30 12000
line get in [good]: 0 500, 9 500, 30 500
::

If all 50,000 go to the database, nobody gets anything. So there is a **waiting room** in front:

::flow Only as many as the shop can serve
50,000 people:c@0,0 | Waiting room (CDN + Redis):hl@1,0 | Shop:s@2,0 | Database:db@3,0
50,000 people > Waiting room (CDN + Redis)
Waiting room (CDN + Redis) > Shop: 500 per s
Shop > Database
::

::steps How the waiting room works
You come | You get a number: 18,204 | the page is static, from the CDN
You wait | "18,000 people before you" | asks every 10 seconds
Your turn | You get a pass, valid for 10 minutes | signed token
In the shop | Without a pass nobody gets in
Sold out | Tell everybody in the queue at once
::

- It is fair, and the shop only sees as much as it can do well.
- Limits against robots: a few tickets per person, [rate limits](rate-limiting.html), a check at the door.

### 10,000 equal things instead of numbered seats
A flash sale: 10,000 telephones, all the same. Then it is one number that goes down:

::note Count down, but never below zero
UPDATE stock SET left = left - 1 || take one
WHERE item = 9 AND left > 0 || only if there is one
::

All want to change the **same row**, one after the other: about 1,000 per second. If that is not enough: count in Redis (`DECR`, 100,000 per second), and put the winners into a [queue](queues.html). Or cut the stock into 10 heaps of 1,000.

## When something fails
| What happens? | What do we do? |
| Anna presses "pay" twice | The same key, so only one payment |
| The shop dies after paying, before "sold" | The payment company sends its message again (webhook), then we finish |
| The payment company is down | The hold ends by itself after 10 minutes |
| Cache is old | Harmless, the UPDATE decides |

The same design works for hotels (a room per **night** is the "seat"), flights, doctor's appointments and Airbnb.

## The official words
| They say | It means |
| **Double booking** | Two people get the same seat |
| **Reservation with a TTL** | Kept for ten minutes, then free again |
| **Pessimistic, optimistic locking** | Lock first, or check at the end |
| **Virtual waiting room** | A queue in front of the shop |
| **Idempotent payment** | A second click does not pay twice |
| **Read heavy** | Very many look, few buy |

!! Ask and take in one step: UPDATE ... WHERE it is still free. 0 rows changed means somebody was quicker.
!! A held seat has an end. So nobody has to clean up, and closed pages do no harm.
!! For the rush I put a waiting room in front, so the database sees only as many people as it can serve.

?? How do you prevent selling a seat twice?
One conditional UPDATE in the database, and a unique rule on show and seat.
?? What happens when Anna closes the page after choosing a seat?
The hold ends after 10 minutes, and the next UPDATE may take the seat.
?? May the seat plan be a few seconds old?
Yes. It is only a hint. The truth is checked when somebody presses.
?? 50,000 people come at the same second. What do you do?
A waiting room on the CDN lets in only as many per second as the shop can serve.
?? The money arrives after the hold has ended. And now?
The last check fails, so the payment is cancelled or given back.
