title: Design a message queue (like Kafka)
sum: One million messages per second, kept for seven days, none lost, and many teams read the same line. The secret is surprisingly simple: a file that only grows at the end.
words: design message queue distributed kafka broker partition segment index append only log offset consumer group rebalance leader follower in sync replicas acks high water mark controller batching zero copy page cache retention compaction idempotent producer
---
You know [why queues are useful](queues.html) and [how Kafka is used](kafka.html). Now we look under the bonnet and build it ourselves.

> ex: A diary that nobody may change|A lighthouse keeper writes one line after another into a diary. New lines only at the end. Everybody may read it, and everybody has an own bookmark. One reads today's page, the other is still at last Monday. Reading takes nothing away.

## What should it do?
::stack Agree on this first
cols: It should | It should not
{good} Take messages and keep them for 7 days | Search inside messages
{good} Let many teams read the same messages | Delete a message after it was read
{good} Keep the order for one customer | Keep one order for the whole world
{good} Never lose a message after the "OK" | Promise that nothing ever comes twice
::

## Rough numbers
::steps One week of messages
Speed | 1 million per second at the peak, 400,000 on average, 2 KB each | 2 GB per second at the peak
Per day | 400,000 × 86,400 | 35 billion messages
Kept | 35 billion × 2 KB × 7 days | about 0.5 PB
With 3 copies | | about 1.5 PB
Machines | written at the peak 2 GB × 3 = 6 GB per second. One machine takes 200 MB per second | 30 machines, 50 TB each
::

## Why not a normal database?
Because we need almost nothing of what it can do. We never change a message, never search, never delete a single one. We only write at the end and read forward. For this there is something much faster: a plain file.

::bars One hard disk, bytes written per second
scale: log
Always at the end | 200 MB | 200000000 | ok
Jumping around, 4 KB each | 0.6 MB | 600000 | hot
::

A disk hates jumping. It loves going straight. All of the design follows from this one picture.

## One topic, many lines
One line for everything would mean one machine for everything. So the topic is cut into **partitions**. Each is a line of its own on some machine. The customer number decides which line ([more about this](kafka.html)).

::flow The key decides the line. Each reader of a group has its own lines
Shop:c@0,1
Line 0:q@1,0 | Line 1:q@1,1 | Line 2:q@1,2
Reader A:w@2,0 | Reader B:w@2,2
Shop > Line 0: Anna
Shop > Line 1: Ben
Shop > Line 2: Cara
Line 0 > Reader A
Line 1 > Reader A
Line 2 > Reader B
::

How many lines? One line should not carry more than about 10 MB per second. 2 GB ÷ 10 MB = **200 lines**. This is also the highest number of readers that can share the work in one group.

## Inside one line: files with a number as name
A line of 7 days is about 2.4 TB. One file of this size would be hard to handle. So it is cut into files of 1 GB. The name of a file is the number of its **first** message.

::cells One line on the disk. Only the last file is written
row Files: 0, 500000, 1000000, 1500000, 2000000:ok
ptr 0: oldest
ptr 4: writing here
note: Each file holds 500,000 messages of 2 KB
::

A reader says: "Give me everything from number 1,234,567". How do we find it without reading a whole file?

::steps Three quick moves
Choose the file | 1,234,567 lies between 1,000,000 and 1,500,000. The names are sorted, so this takes no time | file 1000000
Look into its small list | Beside each file is a list with every 100th message: "1,234,500 starts at byte 469,000,000"
Read on from there | 67 messages further, there it is. Then simply go on reading
::

## Two of three must have it
Each line lives on three machines. One of them is the **leader**. All writing goes to the leader, the other two copy from it.

::seq "OK" only when a copy has it too
Shop | Leader | Copy 1 | Copy 2
0>1: message 900
1: written at the end
2>1: anything new after 899?
1>2: 900
2>1: I have 900
1+>0: OK, number 900
3~>1: anything new after 899? || a little later
::

The leader waits for the copies that are **keeping up**. If copy 2 is slow for more than some seconds, it is taken off the list until it has caught up. At least two must be on the list, otherwise the leader says "not now".

::stack How long does the sender wait?
cols: Setting | Danger | Good for
{hot} Not at all | Lost with every little problem | counting clicks
{warm} Until the leader has it | Lost if the leader dies in the next moment | logs
{good} Until all that keep up have it | Nearly none | orders, money
::

## The line that readers may not cross
The leader has message 903, but no copy has it yet. Should a reader get it? No. If the leader died now, 903 would never have existed.

::cells Readers may read up to 901, because all three have it
row Leader: 899:ok, 900:ok, 901:ok, 902:warm, 903:warm
row Copy 1: 899:ok, 900:ok, 901:ok, 902:warm
row Copy 2: 899:ok, 900:ok, 901:ok
brace 0-2: safe
::

## The leader dies
One machine in the cluster is the **controller**. It knows for each line: who leads, who keeps up.

::tables Machine A dies. A copy that has kept up takes over
[before] line, leader, copies
0, A, B and C !hot
1, B, A and C
2, C, A and B
[after] line, leader, copies
0, B, C !ok
1, B, C
2, C, B
::

