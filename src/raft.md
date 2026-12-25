title: Raft in detail: one list, one leader
sum: How a group of machines keeps exactly the same list of changes. Terms, votes, the check of the line before, repairing, snapshots, and adding a machine.
words: raft algorithm term leader follower candidate requestvote appendentries log replication commit index election timeout split vote consistency check election restriction snapshot membership joint consensus pre vote read index lease etcd consul cockroachdb
---
In [How machines agree](consensus.html) you have seen the main idea: a majority, a leader, a heartbeat. Here we open the box. After this lesson you can explain Raft to somebody else with a pencil.

> ex: The class diary|Five children keep the same diary. Only one, the writer of the week, may say what comes next. The others copy it line by line. If the writer is ill, they choose a new one: somebody whose diary is complete.

## Why a list?
Each machine has the same **list of commands** and carries them out in the same order. If the lists are equal, the results are equal too.

::cells The list of one machine
row Place: 1, 2, 3, 4, 5
row Term: 1:cool, 1:cool, 2:warm, 2:warm, 3:ok
row Command: x = 1:cool, y = 4:cool, x = 7:warm, z = 2:warm, y = 9:ok
note: each line has a place, a term, and a command
::

A **term** is the time of one leader, numbered 1, 2, 3. It is a clock for power: whoever sees a higher number knows "I am out of date" and steps back.

::lanes Terms follow each other. In each at most one leader
x: 0, 1, 2, 3, 4, 5
lane Term 1 :: 0-0.6 vote:warm; 0.6-2 leader is A:ok
lane Term 2 :: 2-3 vote, no winner:hot
lane Term 3 :: 3-3.6 vote:warm; 3.6-5 leader is C:ok
::

## Only two kinds of letters
::stack That is all they send
cols: Letter | From | It says
{hot} **RequestVote** | Somebody who wants to be the leader | "Vote for me in term 3. My last line is place 5 from term 3"
{tcp} **AppendEntries** | The leader | "Here are new lines. Before them must stand place 5 from term 3." Without lines it is the heartbeat
::

And each machine keeps three things on its **disk**, so that it does not forget them in a crash: the highest term seen, whom it voted for in this term, and the list.

## Choosing a leader
Each follower has an alarm clock with a random time, for example between 150 and 300 ms. Each heartbeat sets it back. Whoever wakes up first tries it.

::seq The alarm of machine 3 rings first
Machine 3 | Machine 1 | Machine 2
0: silence for 190 ms. Term 4, I vote for myself
0>1: vote for me, term 4
0>2: vote for me, term 4
1+>0: yes
2+>0: yes
0+>1: I am the leader (heartbeat)
0+>2: I am the leader (heartbeat)
::

Each has only **one vote per term**. So two cannot both have more than half.

### If the votes split
::cells Four of five live, two tried at the same moment
row Votes: M1 for M1:cool, M2 for M1:cool, M3 for M3:warm, M4 for M3:warm, M5 dead:dim
note: 2 and 2. Three are needed. No leader in this term
::

Nothing happens. All wait again for a random time, and the next try mostly works, because one wakes up earlier.

## Copying a line
::seq A client writes y = 9
Client | Leader | Follower 1 | Follower 2
0>1: y = 9
1: into my list, place 6
1>2: place 6: y = 9
1>3: place 6: y = 9
2+>1: written to disk
1!: 2 of 3 have it: **confirmed**
1+>0: done
1~>2: up to place 6 is confirmed
1~>3: up to place 6 is confirmed
::

A line is **confirmed** (committed) when more than half have it on their disk. Only then is the command carried out and the client gets "done". A slow follower does not stop anybody.

## The little check that keeps all lists equal
With new lines the leader always sends: "and before it must stand place 5 from term 3". The follower looks. Does it fit? Then it adds the lines. If not, it says no.

::cells The follower has slept and has wrong lines
row Leader: 1:cool, 1:cool, 2:cool, 3:ok, 3:ok
row Follower: 1:cool, 1:cool, 2:cool, 2:hot
note: the numbers are the terms. Place 4 is different
::

