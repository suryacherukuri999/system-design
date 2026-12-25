title: Distributed file systems: one file on a hundred disks
sum: Cut a huge file into blocks, store each block three times, and let one server remember where everything is. The idea of Google's file system and HDFS.
words: distributed file system gfs hdfs namenode datanode chunk block replication rack awareness heartbeat pipeline small files metadata checksum data locality hadoop spark ceph lustre
---
A log of 100 TB does not fit on one disk. And even if it did: reading it at 200 MB per second would take nearly six days. With 1,000 disks at the same time it takes 8 minutes. A **distributed file system** makes many machines look like one huge disk.

> ex: The very long book|A book of 10,000 pages is copied by hand. One person needs years. So you take it apart: 100 people get 100 pages each. One list on the wall says who has which pages. And to be safe, every page is given to three people.

## The parts
::flow One remembers, many store
Name server:hl@0,0 | Your program:c@0,1
Data server 1:db@2,0 | Data server 2:db@2,1 | Data server 3:db@2,2
Your program > Name server: where is it?
Your program > Data server 2: give me the block
Name server ~> Data server 1: watches over all
::

- The **name server** (NameNode) knows all file names, and which block lies on which machine. It never touches the data itself.
- The **data servers** (DataNodes) store the blocks. There may be thousands.

## Cut into large blocks
The file is cut into blocks of 128 MB. A file of 1 GB has 8 of them, and each one is stored three times on different machines.

::tables Where are the blocks?
[access.log, 400 MB] block, size, lies on
1, 128 MB, machine 1 + 4 + 5 !cool
2, 128 MB, machine 2 + 4 + 6 !ok
3, 128 MB, machine 1 + 3 + 6 !warm
4, 16 MB, machine 2 + 3 + 5
::

Why so large? A normal disk has blocks of 4 KB. With 128 MB the list of blocks stays short, and a disk that has once found its place can read for a long time without jumping.

::bars Blocks to remember for 1 TB
scale: log
Blocks of 128 MB | 8,192 | 8192 | good
Blocks of 4 KB | 268 million | 268435456 | hot
::

## Reading
::seq Ask once, then fetch directly
Program | Name server | Machine 4 | Machine 6
0>1: where is access.log?
1>0: block 1 on 1, 4, 5. Block 2 on 2, 4, 6 ...
0>2: block 1
2+>0: 128 MB
0>3: block 2
3+>0: 128 MB
::

The big data never goes through the name server. That is why one small server is enough for thousands of machines. The program takes the **nearest** copy, and it can fetch several blocks at the same time.

## Writing: pass it on
Each block must reach three machines. If your program sent it three times, its own line would be full. So it sends it **once**, and the machines pass it on like a bucket of water.

::seq The chain
Program | Machine 1 | Machine 4 | Machine 5
0>1: small piece
1>2: passes it on
2>3: passes it on
3+>2: saved
2+>1: saved
1+>0: saved three times
::

If machine 4 dies in the middle, the chain is closed without it, and later somebody makes the missing copy.

## Where do the three copies go?
Servers stand in cupboards (**racks**). Each rack has one network box and one power line, so a whole rack can fail at once.

::flow One here, two in another rack
Machine 1^copy 1:ok@0,0 | Machine 2:x@0,1
Machine 4^copy 2:ok@1,0 | Machine 5^copy 3:ok@1,1
Machine 7:x@2,0 | Machine 8:x@2,1
zone Rack A@0,0,0,1
zone Rack B@1,0,1,1
zone Rack C@2,0,2,1
::

This is a good middle way: if rack A or rack B burns, at least one copy lives. And only one copy had to travel between the racks, where the network is narrow.

## Something always breaks
With 3,000 machines one or two die every day. So nobody runs to repair it. The system does it alone.

::lanes A machine dies
x: 0, 5 min, 10 min, 15 min
lane Machine 4 :: 0-0.6 "I am alive":ok; 0.6-3 silent:hot
lane Name server :: 0-0.6 all well:ok; 0.6-2 waits, perhaps it comes back:warm; 2-3 orders new copies:ok
mark 2: declared dead
::

