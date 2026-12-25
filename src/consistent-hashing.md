title: Consistent hashing: adding a machine without moving everything
sum: How a key finds its machine, why the simple way breaks when a machine comes or goes, and how the ring keeps almost everything in place.
words: consistent hashing hash ring modulo virtual nodes vnodes rebalancing rendezvous hashing jump hash clockwise replication distributed cache cassandra dynamo binary search partition key k/n
---
You have a million things to remember and five machines to keep them. For each thing you must be able to say **which machine has it**, quickly, and always with the same answer. And when a machine is added or dies, as few things as possible should move.

> ex: Coats at a party|There are 5 rooms for coats. The rule is "last digit of your ticket, shared out over 5 rooms". Then a sixth room opens and the rule becomes "over 6 rooms". Now almost every coat hangs in the wrong room, and somebody must carry them all night. A better rule moves only the few coats that go into the new room.

## The simple way: hash and modulo
A [hash function](clever-structures.html) turns a key into a number that looks random, always the same for the same key. Divide it by the number of machines, and the rest is the machine.

::cells hash modulo 5
row Key: anna, ben, cara, dev, eva, finn
row Hash: 31, 48, 12, 77, 90, 64
row Machine: 1:cool, 3:warm, 2:ok, 2:ok, 0:hot, 4:new
note: 31 divided by 5 is 6, and 1 is left over. So anna lives on machine 1.
::

That is quick and spreads well. As long as the number of machines never changes, it is perfect.

## What happens when a machine is added
Now there are 6 machines, and everybody divides by 6:

::cells The same keys, but now modulo 6. Red ones must move
row Key: anna, ben, cara, dev, eva, finn
row Before: 1, 3, 2, 2, 0, 4
row Now: 1:ok, 0:hot, 0:hot, 5:hot, 0:ok, 4:ok
::

Here three of six move. With many keys it is worse: from 5 to 6 machines, **5 of 6 keys move (83%)**. If this is a cache, five of six questions suddenly find nothing, and all of them run to the database at the same moment. If it is a database, terabytes must be copied through the network. And the same happens when one machine **dies**, which you did not even choose.

## The ring
The idea: do not divide by the number of machines at all. Put the machines **and** the keys on the same circle.

1. Take a circle with numbers, say from 0 to 359, like degrees. (Real ones go up to about 4 billion, some much further.)
2. Hash the name of each machine. The result is its place on the circle.
3. Hash each key. That is its place.
4. A key belongs to the **first machine you meet when you walk clockwise**.

::ring Four machines, five keys. Each key walks clockwise
nodes: A@40, B@130, C@220, D@310
keys: k1@10>A, k2@70>B, k3@160>C, k4@200>C, k5@330>A
::

k5 sits at 330. Clockwise there is no machine until the end of the circle, so it goes on at 0 and meets A at 40. The circle has no end.

| Machine | Its place | It owns everything from ... to |
| A | 40 | 311 to 359, and 0 to 40 |
| B | 130 | 41 to 130 |
| C | 220 | 131 to 220 |
| D | 310 | 221 to 310 |

## A machine joins
E comes to place 180. It stands between B and C. Only the keys between 131 and 180 change their owner, and all of them come from **one** machine, C.

::ring E is new. Only k3 moves
nodes: A@40, B@130, E@180, C@220, D@310
keys: k1@10>A, k2@70>B, k3@160>E, k4@200>C, k5@330>A
new: E
::

## A machine dies
B is gone. Its keys walk on to the next machine. Nobody else notices.

::ring B is gone. Only k2 moves
nodes: A@40, C@220, D@310
keys: k1@10>A, k2@70>C, k3@160>C, k4@200>C, k5@330>A
gone: B@130
::

## How many keys move?
On average the keys divided by the number of machines, K / N:

::bars From 9 to 10 machines, with 1 million keys
Modulo | about 900,000 move | 900 | hot
The ring | about 100,000 move | 100 | good
::

You cannot do better than that: the new machine must get its tenth from somewhere.

## The weak side: uneven pieces
Hashing puts the machines at random places. With few machines, some pieces of the circle are large and some small:

::ring Bad luck: A gets more than half of the circle
nodes: A@300, B@20, C@60, D@100
keys: k1@150>A, k2@200>A, k3@260>A, k4@40>C, k5@330>B
::