It takes a few seconds. Senders and readers get "I am not the leader any more", ask for the new list and go on. Each new leader gets a higher **term number**, so an old leader who comes back cannot give orders any more.

And if no copy has kept up? Then you must choose: **wait** for the old machine, or go on with a late copy and lose some messages. For orders: wait.

## How a million per second is possible
::stack Four simple tricks
cols: Trick | What it does
{good} Packets | The sender collects for 10 ms and sends 500 messages at once: 2,000 calls instead of 1 million
{good} Press together | Similar texts together become 3 to 4 times smaller
{good} Memory of the system | Written to memory first, to the disk a moment later. The copies on other machines are the safety
{good} No detour | The bytes go from this memory directly to the network, the program does not touch them
::

::flow The short way out: the program only says "send these bytes"
Disk:st@0,0 | Memory of the system:cache@1,0 | Network:x@2,0
Our program:s@1,1
Disk > Memory of the system
Memory of the system +> Network: direct
Our program ~> Memory of the system: "send it"
::

Most readers are only seconds behind. Their messages are still in memory, and the disk is not needed at all.

## Who reads what?
The readers of a group share the lines. Each reader sends a sign of life every few seconds. If one is silent, its lines are given to the others.

::lanes Reader C dies. On top all stop, below only its lines wait
x: 0 s, 10 s, 20 s, 30 s
lane A, old way :: 0-1 reads:ok; 1-2 stops:hot; 2-3 reads more:ok
lane B, old way :: 0-1 reads:ok; 1-2 stops:hot; 2-3 reads more:ok
lane A, new way :: 0-3 goes on reading:ok
lane B, new way :: 0-3 goes on reading:ok
lane C's lines :: 0-1 read by C:ok; 1-2 wait:hot; 2-3 now with A and B:ok
::

Each group writes down how far it has come: "group invoices, line 2, next is 901". This little note is itself kept in a line, so it is as safe as everything else.

First do the work, then move the bookmark. If the reader crashes in between, some messages come **twice**, but none is lost. So the work must be [safe to repeat](idempotency.html).

::seq The same trick for the sender
Shop | Leader
0>1: sender 42, number 100: "order 7"
1: written
1x>0: OK gets lost
0>1: sender 42, number 100: "order 7"
1!: number 100? I have it already
1+>0: OK
::

## Cleaning up
Nobody deletes single messages. When the **newest** message of a file is older than 7 days, the whole file is deleted. This takes a millisecond, no matter how many messages are in it.

For some topics only the last word counts, for example "address of customer 7". There a worker keeps only the newest message of each key.

> tip: Old files to a cheaper place|If messages must be kept for a year, move closed files into an [object store](design-object-storage.html). Only the last day stays on the fast disks.

## The whole picture
::flow The controller only gives orders, the messages never pass it
Controller:hl@1,0 | Its notes:db@2,0
Senders:c@0,1 | Leaders:s@1,1 | Copies:s@2,1
Groups of readers:w@1,2 | Old files:st@2,2
Controller <> Its notes
Controller ~> Leaders: who leads what
Senders > Leaders
Leaders > Copies
Leaders > Groups of readers
Copies ~> Old files
::

## When something fails
| What breaks | What happens |
|---|---|
| A machine | Its lines get a new leader in seconds, then a new third copy is made |
| The controller | Two others stand ready and [vote](leader-election.html). Messages go on meanwhile |
| A reader | Its lines go to the rest of the group |
| All readers for an hour | Nothing. The messages wait, 7 days if needed. Watch how far behind they are |
| One customer with very many messages | One line is too full. Split the key, for example customer + number 0 to 9 |

## The official words
| They say | It means |
| **Broker, partition, offset** | The machine, one row of messages, the place in it |
| **Segment** | One file of that row on the disk |
| **Consumer group, rebalance** | Readers who share the work, and sharing it anew |
| **acks, ISR, high water mark** | How many copies confirm, who is up to date, up to where it may be read |
| **Idempotent producer** | A repeated message is stored only once |
| **Retention, log compaction** | How long it stays, or only the last value of each key |

!! "The heart is an append-only file per partition. Sequential writes, the page cache and zero copy make it fast."
!! "A write is confirmed when all in-sync replicas have it, and at least two must be in sync. Consumers only see what is safe."
!! "I promise at least once, and order only inside a partition. Consumers must be able to handle a message twice."

?? Why is a plain file faster here than a database?
We only write at the end and read forward. The disk never has to jump, and there are no indexes, locks or changes to care for.
?? How is message 1,234,567 found quickly?
The files are named after their first message, so the right file is known at once. A small list beside it says where every 100th message begins. From there it is a short read.
?? The leader has message 903, the copies do not. Why may nobody read it yet?
If the leader dies now, a copy without 903 takes over. A reader would have seen a message that never existed.
?? You have 200 partitions and start 250 readers in one group. What happens?
200 of them work, 50 do nothing. Each partition is read by exactly one reader of the group.
?? Why are whole files deleted and not single messages?
Deleting a file is one quick step. Removing single messages would mean rewriting files all the time.
