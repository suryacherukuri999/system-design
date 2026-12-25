title: Two-phase commit: first ask everybody, then do it
sum: One change in several databases, all or nothing. The vote, the decision, what every crash does to it, why it can block, and how big databases make it safe.
words: two phase commit 2pc coordinator participant prepare vote commit point in doubt blocking locks xa prepare transaction presumed abort read only one phase commit three phase commit 3pc spanner cockroachdb recovery log distributed transaction atomic commit
---
Anna sends 100 dollars to Ben. Her account is in database A, his is in database B. Each database can do its own part safely ([transactions](transactions.html)). But who makes sure that **both** parts happen, or none?

> ex: A meeting for five|You ask everybody: "Can you come on Friday at 10? Please keep it free." Only when all five have said yes, you write: "It is fixed." If one says no, you write: "Forget it, your Friday is free again."

## The roles
- The **coordinator** asks and decides. Often it is a part of the program or of one database.
- The **participants** are the databases that hold a part of the change.
- The whole change gets **one number**, so that everybody knows what is meant: transaction 81.

::flow One coordinator, two participants
Coordinator:hl@1,0
Database A:db@0,1 | Database B:db@2,1
Coordinator > Database A: Anna minus 100
Coordinator > Database B: Ben plus 100
::

## Phase 1: can you?
::seq Everybody does the work, but does not finish it
Coordinator | Database A | Database B
0>1: 81: prepare
1: takes 100 from Anna, writes it to its log, keeps the lock
1+>0: yes
0>2: 81: prepare
2: gives 100 to Ben, writes it to its log, keeps the lock
2+>0: yes
::

A "yes" is a **promise**: "Whatever happens to me now, I can still do it, even after a crash." That is why it is written to the disk first ([the log](storage-engines.html)).

A "no" is also possible: too little money, a lock that does not come free, a full disk. One "no" is enough to stop everything.

## Phase 2: do it
::seq The decision, and then the message
Coordinator | Database A | Database B
0+: writes "81: commit" to its own log
0+>1: 81: commit
1: finishes, opens the lock
1>0: done
0+>2: 81: commit
2: finishes, opens the lock
2>0: done
0: may forget number 81
::

The important moment is the **first** line: when "commit" stands in the log of the coordinator, it is decided. This is the **commit point**. Before it, everything can still be cancelled. After it, nobody can go back.

::lanes When is it decided?
x: 0, 1, 2, 3, 4, 5, 6
lane Asking :: 0-3 prepare and votes:cool
lane Telling :: 3-6 commit and "done":ok
lane Locks :: 0.5-5.5 held in both databases:hot
mark 3: commit point
::

## What does each crash do?
::stack Who dies, and when
cols: Who | When | What happens
{plain} Participant | Before its "yes" | No answer in time, so the coordinator cancels
{plain} Participant | After its "yes" | It wakes up, finds 81 in its log and asks: "How did it end?"
{plain} Coordinator | Before the decision | After waking up it finds no decision: cancel
{good} Coordinator | After the decision | After waking up it reads "commit" and tells everybody again
{hot} Coordinator | It stays dead, and all have said "yes" | Everybody waits. See below
::

## The big weakness: waiting in doubt
::seq "May I or not?"
Coordinator | Database A | Database B
0>1: prepare
1>0: yes
0>2: prepare
2>0: yes
0!: dead
1!: I promised. I may not cancel, and I may not finish
2!: the same here. All locks stay closed
::

A participant that has said "yes" and hears nothing is **in doubt**. It may not decide alone:
- Finish? Perhaps another one said "no", and the coordinator cancelled.
- Cancel? Perhaps the coordinator had already told another one to commit.

It can ask the other participants. If one of them knows the end, or has not voted yet, all are saved. But if all of them only know "I said yes", nobody can help. Meanwhile Anna's row and Ben's row are **locked** for everybody. That is why 2PC is called a **blocking** protocol.

