title: Kafka: a log that everybody can read
sum: Messages are not taken away, they stay in a long list, and every reader has a bookmark. Partitions, groups, offsets and copies, drawn one by one.
words: kafka log topic partition offset consumer group producer broker rebalance retention compaction acks isr in-sync replicas leader zero copy event streaming stream processing window exactly once lag
---
In a normal [queue](queues.html) a message disappears once it has been handled. **Kafka** thinks differently: it is a **log**, like a diary. New messages are written at the end, and nothing is removed. Each reader has a bookmark that says how far it has read.

::cells One log, three readers, three bookmarks
row Log: m0, m1, m2, m3, m4, m5, m6, m7:new
ptr 2: statistics
ptr 5: email
ptr 7: warehouse
::

So readers do not disturb each other. A slow one simply lags behind. And a new one can start at the very beginning and read everything that ever happened.

> ex: A newspaper archive|A queue is a letterbox: you take the letter out, and it is gone. Kafka is the archive of a newspaper: everybody can come, read from any day on, and the papers stay.

## Topic and partitions
A **topic** is a named log, for example `orders`. One log on one machine would be too slow for large streams, so it is cut into **partitions**. Each one is its own small log. The number of a message inside its partition is its **offset**.

::cells The topic orders with three partitions
row Partition 0: 0, 1, 2, 3, 4, 5:new
row Partition 1: 0, 1, 2, 3:new
row Partition 2: 0, 1, 2, 3, 4:new
::

Which partition does a message go to? The producer gives a **key**, and the hash of the key decides. So all messages with the same key are in the same partition, in the right order.

::flow The key decides
order 7 created:c@0,0
order 7 paid:c@0,1 | hash of the key:hl@1,1 | Partition 0:q@2,0
order 8 created:c@0,2 | Partition 2:q@2,2
order 7 created > hash of the key
order 7 paid > hash of the key
order 8 created > hash of the key
hash of the key > Partition 0: order 7
hash of the key > Partition 2: order 8
::

> warn: Order only inside one partition|Between two partitions there is no order. So choose the key so that everything that must stay in order has the same key: the order id, the user id, the account.

## Consumer groups: sharing the work
Several copies of the same program form a **group**. Kafka divides the partitions among them. **Each partition is read by exactly one member of the group.**

::flow Two groups. Each group gets everything
Partition 0:q@1,0 | Email 1:s@2,0
Partition 1:q@1,1 | Email 2:s@2,1
Partition 2:q@1,2
Statistics 1:s@0,1
Partition 0 > Email 1
Partition 1 > Email 2
Partition 2 > Email 2
Partition 0 ~> Statistics 1
Partition 1 ~> Statistics 1
Partition 2 ~> Statistics 1
::

- The group *email* has two members, who share the three partitions.
- The group *statistics* has one member, who reads all three.
- With 3 partitions, a fourth member of a group would have **nothing to do**. So the number of partitions is the largest number of workers. Choose it with some air.

### A member dies: rebalance
::flow Before: three members, three partitions
Partition 0:q@0,0 | Email 1:s@1,0
Partition 1:q@0,1 | Email 2:s@1,1
Partition 2:q@0,2 | Email 3:s@1,2
Partition 0 > Email 1
Partition 1 > Email 2
Partition 2 > Email 3
::

::flow After: Email 3 is dead, Email 2 takes over its partition
Partition 0:q@0,0 | Email 1:s@1,0
Partition 1:q@0,1 | Email 2:hl@1,1
Partition 2:q@0,2 | Email 3:x@1,2
Partition 0 > Email 1
Partition 1 > Email 2
Partition 2 => Email 2
::

## The bookmark
From time to time a member writes down its place: "partition 0, up to 5". This is **committing the offset**. After a crash the next member goes on from the last written place.

::cells Crash after 8, but only 5 was written down
row Partition 0: 3:ok, 4:ok, 5:ok, 6:warm, 7:warm, 8:warm, 9, 10
ptr 2: last written bookmark
brace 3-5: done, but done again after the crash
::

So messages 6 to 8 are handled twice: **at least once**, as in most queues. Make your workers [idempotent](queues.html).

The distance between the end of the log and the bookmark is the **lag**. If it grows, the readers are too slow. It is the first number to watch.

