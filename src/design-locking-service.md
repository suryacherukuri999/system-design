title: Design a locking service
sum: 20,000 programs ask one small service: "May I?" It says yes to exactly one of them, takes the key back from the dead, and stays alive when a building burns.
words: design distributed lock service locking chubby etcd zookeeper lease ttl session keepalive fencing token raft consensus leader watch fair queue read write lock shared exclusive lock sharding
---
What a lock between machines is, why it needs an end, and what a ticket number is good for, is in the lesson about [distributed locks](distributed-locks.html). Read that one first. Here we build the service behind it.

> ex: The porter with the key board|In a large office all keys hang at the porter's desk. The porter writes down who has which key. Who does not call for a quarter of an hour has probably gone home, and the next one gets a key. The whole house trusts this one list. So the list must never be wrong.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{hot} Get a lock | Exactly one gets it. Never two
{plain} Give it back | Only the owner can do that
{plain} The owner dies | Free again after 15 seconds
{plain} Many want the same one | First come, first served
{hot} One of our machines dies | Work goes on after about 3 seconds, no lock is forgotten
::

If we ever have to choose, we would rather say **nothing** than say yes twice. (In the words of the [CAP lesson](cap.html): consistency first.)

## Rough numbers

::steps A very small service
Programs | 20,000, each holds about 5 locks | 100,000 locks
Memory | 100,000 × 200 bytes | 20 MB
Get and give back | | 5,000 per second
Signs of life | each program every 5 seconds | 4,000 per second
::

Everything fits into the memory of one small machine. So size is not the problem. Being right is.

## 1. Four things you can say

```http
POST /sessions                 { "ttl": 15 }
  201 { "session": 812 }

POST /locks/invoice-7          { "session": 812, "wait": 10 }
  200 { "ticket": 4711 }       yes, it is yours
  409 { "owner": 815 }         no, waited 10 seconds for nothing

PUT /sessions/812              I am still here
DELETE /locks/invoice-7        { "session": 812 }
```

::tables All the service has to remember
[sessions] number, program, alive until
812, worker-1, 10:00:15
815, worker-2, 10:00:12
op owner
[locks] name, owner, ticket
invoice-7, 812, 4711
report-3, 815, 4690
::

## 2. One sign of life for all locks
A program with 5 locks could say "still here" for each of them. But if it lives, all five are fine, and if it is dead, all five must go. So the sign of life belongs to the program. That is called a **session**.

::bars Signs of life per second
One for each lock | 20,000 | 20000 | hot
One for each program | 4,000 | 4000 | good
::

When a session ends, the service gives back all its locks in one step.

## 3. One list decides who was first
If the list lay on one machine, it would be gone with this machine. If it lay on two, both could say yes when the cable between them breaks ([split brain](split-brain.html)). So we take **five** machines with a [leader](raft.html). Something only counts when three of the five have written it down.

::cells The leader puts all wishes into one line. The place in the line is the ticket
row Line: 4709, 4710, 4711, 4712, 4713
row Who: 815, 820, 812:ok, 815:hot, 812
row Wish: free a-2, lock b-9, lock i-7:ok, lock i-7:hot, alive
note: 812 stands before 815. So 812 gets i-7 (invoice-7), and 815 has to wait
::

This solves two things at once:
- Two programs ask in the same millisecond. In the list one of them stands first, on all five machines.
- The number of the line only goes up. So we have the **ticket number** for nothing. The storage uses it to refuse a program that was frozen and comes back too late.

## 4. Five machines, three buildings

::cells Building A burns: three of five are left
row Building: A:hot, A:hot, B, B, C
row Machine: leader:hot, 2:hot, 3:ok, 4:ok, 5:ok
::

Three are more than half, so they choose a new leader and go on. If a building had three of the five, its fire would stop everything. So never put a majority into one place.

Reading is a trap as well: a leader that has been cut off may not know that there is already a new one. So before each answer it must be sure that it still leads. It either asks the others, or it has their promise for the next seconds.

## 5. Whose clock counts?
"Until 10:00:15" means nothing if two machines have [different clocks](clock-synchronization.html). So nobody sends clock times around. Only the leader measures, with its own stopwatch: "15 seconds since the last sign of life".

And if the leader dies? The new one does not know how long ago the last sign was. So it is generous, and gives everybody fresh 15 seconds.

::lanes Too long does no harm, too short would be a disaster
x: 0 s, 5 s, 10 s, 15 s, 20 s, 25 s, 30 s
lane Leader 1 :: 0-1.6 leads:cool
lane Leader 2 :: 2.2-6 leads:cool
lane Old end :: 1-4 last sign at 5 s, so until 20 s:dim
lane New end :: 2.2-5.2 everybody gets fresh 15 s:ok
mark 1.6: dies
mark 2.2: next
::

