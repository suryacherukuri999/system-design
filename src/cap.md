title: CAP: correct or reachable?
sum: When the line between two copies breaks, you must choose: give no answer, or perhaps an old one. And how a group of machines agrees at all.
words: cap theorem consistency availability partition tolerance pacelc cp ap strong eventual consistency linearizable causal monotonic consensus raft paxos leader election majority quorum etcd zookeeper spanner
---
> ex: Two bank branches|A bank has a branch in Dallas and one in Paris. After every payment they phone each other, so both books are equal. One day the phone line is dead. Anna stands in Paris and wants 100 dollars. Either the clerk says "sorry, not now" (correct, but closed), or the clerk pays and hopes that nobody took the money in Dallas (open, but perhaps wrong). There is no third way.

That is the **CAP theorem**. The three letters:

::stack C, A and P
cols: Letter | Means | In the bank
{tcp} **C**: consistency | Everybody sees the newest value | Both books are always equal
{good} **A**: availability | Every working machine gives an answer | Every branch is open
{hot} **P**: partition tolerance | It goes on although the line is broken | The phone line may fail
::

## What happens when the line breaks
A **partition** means: both machines work, but they cannot talk to each other.

::seq Choice CP: correct, but not reachable
Anna in Paris | Paris | Dallas
0>1: my balance?
1x>2: are you up to date?
1=>0: sorry, try again later || no answer is better than a wrong one
::

::seq Choice AP: reachable, but perhaps old
Anna in Paris | Paris | Dallas
0>1: my balance?
1x>2: are you up to date?
1+>0: 500 || maybe an hour old
wait 1: the line works again
1>2: my changes
2>1: my changes || now both are equal
::

> warn: "Choose two of three" is misleading|You cannot choose P away. Cables break, switches die. So the real question is only: **when** the line is broken, C or A? As long as the network works, you can have both.

## And when nothing is broken? PACELC
Even on a good day there is a choice: wait until all copies have the newest value (slower), or answer at once (perhaps old).

::flow PACELC: two questions
Is the network broken?:hl@0,0 | C or A?:s@1,0 | Correct or reachable:ok@2,0
L or C?:s@1,1 | Quick or correct:ok@2,1
Is the network broken? > C or A?: yes
Is the network broken? > L or C?: no (else)
C or A? > Correct or reachable
L or C? > Quick or correct
::

If there is a **P**artition: **A** or **C**. **E**lse: **L**atency or **C**onsistency.

| System | Line broken | Normal day |
| Bank transfer, stock of the last item | Correct | Correct |
| etcd, ZooKeeper, Google Spanner | Correct | Correct |
| Cassandra (usual settings) | Reachable | Quick |
| Shopping cart, likes, feed | Reachable | Quick |

Many databases let you decide **per question**: DynamoDB has "strongly consistent read" as a switch, Cassandra asks how many copies must answer.

## How equal are the copies? The ladder
"Consistent" is not only yes or no. From strict to loose:

::stack From strict (slow) to loose (quick)
cols: Level | Promise | Example
{hot} **Strong** (linearizable) | After a write, everybody sees the new value | Account balance, "is this name free?"
{eth} **Causal** | What belongs together comes in the right order | The answer never appears before the question
{tcp} **Read your own writes** | You see your own changes | Editing your profile
{ip} **Monotonic** | You never jump back to older data | Scrolling through a feed
{good} **Eventual** | If nothing new comes, all copies become equal some day | Number of likes
::

::lanes Eventual: for a short time the copies tell different stories
x: 0, 50 ms, 100 ms, 150 ms, 200 ms
lane Dallas :: 0-0.8 10 likes; 0.8-4 11 likes:ok
lane Paris :: 0-2 10 likes; 2-4 11 likes:ok
lane Delhi :: 0-3 10 likes; 3-4 11 likes:ok
mark 0.8: a like
mark 3: all equal again
::

Every step of this ladder, with a picture of what can go wrong on it: [Consistency models](consistency-models.html).

## Consensus: how do machines agree?
Who is the leader? Was this order saved? A group of machines must give **one** answer, although some may be dead. The trick is always the same: **a majority**. Two majorities always share at least one machine, so they cannot decide two different things.