## Why is it so quick?
::stack Four simple tricks
cols: Trick | Why it helps
{good} **Only append** | The disk writes in one long line, no jumping
{tcp} **Bundles** | 1,000 small messages travel as one package, and compressed
{ip} **No bookkeeping per message** | The broker does not track who has read what. Only one number per reader
{eth} **Direct way** | The bytes go from the disk's memory straight to the network, without passing through the program (zero copy)
::

So one machine can take hundreds of megabytes per second.

## Copies: what if a machine dies?
Each partition has a **leader** on one machine and **followers** on others. All writing goes to the leader.

::flow Three machines (brokers), each leads one partition
P0 leader:hl@0,0 | P1 leader:hl@1,0 | P2 leader:hl@2,0
P1 copy:q@0,1 | P2 copy:q@1,1 | P0 copy:q@2,1
P2 copy#2:q@0,2 | P0 copy#2:q@1,2 | P1 copy#2:q@2,2
zone Machine 1@0,0,0,2
zone Machine 2@1,0,1,2
zone Machine 3@2,0,2,2
::

The producer chooses how sure it wants to be:

::stack How long does the producer wait? (acks)
cols: Setting | Waits for | If the leader dies
{hot} **acks=0** | Nobody | Lost without a word
{eth} **acks=1** | The leader | The last messages may be lost
{good} **acks=all** | All copies that are up to date (at least 2) | Nothing is lost
::

The copies that keep up with the leader are called **ISR** (in-sync replicas). Only one of them may become the new leader.

## How long do messages stay?
- **By time:** the usual setting is 7 days. Older parts of the log are deleted, read or not.
- **By key (compaction):** Kafka keeps the **newest** message for each key. Then the log is a complete picture of the current state.

::cells Compaction: only the last word counts
row Before: anna=Dallas:dim, ben=Austin:ok, anna=Paris:dim, cara=Delhi:ok, anna=Rome:ok
row After: ben=Austin:ok, cara=Delhi:ok, anna=Rome:ok
::

## Working on the stream
Programs can calculate while the messages flow: "How many orders per minute?" For that the endless stream is cut into **windows**.

::cells One window per minute
row Orders at: 10:00:05:cool, 10:00:31:cool, 10:00:58:cool, 10:01:12:warm, 10:01:40:warm, 10:02:03:ok
brace 0-2: 10:00 has 3
brace 3-4: 10:01 has 2
brace 5: 10:02 has 1 so far
::

And if a message of 10:00 arrives late, at 10:02? You wait a little before you close a window, and count latecomers separately or correct the number. Known tools: Kafka Streams, Apache Flink.

## Kafka or a queue?
::stack Two different tools
cols: | Queue (RabbitMQ, SQS) | Kafka
{plain} After handling | The message is gone | The message stays
{plain} Several different readers | Each needs its own queue | Any number of groups
{plain} Read again from yesterday | No | Yes, move the bookmark back
{plain} Order | Mostly not guaranteed | Inside a partition
{plain} One slow message | Others overtake it | It holds up its partition
{good} Best for | Jobs: "do this once" | Events: "this has happened"
::

## A small calculation
You expect 100 MB per second. One reader manages 10 MB per second. So you need at least 100 / 10 = **10 partitions**, better 20 for later. Seven days of 100 MB per second are about 60 TB, and with 3 copies 180 TB. That is why the lifetime matters.

## The official words
| They say | It means |
| **Retention** | How long messages are kept, read or not |
| **Stream processing** | Working on messages as they come |
| **Log compaction** | Only the last message of each key is kept |
| **KRaft** | Kafka chooses its leader itself, without ZooKeeper |

!! Kafka is a log. Messages stay, and each group has its own offset, so many readers can use the same stream and read it again.
!! The key decides the partition, and there is order only inside a partition. So I use the order id or user id as key.
!! The number of partitions is the largest number of workers in a group. I watch the lag.

?? Three partitions and five members in one group. What happens?
Three work, two have nothing to do.
?? How do you make sure that "paid" never comes before "created" for one order?
Use the order id as key. Then both go to one partition, one behind the other.
?? A reader had a bug since yesterday. What can you do in Kafka that a normal queue cannot?
Fix the bug, set the offset back to yesterday and read everything again.
?? What does acks=all mean?
The producer waits until all copies that are up to date have the message.
?? What is lag?
How many messages a group is behind the end of the log.