And there is a second problem: when a machine dies, its **whole** load falls on one neighbour. That one may fall too.

## The cure: each machine stands on the ring many times
These extra places are called **virtual nodes**. The machine A is hashed as "A-1", "A-2", "A-3" and so on, often 100 to 200 times.

::ring Three machines, three places each: small mixed pieces
nodes: A1@15, C1@50, B1@85, A2@125, B2@165, C2@210, A3@245, C3@290, B3@330
keys: k1@30>C1, k2@100>A2, k3@180>C2, k4@270>C3
::

::stack What virtual nodes change
cols: | One place each | Many places each
{plain} Size of the pieces | Very different | Nearly the same
{plain} A machine dies | One neighbour gets everything | All others get a little
{plain} A machine joins | It relieves one other | It relieves everybody a little
{plain} A machine twice as strong | Not possible | Give it twice as many places
{plain} Price | None | A longer list to keep
::

## How it looks in code
No circle is drawn anywhere. It is a **sorted list of numbers**, and the search is a [binary search](indexes.html): "the first number that is not smaller than mine".

```
import bisect, hashlib

def place(text):                       # text -> a number on the circle
    return int(hashlib.md5(text.encode()).hexdigest()[:8], 16)

class Ring:
    def __init__(self, machines, copies=100):
        self.owner = {}                # place -> machine
        for m in machines:
            for i in range(copies):
                self.owner[place(f"{m}-{i}")] = m
        self.places = sorted(self.owner)

    def find(self, key):
        i = bisect.bisect_left(self.places, place(key))
        if i == len(self.places):      # behind the last one:
            i = 0                      # go on at the start
        return self.owner[self.places[i]]

ring = Ring(["A", "B", "C"])
print(ring.find("anna"))               # always the same machine
```

With 10 machines and 100 places each the list has 1,000 numbers. A search takes about 10 steps, so it costs next to nothing compared with asking over the network.

## Copies on the ring
Databases such as Cassandra and DynamoDB keep each key three times. They simply **walk on**: the first machine clockwise has the main copy, the next two **different** machines have the others.

::cells Walking on from a key at 100, and skipping machines we already have
row Places after it: A2 at 125, A3 at 140, B2 at 165, C2 at 210
row Machine: A:ok, A:dim, B:ok, C:ok
row What it is: copy 1, skip, copy 2, copy 3
note: Two places of the same machine would be no second copy. If that machine dies, both are gone.
::

## Other ways with the same goal
| Way | How it works | Good for |
| Ring | The first machine clockwise | Machines come and go: caches, Cassandra, DynamoDB |
| Rendezvous hashing | Calculate a score for every machine and take the highest | Few machines. Very simple, no list to keep |
| Jump hash | A short formula gives the number | Numbered shards that only grow at the end |
| [Fixed slots](sharding.html) | Many small boxes, and a list says which machine has which box | Redis Cluster, and when people want to decide by hand |

> warn: What it cannot do|It shares out the **keys** evenly, not the **work**. If one key is asked for a million times per second, its machine is in trouble, ring or no ring. That is a [hot key](hot-keys.html), and it needs its own cure.

## The official words
| They say | It means |
| **Virtual node (vnode)** | One machine stands on the ring at many places, so that the shares become equal |
| **Rebalancing** | Moving keys when a machine comes or goes |
| **Replication factor** | How many machines keep a copy of each key: the next ones on the ring |
| **Partition** | The keys that belong to one machine |
| **Hash ring** | The circle of all possible hash values |

!! With modulo, changing the number of machines moves almost all keys. With the ring only about K / N keys move.
!! Virtual nodes make the pieces even, spread the load of a dead machine over all others, and let strong machines take more.
!! Inside it is a sorted list and a binary search, so finding the owner is almost free.
?? Who owns a key on the ring?
The first machine you meet clockwise from the place of the key.
?? 1 million keys, 20 machines, and one more joins. About how many keys move?
About 1,000,000 / 21, so a bit less than 50,000. With modulo it would be more than 950,000.
?? Why does each machine get many places on the ring?
So that the pieces are nearly the same size, and the load of a dead machine is spread over all others.
?? When you look for the second and third copy, what do you have to skip?
Places that belong to a machine that already holds a copy.
?? Does consistent hashing help against one very popular key?
No. That key still lives on one machine. You need copies of it or a small cache in front.
