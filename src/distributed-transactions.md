title: One order, three databases: all or nothing across services
sum: Two-phase commit, sagas and the outbox. What each does when something breaks in the middle, drawn step by step.
words: distributed transaction two phase commit 2pc saga orchestration choreography compensation outbox inbox tcc try confirm cancel eventual consistency idempotent coordinator xa state machine
---
In one database a [transaction](transactions.html) protects you: all or nothing. But now the order, the payment and the stock live in **three** services with three databases. There is no common COMMIT.

::seq The money is gone, but there is no lamp
Shop | Orders | Payments | Stock
0>1: order 7, new
1+>0: saved
0>2: charge 30 dollars
2+>0: charged
0>3: take 1 lamp
3=>0: sold out
---! Anna has paid for nothing
::

## Why is it so hard?
### A message never gives full certainty
::seq The story of the two generals
General on the left | General on the right
0>1: we attack at 9
1: got it. But does the other one know that?
1>0: yes, 9 o'clock
0: got the yes. But does the other one know that?
0>1: I have your yes
1: and now? This never ends
::

Two armies win only if both attack at the same time. Each messenger can be caught on the way. However many letters they send, the one who sent the **last** letter never knows whether it arrived. So no recipe can make two machines **certain** over a line that loses messages. All the ways below only decide **what to do** when an answer is missing: ask again, wait, or take it back.

### All of them must be there
Each service works 99.9% of the time. That sounds good, but the chances multiply:

::bars Hours per year in which nothing goes, because one of them is missing
1 service needed | 9 hours | 9 | good
3 services needed | 26 hours | 26
10 services needed | 87 hours | 87 | hot
::

### Not everybody can take part
| Can say "I promise" and wait | Cannot |
| PostgreSQL, MySQL, Oracle (standard: XA) | Payment companies, email services |
| Some old message systems | Kafka, SQS, most document stores |

So in a normal web shop the exact way is often not even possible.

## Way 1: two-phase commit (2PC)
A **coordinator** asks everybody first: "Could you?" Only if **all** say yes, it says: "Do it."

::seq Phase 1: can you? Phase 2: do it
Coordinator | Payments | Stock
0>1: can you charge 30?
1: lock the money
1>0: yes
0>2: can you give 1 lamp?
2: lock the lamp
2>0: yes
0+: all said yes: write down "commit"
0+>1: do it
0+>2: do it
::

If one says no, or does not answer, the coordinator tells all others to forget it. It is exactly right, but look at this:

::seq The weak point: the coordinator dies in the middle
Coordinator | Payments | Stock
0>1: can you charge 30?
1>0: yes
0>2: can you give 1 lamp?
2>0: yes
0!: crash
1!: may I or not? The money stays locked
2!: may I or not? The lamp stays locked
::

All details, with every kind of crash: [Two-phase commit](two-phase-commit.html).

After "yes" nobody may decide alone. All wait until the coordinator comes back. So 2PC is slow (two trips for each step), and one dead part blocks everybody. It is used **inside** databases with several shards, hardly ever between services.

### The big databases do it better
Spanner and CockroachDB also use 2PC between their shards. But there the coordinator and every shard is a **group** of machines that agree ([how](consensus.html)). If one dies, another one knows the decision. So nobody waits for a dead one.

## Way 2: the saga
Do the steps one after another. Each one is a normal small transaction and counts at once. If a later step fails, **take the earlier ones back** with opposite steps.

> ex: Booking a holiday|You book the flight, then the hotel. No car is free. So you cancel the hotel and cancel the flight. Nothing was locked in the meantime, you just cleaned up afterwards.

::flow Forwards, and back again when something fails
Order created:s@0,0 | Lamp reserved:s@1,0 | Card charged:bad@2,0
Order cancelled:x@0,1 | Lamp put back:x@1,1
Order created > Lamp reserved
Lamp reserved > Card charged
Card charged => Lamp put back: card refused
Lamp put back => Order cancelled
::

The opposite steps are called **compensation**. They are not a real "undo":

| Step | Opposite step | What stays |
| Charge the card | Give the money back | Two lines on Anna's bank statement |
| Send an email | Send a second one: "Sorry" | Both emails |
| Take from the stock | Put it back | Somebody may have seen "sold out" |

So put the step that **cannot** be taken back (sending the parcel) at the very end.

### Who leads the saga?
::flow Orchestration: one conductor tells everybody what to do
Order saga:hl@1,0
Stock:s@0,1 | Payments:s@1,1 | Delivery:s@2,1
Order saga > Stock: 1. reserve
Order saga > Payments: 2. charge
Order saga > Delivery: 3. send
::

