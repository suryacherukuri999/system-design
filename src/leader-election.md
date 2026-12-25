title: Choosing a leader
sum: One machine must give the orders, but it can die at any time. The old recipes, why they fail when the network breaks, and how it is really done today.
words: leader election bully algorithm ring algorithm zookeeper ephemeral sequential znode etcd lease compare and swap coordination service kubernetes kafka controller mongodb redis sentinel safety liveness failover single point
---
Five workers do the same thing. But the bill for the month may be written only **once**. So one of them must be the boss. Which one? And what if the boss falls over at 3 in the morning?

> ex: The tour guide|In a group of tourists one carries the flag. If the guide gets lost, the others must agree on a new one, quickly. And there must not be two flags, otherwise the group splits.

::flow What a leader is for
Leader:hl@1,0
Worker 1:s@0,1 | Worker 2:s@1,1 | Worker 3:s@2,1
Leader > Worker 1: pictures 1 to 100
Leader > Worker 2: pictures 101 to 200
Leader > Worker 3: pictures 201 to 300
::

Typical jobs: hand out work, start the nightly job exactly once, take all writes of a database.

## Two promises
::stack Every recipe is measured by these
cols: Promise | In other words | If it is broken
{hot} **Safety** | Never two leaders at the same time | Two bills, [damaged data](split-brain.html)
{eth} **Liveness** | After a failure there is a new one soon | Everything stands still
::

If you cannot have both, take the first. A minute without a leader is annoying. Two leaders are expensive.

## When does an election start?
When the [heartbeat](heartbeats.html) of the leader is missing. But you never know for sure if it is dead or only slow. Everything difficult comes from this.

## An old recipe: the loudest wins (bully)
Each machine has a number. The highest one that lives is the leader.

::seq Machine 5 is dead, and 2 notices it
Machine 2 | Machine 3 | Machine 4 | Machine 5
0>1: election!
0>2: election!
0x>3: election!
1>0: be quiet, I am higher
2>0: be quiet, I am higher
1>2: election!
2>1: be quiet, I am higher
2+>0: I am the leader
2+>1: I am the leader
::

## Another old one: in a circle (ring)
A list goes around the circle, everybody writes down their number, and in the end the largest is the leader.

::ring The list on its way
nodes: 1@0, 2@72, 3@144, 4@216, 5@288
keys: list@95>3
gone: 5
::

::steps Around the circle
2 begins | [2], and passes it on to 3
3 and 4 | [2, 3], then [2, 3, 4]. 5 does not answer, so 4 passes it on to 1
1 | [2, 3, 4, 1], and passes it back to 2
2 sees its own number | The round is complete. The largest is 4: a second round tells everybody
::

### Why nobody builds it like that today
::flow The network breaks, and the loudest wins twice
Left side^1, 2:s@0,0 | Broken line:x@1,0 | Right side^3, 4, 5:s@2,0
2 is leader:bad@0,1 | 5 is leader:bad@2,1
Left side^1, 2 -- Broken line
Broken line -- Right side^3, 4, 5
Left side^1, 2 => 2 is leader
Right side^3, 4, 5 => 5 is leader
::

Both recipes think: "who does not answer is dead". With a broken line that is wrong. And if the highest machine keeps falling over and coming back, there is a new election each time.

## The right way: more than half
Only who gets the votes of **more than half** becomes the leader. The left side with 2 of 5 cannot elect anybody. This is how [Raft](raft.html) does it.

## In daily life: ask somebody who can do it
You do not write that yourself. You take a small, very reliable service that already has a majority inside: **etcd**, **ZooKeeper** or Consul.

### With etcd: whoever writes first
::seq The key /leader exists only once
Worker 1 | etcd | Worker 2
0>1: /leader = 1, if empty, for 10 s
2>1: /leader = 2, if empty, for 10 s
1+>0: yes, you are the leader
1=>2: no, 1 has it
2: watch the key
0>1: still here, 10 s more || again and again
0!: falls over
1: 10 seconds are over, the key disappears
1>2: /leader is empty!
2>1: /leader = 2, if empty
1+>2: yes
::

### With ZooKeeper: take a number
Each one creates an entry. ZooKeeper gives it the next number, and the entry disappears by itself when its owner is gone. The smallest number is the leader.

::cells Each one watches only the one before
row Entries: worker-07:ok, worker-08, worker-09, worker-10
brace 0: leader
brace 1: watches 07
brace 2: watches 08
brace 3: watches 09
::

Why not all watch the first? Then a hundred would wake up at the same moment and storm ZooKeeper. This way only **one** wakes up.

## Leadership with an end date
The 10 seconds above are a **lease**. If the leader cannot extend it, it must stop working **by itself**, before the 10 seconds are over.

::lanes The leader must be more careful than the service
x: 0, 2 s, 4 s, 6 s, 8 s, 10 s, 12 s
lane Leader :: 0-4 works, tries to extend:ok; 4-6 has stopped:cool
lane etcd :: 0-5 keeps the key:warm; 5-6 free:ok
::

And a frozen leader that notices nothing? It can still send a write after its time. For this case each leader gets a growing number, and the storage refuses the smaller one. See [split brain](split-brain.html).

## Where it is used
| System | Who is chosen? |
| Kafka | A leader for each partition, and one controller for the whole cluster |
| MongoDB | One of the copies takes the writes. Usually a new one within about 12 seconds |
| Redis Sentinel | The watchers choose one of them, and that one makes a copy the new main server |
| Kubernetes | Of three copies of the controller only one works. It holds a lease |

## The price of a leader
- **Everything goes through one.** When it is full, it is full. The way out: many leaders, one for each part of the data.
- **A gap at each change,** from one second to half a minute.

So ask first if you need one at all. Often a [unique rule in the database](distributed-locks.html) is enough: "only one bill per customer and month".

## The official words
| They say | It means |
| **Bully algorithm, ring algorithm** | The highest number wins, or a list goes round |
| **Ephemeral sequential znode** | In ZooKeeper: the smallest number leads, and it vanishes with its owner |
| **Compare and swap (CAS)** | Write only if it is still what I saw |
| **Fencing token** | A growing number, so that an old leader is refused |
| **Failover time** | How long nobody leads |

!! A leader makes many things simple, but the choice must be safe: never two at the same time.
!! I do not write the election myself. I use etcd or ZooKeeper: whoever gets the key is the leader, for a limited time.
!! The leader has to extend its lease, and it stops by itself if it cannot.
?? Why does the bully recipe fail when the network breaks?
Each side thinks the others are dead and chooses its own leader.
?? What happens in etcd when the leader falls over?
It no longer extends its lease. The key disappears after some seconds, and the next one can write it.
?? Why does each worker in ZooKeeper watch only the one before?
So that only one wakes up when the leader is gone, not all at once.
?? Safety or liveness: which one do you give up in need?
Liveness. A short time without a leader is better than two leaders.
?? What is the main limit of a system with one leader?
All work goes through one machine. So large systems have one leader per part.