- Every 3 seconds each machine sends "I am alive" (a [heartbeat](heartbeats.html)).
- After about 10 minutes of silence it counts as dead. The name server looks up which blocks were on it and lets others copy them.
- Every block also has a [checksum](checksums.html). If a disk has silently damaged a block, the reader notices it, takes another copy, and the bad one is replaced.

## The weak point: the one who remembers
If the name server dies, all data is still there, but nobody can find it. So there is a **second one** that reads along in the same log and takes over within a minute.

And the list must fit into its memory. Each file and each block costs about 150 bytes.

::bars Memory of the name server for the same 100 TB
scale: log
Files of 1 GB | about 135 MB | 135 | good
Files of 100 KB | about 300 GB | 300000 | hot
::

This is the **small files problem**. A million tiny files are a burden, a thousand huge ones are easy. So put small ones together into larger files, or use [object storage](object-storage.html).

## What you cannot do
- Change something in the middle. You can only write a new file, or **add at the end**.
- Two programs writing into the same file at once.
- Quick single reads. It is made for reading a lot, not for "give me row 7".

This sounds strict, but for logs and measurements it is exactly right. And because nothing changes, the three copies can never disagree.

## Bring the work to the data
Moving 100 TB over the network takes long. Moving a program of 1 MB takes nothing. So the program is sent to the machines where the blocks already lie, and each one works on its own blocks. That is the idea behind [MapReduce](mapreduce.html) and Spark.

::flow The program travels, not the data
Program, 1 MB:hl@0,1
Machine 1^block 1:db@1,0 | Machine 2^block 2:db@1,1 | Machine 3^block 3:db@1,2
Result, small:ok@2,1
Program, 1 MB > Machine 1^block 1
Program, 1 MB > Machine 2^block 2
Program, 1 MB > Machine 3^block 3
Machine 1^block 1 > Result, small
Machine 2^block 2 > Result, small
Machine 3^block 3 > Result, small
::

## This, or object storage?
::stack Two neighbours
cols: | Distributed file system | Object storage
{plain} Names | Real folders | One long name
{plain} You talk to it by | File commands | Web requests (HTTP)
{plain} Add at the end | Yes | No, only a new object
{plain} Many small files | Bad | Fine
{plain} Who runs it? | You | The cloud provider
{plain} Work on the same machines | Yes | No, data comes over the network
::

Today most new systems take object storage, because nobody has to run it. The older way is still found in large data centres and in machines for scientific computing and AI training.

## The official words
| They say | It means |
| **GFS, HDFS** | The system of Google, and the free one built after it (Hadoop) |
| **Chunk (block)** | One piece of a file, 64 or 128 MB |
| **Metadata server (NameNode)** | Knows which piece is where, but holds no pieces |
| **Replication factor** | How many copies each piece has, mostly 3 |
| **Rack awareness** | The copies stand in different racks, so one broken rack is no harm |
| **Replication pipeline** | Each machine passes the copy on to the next |
| **Data locality** | The work goes to the machine that has the data |
| **Ceph, Lustre** | Two other systems of this kind |

!! A name server keeps only the list of blocks. The data goes directly between the program and the data servers.
!! Large blocks, three copies, one in one rack and two in another. Dead machines are noticed by missing heartbeats and repaired automatically.
!! It is made for huge files that are written once and read from start to end, not for small files or changes in the middle.
?? Why does the data not go through the name server?
It would be a bottleneck. It only tells you where the blocks are.
?? Why are the blocks as large as 128 MB?
The list of blocks stays short, and disks can read long stretches without jumping.
?? Why not put all three copies into the same rack?
A rack can lose its power or network as a whole.
?? What is the small files problem?
Each file costs memory in the name server, no matter how small the file is.
?? How does a write reach three machines without sending it three times?
The program sends it to the first one, which passes it on to the second, and so on.
