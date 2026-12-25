title: Replication: the same data on several machines
sum: Copies protect you when a machine dies, and let more people read. The hard part is keeping them equal.
words: replication leader follower primary replica master slave synchronous asynchronous semi-synchronous lag failover split brain fencing multi-leader leaderless quorum read repair hinted handoff read your writes monotonic reads rpo rto conflict last write wins crdt backup
---
One database on one machine: if its disk dies at night, your company is gone in the morning. So we keep **copies** on other machines.

::stack Three reasons for copies
cols: Reason | What you gain
{good} A machine dies | Another one takes over within seconds
{tcp} Many readers | Ten copies can answer ten times as many questions
{ip} Users far away | A copy in India answers in 10 ms instead of 230 ms
::

## One leader, many followers
This is the normal way (PostgreSQL, MySQL, MongoDB). **All writes go to one machine, the leader.** It sends every change to the **followers**. Everybody may answer reads.

::flow All writes go to the leader, and it tells the followers
App:c@0,1 | Leader:hl@1,1
Follower 1:db@2,0
Follower 2:db@2,1
Follower 3:db@2,2
App => Leader: writes
Leader > Follower 1: changes
Leader > Follower 2: changes
Leader > Follower 3: changes
::

> ex: Teacher and students|The teacher writes on the board, the students copy it into their notebooks. If you want to know something, you can ask any student. But only the teacher may write on the board.

What does the leader send? Its **log** (the same write-ahead log that protects it from a crash, see [transactions](transactions.html)). The followers repeat it line by line, in the same order. So they become equal.

## Wait for the followers, or not?
This is the most important choice.

::seq Synchronous: wait until the copy has it
App | Leader | Follower
0>1: save order 7
1>2: order 7
wait 1: waits
2>1: I have it
1+>0: done || now it is on two machines
::

::seq Asynchronous: answer at once, copy a moment later
App | Leader | Follower
0>1: save order 7
1+>0: done || quick, but only on one machine
1~>2: order 7
2: has it a moment later
::

::stack Which one?
cols: | Synchronous | Asynchronous
{plain} Speed of a write | Slower: one more trip | Quick
{plain} Leader dies | Nothing is lost | The last moments may be lost
{plain} Follower dies | Writes stand still | Nobody notices
{plain} Typical | Inside one city | Between continents
::

A good middle way: **one** follower synchronous, the others asynchronous. Then every write is always on two machines, and only one trip is waited for.

## Lag: the copy is a little behind
With asynchronous copies a follower is usually some milliseconds behind, but under heavy load it can be seconds. Then users see strange things.

::seq Anna changes her name and still sees the old one
Anna | Leader | Follower
0>1: my name is now Anna Lee
1>0: done
0>2: show my profile
2=>0: Anna Smith || the change has not arrived yet
1~>2: Anna Lee
::

| Problem | What the user sees | Way out |
| **Read your own writes** | "I saved it, but it is gone!" | After a write, read one's own data from the leader for a minute |
| **Going back in time** | A comment appears, and after a reload it is gone (another follower) | Always send the same user to the same follower |
| **Wrong order** | The answer appears before the question | Keep things that belong together in one partition, in order |

## The leader dies: failover
::steps How a follower becomes the leader
Notice it | No sign of life ("heartbeat") for some seconds | 10 to 30 s
Choose the new one | The follower with the newest data. A majority of the machines must agree | 1 to 5 s
Tell everybody | The apps now send their writes there | a few seconds
The old one comes back | It must become a follower and throw away what the others do not have | later
::

::lanes What it means for the users
x: 0, 10 s, 20 s, 30 s, 40 s
lane Reading :: 0-4 works, from the followers:ok
lane Writing :: 0-1 works:ok; 1-3 no leader, writes fail:hot; 3-4 works again:ok
mark 1: leader dies
mark 3: new leader
::

### Split brain: two leaders at once
The old leader is not dead, only cut off from the network. It still thinks it is the leader.

::flow Two leaders accept different writes
Old leader:bad@0,0 | Broken line:x@1,0 | New leader:hl@2,0
App 1:c@0,1 | App 2:c@2,1
App 1 => Old leader: seat 12 for Anna
App 2 => New leader: seat 12 for Ben
Old leader -- Broken line
Broken line -- New leader
::

Protection: a leader must be supported by a **majority**. With 3 machines, 2 must agree, and there cannot be two majorities. The cut off leader notices that it has no majority and stops. How machines vote: [consensus](consensus.html).

## How much may be lost, how long may it take?
::lanes Two numbers for every plan
x: 11:54, 11:56, 11:58, 12:00, 12:02, 12:04, 12:06, 12:08, 12:10
lane Your service :: 0-2 saved on the copy:ok; 2-3 lost data:hot; 3-8 not reachable:warm
mark 3: crash
mark 8: works again
::

