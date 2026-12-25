title: Block storage: the disk under everything
sum: A disk is only a long row of numbered boxes. How files are built from them, why cloud disks travel over the network, and what IOPS means.
words: block storage disk volume ebs san nvme ssd hdd iops throughput latency file system snapshot replication zone attach detach local disk network attached io queue
---
Databases, message brokers and operating systems all need the same thing at the bottom: a disk where they can change a small piece, right now, in the middle of a huge file. This is **block storage**.

> ex: A wall of numbered lockers|There are a billion lockers, all of the same size, with numbers and nothing else. The lockers do not know what lies in them. Somebody at the desk has a book: "Anna's photo is in lockers 7, 8 and 912." The wall is the block storage. The book is the **file system**.

## Boxes and the book
The disk knows only two commands: **read box 912** and **write box 912**. A box (block) is usually 4 KB.

::cells A file is spread over several boxes
row Disk: 5:dim, 6:dim, 7:ok, 8:ok, 9:dim, 10:dim, ...:dim, 912:ok
note: green: photo.jpg uses the boxes 7, 8 and 912
::

::flow Who does what when a database changes one row
PostgreSQL:s@0,0 | File system:hl@1,0 | Disk:db@2,0
PostgreSQL > File system: write into orders.dat^at place 40,960
File system > Disk: write^box 912
::

Because every box has its own number, you can change 4 KB in the middle of a file of 500 GB. That is what makes it so useful, and it is the difference to [object storage](object-storage.html), where you must replace the whole object.

## In the same case, or over the network?
::flow Two kinds of disks
Server A:s@0,0 | Local disk^inside the server:db@0,1
Server B:s@2,0 | Network disk^in another building part:db@2,1
Server A > Local disk^inside the server: cable of 10 cm
Server B > Network disk^in another building part: network
::

::stack Local or network?
cols: | Local disk (NVMe) | Network disk (cloud volume)
{plain} One small read | About 0.1 ms | About 0.5 to 1 ms
{hot} The server dies | **The data is gone** | The data is safe
{good} Move to another server | Impossible | Unplug here, plug in there: a minute
{plain} Make it larger | Buy a new one | One click, while it runs
{plain} Examples | Instance store | Amazon EBS, Google Persistent Disk
::

So the network disk is the normal choice for databases. The local one is for things that may be lost (caches, temporary files) or for systems that keep [several copies](replication.html) themselves, such as Cassandra or Kafka.

::seq Server A dies, its disk moves on
Server A | Network disk | Server B
0>1: write, write, write
0!: broken
2>1: attach this disk to me
1+>2: all your boxes are here
2: the database reads its log and goes on
::

## Three numbers that describe a disk
> ex: The bakery|**How many customers** per hour (IOPS), **how many kilos** of bread per hour (throughput), and **how long** one customer waits (latency). One man buying 200 breads is many kilos but only one customer.

- **IOPS:** how many reads or writes per second. Important for databases with many tiny accesses.
- **Throughput:** how many megabytes per second. Important for films, logs and backups.
- **Latency:** how long one access takes.

They belong together: **IOPS × size of one access = throughput**.

::stack The same disk, limit 16,000 IOPS and 1,000 MB per second
cols: Work | Each access | Which limit is reached first?
{tcp} Many tiny reads | 4 KB | IOPS: 16,000 × 4 KB = only 64 MB per second
{ip} Database pages | 16 KB | IOPS: 256 MB per second
{app} Large files | 1 MB | Throughput: 1,000 accesses are enough
::

::bars How many small reads per second?
scale: log
Old disk with spinning plates | about 150 | 150 | hot
Normal cloud disk | 3,000 | 3000
Fast cloud disk | 100,000 | 100000
Local NVMe | about 1 million | 1000000 | good
::

So if a database is slow, look at which of the limits is reached. A larger disk does not help when the IOPS are used up.

## Safe inside one building
A cloud disk is not one real disk. The provider writes each box to several machines at once, before it says "done".

::flow One write, several copies, one zone
Your server:s@0,1 | Volume:hl@1,1
Copy 1:db@2,0 | Copy 2:db@2,2
Your server > Volume
Volume > Copy 1
Volume > Copy 2
zone Zone A@0,0,2,2
::

But all copies are in the **same zone** (building). If the whole zone is down, so is your disk. Against that you need a second database in another zone.

## One disk, one server
Can two servers use the same disk? Technically sometimes. But each one keeps its own "book" in memory:

::seq Two books for one wall of lockers
Server A | Disk | Server B
0: box 500 is free, I take it
2: box 500 is free, I take it
0>1: write Anna's photo into 500
2=>1: write Ben's letter into 500
1!: Anna's photo is destroyed
::

So: one disk belongs to one server. If many servers need the same files, use shared file storage or object storage.

## Snapshots: a picture of the disk
A **snapshot** saves the state of this moment into cheap storage. The first one copies everything, the next ones only what has changed.

::cells Later snapshots are small
row Monday: 1:ok, 2:ok, 3:ok, 4:ok, 5:ok
row Tuesday: 1:dim, 2:dim, 3:warm, 4:dim, 5:dim
row Wednesday: 1:dim, 2:warm, 3:dim, 4:dim, 5:warm
note: yellow: only these boxes are copied again
::

Good for: backup, "make me a test copy of the real database", and moving into another zone or country.

## When to use what
| You need | Take |
| A database, a queue, the disk of a server | Block storage (network) |
| The lowest waiting time, and the data exists elsewhere too | Local disk |
| Photos, films, backups | [Object storage](object-storage.html) |
| Many servers read and write the same folders | File storage, or a [distributed file system](distributed-file-systems.html) |

## The official words
| They say | It means |
| **Attach, detach** | Plugging it into a server, and out again |
| **SAN (storage area network)** | Disks in another box, reached over a very fast network |
| **HDD, SSD** | The turning disk, and the one without moving parts |

!! Block storage gives numbered boxes that can be changed one by one. That is why databases sit on it.
!! IOPS × access size = throughput. For many tiny accesses the IOPS are the limit.
!! A network volume survives the death of the server, but it lives in one zone and belongs to one server at a time.
?? Why does a database not sit on object storage directly?
It must change small pieces in the middle of a file very quickly. In object storage you can only replace the whole object, and each access takes much longer.
?? 3,000 IOPS with 16 KB each: how many MB per second?
About 48 MB per second.
?? The server dies. What happens to a local disk, and what to a network disk?
The data on the local one is lost. The network one is attached to another server and goes on.
?? Why should two servers not write to one normal disk?
Each has its own idea of which boxes are free, so they overwrite each other.
?? Why is the second snapshot so much smaller?
It stores only the boxes that have changed since the first.
