title: Split brain: two leaders at the same time
sum: The line breaks, and both halves believe the other one is dead. Why this destroys data, and the five guards against it.
words: split brain failover quorum majority witness arbiter fencing token epoch term generation stonith lease self fencing partition recovery reconcile stale leader
---
Two database machines. A is the leader and takes all writes, B is a copy and waits. If A dies, B takes over. A good plan. But one night A does not die. Only the **cable between them** does.

::flow Both are healthy, and both are the leader
Shop 1:c@0,0 | Shop 2:c@2,0
A, leader:bad@0,1 | Broken line:x@1,1 | B, now also leader:bad@2,1
Shop 1 => A, leader: sell lamp 5
Shop 2 => B, now also leader: sell lamp 5
A, leader -- Broken line
Broken line -- B, now also leader
::

> ex: The captain in the fog|Two halves of a ship's crew lose sight of each other in the fog. The front half thinks the captain at the back has fallen overboard and chooses a new one. Now there are two captains, and both give orders.

## Why is this worse than a normal failure?
::tables One minute later: which one is right?
[A] order, lamp, customer
881, 5, Anna !hot
882, 7, Ben
[B] order, lamp, customer
881, 5, Cara !hot
882, 9, Dev
op the same numbers, other content
::

- Lamp 5 is sold twice.
- Two different orders have the number 881.
- When the line is back, you **cannot simply put the two together**. A normal crash costs you minutes. This can cost days.

## How does it happen?
B thinks: "I hear nothing from A, so A is dead." But silence has many reasons:

::stack A lives, and still B hears nothing
cols: Reason | What happens
{hot} The line is broken | The most common one
{ip} A is frozen for 40 seconds | A long clean-up of the memory, or the virtual machine was moved. Then A wakes up and goes on as if nothing had happened
{app} A is drowning in work | It is too busy to send its sign of life in time
{eth} It works only in one direction | A hears B, but B does not hear A
::

## Guard 1: more than half
With two machines nobody can know who is cut off. With three it is easy: **only a group with more than half may have a leader.**

::cells Three machines, and the line breaks
row Side 1: A:hot
row Side 2: B:ok, C:ok
note: A counts 1 of 3 and steps down. B and C are 2 of 3 and choose a leader
::

::stack How many votes are needed?
cols: Machines | More than half | May fail
{plain} 2 | 2 | **0**
{plain} 3 | 2 | 1
{plain} 4 | 3 | 1, no better than three
{plain} 5 | 3 | 2
::

So always an odd number. More about it: [how machines agree](consensus.html).

### Three machines are too expensive?
Then take a small **witness**. It stores no data, it only votes. A tiny machine in a third building is enough.

::flow The witness gives the third vote
A, data:db@0,0 | B, data:db@2,0 | Witness, only votes:s@1,1
A, data -- B, data: line
A, data -- Witness, only votes
B, data -- Witness, only votes
::

Put the three in three different buildings. Otherwise one power cut takes two votes at once.

## Guard 2: a number for each time of leadership
A majority prevents a second election winner. But the **old** leader may still be asleep, wake up, and send its last write. So each new leader gets a higher number (epoch, term or *fencing token*).

::seq The late write is refused
Old leader (7) | Storage | New leader (8)
0: frozen for 40 seconds
2>1: write, my number is 8
1+>2: ok, I remember 8
0: wakes up
0>1: write, my number is 7
1=>0: 7 is smaller than 8. No
::

This only works if the **receiver** checks the number.

## Guard 3: a leadership that runs out
The leader gets its job only for 10 seconds (a **lease**) and must extend it. If it cannot reach the others, it stops by itself, **before** somebody else may start.

::lanes Never two at the same time
x: 0, 5 s, 10 s, 15 s, 20 s, 25 s
lane Old leader :: 0-1 leads:ok; 1-2 cannot extend:warm; 2-5 has stopped:cool
lane New leader :: 0-2.5 must wait:cool; 2.5-5 leads:ok
mark 2: lease is over
::

The little gap in between is on purpose. Clocks are not exact.

## Guard 4: pull the plug
Before B takes over, it switches A off: over a remote power socket, or by telling the storage "do not let A in any more". It is called STONITH, "shoot the other node in the head". Rough, but very safe. If the plug cannot be pulled, B does **not** take over.

## Guard 5: let a person decide
For small systems: no automatic switch at all. An alarm wakes somebody up, who looks and then presses the button. Five minutes of standstill are often better than two truths.

## It happened anyway. What now?
::steps Repairing
Stop | Let only one side take writes
Compare | What did both sides write since the line broke?
Decide | One side wins and the other's changes are thrown away, or the two are merged by rules, or people look at each case
Tell | "Sorry, lamp 5 was sold twice, here is a voucher"
::

A well-known case: in October 2018 a line at GitHub was broken for only **43 seconds**. Both coasts had taken writes. Putting it in order took about **24 hours**.

> tip: Practise it|Pull the cable on purpose, on a quiet Tuesday morning. A switch that was never tested does not work at night.

## The official words
| They say | It means |
| **Quorum** | More than half must agree, and only one side can have that |
| **Fencing token (epoch, generation)** | A number that grows. The old leader has a smaller one and is refused |
| **Arbiter (witness)** | A third small voter, so that there is a majority |
| **STONITH, self fencing** | Switch the other one off, or stop yourself when alone |
| **Failover** | Another one takes over |
| **Reconciliation** | Putting two histories together again afterwards |

!! Split brain means that two nodes both think they are the leader and both accept writes.
!! I need a majority to become the leader, so I use three or five nodes, or two and a witness.
!! Against an old leader that wakes up I use a growing number (fencing token) that the storage checks.
?? Why are two machines not enough for an automatic switch?
When the line breaks, each sees only itself. Neither can know if the other one is dead or only cut off.
?? What does a witness do?
It only votes. It stores no data, but gives one side the majority.
?? The old leader was frozen and wakes up. What stops its last write?
The storage has already seen a higher number and refuses the smaller one.
?? Why is a lease helpful?
A leader that cannot reach the others loses the job by itself after some seconds.
?? Why four machines instead of three?
There is no reason. Both survive only one failure, because four need three votes.