::flow Choreography: everybody listens to the one before
Orders:s@0,0 | Stock:s@1,0 | Payments:s@2,0
Delivery:s@2,1
Orders > Stock: "order created"
Stock > Payments: "lamp reserved"
Payments > Delivery: "paid"
::

::stack Conductor or dance?
cols: | Conductor (orchestration) | Dance (choreography)
{plain} Where is the plan? | In one place, easy to read | Spread over all services
{plain} New step | Change the conductor | Another service listens
{plain} Danger | The conductor knows too much | Nobody sees the whole picture
{good} Good for | Important flows with many steps: orders, payments | Two or three simple steps
::

The conductor writes down after each step where it is. After a crash it reads that and goes on. Tools for this: Temporal, AWS Step Functions.

Everything about it, with four bad days: [Saga](saga.html).

## Reserve first, then confirm
With money, seats and stock there is a smoother way: do not take, only **reserve**. (In books: TCC, try, confirm, cancel.)

::seq Reserve, then confirm
Shop | Payments | Stock
0>1: reserve 30 dollars
1>0: reserved until 18:30
0>2: reserve 1 lamp
2>0: reserved until 18:30
0+: all reserved
0+>1: confirm
0+>2: confirm
::

If something fails or the shop dies, the reservations simply end at 18:30. You know this from hotels and petrol stations: first a sum is only blocked on your card.

## The small hole: saving AND telling
Each step does two things: change its database and tell the next service. What if the service dies between the two?

::seq Saved, but nobody hears about it
Orders | Its database | Queue
0>1: save order 7
1>0: saved
0!: crash
0x>2: "order 7 created" || never sent
::

The cure is the **outbox**: write the message into a table in the **same** database transaction. A small worker sends it afterwards, again and again until it has worked.

::flow The outbox closes the hole
Orders:s@0,0 | Table orders:db@1,0
Table outbox:db@1,1 | Sender:hl@2,1 | Queue:q@3,1
Orders > Table orders
Orders > Table outbox
Table outbox > Sender
Sender > Queue
zone One transaction@1,0,1,1
::

More about the table and the sender: [Outbox](outbox.html).

If the sender dies after sending and before it could note "sent", the message goes out **twice**. So each receiver must notice doubles: it keeps a list of the message numbers it has already done (**inbox**). See [queues](queues.html).

## An order is a small machine
It helps to draw all states an order can have, and which step leads where. Everything else is forbidden.

::flow The states of an order
created:s@0,0 | paid:s@1,0 | packed:s@2,0 | sent:ok@3,0
cancelled:x@0,1 | refunded:x@1,1
created > paid
paid > packed
packed > sent
created => cancelled: no money
paid => refunded: sold out
packed => refunded: damaged
::

A parcel can never go from `cancelled` to `sent`. Check it in the UPDATE itself: `UPDATE orders SET status = 'paid' WHERE id = 7 AND status = 'created'`. If 0 rows change, somebody else was there first.

## Which way?
::stack Compare
cols: | 2PC | Saga | Reserve and confirm
{plain} All see the same at once | Yes | No, in-between steps are visible | Nearly
{plain} Something is locked | Yes, for the whole time | No | Only the reserved part
{plain} One part is dead | All wait | The saga waits or goes back | Reservation ends by itself
{good} Use it for | Inside one database system | Orders over several services | Money, seats, stock
::

> tip: First ask: do I need it at all?|If two things must always change together, maybe they belong into the **same service and the same database**. That is the simplest distributed transaction: none.

## The official words
| They say | It means |
| **Atomicity** | All or nothing |
| **Compensating transaction** | The step that undoes an earlier one |
| **Eventual consistency** | Right a little later |
| **Idempotent** | Doing it twice changes nothing more |

!! Between services I use a saga: small steps, each with an opposite step, and a conductor that remembers where it is.
!! The outbox makes "save and tell" one step, and receivers ignore doubles.
!! Two-phase commit is exact but blocks when the coordinator dies, so I leave it inside the database.

?? Why is 2PC called blocking?
After saying "yes" a participant must wait for the coordinator's decision, with its locks held. If the coordinator dies, everybody waits.
?? What is a compensation?
A step that takes back an earlier one, for example giving the money back.
?? In which order do you put the steps of a saga?
Steps that are easy to take back first, the step that cannot be taken back last.
?? A service saves an order and then dies before sending the message. How do you prevent a lost message?
Outbox: the message is saved in the same transaction and sent afterwards by a worker.
?? Why must receivers handle doubles?
Because the sender repeats until it is sure. Then a message can arrive twice.
