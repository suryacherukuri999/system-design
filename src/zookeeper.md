title: ZooKeeper: who is the boss?
sum: A tiny, very careful memory that many servers share. Nodes that vanish when their owner dies, a bell when something changes, and how to choose one leader.
words: zookeeper apache coordination service znode ephemeral sequential persistent container ttl session heartbeat timeout watch ensemble quorum leader follower zab zxid epoch snapshot observer cap stale read sync service discovery configuration leader election herd effect distributed lock fencing token curator etcd consul lease raft kraft kafka hdfs hbase clickhouse keeper
---
Three copies of a program are running. Only **one** of them may send the monthly bills. If it dies, another one must take over. How do they agree? They need a small, very reliable place that they all ask. That is ZooKeeper.

> ex: The board in the staff room|"In charge today: Anna." Everybody looks at the same board. Nobody keeps the holiday photos there. It is small, but what it says is true.

::stack What it is for
cols: Task | Example
{plain} **One leader** | Who starts the jobs tonight?
{plain} **Who is there?** | Which payment servers are running?
{plain} **Settings** | Everybody gets the new limit at once
{plain} **Locks** | Only one may change this file
::

ZooKeeper does not have a button "choose a leader". It gives you small **building blocks**, and you put them together.

## Block 1: a small tree
::tree Like folders and files, but each one can hold text *and* children
/
  /config
    /limit = 100
  /services
    /payment
      /server-1 = 10.0.0.5
      /server-2 = 10.0.0.6
::

- Each node (*znode*) holds at most 1 MB, usually only a few letters. You read and write it **as a whole**.
- Each node has a **version number**. "Set the limit to 200, but only if it is still version 7." So two people do not overwrite each other.
- Several changes can go together, all or nothing (*multi*).

## Block 2: nodes that vanish
::stack Kinds of nodes
cols: Kind | Lives
{plain} **Persistent** | Until somebody deletes it. For settings
{hot} **Ephemeral** | As long as its owner lives. For "I am here"
{tcp} **Sequential** | Gets a number at the end: `job-0004`, `job-0005`
{good} **Both together** | A number, and it vanishes when you die. For leaders and locks
::

How does ZooKeeper know that the owner is dead? By a **session**: the program sends a small "I am here" all the time.

::lanes A server crashes. Allowed silence here: 10 seconds
x: 0 s, 5 s, 10 s, 15 s, 20 s
lane Server 2 :: 0-1 alive:ok; 1-4 crashed:hot
lane Its node :: 0-3 still there; 3-4 gone:hot
mark 3: session over
::

> warn: How long should the silence be?|Short: you notice a crash quickly, but a small pause already counts as death. Long: no false alarms, but a real crash is noticed late. Allowed is usually between 4 and 40 seconds.

A short broken line is no problem: the program connects to another ZooKeeper server and keeps its session.

## Block 3: the bell
::seq A watch
Server | ZooKeeper | Admin
0>1: read /config/limit, and ring if it changes
1>0: 100
2>1: set it to 200
1~>0: ding || only "something changed", not what
0>1: read again, and ring again
1+>0: 200
::

The bell rings **once**. Then you have to order it again. (Since version 3.6 there is also a bell that stays.) Nobody has to ask every second.

## Leader with these blocks
::cells Everybody takes a number (ephemeral + sequential)
row Node: 0004:ok, 0005, 0006
row Owner: Anna, Ben, Cara
row Role: leader:ok, watches 0004, watches 0005
note: The smallest number leads. Everybody else watches only the one before.
::

::seq Anna's server dies
Anna | ZooKeeper | Ben | Cara
0x>1: silence
1: session over, node 0004 vanishes
1~>2: ding
2>1: who is there?
1+>2: 0005, 0006 || Ben has the smallest number, Ben leads
3: hears nothing, and that is good
::

Why not let all watch the leader? With 500 servers, all 500 would wake up at the same moment and run to the door (*herd*). With the numbers only one wakes up.

A [lock](distributed-locks.html) works in exactly the same way: smallest number has the key, and to give it back you delete your node. It is even fair: first come, first served.

### The sleeper
::seq An old leader wakes up
Old leader | New leader | Database
0: long pause, falls asleep
1>2: write, my number is 34
2+>1: ok, highest number so far is 34
0: wakes up and thinks it is still the leader
0>2: write, my number is 33
2=>0: no, 33 is too old
::