::seq Going back until it fits
Leader | Follower
0>1: place 5. Before it: place 4 from term 3
1=>0: no, my place 4 is from term 2
0>1: places 4 and 5. Before it: place 3 from term 2
1: fits! throw away my 4, take the new ones
1+>0: done
::

If the last line is equal, then **everything before it is equal too**, because each line was checked the same way when it came.

## Who may become the leader?
Not everybody. Imagine a machine that slept for an hour became leader and all had to copy its old list: confirmed lines would be gone. So the rule: **I do not vote for anybody whose list is less complete than mine.**

::stack Whose list is more complete?
cols: Mine ends with | Yours ends with | Do I vote for you?
{good} Term 3, place 5 | Term 4, place 4 | Yes, the later term counts first
{good} Term 3, place 5 | Term 3, place 6 | Yes, longer
{hot} Term 3, place 5 | Term 2, place 9 | **No**, although your list is longer
::

A confirmed line is on more than half. For winning you need more than half. So at least one voter has the line, and votes only for somebody who has it as well.

> note: A fine point|A new leader may not simply declare old lines from earlier terms as confirmed, even if more than half have them. It waits until a line **of its own term** is confirmed. Then all before it count too. Many systems therefore write an empty line right after the election.

## What does the client notice?
- **Wrong machine asked?** The follower says: "The leader is machine 3."
- **No answer?** The client asks again with the same [key](retries-breakers.html), so that nothing is done twice.
- **Reading:** a leader that has been cut off might not know it yet and would give an old answer. So before reading it asks quickly: "Am I still your leader?" Or it relies on a [lease](leader-election.html).

## The list must not grow for ever
From time to time each machine writes down the **result** ("x = 7, y = 9, z = 2") and throws away the lines before. This is a **snapshot**. Somebody who has been away for too long gets the snapshot instead of a million lines.

::cells Seven lines become one snapshot and two lines
row Before: 1:dim, 2:dim, 3:dim, 4:dim, 5:dim, 6, 7
brace 0-4: written down as a result
row After: S:ok, 6, 7
note: S = the snapshot "x = 7, y = 9, z = 2, everything up to line 5"
::

## Adding a machine
From three to five: if everybody changes at another moment, for a short time two different majorities could exist, 2 of the old three and 3 of the new five. So one changes **only one machine at a time**. Then the old and the new majority always overlap. (The second way: for a while both majorities must agree.)

## How quick is it?
Each write needs one trip to the followers and one write to the disk: within a city about 1 to 5 ms, between continents 100 ms and more. To be quicker, the leader sends many lines at once and does not wait for the answer before sending the next ones.

Everything goes through **one** leader. So large databases do not have one Raft group but thousands: one for each part of the data, with leaders spread over all machines (CockroachDB, TiKV).

## The official words
| They say | It means |
| **Leader, follower, candidate** | The boss, those who copy, and one who wants to be boss |
| **Log replication** | The leader passes every line on |
| **Commit index** | Up to here more than half have it |
| **Randomized election timeout** | Everybody waits a different time, so mostly only one stands up |
| **Election restriction** | Only who has all the fixed lines can win |
| **Joint consensus (membership change)** | The careful way to add or take away machines |
| **Pre vote** | Asking first whether one could win, so that nobody is disturbed |

!! Raft keeps the same list of commands on all machines. A leader adds lines, and a line counts when more than half have it.
!! Each message carries the place and term of the line before, so differences are found and repaired.
!! Only somebody with a complete enough list can win the election, so confirmed lines are never lost.
?? What is a term?
A numbered time of leadership. A higher number tells an old leader that its time is over.
?? Why are the alarm times random?
So that mostly one wakes up first and the votes do not split.
?? When may the leader say "done" to the client?
When more than half of the machines have the line on their disk.
?? A follower has a wrong line at place 4. What happens?
It refuses, the leader goes back one place, until both agree, and then the follower takes over the leader's lines.
?? Why does a large database use thousands of Raft groups?
In one group everything goes through one leader. Many groups spread the work.
