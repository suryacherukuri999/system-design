title: How equal are the copies? The levels of consistency
sum: Three copies, one change. What may a reader see in the next second? From "always the newest" to "sometime", with an example for each level.
words: consistency models linearizability strong sequential causal eventual session guarantees read your writes monotonic reads monotonic writes writes follow reads bounded staleness consistent prefix cosmos db tunable
---
Anna changes her picture. The change goes to copy 1. Copies 2 and 3 get it a moment later. What may the others see in this moment? A **consistency model** is a promise about exactly that: "with us, this can happen, and that can never happen".

> ex: The timetable|The new timetable hangs in the main station. In the small stations it hangs only tomorrow. Strict: nobody may look at any plan until all are exchanged. Loose: look at yours, it may be from yesterday.

::flow One change, three copies
Anna:c@0,1 | Copy 1, new:ok@1,1
Copy 2, still old:x@2,0 | Copy 3, still old:x@2,2
Anna > Copy 1, new: new picture
Copy 1, new ~> Copy 2, still old
Copy 1, new ~> Copy 3, still old
::

## The ladder
::stack From strict to loose
cols: Level | The promise | Price
{hot} **Linearizable** (strong) | As if there were only one copy | Slow, and no answer when the line is broken
{ip} **Sequential** | All see the same order, perhaps a bit late | Still a lot of coordination
{tcp} **Causal** | An answer never comes before its question | Must remember what depends on what
{app} **Session** | You at least see your own changes | Small
{good} **Eventual** | Sometime all are equal | Hardly any
::

## 1. Linearizable: as if there were only one copy
As soon as a write is finished, **everybody everywhere** sees it. And once somebody has seen the new value, nobody sees the old one any more.

::lanes The balance is changed from 100 to 70
x: 0, 1, 2, 3, 4, 5
lane Anna writes :: 1-2 write 70:hot
lane Ben reads :: 0-0.8 100:cool; 2.2-3 70:ok
lane Cara reads :: 2.5-3.3 70:ok; 3.8-4.6 70:ok
::

**During** the write both answers are fine. **After** it only 70.

The price: the copies must talk to each other for each write, often for each read as well. And when they cannot reach each other, some must say "I do not know". Use it for money, seats, stock, locks.

## 2. Sequential: the same film for everybody
All readers see all changes in the **same order**. But some are a few minutes behind in the film.

::cells Allowed: Cara is late, but the order is the same
row Order: A, B, C, D
row Ben sees: A:ok, B:ok, C:ok, D:ok
row Cara sees: A:ok, B:ok, :gap, :gap
::

::cells Not allowed: two different orders
row Ben sees: A:ok, B:ok, C:ok
row Cara sees: B:hot, A:hot, C:ok
::

## 3. Causal: first the question, then the answer
Anna writes: "I have lost my keys!" Then: "Found them!" Ben answers to the second one: "I am so glad."

::seq Without the promise the story becomes strange
Anna | Copy in Paris | Copy in Dallas | Dev
0>1: "I have lost my keys!"
0>1: "Found them!"
1~>2: "I have lost my keys!"
1~>2: Ben's "I am so glad" || arrives before "Found them!"
2=>3: lost keys, Ben is glad?!
::

Causal means: if B could have been written **because of** A, then nobody sees B without A. Two things that have nothing to do with each other may come in any order. This is the strongest level that still works when the line between the copies is broken. To do it, each change carries a note on what its writer had already seen ([vector clocks](vector-clocks.html)).

## 4. Session: at least me
For most apps four small promises for **one person** are enough:

::stack What you expect without thinking about it
cols: Promise | Without it
{tcp} **Read your writes** | You change your name, load again, and see the old name
{ip} **Monotonic reads** (never back in time) | You see 5 comments, load again, and see only 3
{app} **Monotonic writes** | You write "draft", then "final", and "draft" wins
{eth} **Writes follow reads** | Your answer is visible, the question is not
::

::seq Load again, and time goes backwards
Anna | Copy 1 (new) | Copy 2 (old)
0>1: comments?
1+>0: 5 comments
0>2: comments? || this time another copy
2=>0: 3 comments
::

It is easy to build:
- Send the same person always to the same copy.
- After a change, read from the leader for a few seconds.
- Or: remember "I have seen version 812", and send this number along. A copy that is not that far waits or passes on.

## 5. Eventual: sometime
If nobody changes anything any more, all copies will be equal at some point. That is all. No promise about when, and nothing about what you see until then. In practice it is mostly less than a second.

::plot How many copies have the new value?
x: milliseconds after the write
y: percent
xt: 0, 100, 200, 300, 400
yt: 0, 50, 100
line Copies with the new value [good]: 0 33, 50 33, 80 67, 150 67, 180 100, 400 100
mark 260 100 b: now all three are equal
::

It is enough for likes, views, a list of recommendations.

## Between the two
Some databases (Azure Cosmos DB, for example) let you choose from five levels. Two of them are practical in-betweens:
- **Bounded staleness:** "old, but at most 5 seconds, or at most 100 changes".
- **Consistent prefix:** you may be behind, but you never see gaps. After A, B, C you see A or A B, never A C.

## Which one?
::flow Ask from top to bottom
Is an old value dangerous?:hl@0,0 | Linearizable:ok@2,0
Must cause and effect stay in order?:s@0,1 | Causal:ok@2,1
Do people look at their own data?:s@0,2 | Session:ok@2,2
Eventual:ok@0,3
Is an old value dangerous? +> Linearizable: money, seats
Is an old value dangerous? > Must cause and effect stay in order?: no
Must cause and effect stay in order? +> Causal: chat
Must cause and effect stay in order? > Do people look at their own data?: no
Do people look at their own data? +> Session: profile
Do people look at their own data? > Eventual: no, likes
::

You choose it **for each piece of data**, not for the whole system. A shop: stock strict, the profile per session, "others also bought" sometime.

## The official words
| They say | It means |
| **Linearizability (strong consistency)** | As if there were only one copy |
| **Tunable consistency (W, R, N)** | You choose how many copies must answer |

!! A consistency model is a promise about what a reader can see after a write.
!! I choose it per feature: strong for money and stock, read-your-writes for profiles, eventual for likes.
!! Strong consistency costs waiting time, and it stops working for some users when the network is cut.
?? What does linearizable mean in simple words?
The system behaves as if there were only one copy. After a write everybody sees the new value.
?? You change your name and see the old one after loading. Which promise is missing?
Read your writes.
?? How do you give this promise cheaply?
After a change, let this person read from the leader for some seconds, or always from the same copy.
?? What does causal consistency guarantee?
Nobody sees an effect without its cause, for example an answer without the question.
?? Is eventual consistency wrong?
No. It is right for things where an old value does no harm, such as the number of likes.
