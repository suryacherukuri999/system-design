title: Lost, twice, or exactly once?
sum: What a message system can promise and what it cannot. Where doubles come from, and the simple trick that makes "at least once" feel like "exactly once".
words: delivery semantics at most once at least once exactly once effectively once ack acknowledgment duplicate retry rebalance idempotent producer kafka transactions offset idempotent consumer dedup window visibility timeout end to end
---
You send "take 40 euros for order 51", and no answer comes. What happened?

::cells Three stories that look exactly the same from outside
row Story A: the message got lost:hot
row Story B: money was taken, the answer got lost:warm
row Story C: it is just slow:cool
note: the sender cannot see which one is true
::

You can only choose: **do not send again** and maybe lose it, or **send again** and maybe do it twice. All message systems live with this choice.

> ex: Did you get my letter?|You send an invitation and hear nothing. If you do nothing, perhaps your friend never got it. If you write again, perhaps they have two. The second is less bad, if the friend can see: "ah, the same invitation, I have already noted it".

## The three promises
::stack What can be promised
cols: Promise | Send again? | Can be lost? | Can come twice?
{tcp} **At most once** | No | Yes | No
{ip} **At least once** | Until "got it" | No | Yes
{good} **Exactly once** (in effect) | Until "got it" | No | Comes twice, but counts once
::

### At most once
Say "got it" **before** you work, and never try again. Quick and simple. Good when the next message makes the old one worthless: the position of a car, "Anna is typing", one of a million measurements.

### At least once
Say "got it" only **after** the work. That is the normal choice for everything that matters.

::seq The same crash, two moments for the tick
Queue | Worker
--- at most once: tick first
0>1: message 7
1>0: got it
1!: crashes before the work
0: 7 is gone, nobody did it
--- at least once: tick last
0>1: message 8
1!: crashes before the work
0: no tick for 8
0>1: message 8, once more
1+>0: got it || work is done
::

## Where do the doubles come from?
::steps Four ordinary ways
The sender asks twice | The broker had stored it, but the "yes" got lost
The worker dies after the work | The mail is out, the tick is not
The worker is too slow | After 30 seconds the queue thinks it is dead and gives the message to another one. Now both work on it
The work is shared out anew | A worker joins or leaves, the lanes get new owners, and the new owner starts at the last tick
::

::seq Number three, the one that surprises people
Queue | Worker 1 | Worker 2
0>1: message 9 || hidden from others for 30 s
wait 1: 35 seconds of work
0>2: message 9 || the time is over
2: does it
1: does it as well
::

## So what does "exactly once" mean?
Delivering a message exactly once over a network is **not possible**. But the **effect** can happen exactly once:

::flow The recipe
At least once:s@0,0 | Ignore doubles:s@0,1 | Counts exactly once:ok@1,0
At least once +> Counts exactly once: nothing is lost
Ignore doubles +> Counts exactly once: nothing counts twice
::

## How to ignore doubles
### 1. Work that may be repeated by its nature
| Safe to do twice | Not safe |
| "The status is: paid" | "Add 40 to the balance" |
| "The address is: Main Street 5" | "Send a mail" |
| "Delete photo 7" | "Create an order" |

### 2. Remember the numbers
Write the message id **in the same transaction** as the work itself:

::seq One transaction, two rows
Worker | Database
--- message 7 comes
0>1: begin
0>1: insert "7" into the table "done"
0>1: balance + 40
0+>1: commit || both or none
--- message 7 comes again
0>1: insert "7" into the table "done"
1=>0: is already there
0: skip it and tick it off
::

If you wrote the id in a different place, a crash between the two would bring the old problem back.

### 3. Compare versions
"Set to version 5, but only if it is at version 4 now." An old or doubled message changes nothing.

## When the work leaves your house
You cannot take back a mail or a card payment, and it is not part of your database transaction.

- If the other side knows [idempotency keys](idempotency.html), send the message id as the key. Then **they** ignore the double.
- If not, choose: note the id **before** (then perhaps a mail is missing) or **after** (then perhaps it goes out twice). For a newsletter take the first, for an alarm the second.

## How long to remember?
You cannot keep all ids for ever. Keep them longer than a double can possibly need: the longest pause between tries, plus the time a message may wait in the queue. Some days are typical.

::lanes The memory must be longer than the last possible double
x: day 0, day 1, day 2, day 3, day 4, day 5
lane Message comes :: 0-0.7 first:ok; 3-3.8 again!:hot
lane Remember 2 days :: 0-2 known:cool; 2-5 forgotten, works twice:hot
lane Remember 5 days :: 0-5 known, the double is ignored:ok
::

## What does Kafka mean by "exactly once"?
Kafka can do two things:
- **The sender numbers its messages.** If one comes twice, the broker throws the double away.
- **Transactions:** "read from topic A, calculate, write to topic B, and move my bookmark" happens as a whole or not at all.

That is truly exactly once, **as long as everything stays inside Kafka**. As soon as you write to another database or send a mail, you need the tricks from above.

## The weakest part decides
::flow A chain of three promises
Sender:s@0,0 | Broker:s@1,0 | Worker:s@2,0
Outbox, send again:ok@0,1 | Stored on three machines:ok@1,1 | Tick last, ignore doubles:ok@2,1
Sender > Broker
Broker > Worker
Sender -- Outbox, send again
Broker -- Stored on three machines
Worker -- Tick last, ignore doubles
::

If only one of the three is sloppy, the best settings in the other two do not help.

| You build | Take |
| Measurements, live positions, "is typing" | At most once |
| Mails, orders, payments, stock | At least once, and ignore doubles |
| Counting inside a stream | Kafka transactions |

## The official words
| They say | It means |
| **Effectively once** | At least once, plus a receiver that notices copies |
| **Idempotent consumer** | A receiver for which a second copy changes nothing |
| **Deduplication window** | How long the seen numbers are remembered |
| **Idempotent producer** | A sender whose repeated message is stored only once |
| **Acknowledgement (ack)** | "I am done with this one" |

!! Exactly once delivery does not exist. Exactly once effect does: deliver at least once and ignore doubles.
!! The worker ticks a message off after the work, never before. So a crash repeats it and does not lose it.
!! I write the message id in the same transaction as the change. Then a double is noticed and skipped.
?? No answer came. Why can the sender not know what happened?
A lost message, a lost answer and a slow receiver look exactly the same.
?? When do you tick a message off to get "at least once"?
After the work is done and saved.
?? Two workers got the same message although nobody crashed. How?
The first was slower than the time the queue waits, so the queue gave the message to a second one.
?? Why must the message id be saved in the same transaction as the work?
Otherwise a crash between the two leaves one without the other, and the double is not noticed.
?? Where does Kafka's "exactly once" end?
At the border of Kafka. A mail or another database needs its own protection.
