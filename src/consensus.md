title: How machines agree: votes, leaders and Raft
sum: Five machines must have one opinion, although some of them die and the network breaks. The trick is a majority. Drawn step by step.
words: consensus raft paxos leader election split brain quorum majority term heartbeat log replication etcd zookeeper zab consul kraft follower candidate commit index
---
Many systems need **one** boss: one database leader that takes the writes, one worker that runs the nightly job. But who decides who the boss is, when the old one dies? And what if two believe it at the same time?

::flow Split brain: the network is cut, and suddenly there are two leaders
Client 1:c@0,0 | Leader A:bad@1,0
Client 2:c@0,1 | Leader B:bad@1,1
Client 1 => Leader A: price = 10
Client 2 => Leader B: price = 20
zone Left half@1,0,1,0
zone Right half@1,1,1,1
::

When the network is whole again, which price is right? Nobody can say. This must never happen.

> ex: A village without a mayor|Five people elect a mayor. Three votes are enough. There can never be two mayors, because two groups of three out of five people always have one person in common, and nobody votes twice.

## The trick: more than half
::cells Five machines, and the network is cut between 2 and 3
row Machines: 1:hot, 2:hot, 3:ok, 4:ok, 5:ok
brace 0-1: only 2: may not decide anything
brace 2-4: 3 of 5: may go on
::

The small side stops working (it would rather say nothing than something wrong). The large side goes on. This is the "C" of [CAP](cap.html).

::tables How many machines may die?
[machines] all, majority, may_fail
3, 2, 1
4, 3, 1 !dim
5, 3, 2 !ok
7, 4, 3
::

That is why you always see 3 or 5 of them: a fourth machine costs money but does not allow a second failure.

## What does "agree" mean exactly?
::steps Four promises
Everybody ends with the same value | never 10 here and 20 there | agreement
Somebody really proposed this value | nobody invents one | honesty
What is decided stays decided | no "sorry, we changed our mind" | final
It comes to an end | as long as a majority is alive and can talk | progress
::

One agreed value is not enough for a database. So the machines agree on a whole **list** of commands, line by line. If everybody carries out the same list in the same order, all have the same data in the end.

::flow The same list gives the same result
Agreed list:hl@1,0
Machine 1: x = 7:db@0,1 | Machine 2: x = 7:db@1,1 | Machine 3: x = 7:db@2,1
Agreed list > Machine 1: x = 7
Agreed list > Machine 2: x = 7: x = 1, x = 4, x = 7
Agreed list > Machine 3: x = 7
::

## Raft: a recipe everybody can follow
There are several recipes for this ([Paxos](paxos.html) is the famous old one). **Raft** was made to be easy to understand. Here is the short version, and [here](raft.html) the long one with every detail. Each machine is in one of three states:

::flow Three states
Follower:s@0,0 | Candidate:w@1,0 | Leader:ok@2,0
Follower > Candidate: silence
Candidate +> Leader: majority
Leader ~> Follower: sees a newer term
::

### 1. "I am alive"
The leader sends a small sign of life to all others, about every 50 to 100 ms. This is a **heartbeat**.

::seq The leader dies, and somebody notices
Leader 1 | Machine 2 | Machine 3
0~>1: I am alive
0~>2: I am alive
0!: dead
wait 1: 180 ms of silence
1: I want to be leader
::

Each follower waits a **random** time (150 to 300 ms). So usually one wakes up first, and not all at once.

### 2. The election
Each election gets a new number, the **term** (like "the second period of office").

::seq Machine 2 becomes leader for term 2
Machine 2 | Machine 3 | Machine 4 | Machine 5
0: term 2, I vote for myself
0>1: vote for me in term 2?
0>2: vote for me in term 2?
0>3: vote for me in term 2?
1+>0: yes
2+>0: yes
0+: 3 of 5, I am the leader
0~>1: I am alive, term 2
::

Two rules keep it safe:
1. Everybody votes only **once** per term.
2. Nobody votes for a candidate that knows **less** than they do. So the new leader always has all the confirmed data.

If two begin at the same time, the votes may be split, 2 and 2. Then nobody wins, they wait a random time again, and try with term 3.

### 3. The old leader comes back
::seq "Your time is over"
Old leader (term 1) | Machine 3
0>1: I am alive, term 1
1=>0: we are already in term 2
0: then I am a follower now
::

