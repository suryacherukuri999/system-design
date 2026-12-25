title: Saga: many small steps, each with a way back
sum: An order over four services without one big lock. Steps and opposite steps, conductor or dance, what happens when even the way back fails.
words: saga pattern compensation compensating transaction orchestration choreography semantic lock pending state idempotency key retry timeout temporal step functions pivot irreversible step isolation microservices distributed transaction
---
A trip has four bookings in four companies: flight, hotel, car, payment. Nobody lets you lock all four while you think. So you book one after the other. And if the car fails, you **cancel** the hotel and the flight.

That is a **saga**: a chain of small, normal transactions. Each one counts at once. Each one has an opposite step.

::flow Forwards, and the way back
Flight:s@0,0 | Hotel:s@1,0 | Car:bad@2,0
Cancel flight:x@0,1 | Cancel hotel:x@1,1
Flight > Hotel
Hotel > Car
Car => Cancel hotel: no car free
Cancel hotel => Cancel flight
::

::stack Two ways to change many places
cols: | [Two-phase commit](two-phase-commit.html) | Saga
{plain} When does a step count? | All at the same moment | Each one at once
{plain} Something goes wrong | Nothing has happened yet | Opposite steps take it back
{plain} Locks | Held to the end, in all places | Only for a moment in each place
{plain} Others see half-done things | No | **Yes**
{plain} May take | Milliseconds to seconds | Minutes, even days
::

## The way back is not a time machine
For each step you must plan the opposite step **before** you build it:

| Step | Opposite step | What stays behind |
| Create the order | Mark it as "cancelled" | The order is still in the list, crossed out |
| Charge 80 dollars | Give 80 dollars back | Two lines on the bank statement, perhaps a fee |
| Take 1 lamp from the stock | Put 1 lamp back | For two minutes somebody saw "sold out" |
| Send an email | Send another one: "Sorry" | Anna has read both |
| Hand over the parcel | Ask for it back | Days, and it may never come |

So an opposite step is a **new** action that makes things right again. It does not erase the old one. In a shop's books you never rub out a line either: you write a second line that balances it.

### The order of the steps matters
::steps Easy to take back first, impossible last
Check everything that can be checked | Is the address right? | costs nothing
Steps that are easy to take back | Reserve the lamp | easy
The step that decides | Charge the card | the turning point
Steps that must only work some time | Send the parcel, send the email | repeat until done
::

After the **turning point** you do not go back any more. You only go forward, and repeat until it works.

## Who leads? Way 1: a dance (choreography)
Nobody is the boss. Each service listens for a message, does its step, and says that it is done.

::seq Each one listens to the one before
Orders | Stock | Payments | Delivery
0>1: "order 7 created"
1>2: "lamp for order 7 reserved"
2>3: "order 7 paid"
3+>0: "order 7 sent"
::

- Good: simple for 2 or 3 steps, no middle piece that can fail, services know little about each other.
- Bad: the plan stands **nowhere**. To see what an order does, you must read four programs. And with 6 steps somebody soon listens to somebody who listens to the first one again.

## Way 2: a conductor (orchestration)
One service knows the plan. It gives the orders and waits for the answers.

::seq The conductor tells everybody what to do
Conductor | Stock | Payments | Delivery
0>1: reserve 1 lamp for order 7
1+>0: done
0>2: charge 80 for order 7
2=>0: card refused
0=>1: put the lamp back
1>0: done
0: order 7 is cancelled
::

- Good: the plan is in one place, easy to read, easy to watch, easy to change.
- Bad: one more service to look after, and it can grow too clever.

::stack Dance or conductor?
cols: | Dance | Conductor
{plain} Where is the plan? | Spread over all | In one place
{plain} "Where is order 7 now?" | Search in four logs | Ask the conductor
{plain} Add a step | Change who listens to whom | Change the conductor
{plain} Danger | Circles nobody has planned | It knows everything and does too much
{good} Good for | 2 or 3 steps | 4 steps and more, money
::

## The conductor must remember
It can die in the middle. So it writes down each step **before** and **after** it.

