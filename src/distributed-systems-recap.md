title: Many computers at once, all on one page
sum: What you win and what you pay when one program becomes many: lost messages, wrong clocks, dead servers, votes, and how old an answer may be.
words: distributed systems recap cap pacelc quorum eight fallacies clocks ntp lamport vector clock hybrid logical clock hlc failure detection heartbeat phi accrual gossip consensus flp paxos raft zookeeper etcd consistency linearizability eventual causal conflict resolution leader election lock fencing saga circuit breaker backpressure observability
---
One computer is easy: it works, or it does not. With many computers **a part** can be broken while the rest goes on. Almost everything on this page comes from that one sentence.

> ex: One cook, ten cooks|One cook knows everything about the soup. Ten cooks make more soup, but now they must talk. One did not hear the message, one has a watch that is slow, one has gone home without telling anybody.

::stack The deal
cols: You win | You pay
{good} More work than one machine can do | Messages get lost or come late
{good} One dies, the rest goes on | You often do not know *who* is dead
{good} A server near every user | Copies that are not the same for a moment
::

So use many computers only when one is really not enough. More: [what makes it hard](challenges-of-distribution.html).

## Eight things that people wrongly believe
::stack The eight fallacies
cols: You think | In truth
{warm} The network always works | Messages get lost. So: time limits, try again, [safe to repeat](idempotency.html)
{warm} A call takes no time | 0.5 ms next door, 200 ms to another continent
{warm} There is room for everything | Large answers fill the line
{warm} The network is safe | Encrypt inside too, check every caller
{warm} The network stays as it is | Servers come and go every hour
{warm} One person looks after it | Many teams, many companies
{warm} Sending is free | The cloud charges for traffic between zones and out
{warm} All machines are the same | Different systems, speeds, versions
::

## If the network is cut: CAP
::flow The line between two houses is cut
House A:db@0,0 | House B:db@2,0
Anna:c@0,1 | Ben:c@2,1
House A => House B: cut
Anna > House A: change
Ben > House B: read
::

Ben asks house B. It cannot know whether there is something newer. It has two choices:
- **Refuse** ("try later"): always correct, but not always there. For money and seats. (CP)
- **Answer with what it has**: always there, but maybe old. For likes and photos. (AP)

And on normal days, without a cut? Then the choice is **quick or correct** (that is the second half of the name *PACELC*). More: [CAP](cap.html).

## Votes: more than half
::cells 3 copies, write to 2, read from 2
row Copy: 1, 2, 3
row Written to: yes:ok, yes:ok, no:dim
row Read from: no:dim, yes:ok, yes:ok
note: 2 + 2 is more than 3, so at least one copy is in both groups. It has the new value.
::

In short: W + R > N. More: [copies without a leader](cassandra-dynamo.html).

## What time is it?
Every computer has its own clock, and they are a few milliseconds apart. "The later one wins" can delete the newer value.

::stack Four kinds of clocks
cols: Clock | Tells you | Lesson
{plain} **Wall clock**, corrected by NTP | The time, about right | [Clocks](clock-synchronization.html)
{tcp} **Lamport** | A number that grows with each message: an order for everything | [Lamport](lamport-timestamps.html)
{ip} **Vector clock** | Whether two changes knew about each other, or happened side by side | [Vector clocks](vector-clocks.html)
{good} **Hybrid** (HLC) | Real time plus a small counter: readable **and** never backwards | CockroachDB, YugabyteDB
::

::note A hybrid clock in one line
10:00:05.120 + 0 || normal: the real time
10:00:05.120 + 1 || the next event in the same millisecond
10:00:05.120 + 2 || my clock says 05.118, but I got a message from 05.120: I do not go back
::

## Is it dead, or only slow?
You cannot know. No answer can mean: dead, very busy, or the line is cut.

::stack How things break
cols: Kind | What you see
{plain} Stops | No answer any more
{warm} Slow | Answers, but too late. The worst kind, because everybody waits for it
{warm} Loses messages | Sometimes yes, sometimes no
{hot} Tells lies | Wrong answers, by a bug or by a thief. Rare inside a company
::