The higher term always wins. This is how split brain is avoided.

## How a write is agreed
All changes go into a list, the **log**. A change counts only when a majority has it.

::seq Setting x = 5 with three machines
Client | Leader | Machine 2 | Machine 3
0>1: x = 5
1: writes it into its log
1>2: write x = 5
1>3: write x = 5
2+>1: have it
1+: 2 of 3 have it, so it counts
1+>0: done
3~>1: have it (a bit later)
::

The slowest machine does not hold anybody up. And if the leader dies now, at least one of the others knows `x = 5`, and only such a machine can win the election.

::cells The logs of five machines. Confirmed is what at least three have
row Leader: x=1:ok, y=2:ok, x=5:ok, z=9:warm
row Machine 2: x=1:ok, y=2:ok, x=5:ok, z=9:warm
row Machine 3: x=1:ok, y=2:ok, x=5:ok
row Machine 4: x=1:ok, y=2:ok
row Machine 5: x=1:ok
brace 0-2: confirmed
::

Machine 4 and 5 are behind. The leader sends them the missing lines until all are equal. `z=9` is only on two machines: it is not confirmed yet and could still be lost.

## What does it cost?
Each write must travel to a majority and back.

::bars One agreed write takes about
In one building | 1 ms | 1 | good
Three buildings in one city | 2 to 3 ms | 2.5 | good
Three continents | 100 to 200 ms | 150 | hot
::

So you do not put everything through it. You use it for **small, important** things.

::stack Who uses it, and for what?
cols: Product | Recipe | Used for
{good} **etcd** | Raft | The memory of Kubernetes: what should run where
{tcp} **ZooKeeper** | ZAB (similar) | Who is alive, who is leader, locks
{eth} **Kafka** (newer) | Raft | Which machine leads which partition
{app} **CockroachDB, Spanner** | Raft, Paxos | One small group per shard, so that the data itself is agreed
::

### Do I need it here?
::stack Take it only where a mistake would be terrible
cols: Question | Agreement needed?
{hot} Who is the leader? | Yes. Two would destroy data ([split brain](split-brain.html))
{hot} Who holds the lock? | Yes
{hot} Which machine has which part of the data? | Yes
{good} How many likes has this photo? | No. A bit late or a bit wrong is fine
{good} Who is alive? | Mostly no: [gossip](gossip.html) is cheaper
::

## And if a machine lies?
All this expects that a machine either works or is silent. It never lies. Inside one company that is a fair guess. But if strangers take part, one of them can tell A "yes" and B "no".

::flow One liar in the group
Liar:bad@0,0 | Machine A:s@2,0
Machine B:s@2,1
Liar => Machine A: the value is 10
Liar => Machine B: the value is 20
Machine A <> Machine B: what did it tell you?
::

Then a simple majority is no longer enough. To stand 1 liar you need 4 machines, for 2 liars 7 (always 3 times the liars, plus 1), and many more messages. Books call this **Byzantine** faults. Blockchains need it, your normal database does not.

> tip: In practice|You hardly ever write this yourself. You say: "I let etcd (or ZooKeeper) choose the leader." But you should be able to explain why 3 or 5 machines, and why a majority.

## The official words
| They say | It means |
| **Quorum (majority)** | More than half. Two of them always share one machine |
| **Safety, liveness** | Nothing wrong happens, and something happens at all |
| **Replicated state machine** | The same steps in the same order give the same state everywhere |
| **Replicated log** | The list of steps that all copies hold |
| **Commit index** | Up to here everything is fixed |
| **FLP** | The proof that no method can always be sure to finish, if a machine may die |
| **etcd, Consul, ZooKeeper, KRaft** | Programs that have it built in |

!! A majority can exist only once, so there can never be two leaders in the same term.
!! With 5 machines I can lose 2. An even number brings nothing.
!! Consensus costs a round trip to the majority, so I use it for small, important data: who is leader, settings, locks.

?? What is split brain?
Two parts of a system are cut off from each other and both think they are in charge. Then the data goes two different ways.
?? How many machines may fail in a group of 7?
Three. Four are still a majority.
?? Why do followers wait a random time before an election?
So that not all of them start at the same moment and split the votes.
?? What happens when an old leader comes back?
It sees a higher term number, gives up at once and becomes a follower.
?? When is a write confirmed in Raft?
When a majority of the machines has it in their log.
