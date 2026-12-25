title: Design a food delivery service like DoorDash
sum: Three people have to meet at the right minute: the guest, the kitchen and the courier. How an order moves from step to step, when to call the courier, and why "33 minutes" is a sum.
words: design food delivery doordash uber eats swiggy zomato order state machine courier assignment dispatch matching eta batching surge pricing restaurant live tracking
---
Anna is hungry and orders two pizzas. A restaurant has to say yes and cook. Somebody has to pick the pizzas up and bring them, while they are still hot. Three people who do not know each other must meet at the right minute.

> ex: Cooking for friends|The pasta needs 10 minutes, the sauce 25. If you start both at once, the pasta is cold when the sauce is ready. A good cook starts the pasta 15 minutes **later**. Sending a courier works in the same way.

Finding drivers nearby and following them on a map is explained in [Design Uber](design-uber.html). Here we look at what is new: the kitchen in the middle.

## What should it do?

::stack Three apps, one order
cols: Who | What they do | What matters
{plain} Guest | finds food, orders, pays, watches the way | search in under 200 ms, honest times
{plain} Restaurant | says yes or no, cooks, reports "ready" | no order gets lost
{plain} Courier | gets a job, picks up, brings it | short ways, fair share of jobs
{hot} Money | exactly the right amount, exactly once | only for food that arrives
::

We leave out orders for tomorrow, and several restaurants in one order.

## Rough numbers

::steps Orders are few, positions are many
Orders | 8 million per day | 500 per second at 7:30 pm
Searches | 8 looks for each order | 4,000 per second at the peak
Couriers | 300,000 online, one position every 5 seconds | 60,000 per second
Orders on disk | 8 million × 2 KB | 16 GB per day
::

::plot Everybody is hungry at the same time
x: hour of the day
y: orders per second
xt: 0, 6, 12, 18, 24
yt: 0, 250, 500
line orders: 0 8, 3 2, 6 3, 9 15, 11 60, 12.5 330, 14 90, 16 45, 18 160, 19.5 500, 21 160, 24 15
mark 12.5 330 al: lunch
mark 19.5 500 l: dinner
::

Five times more than the average, twice a day, always at the same hour. So we add servers **before** noon and before 6 pm, not when it is already burning ([scaling](scaling.html)).

## Which restaurants can Anna choose from?

Not simply "within 4 km". A river or a motorway can make 1 km very long. So every restaurant has its own **delivery area**, drawn as a shape.

::map Anna can order at Pizza Roma, Ben cannot
size: 100, 56
px: 560
shape [ok]: 14 12, 48 6, 58 20, 54 46, 26 50, 10 34 | 
path [dim]: 66 0, 62 18, 68 36, 62 56
text 71 10 l: river
dot 34 28 [hot] b: Pizza Roma
dot 48 18 [ok] a: Anna
dot 78 32 [dim] r: Ben
::

A [search index](elasticsearch.html) answers: which shapes contain Anna's address, which of them have pizza, and which are open now? The menu itself changes rarely, so it comes from a [cache](caching.html). Only two things must be fresh: "open right now?" and "sold out".

> tip: Neighbours share the answer|Two people in the same street get the same list. So we cut the city into squares and keep the answer for "this square, pizza" for a few minutes.

## Placing the order

::seq From the button to the kitchen
Anna | Order service | Bank | Restaurant
0>1: 2 pizzas, my number is K7
1: works out the price itself
1>2: reserve 24
2+>1: reserved, not taken yet
1: saves the order as "placed"
1>3: new order, please answer within 3 minutes
3+>1: yes, 20 minutes
1+>0: accepted, about 7:33 pm
::

Four small rules hide in this picture:

- **Never trust the price from the phone.** The server adds it up from its own menu.
- The money is only **reserved**. It is taken when the food has arrived ([payment](design-payment.html)).
- `K7` is made by the phone. If Anna presses twice, the second order with K7 is recognised and ignored ([idempotency](idempotency.html)).
- Restaurants forget to look at the tablet. So it rings again after a minute, and after 3 minutes without an answer the order is cancelled and Anna is told.