- **[Heartbeat](heartbeats.html):** "I am alive", every second. Three missing: probably dead.
- Better than yes or no: a **level of suspicion** that grows (*phi accrual*). It learns how regular the beats usually are.
- **[Gossip](gossip.html):** everybody tells a few others whom they have heard from. Works with thousands of servers.

::plot The suspicion grows with the silence
x: seconds since the last beat
y: suspicion
xt: 0=0, 1=1, 2=2, 3=3, 4=4
yt: 0=0, 4=4, 8=8, 12=12
line Beats come very regularly [hot]: 0 0, 1 0.3, 1.5 2, 2 5, 2.5 9, 2.8 12
line [dim]: 0 0, 1 0.3, 2 1.4, 3 4, 4 8
mark 2.4 8 l: here we call it dead
mark 3 4 r: network with hiccups
::

## Agreeing with each other
Who is the leader? Which order do the changes have? All must say the same, even if some die. That is **consensus**.

::seq A new leader by vote (Raft)
Server 1 | Server 2 | Server 3
0!: old leader, dies
1: heard nothing for 200 ms
1>2: vote for me, round 5
2+>1: yes
1+: 2 of 3, I am the leader of round 5
1>2: I am here (every 50 ms)
::

- 3 servers survive 1 death, 5 survive 2.
- [Paxos](paxos.html) came first, [Raft](raft.html) is the one people can understand.
- A famous proof (**FLP**) says: if messages may take any time, no method can promise to *always* finish. In practice everybody uses time limits, and very rarely a vote is repeated.
- You do not build this yourself. Take [ZooKeeper](zookeeper.html), etcd or Consul, and use it for few, small, important things.

## How old may an answer be?
::stack From strict to loose
cols: Promise | In plain words | Example
{hot} **Strong** (linearizable) | As if there were only one copy | Seats, money
{warm} **Same order for all** (sequential) | Maybe late, but nobody sees another order | Tables of settings
{ip} **Cause before effect** (causal) | An answer never appears before its question | Comments
{good} **One day the same** (eventual) | Copies may differ for a moment | Likes, views
::

The stricter, the slower. Choose it **per feature**, not for the whole system. More: [all levels](consistency-models.html).

### Two copies were changed at the same time
- The later one wins: simple, but one change is lost.
- Keep both, and let the program or the person decide.
- Special data types that can always be joined ([CRDT](crdts.html)), for example a set or a counter.

## Tools you will name
::stack Problem and tool
cols: Problem | Tool
{plain} Only one may do this job | [Leader election](leader-election.html), or a [lock](distributed-locks.html) with a growing number
{plain} One order touches three services | [Saga](saga.html): small steps, each with a way back
{plain} A slow service pulls everybody down | [Time limit and circuit breaker](retries-breakers.html)
{plain} More work comes than we can do | Say no early, or slow the senders down (*backpressure*)
{plain} Two leaders at once | More than half must agree, and old numbers are refused ([split brain](split-brain.html))
::

## Seeing into it
Three eyes: [logs](logging.html) (what happened), [metrics](metrics.html) (how much, how quick), [traces](tracing.html) (the way of one request through all services). Without them you are blind in a system of twenty parts.

## The official words
| They say | It means |
| **Quorum** | Enough copies agree, mostly more than half |
| **Failure detection** | Finding out that somebody is gone |
| **Linearizability** | As if there were only one copy |
| **Conflict resolution** | Making one out of two different states |
| **Fencing token** | A growing number that shuts an old leader out |
| **Observability** | You can tell from outside what goes on inside |

!! In a distributed system part of it can fail, and I cannot tell slow from dead. So everything has a time limit and is safe to repeat.
!! I choose the consistency per feature: strong for the seat, eventual for the view count.
!! For agreement I use a small group of 3 or 5 (ZooKeeper, etcd), not my own code.

?? What does CAP say in one sentence?
If the network between the copies is cut, you must choose: refuse some answers, or give answers that may be old.
?? N = 3, W = 2, R = 2. Why do you always see the last write?
The two groups overlap in at least one copy.
?? Why is "slow" worse than "dead"?
A dead server is noticed and left out. A slow one keeps everybody waiting.
?? What is special about a hybrid logical clock?
It shows nearly the real time and still never runs backwards, so it gives a good order.
?? How many servers do you need so that two may die?
Five, because three of five are still more than half.