The program is careful in the other direction: if it has heard nothing for 10 seconds, it stops its work by itself. 10 is less than 15, so it stops **before** somebody else can get the lock.

## 6. Waiting in line
200 programs want the same lock. If each asks once per second "is it free now?", that is a lot of noise. If we wake all 200 when it gets free, 199 have run for nothing. So the service keeps a queue and wakes only the next one.

::seq Only the next one hears about it
Worker 1 | Lock service | Worker 2 | Worker 3
2>1: lock i-7, I wait
3>1: lock i-7, I wait
1: queue: worker 2, worker 3
wait 0: worker 1 dies, no more signs of life
1!: 15 s over, take it back
1+>2: yours, ticket 4760
1: queue: worker 3
::

The answer simply stays open until it is their turn ([long polling](long-polling.html)). And because the queue is in the list of all five machines, nobody loses their place when the leader changes.

## 7. Reading together, writing alone
Ten programs may read the same file at the same time. But who writes wants to be alone. So there are two kinds: a **shared** lock and an **exclusive** one.

::lanes Readers share, the writer is alone
x: 0 s, 1 s, 2 s, 3 s, 4 s, 5 s, 6 s
lane Anna :: 0-2.5 reads:ok
lane Ben :: 1-3 reads:ok
lane Cara :: 1.5-3 waits:dim; 3-4.5 writes:hot
lane Dev :: 2-4.5 waits behind Cara:dim; 4.5-6 reads:ok
::

Look at Dev: he only wants to read, and at second 2 only readers are inside. Still he has to wait. Otherwise new readers would come again and again, and Cara would never get her turn.

Who needs two locks takes them always in the same order, for example by the alphabet. Otherwise two programs may wait [for each other](double-booking.html) forever.

## 8. A good library does the careful part
Most mistakes happen in the program that uses the lock. So we give everybody a small library:

::steps What the library does by itself
Asks for the lock | and tries again after a random pause if nobody answers
Says "still here" | in the background, every 5 seconds | not when the program hangs
Warns | after 10 seconds without an answer: stop working! | before the 15 are over
Sends the ticket along | with every write to the storage
Gives the lock back | also when the program ends with an error | so nobody waits 15 s
::

## 9. If five machines are not enough
Every change goes through one leader. One group can do some 10,000 per second. For more we do not add machines to the group, that would make it slower (more must agree). We build **more groups**, and the name of the lock decides which one.

## The whole picture

::flow Each group is five machines with a leader of its own
Program with library:c@0,1 | hash of the name:s@1,1
Group 1:hl@2,0 | Group 2:hl@2,1 | Group 3:hl@2,2
Storage checks ticket:db@0,2
Program with library > hash of the name
hash of the name ~> Group 1
hash of the name > Group 2
hash of the name ~> Group 3
Program with library > Storage checks ticket
::

## When something fails
| What breaks | What happens |
|---|---|
| One or two of five machines | The others go on. If the leader was among them, there is a pause of about 3 seconds |
| Three of five | Nobody gets a new lock until one is back. Better nothing than two owners |
| The line to a program | It stops after 10 seconds, and its locks are free after 15 |
| A slow disk at the leader | Every line waits for the disk. So these machines get their own quick SSDs, and nothing else runs there |
| Our whole service | Programs keep what they have for a few seconds, then stop. So use locks only where they are really needed |

## The official words
| They say | It means |
| **Consensus (Raft)** | More than half must have it |
| **Keepalive (session)** | The sign that renews the time |
| **Watch** | "Tell me when it is free" |
| **Herd effect, fair queue** | All wake up at once, or only the next one |
| **Chubby, etcd, ZooKeeper** | Three that are often named |

!! "The state is tiny, so I keep it in memory and replicate it with Raft over five nodes in three zones. A lock counts only after a majority has it."
!! "Locks belong to a session with a lease of 15 seconds. The client stops itself after 10, so it always gives up before the server gives the lock away."
!! "The log index is my fencing token. It only grows, and the storage refuses writes with an older token."

?? Why five machines and not one strong one?
If one dies, its list is gone. With five, three always have every line, so two may die.
?? Where does the ticket number come from?
It is the number of the line in the common list. Lines only get added, so the number only goes up.
?? A new leader does not know when the last sign of life came. What does it do?
It gives everybody a fresh 15 seconds. A lock that is held a bit too long does no harm.
?? Why does the service wake only one of 200 waiting programs?
Only one can get the lock. The other 199 would ask for nothing and make noise.
?? Why does Dev wait, although only readers are inside?
A writer stands in line before him. If readers could always overtake, the writer would never get in.