::cells Any two majorities of five share at least one machine
row Majority 1: 1:cool, 2:cool, 3:cool, 4, 5
row Majority 2: 1, 2, 3:ok, 4:ok, 5:ok
::

::stack How many may die?
cols: Machines | Majority | May be dead
{plain} 3 | 2 | 1
{good} 5 | 3 | 2
{plain} 4 | 3 | 1, so a fourth one does not help
{plain} 7 | 4 | 3
::

That is why such groups have 3 or 5 members, never 2 or 4.

### Raft, step by step
**Raft** is the best known method. It is used in etcd, CockroachDB and many others. (The older one is **Paxos**.) Each machine is always in one of three states:

::flow The three states of a machine in Raft
Follower:s@0,0 | Candidate:w@1,0 | Leader:ok@2,0
Follower > Candidate: hears nothing from a leader
Candidate +> Leader: gets a majority of votes
::

**1. Choosing a leader.** The leader sends a sign of life all the time. If a follower hears nothing for a moment (a random time, so that not all wake up together), it asks for votes.

::seq The election
Machine 2 | Machine 1 | Machine 3
0: no sign of life, term 5 begins, I vote for myself
0>2: vote for me in term 5?
2+>0: yes, you get my vote
0x>1: vote for me? || machine 1 is dead
0+: 2 of 3 votes: I am the leader
0>2: sign of life, term 5
::

The **term** is a number that grows with each election. Each machine votes only once per term. If an old leader comes back, it sees the larger number and becomes a follower.

**2. Saving something.** Every change goes through the leader and counts as soon as a majority has it.

::seq One change with three machines
App | Leader | Follower 1 | Follower 2
0>1: x = 7
1>2: write down: x = 7
1>3: write down: x = 7
2+>1: written
1+: 2 of 3 have it: decided
1+>0: done
3~>1: written || may come later
::

**3. The group is torn apart.** Only the side with the majority goes on.

::flow Five machines, the line breaks
Machine 1, old leader:bad@0,0 | Machine 2:x@0,1
Machine 3, new leader:ok@2,0 | Machine 4:s@2,1 | Machine 5:s@3,0
zone Only 2: stands still@0,0,0,1
zone 3 of 5: goes on@2,0,3,1
::

All the details, drawn step by step, are in [consensus](consensus.html).

> tip: You do not build this yourself|In an interview say: "the leader is chosen with etcd or ZooKeeper". These are small, very careful stores that use such a method inside. They are made for a little important data (who is leader, settings, locks), not for your photos.

## What do I choose?
::stack Decide per feature, not for the whole app
cols: Feature | Choice | Why
{hot} Payment, balance | Correct | Wrong money is worse than a short break
{hot} Last ticket, unique user name | Correct | Cannot be sold or given twice
{good} Likes, views, feed | Reachable | Nobody minds a number that is 2 seconds old
{good} Shopping cart | Reachable | Always accept, merge later, check at the payment
{tcp} Own profile | Read your own writes | The user must see what was just saved
::

## The official words
| They say | It means |
| **Network partition** | The line between machines is cut, but both sides still run |
| **Quorum** | More than half of the machines must agree |
| **Stale read** | An answer that is already old |

!! P is not a choice, networks fail. During a failure I choose between correct and reachable, and I choose it per feature.
!! On a normal day the choice is between quick and correct (PACELC).
!! Agreement needs a majority. With 5 machines 2 may die. I use etcd or ZooKeeper instead of building it.

?? What does the C in CAP mean, and what in ACID?
CAP: all copies show the same newest value. ACID: the rules of the tables are kept.
?? Is a database "CA" possible?
Only on one single machine. As soon as there is a network, the line can break.
?? Why do groups have 3 or 5 members and not 4?
4 machines need 3 votes, so only 1 may die, the same as with 3 machines. The fourth costs money and gains nothing.
?? What does "eventually consistent" mean?
If no new changes arrive, all copies become equal after a while. Usually that takes milliseconds to seconds.
?? In Raft, when is a change safe?
When a majority of the machines has written it down.