## What does it cost?
::bars One transfer of money takes about
One database | 2 ms | 2 | good
2PC in one building | 6 ms | 6
2PC between two continents | 300 ms | 300 | hot
::

- Two trips to everybody, and several writes to disk that must be waited for.
- The locks are held the whole time, so others wait too.
- **All** must be alive. Three databases that each work 99.9% of the time: together only about 99.7%.

### Three savings that real systems use
- **No news means cancel** (*presumed abort*). A cancelled transaction needs no careful notes: whoever asks later and finds nothing knows that it was cancelled.
- **I only read.** A participant that changed nothing answers "read only", opens its locks and is left out of phase 2.
- **Only one took part?** Then the asking is skipped, and it is a normal commit.

## In real life
Many databases can do it. The common standard is called **XA**. In PostgreSQL you can see both phases yourself:

```
-- in database A
BEGIN;
UPDATE accounts SET money = money - 100 WHERE name = 'Anna';
PREPARE TRANSACTION 'transfer-81';   -- phase 1: this is the "yes"

-- later, after everybody has said yes
COMMIT PREPARED 'transfer-81';       -- phase 2
```

> warn: Never forget a prepared one|If nobody ever sends the second line, the locks stay for days, through every restart. So somebody must watch for old prepared transactions.

## How the big ones take away the weakness
The trouble is **one** coordinator that can die. So make it several machines that agree with each other ([Raft](raft.html) or [Paxos](paxos.html)). If one dies, another one of the group knows everything and goes on.

::flow Every part is a small group of three
Coordinator group:hl@1,0
Group A:db@0,1 | Group B:db@2,1
Coordinator group > Group A: prepare, commit
Coordinator group > Group B: prepare, commit
zone Three machines agree on each decision@0,0,2,1
::

Spanner and CockroachDB work like this. Then 2PC between shards is safe **and** hardly ever blocks. You still pay for the trips.

### Is there a version with three phases?
Yes, **3PC** has one more step in between: "Everybody has said yes, get ready." Then the others can decide without the coordinator. But that is only right if machines really die. If only the **line** is broken, two halves can decide differently. So hardly anybody uses it.

## When to take it, when not
::stack Take it or leave it
cols: Situation | Better
{good} Shards inside one database | 2PC, the database does it for you
{good} Two databases of the same company, few transfers, must be exact | 2PC with XA is possible
{hot} Several services over the internet | [Saga](saga.html): small steps with opposite steps
{hot} A payment company or a [queue](queues.html) takes part | Most of them cannot "prepare" at all: saga and [outbox](outbox.html)
{tcp} The two rows could live together | Put them into **one** database, then you need none of this
::

## The official words
| They say | It means |
| **Prepare phase, commit phase** | "Can you?" and then "do it" |
| **Blocking protocol** | Those who said yes must wait with their locks until they hear more |
| **Recovery log** | What each side wrote down before it spoke |
| **3PC (three phase commit)** | One more round against the waiting. Rarely used |

!! Two-phase commit: first everybody promises, then the coordinator writes down the decision. That line in the log is the commit point.
!! Its weakness: whoever has said yes must wait, with locks held, if the coordinator dies.
!! Inside a database with shards I accept it, with a coordinator made of several machines. Between services I take a saga.

?? What does a participant promise with its "yes"?
That it can still finish the change later, even if it crashes in between. So it writes everything to disk first.
?? When exactly is the transaction decided?
When the coordinator has written "commit" into its own log. Before that it can be cancelled, after that never.
?? Why may a participant in doubt not simply cancel?
The coordinator may already have told another participant to commit. Then one half would be done and the other one not.
?? How do Spanner and CockroachDB avoid the blocking?
The coordinator and each participant is a group of machines that agree. If one dies, another one knows the decision.
?? Three databases work 99.9% of the time each. Why is 2PC across them less available?
All three must be there at the same moment, so the chances multiply: about 99.7%.
