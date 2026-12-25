title: Paxos: agreeing with lost letters
sum: The classic recipe by which several machines choose exactly one value, although messages get lost and machines fall over. Told as a story with numbers.
words: paxos basic paxos multi paxos proposer acceptor learner prepare promise accept accepted proposal number quorum majority livelock dueling proposers chubby spanner cassandra lightweight transactions fast paxos
---
Five friends want to choose **one** restaurant for Friday. They write only letters. Letters get lost or come late, and sometimes a friend sleeps through half a day. In the end all must name the same restaurant, and it must never change again. That is Paxos. Leslie Lamport invented it, and it is famous for being hard to understand. The idea itself is small.

::flow Three roles (one machine may play all of them)
Proposer:hl@0,1
Voter 1:s@1,0 | Voter 2:s@1,1 | Voter 3:s@1,2
Learner:ok@2,1
Proposer > Voter 1
Proposer > Voter 2
Proposer > Voter 3
Voter 1 ~> Learner
Voter 2 ~> Learner
Voter 3 ~> Learner
::

- **Proposer:** suggests something. There can be several at once.
- **Voter** (acceptor): says yes or no and **writes down** what was promised.
- **Learner:** wants to know the result.

## Two simple ideas that fail
**Only one voter.** Quick, but if this one sleeps, nobody knows anything.

**Each voter takes the first proposal that arrives:**

::cells Five voters, three proposals, no majority
row Voters: Italian:cool, Italian:cool, Thai:ok, Thai:ok, Greek:warm
note: 2, 2 and 1. Three votes are needed. Nobody may change their mind, so it stays like this for ever
::

So voters must be allowed to change. But then a choice that is already made could be changed again. Paxos solves exactly this.

## The trick: numbers, and first ask
Each proposal has a number, and everybody uses different ones (5.A, 6.B ...). Two rounds follow:

::steps The two rounds
Prepare | "I come with number 5. Have you already said yes to something?"
Promise | "I will not listen to anything below 5 any more. And: I have not said yes to anything yet"
Accept | "Then please vote for: Italian, number 5"
Accepted | "Yes" (only if no higher number has come in the meantime)
::

When **more than half** have said yes in the second round, the value is chosen. For ever.

::seq The simple case
Anna (proposer) | Voter 1 | Voter 2 | Voter 3
--- Round 1
0>1: prepare 5
0>2: prepare 5
0x>3: prepare 5
1+>0: promise 5, nothing yet
2+>0: promise 5, nothing yet
--- Round 2: two of three are enough
0>1: accept 5, Italian
0>2: accept 5, Italian
1+>0: yes
2+>0: yes
::

## The heart of it: the second one must follow
Now Ben comes. He has heard nothing of all this and wants Thai. He takes a higher number.

::seq Ben wants Thai and still proposes Italian
Ben | Voter 2 | Voter 3
0>1: prepare 6
0>2: prepare 6
1+>0: promise 6. I said yes to Italian (5)
2+>0: promise 6, nothing yet
0: somebody has already said yes to Italian, so I must take that
0>1: accept 6, Italian
0>2: accept 6, Italian
1+>0: yes
2+>0: yes
::

The rule: **if one of the answers names a value, you must propose this value** (the one with the highest number), not your own. So a choice, once made, only gets stronger.

### Why does Ben always hear of it?
::cells Two groups of more than half always share somebody
row Anna asked: V1:ok, V2:hot, V3, V4, V5:ok
row Ben asked: V1, V2:hot, V3:cool, V4:cool, V5
note: 3 of 5 and 3 of 5 make 6. There are only 5, so at least one was in both
::

## Two stubborn people
::seq They overtake each other for ever
Anna | Voters | Ben
0>1: prepare 5
1+>0: promise 5
2>1: prepare 6
1+>2: promise 6
0>1: accept 5
1=>0: no, I promised 6
0>1: prepare 7
1+>0: promise 7
2>1: accept 6
1=>2: no, I promised 7
::

Nothing wrong is chosen, but also nothing at all. The cure: wait for a random time before you try again. Or better: choose **one** proposer, and all send their wishes there.

## Promises must be written down
A voter that promises 6, falls over and forgets it, might say yes to 5 afterwards. Then two different values could win. So each promise goes to the disk **before** the answer is sent.

## Many decisions in a row: Multi-Paxos
One value is not enough. A database needs a long list: change 1, change 2, change 3 ... One Paxos per line. The first round would be the same each time, so a leader does it **once for all lines**. After that, one round is enough for each change.

::cells One list, one decision for each line
row Line: 1, 2, 3, 4, 5
row Chosen: x = 5:ok, y = 2:ok, ?:hot, z = 9:ok, x = 7:ok
ptr 2: a hole after a crash
::

If a leader dies, holes can remain. The new leader asks: "Did anybody say yes to something in line 3?" If so, it finishes this. If not, it fills the line with "do nothing".

## Paxos or Raft?
::stack Two recipes for the same thing
cols: | Paxos | [Raft](raft.html)
{plain} Invented | 1989 | 2014
{plain} Idea | One value, then many in a row | A whole list from the beginning
{plain} Leader | Helpful, not required | Always one
{plain} Holes in the list | Possible | Never
{plain} Easy to build? | Hard, much is left open | Easier, each step is described
{plain} Used in | Google Chubby and Spanner, Cassandra ("only if not exists") | etcd, Consul, CockroachDB
::

In an interview you do not have to draw Paxos. Say what it does, name the majority, and explain Raft if somebody wants details.

## The official words
| They say | It means |
| **Ballot (proposal number)** | The number that decides who is newer |
| **Livelock (dueling proposers)** | Two outbid each other for ever and nothing is decided |

!! Paxos lets a group choose one value safely, even if messages are lost and some machines fail.
!! First you ask for a promise with a number, then you ask for the vote. A majority in the second round decides.
!! If a voter has already accepted a value, the next proposer must take that value. So a decision never changes.
?? Why does one round of voting not work?
The votes can split so that nobody has more than half, and then nobody may change any more.
?? What exactly does a voter promise?
Not to say yes to any proposal with a smaller number.
?? Ben wants Thai but hears that one voter has accepted Italian. What does he propose?
Italian, with his own higher number.
?? Why do two majorities always overlap?
Together they are more than all voters, so at least one belongs to both.
?? What is saved by Multi-Paxos?
The first round. A leader does it once, and then each change needs only one round.