### An order moves only along these arrows

::flow The life of an order
placed:c@0,0 | accepted:w@1,0 | ready:w@2,0
refused:bad@0,1 | delivered:ok@1,1 | on the way:w@2,1
placed > accepted: yes
accepted > ready: cooked
ready > on the way: picked up
on the way > delivered: at the door
placed => refused: no
::

This is a **state machine**. The service refuses everything that is not an arrow: "delivered" straight after "placed" is impossible, even if some app has a bug. And for each arrow it is clear who may press the button: only the restaurant can say "ready", only the courier "picked up".

::tables What is stored
[orders] id, guest, restaurant, courier, state
K7, 12, 40, 9, on the way
[items] order, dish, count, price
K7, Margherita, 2, 11.00
[events] order, what, at
K7, placed, 19:00
K7, accepted, 19:01
K7, picked up, 19:20
::

The price is **copied** into `items`. If the restaurant changes its prices tomorrow, old bills must stay as they were.

## When do we call the courier?

If we call a courier at once, they stand in the restaurant and wait. If we call too late, the food gets cold.

::lanes The kitchen needs 20 minutes, the way to the restaurant 8
x: 0 min, 10 min, 20 min, 30 min
lane Kitchen :: 0-2 cooks:warm
lane Called at once :: 0-0.8 way:cool; 0.8-2 waits 12 min:hot; 2-3 rides:ok
lane Called later :: 1.2-2 way:cool; 2-3 rides:ok
::

So we work backwards: ready at minute 20, way 8 minutes, call at minute 12. For that we must know how long this kitchen really needs. We learn it from its last orders: "Pizza Roma, Friday evening, 5 orders waiting: 20 minutes."

## Which courier?

The nearest one? Not always.

::stack Points instead of metres
cols: Courier | Real way to the restaurant | Has waited | Points
{good} Cara | 1.9 km, already riding there: 4 min | 6 min | 88
{plain} Eve | 1.5 km: 6 min | 1 min | 76
{plain} Dev | 0.9 km, but across the river: 9 min | 14 min | 71
::

Time counts, not distance. Waiting time counts too, otherwise some couriers get all jobs and others none.

::seq The offer
Dispatcher | Cara | Eve
0>1: pizza, 3 km, 6.50. You have 30 seconds.
wait 0: no answer
0x>1: too late, the offer is gone
0>2: pizza, 3 km, 6.50. You have 30 seconds.
2+>0: I take it
0: writes "courier 9" into the order, only if it is still empty
::

"Only if it is still empty" protects us when Cara's yes arrives late, in the same moment as Eve's ([Two people, one seat](double-booking.html)).

### Look at several orders together

In a big city many orders come within seconds. Giving each one the nearest courier can be a bad deal for all.

::stack Two orders, two couriers: minutes to the restaurant
cols: | Order 1 | Order 2
{plain} Cara | 3 min | 4 min
{plain} Dev | 4 min | 11 min
{hot} One after the other | Cara, 3 min | Dev, 11 min. Together 14
{good} Both at once | Dev, 4 min | Cara, 4 min. Together 8
::

So the dispatcher collects orders for about 20 seconds and then finds the best pairs for all of them together.

### One courier, two bags

::map One ride instead of two
size: 100, 46
px: 560
path [good]: 14 26, 44 26, 56 14, 82 14
path [dim]: 14 26, 14 38, 82 38, 82 14
dot 14 26 [hot] a: Pizza Roma
dot 56 14 [ok] a: Anna
dot 82 14 [ok] r: Ben
text 48 42 c: the extra ride we save
::

Allowed only if nobody suffers: both homes lie on one way, at most 2 or 3 bags, and nobody waits more than 10 minutes longer.

## "In about 33 minutes"