This number is the **fencing token**. In ZooKeeper you take the number of the change with which your node was made. The *database* must check it. ZooKeeper alone cannot stop the sleeper.

## Who is there? (service discovery)
Each payment server makes an ephemeral node with its address. Clients read the list and order a bell. A new server appears, a dead one vanishes, by themselves ([more](service-discovery.html)).

But careful: ZooKeeper only knows that the program is *there*. If it has lost its database and only sends errors, its node stays. So you need [health checks](heartbeats.html) as well.

## Inside: 3 or 5 servers
::flow Reading is easy, writing needs more than half
Client A:c@0,0 | Follower 1:s@0,1 | Leader:hl@1,1 | Follower 2:s@2,1 | Client B:c@2,0
Client A > Follower 1: write
Follower 1 > Leader: pass on
Leader > Follower 2: write it down
Client B <> Follower 2: read
::

1. Every write goes to the leader, and it gives it a number.
2. The leader sends it to all. They write it to disk and say yes.
3. If **more than half** have it, it counts. All do the changes in the same order.

This is its own way to agree, called **ZAB**, a cousin of [Raft](raft.html).

::stack Why always 3 or 5?
cols: Servers | More than half | May fail
{good} 3 | 2 | 1
{hot} 4 | 3 | 1 (not better, only more expensive)
{good} 5 | 3 | 2
::

### If the network breaks
::cells 5 servers, the cable breaks
row Side A: 1:ok, 2:ok, 3:ok
row Side B: 4:hot, 5:hot
note: Side A has 3 of 5 and goes on. Side B stops, it does not even answer reads.
::

Better no answer than two bosses. In the words of [CAP](cap.html): it chooses to be right, not to be always there. If the leader dies, there are a few seconds without writes.

### A reader can be a moment behind
Reads come from the server you are connected to. It may not have the newest change yet. But you never go **back** in time: after you saw 200, you never see 100 again. If you need it fresher, call `sync` first.

- More servers = more readers, but slower writes, because more must say yes.
- For many readers far away there are **observers**: they get everything and answer reads, but do not vote.
- It is made for about ten reads for each write.

## Where it is used, and what is instead
::stack The family
cols: Name | Known from | A little different
{tcp} **ZooKeeper** | HBase, Hadoop, Solr, older Kafka | Tree, sessions, bells
{good} **etcd** | The memory of [Kubernetes](kubernetes.html) | Flat keys, a *lease* instead of a session, tells every change. Uses Raft
{good} **Consul** | Finding services | With health checks and DNS built in
::

[Kafka](kafka.html) does not need ZooKeeper any more since version 4 (2025). It agrees by itself. That is the trend: one more cluster means one more thing to look after.

> tip: Do not build it yourself|Many small things can go wrong with leaders and locks. Take a ready library (for ZooKeeper: Curator).

## When not to use it
- **User data, messages, files.** Everything lies in the memory of every server.
- **Things that change all the time**, like counters. All writes go through one leader.
- **Large settings.** Put the file into [S3](s3.html), and only its version number here.
- **When you already have something.** In Kubernetes use what is there. For one single lock, a row in your database is often enough.

## The official words
| They say | It means |
| **Ensemble** | The group of 3 or 5 servers |
| **Quorum** | More than half must agree |
| **zxid, epoch** | The number of each change, and of each leader's time |
| **Session timeout, heartbeat** | No sign for so long, and the owner counts as gone |
| **Herd effect** | All wake up at once although only one can win |
| **Stale read** | An answer that may be a little old. A sync helps |
| **KRaft** | Why new Kafka does not need it any more |

!! I need exactly one scheduler, so they choose a leader through ZooKeeper or etcd. If it dies, its node vanishes and the next one takes over.
!! A leader can fall asleep and wake up, so every write carries a fencing token.
!! It holds only small, important facts, never user data.

?? What is an ephemeral node?
A node that vanishes when the session of its owner ends.
?? Why does each candidate watch only the one before?
So that only one wakes up when the leader dies, not all at once.
?? Why 3 or 5 servers and not 4?
Four may lose only one, the same as three. The fourth one brings nothing.
?? What happens on the smaller side when the network breaks?
It stops answering, so there can never be two leaders.
?? What does the fencing token protect against?
Against an old leader who slept, wakes up and still wants to write.