::tables The notes of the conductor
[saga_steps] order, step, state
7, reserve lamp, done !ok
7, charge, failed !hot
7, put lamp back, running !warm
::

After a restart it reads: "put lamp back: running". Did it already happen or not? It cannot know. So it simply asks again, and that must be harmless.

::flow The states of a whole saga
running:s@0,0 | finished:ok@2,0
going back:w@0,1 | cancelled:x@2,1
needs a person:bad@0,2
running +> finished: all steps done
running => going back: a step failed
going back > cancelled
going back => needs a person: stuck
::

Tools that do the remembering for you: Temporal, AWS Step Functions, Camunda.

## Making each step safe
1. **The same order twice must be harmless.** Each step carries a key such as `order-7-charge`. If Payments has seen it, it gives the old answer again ([doing it twice](retries-breakers.html)).
2. **Every step has a time limit.** No answer after 30 seconds is also an answer.
3. **Not every error is the same:**

::stack What kind of "no" is it?
cols: Answer | Kind | What to do
{tcp} "Too busy", line broken | Short trouble | Wait and try again
{hot} "Card refused", "sold out" | A real no | Do not repeat: go back
{app} Nothing came back | Unknown | Ask with the same key: "Did you do it?"
::

4. **No message may get lost.** Saving a step and telling the next one must be one thing: that is the [outbox](outbox.html).

## Others can look in while it runs
Between step 1 and step 4 the world is half done. Two customers may both see the last lamp. What helps:

- **Say that it is not final.** The order has the state `pending`, the lamp is `reserved`, not `sold`. Everybody who looks knows: wait, or leave it alone.
- **Look again before you decide.** `UPDATE stock SET free = free - 1 WHERE id = 5 AND free > 0`. If 0 rows change, somebody was faster ([isolation](isolation.html)).
- **Do the risky step late**, so that few others have built on it.

::cells The lamp has three numbers, not one
row Lamps: free 3:ok, reserved 1:warm, sold 6:dim
note: reserved ends by itself after 15 minutes
::

## Four bad days
::stack What if...
cols: What happens | Then
{plain} The answer of "charge" got lost | Ask again with the same key. No second charge
{plain} The way back fails too (the bank is down) | Repeat for hours, with longer and longer breaks
{hot} It still fails after a day | A list for people: somebody looks at it by hand
{plain} The message "paid" comes twice | The second one is recognised by its number and ignored
{plain} The parcel is already on the road | No way back: send a return label, give the money back
::

## When to use it
- Yes: several services, each with its own database, and things may take a while: orders, travel, opening an account.
- No: everything is in one database. Then a normal [transaction](transactions.html) is simpler and better.
- No: nobody may ever see a half-done state. Then the data belong together.

> tip: Before you go live|Does each step have an opposite step? A key? A time limit? Can you see where order 7 is now? Does somebody get a call when one is stuck?

## The official words
| They say | It means |
| **Saga pattern** | A row of small transactions, each with a way back |
| **Compensating transaction** | The step that undoes an earlier one |
| **Semantic lock** | A note "still in work" on the row |
| **Pivot transaction** | From here on there is no way back, only forward |
| **Idempotency key** | Makes a repeated step harmless |

!! A saga is a chain of small transactions. If one fails, I run the opposite steps backwards.
!! For more than three steps I use a conductor that writes down where it is, so it can go on after a crash.
!! Half-done states are visible, so I mark them as pending or reserved, and the step that cannot be undone comes last.

?? What is the difference between an opposite step and a rollback?
A rollback makes as if nothing had happened. An opposite step is a new action, and the old one stays visible, for example two lines on the bank statement.
?? Dance or conductor: which one for an order with six steps?
A conductor. The plan is in one place, and you can always ask where an order is.
?? The conductor died after it sent "charge". What does it do after the restart?
It sends "charge" again with the same key. If it was already done, Payments only repeats its old answer.
?? Where do you put the step that cannot be taken back?
As late as possible, after everything that could still fail.
?? What if giving the money back fails again and again?
Repeat with longer breaks, and after some time put it on a list for a person.
