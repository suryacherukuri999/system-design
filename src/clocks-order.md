title: Which came first? Time between machines
sum: Two computers never have exactly the same time. How to find the right order anyway, and what to do when two changes really happened at the same time.
words: clock skew ntp lamport clock vector clock logical clock last write wins conflict crdt causality happens before spanner truetime version vector siblings merge ordering
---
Each computer has a small quartz that swings a little too fast or too slowly. Every few minutes it asks a time server and is corrected (NTP). Still, two machines usually differ by some milliseconds, sometimes by much more.

::lanes Ben wrote later, but his machine's clock is slow
x: 12:00:00.000, .100, .200, .300, .400
lane Real time :: 1-1.7 Anna writes:cool; 3-3.7 Ben writes:ok
lane Machine 1 says :: 1-1.7 .100:cool
lane Machine 2 says :: 3-3.7 .050:hot
::

If you now say "the later time wins", **Anna's older text wins**, and Ben's newer one is thrown away without a word. This rule is called *last write wins*. It is simple, and it loses data.

## Order without clocks
Do we really need the time? Mostly we only want to know: did B know about A when it happened? If yes, A was before B.

> ex: Letters|Your friend's letter says: "Thanks for your letter of Monday." No postmark needed: yours was first.

### Lamport's counter
Three rules:
1. Every machine has a counter. Before each thing it does: plus 1.
2. The number travels along with each message.
3. Who receives one takes the larger number of both, plus 1.

::seq The numbers only go up along the arrows
Machine 1 | Machine 2 | Machine 3
0: own step: 1
0>1: message, 2
1: max(0, 2) + 1 = 3
1>2: message, 4
2: max(0, 4) + 1 = 5
::

So if A led to B, then A has the smaller number. But the opposite is **not** true: a smaller number does not prove that it was first. Two machines that never talked have numbers that say nothing about each other.

More about it, with total order and what it cannot do: [Lamport timestamps](lamport-timestamps.html).

### Vector clock: one counter for each machine
Now we want to notice whether two changes **did not know about each other**. For that, each one carries a small list: "this many steps I have seen from each machine."

::seq Two people change the same shopping list
Phone | Server | Laptop
0: milk [P1, L0]
0>1: milk [P1, L0]
1>2: milk [P1, L0]
0: milk, eggs [P2, L0]
2: milk, bread [P1, L1]
0>1: [P2, L0]
2=>1: [P1, L1]
1!: neither one contains the other: conflict
::

How the lists are compared, merged and kept short: [Vector clocks](vector-clocks.html).

::stack How to compare two lists
cols: A | B | Means
{good} [P1, L0] | [P2, L0] | B is newer: everywhere at least as large
{good} [P2, L3] | [P2, L1] | A is newer
{hot} [P2, L0] | [P1, L1] | Conflict: each one has something the other one lacks
::

## Now there is a conflict. And then?
::stack Three ways out
cols: Way | How | Good for
{hot} **The later one wins** | Compare the clocks | Things that may get lost: "last seen online"
{eth} **Show both** | "Which version do you want to keep?" | Files, documents
{good} **Merge them** | Milk + eggs + bread | Shopping carts, likes, texts
::

### Data that merge by themselves: CRDT
Some kinds of data are built so that the order does not matter. Example: a counter for likes. Each machine only counts its **own** clicks, and the total is the sum.

::tables A like counter without conflicts
[on server A] A, B, C, total
5, 0, 0, 5
op + news from B, C
[after merging] A, B, C, total
5, 3, 2, 10 !ok
::

For each column take the larger number. Whether the news arrive once, twice or in the wrong order: the result is always the same. Shared text editors use the same idea for letters ([design Google Docs](design-google-docs.html)). More kinds, for sets, lists and texts: [CRDTs](crdts.html).

## The simplest way: one gives out the numbers
If all changes for one thing go through **one** leader, it simply counts: version 1, 2, 3. No clocks, no conflicts.

::flow One leader makes the order
Phone:c@0,0 | Leader:hl@1,0 | Version 7, 8, 9:db@2,0
Laptop:c@0,1
Phone > Leader
Laptop > Leader
Leader > Version 7, 8, 9
::

This is why chats have a counter for each conversation, and why most databases have one leader for each shard. You need the clever lists above only if several places may write at the same time ([several leaders](replication.html)).

## Very exact clocks
Google's database Spanner has atomic clocks and GPS receivers in every data centre. A clock there does not say "it is 12:00:00.005" but "it is between .001 and .008". Before a write counts, it **waits** until this span is over. So all over the world the order is right, for the price of a few milliseconds per write.

::lanes Wait until the uncertainty is over
x: 0, 2 ms, 4 ms, 6 ms, 8 ms, 10 ms
lane Real time is somewhere here :: 0-3.5 uncertain:warm
lane Write :: 0-3.5 waits:dim; 3.5-5 visible for all:ok
::

## Which one do you take?
| Situation | Take |
| One leader | A simple counter |
| Several writers, loss is harmless | Last write wins |
| Several writers, nothing may be lost | Vector clocks, then merge or ask |
| Counters, sets, texts | CRDT |
| Sorting events for people to read | Normal time, a few ms do not matter |

## The official words
| They say | It means |
| **Clock skew** | The difference between two clocks |
| **Happens before (causality)** | One thing could have caused the other |
| **Concurrent** | Neither knew of the other |
| **Logical clock** | A counter instead of a time |
| **Total order, partial order** | Everything in one row, or only some pairs in order |
| **TrueTime** | Google's clock that also says how wrong it may be |

!! I do not trust clocks to decide who was first. Two machines can differ by many milliseconds.
!! The easiest order comes from one leader that counts.
!! If several places can write, version lists show me real conflicts, and then I merge or ask the user.

?? Why is "last write wins" dangerous?
The clocks differ, so the really later change can have the earlier time and be thrown away.
?? What does Lamport's counter tell you?
If A led to B, A has the smaller number. But a smaller number alone does not prove that A was first.
?? How do you recognise a conflict with vector clocks?
Neither list is everywhere at least as large as the other one.
?? What is special about a CRDT?
It can be merged in any order, even twice, and the result is always the same.
?? How does a chat get a safe order of messages?
All messages of one chat go through one place that numbers them.