- **RPO** (recovery point): how much data may be lost. Here 2 minutes.
- **RTO** (recovery time): how long until it works again. Here 10 minutes.

## Several leaders
With users in America and India, every write from India would have to cross the ocean. So each region gets its own leader, and the leaders exchange their changes.

::flow Two regions, each with a leader
User in India:c@0,0 | Leader in India:hl@1,0
User in the USA:c@0,1 | Leader in the USA:hl@1,1
User in India > Leader in India: 10 ms
User in the USA > Leader in the USA: 10 ms
Leader in India <> Leader in the USA: changes, 230 ms
::

New problem: both may change **the same thing** at the same moment.

::seq A conflict: which title is right?
Leader in India | Leader in the USA
0: title = "Holiday"
1: title = "Vacation"
0>1: title is "Holiday"
1>0: title is "Vacation"
---! Two different truths
::

| Way to solve it | Good | Bad |
| Last write wins | Simple | One change is silently lost |
| Keep both and ask the user | Nothing lost | Annoying |
| Merge by a rule (cart: take all items) | Nothing lost | Needs a rule for each case |
| Data types that always merge (**CRDT**) | Automatic, used in shared documents | Only for some kinds of data |
| Each user belongs to one region | No conflict at all | Users who travel are slower |

## No leader at all: quorum
In Cassandra and in the idea behind DynamoDB, the app writes to **several copies at once**, and also reads from several.

- **N** = number of copies, for example 3
- **W** = how many must confirm a write, for example 2
- **R** = how many are asked when reading, for example 2

::cells Write to 2, read from 2: at least one of them has the new value
row Write v2: copy A v2:ok, copy B v2:ok, copy C v1:dim
row Read: copy A, copy B v2:hot, copy C v1:hot
brace 1-2: asked: v2 and v1. The newer one wins
::

The rule: if **W + R is larger than N**, the two groups always overlap, so you see the newest value.

::stack With N = 3
cols: Setting | W + R | Meaning
{good} W = 2, R = 2 | 4, larger than 3 | Newest value, survives one dead copy
{tcp} W = 3, R = 1 | 4, larger than 3 | Reading very quick, but no write if one copy is dead
{eth} W = 1, R = 1 | 2 | Very quick, but the value may be old
::

And the copy that missed something? Three helpers: when a reader sees an old value, it corrects it (**read repair**). When a copy is down, a neighbour keeps the change for it (**hinted handoff**). And from time to time the copies compare everything (**anti-entropy**).

## Copies or parts?
::stack Two words that are often mixed up
cols: | Copies (replication) | Parts (sharding)
{plain} Each machine has | All 100 million users | For example 25 million of them
{good} Helps with | Dead machines, many reads, users far away | Too much data, too many writes
{plain} If one machine dies | Another one has the same data | Its part is away, unless it has copies too
::

Large systems use both: first [cut into parts](sharding.html), then keep three copies of each part.

> warn: A copy is not a backup|If somebody deletes a table by mistake, the followers delete it too, within milliseconds. You also need **backups**: a full copy every night plus the log, kept somewhere else. Then you can go back to any minute. And test it: a backup that was never restored is only a hope.

## The official words
| They say | It means |
| **Primary, replica (leader, follower)** | The copy that takes the writes, and those that follow. Older books say master and slave |
| **Synchronous, asynchronous, semi synchronous** | Wait for all copies, for none, or for one |
| **Replication lag** | How far a copy is behind |
| **Fencing** | Shutting the old main copy out, so that two never write |
| **Multi leader, leaderless** | Several copies take writes, or all of them do |
| **Monotonic reads** | After a newer state you never see an older one |

!! One leader takes the writes, followers copy its log and answer reads. If the leader dies, a majority chooses a new one.
!! Asynchronous copying is quick but may lose the last writes and shows old data for a moment. Synchronous loses nothing but each write waits.
!! With quorum, W + R larger than N means that a read always meets the newest write.

?? A user saves a change and does not see it. Why, and what do you do?
The read went to a follower that is behind. Read a user's own fresh data from the leader for a short time.
?? What is split brain?
Two machines both believe they are the leader and accept different writes. A majority vote prevents it.
?? N = 3, W = 2, R = 1. Do you always see the newest value?
No. 2 + 1 = 3 is not larger than 3, so you may ask exactly the copy that missed the write.
?? Do more followers help when there are too many writes?
No. Every write goes through the leader and must be repeated by every follower. For writes you need sharding.
?? Why do you need backups if you have three copies?
A mistake such as a deleted table is copied to all of them at once.