::steps The time is a sum
Kitchen | normally 14 minutes, today 5 orders are waiting | 20 min
Way to the restaurant | happens while the kitchen is cooking | 0 extra
Ride | 3 km in the evening traffic ([maps](design-google-maps.html)) | 10 min
Door | parking, stairs, bell | 3 min
::

The number is worked out again after every step, and also when the courier stands still. But Anna only sees a new number if it changes by more than 2 or 3 minutes. A jumping clock makes people nervous.

> tip: Better a little too late|If you promise 30 and need 33, Anna is annoyed. If you promise 36 and need 33, she is happy. So the promise contains a small reserve.

## Watching the courier

::flow A position reaches Anna's phone
Courier's phone:c@0,0 | Position service:s@1,0 | Redis:cache@2,0
Anna's phone:c@0,1 | Live line:s@1,1 | Kafka:q@2,1
Courier's phone > Position service: every 5 s
Position service > Redis: where now?
Position service > Kafka
Kafka > Live line
Live line > Anna's phone: WebSocket
::

Only positions of couriers who are **on the way** to somebody are sent on. Between two positions the app moves the little picture smoothly, so it does not jump. More: [following moving things](tracking-locations.html).

## When there are too few couriers

Rain on a Friday evening: many orders, few couriers. Then the delivery fee goes up in this part of the city.

::plot The fee follows the shortage
x: orders waiting for each free courier
y: the fee is multiplied by
xt: 0, 2, 4, 6, 8
yt: 1, 1.5, 2
line fee: 0 1, 2 1, 6 2, 8 2
mark 2 1 b: enough couriers
mark 6 2 al: never more than double
::

It works on both sides: some people order later, and more couriers go online. And Anna sees the fee **before** she orders. It is frozen in her order.

## The whole picture

::flow Every step is an event that others listen to
Guest:c@0,0 | Gateway:lb@1,0 | Food search:s@2,0 | Search index:db@3,0
Restaurant:c@0,1 | Order service:hl@1,1 | PostgreSQL:db@2,1
Courier:c@0,2 | Kafka:q@1,2 | Dispatcher:s@2,2 | Positions:cache@3,2
Messages:s@1,3 | Time service:s@2,3
Guest > Gateway
Gateway > Food search
Food search > Search index
Gateway > Order service
Restaurant <> Order service
Order service > PostgreSQL
Order service > Kafka
Kafka > Dispatcher
Dispatcher > Positions
Kafka > Messages
Courier <> Kafka
Time service > Dispatcher
::

## When something fails

| What happens? | What do we do? |
| The restaurant's tablet is offline | Ring by telephone, then cancel and give the money free |
| No courier takes the order | Make the circle larger, raise the pay, tell Anna honestly that it takes longer |
| The courier's bicycle breaks | Set the order back to "ready" and offer it again, first in the queue |
| The map service is down | Use average times between the squares of the city |
| Far too many orders | Close the farthest restaurants first, and make the promised times longer |

## The official words
| They say | It means |
| **Dispatch (assignment)** | Which rider gets which order |
| **Batching** | One rider takes two orders on one way |
| **ETA** | When it will arrive |
| **Surge pricing** | Dearer when too few riders are there |
| **Geospatial index** | Which riders are near |

!! The order is a state machine: every step is an allowed arrow, saved in the database, and sent out as an event that the dispatcher and the messages listen to.
!! I do not take the nearest courier. I give points for real travel time, waiting time and direction, and in big cities I match many orders at once.
!! The courier is called later than the kitchen starts, so that both are ready at the same minute.

?? Why is the money only reserved at first?
The restaurant may refuse, or the food may never arrive. It is taken only after the delivery.
?? The kitchen needs 20 minutes and the courier 8 to get there. When do we call?
At minute 12. Then both are ready at minute 20.
?? Why is the price of a dish copied into the order?
Menus change. An old bill must always show what was really paid.
?? Why can "nearest courier first" be bad?
Distance is not time, and one good choice now can force a very bad one for the next order.
?? What does a state machine protect us from?
From impossible steps, such as "delivered" before "picked up", even if an app has a bug.
