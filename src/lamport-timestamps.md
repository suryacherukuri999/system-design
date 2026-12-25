title: Lamport timestamps: counting instead of looking at the clock
sum: Two tiny rules and one number per machine, and you know the order of everything that can have influenced each other. With an example you can follow by finger.
words: lamport timestamps logical clock happens before concurrent total order tie break process id distributed mutual exclusion raft term hybrid logical clock hlc automerge last write wins
---
Bank account, 100 euros. In Paris 50 are paid in. In Dallas somebody takes a look and writes: "balance is 150, take out 120". If the two changes are later played in the wrong order, the account goes below zero. The clocks of Paris and Dallas [cannot help](clock-synchronization.html). Leslie Lamport had a beautiful idea in 1978: do not ask **when**. Ask only: **could A have influenced B?**

> ex: Letters|You do not know when a letter was written. But if it says "thank you for your letter about the cat", you know for sure: the cat letter was first. No clock is needed.

## "Happened before"
A happened before B, written A → B, in just three cases:
1. Both on the **same machine**, and A was first.
2. A is the **sending** of a message, B is the **receiving** of the same message.
3. In a chain: A → X and X → B.

In all other cases nobody can say. Then the two are **concurrent**. That does not mean "at the same second". It means: neither can have known of the other.

::flow Follow the arrows
P1 "paid in 50":s@0,0 | P2 sends:s@1,0
D1 receives:s@1,1 | D2 "take out 120":s@2,1
X1 "new photo":x@0,2
P1 "paid in 50" > P2 sends
P2 sends > D1 receives: message
D1 receives > D2 "take out 120"
::

From P1 there is a way to D2, so P1 was before. To X1 leads no way: concurrent to everything.

## The two rules
Each machine has one counter. It starts at 0.

::steps That is all
Something happens here | Count up by 1. When you send a message, write the number on it
A message arrives | Take the larger one: my number or the number on the message. Then add 1
::

## An example with three machines
::seq Read it from top to bottom
Paris | Dallas | Tokyo
0: paid in 50: **1**
2: new photo: **1**
0>1: message with number 2
1: larger of 0 and 2, plus 1: **3**
1: take out 120: **4**
1>2: message with number 5
2: larger of 1 and 5, plus 1: **6**
2>0: message with number 7
0: larger of 2 and 7, plus 1: **8**
::

::cells The same as three lines of numbers
row Paris: 1:cool, 2:cool, :gap, :gap, :gap, :gap, :gap, 8:ok
row Dallas: :gap, :gap, 3:ok, 4:cool, 5:cool
row Tokyo: 1:cool, :gap, :gap, :gap, :gap, 6:ok, 7:cool
note: green: a message arrived and the counter jumped
::

Dallas was at 0 and jumps to 3, because Paris was already at 2. So along every arrow the numbers only go up.

## What does it promise?
::stack Careful, it works only in one direction
cols: You know | Then
{good} A happened before B | A has the smaller number. **Always**
{hot} A has the smaller number | A was **perhaps** before B, or they have nothing to do with each other
::

Look: Tokyo's photo has 1, and "take out 120" has 4. But the photo has nothing to do with it.

## One line for everybody
Sometimes you need one order for **all** events, also for the concurrent ones. For example so that all copies play the changes in the same order. If two have the same number, the name of the machine decides.

::cells Sorted by (number, machine)
row All: 1 Paris:cool, 1 Tokyo:cool, 2 Paris:cool, 3 Dallas:ok, 4 Dallas:cool, 5 Dallas:cool, 6 Tokyo:ok
note: 1 Paris before 1 Tokyo is not "the truth". But everybody gets the same line
::

That is the point: not the *true* order (there is none), but one on which all agree without talking.

## Lamport's own example: a lock without a boss
Three machines want to use one printer. Only one at a time, and nobody is the boss.

::seq Everybody keeps the same waiting line
A | B | C
0>1: I want it, number 5
0>2: I want it, number 5
1+>0: seen, 6
2+>0: seen, 6
0: I am first in my line and all have answered. Print!
0>1: finished
0>2: finished
::

Each keeps all wishes sorted by (number, name). Whoever stands in front, and has heard a later number from **all** others, may go. That is 3 × (N − 1) messages for each use. And if one machine is dead, everybody waits forever. So today one uses a [lock service](distributed-locks.html) instead. But the idea was the first of its kind.

## Three limits
1. **It cannot see that two things are concurrent.** For that you need [vector clocks](vector-clocks.html).
2. **It does not know about ways outside.** Anna saves something, phones Ben, and Ben saves something. For the system the two have nothing to do with each other.
3. **After a restart** the counter must not begin at 0 again. So it must be saved.

## Where do you meet it?
- The **term** in [Raft](raft.html) is such a number: a message with a higher one makes everybody move up.
- Editors for several people (Automerge) name every letter with (counter, person).
- "The last write wins" with a Lamport number instead of the time.
- **Hybrid clocks** (CockroachDB, MongoDB): normal time **plus** a small counter. So the stamp looks like a time but never goes backwards along an arrow.

::note A hybrid stamp
2026-05-02 10:00:00.120 || the largest time seen so far
counter 3 || the third thing with this same time
::

## The official words
| They say | It means |
| **Happens before** | One thing could have caused the other |
| **Tie breaker (process ID)** | Same number? Then the smaller name comes first |
| **Mutual exclusion** | Only one at a time. That was Lamport's first use |
| **HLC (hybrid logical clock)** | Real time and counter together |

!! Lamport numbers give an order without clocks: count up at each event, and on receiving take the larger one plus 1.
!! If A could have influenced B, A has the smaller number. The other direction is not certain.
!! With the machine name as a tie break everybody gets the same total order.
?? My counter is at 4. A message with 9 arrives. What is my new number?
10, the larger of 4 and 9, plus 1.
?? A has number 3, B has number 8. Did A happen before B?
You cannot know. Either A was before B, or the two are independent.
?? What does "concurrent" mean here?
Neither could have known of the other. There is no chain of messages between them.
?? How do you order two events with the same number?
By the name or number of the machine. The choice is free, but everybody makes the same one.
?? What is a hybrid logical clock?
Normal time plus a counter, so that the stamp is close to real time and still never contradicts cause and effect.
