title: MapReduce: a thousand machines count together
sum: Cut the work, do it side by side, bring equal things together, add up. Splits, shuffle, slow machines, unfair loads, and why Spark came after it.
words: mapreduce hadoop map reduce shuffle split partition combiner data locality straggler speculative execution skew salting word count join hdfs spark rdd dag memory fault tolerance batch
---
You have 10 TB of log files. Question: how often was each page opened? One machine that reads 200 MB per second needs **14 hours** just for reading. A thousand machines could do it in a minute. But who gets which part? How do the results come together? And what if one machine dies in the middle?

**MapReduce** is a recipe that answers all this once and for all. You write only two small functions. Google published it in 2004, and nearly all big data tools of today stand on its ideas.

> ex: Counting votes|10,000 ballot papers. Ten people each take 1,000 and make little heaps: Anna, Ben, Cara. Then one person collects **all** Anna heaps and adds them, another one all Ben heaps. Nobody has seen all papers, but the result is right.

## The two functions
- **Map:** gets one piece of the data and makes small notes out of it: "key, value".
- **Reduce:** gets **one key** and all its values, and makes one result out of them.

```
map(line):            reduce(page, numbers):
  page = line.page      return page, sum(numbers)
  emit(page, 1)
```

Everything else (cutting, sending, sorting, starting again after errors) is done by the system.

## A whole run
::flow From files to results
Part 1:st@0,0 | Map 1:s@1,0 | Reduce A to M:ok@2,0
Part 2:st@0,1 | Map 2:s@1,1 | Reduce N to Z:ok@2,2
Part 3:st@0,2 | Map 3:s@1,2
Part 1 > Map 1
Part 2 > Map 2
Part 3 > Map 3
Map 1 > Reduce A to M
Map 2 > Reduce A to M
Map 2 > Reduce N to Z
Map 3 > Reduce N to Z
::

::steps The phases
Cut | 10 TB into pieces of 128 MB | 80,000 pieces
Map | each machine works on its piece alone | side by side
Shuffle | equal keys travel to the same machine, and are sorted | the expensive part
Reduce | add up | side by side
Save | each reducer writes one file | done
::

### The same with real words
::tables Two machines read a few lines each
[map 1] page, n
home, 1
cart, 1
[map 2] page, n
home, 1
cart, 1
home, 1
op shuffle and sort
[arrives at A to M] page, values
cart, 1 + 1 !cool
home, 1 + 1 + 1 !ok
op reduce
[result] page, count
cart, 2
home, 3
::

## The program travels, not the data
The files lie on the disks of the same machines that calculate ([distributed file system](distributed-file-systems.html)). So the system starts the map function **where the piece already is**.

::bars What must be sent over the network for one piece?
The data to the program | 128 MB | 128 | hot
The program to the data | 1 MB | 1 | good
::

## The shuffle, and how to make it smaller
Which reducer gets which key? `hash(key)` divided by the number of reducers, and the rest decides. So all "home" notes from all machines land in one place.

This is the slowest part, because everything goes over the network. A **combiner** helps: each machine adds up its own notes **before** sending.

::cells Machine 1 sends two notes instead of five
row Without: home 1, home 1, home 1, cart 1, home 1
row With combiner: home 4:ok, cart 1:ok
::

| Calculation | May I add up early? |
| Sum, count | Yes |
| Largest, smallest | Yes |
| Average | **No!** The average of averages is wrong. Send sum and count instead |
| Middle value (median) | No |

## When something breaks
With a thousand machines something breaks every day. The system expects it:

::flow A machine dies in the middle
Boss:hl@1,0
Machine 1: piece 7:bad@0,1 | Machine 2:s@1,1 | Machine 3:s@2,1
Machine 1: piece 7 ~> Boss: silence
Boss +> Machine 3: do piece 7 again
::

This is so simple because map and reduce have no side effects: the same input always gives the same output. Doing a piece twice does no harm.

### The slow machine
One machine has a tired disk and is ten times slower. All others are finished, and everybody waits for it (a **straggler**).

::lanes Give the last piece to a second machine
x: 0, 1 min, 2 min, 3 min, 4 min, 5 min
lane Machine 1 :: 0-1.8 done:ok
lane Machine 2 :: 0-2 done:ok; 2.2-3.2 copy of piece 3:ok
lane Machine 3 :: 0-3.2 piece 3, very slow:hot
mark 3.2: the first one wins
::

The system starts the last pieces a second time somewhere else and takes whoever is first. It is called *speculative execution*.

### The unfair load
A second machine does not help if the **work** is unfair. If half of all lines are about the page "home", one reducer gets half of everything (**skew**).

::flow Break the big key into pieces, add up twice
home:c@0,1
home 1:s@1,0 | home 2:s@1,1 | home 3:s@1,2
home, all:ok@2,1
home > home 1
home > home 2
home > home 3
home 1 > home, all
home 2 > home, all
home 3 > home, all
::

Put a random number behind the big key (*salting*): `home#1`, `home#2`, `home#3`. Three machines share it, and a small second step adds the three results.

## Not only counting
**A search index:** map makes "word, document" out of each text, reduce collects all documents for one word ([search](search.html)).

**Joining two lists:** orders and customers both get the key "customer number". So they meet at the same reducer.

::tables Both lists send their rows with the same key
[orders] customer, sum
42, 30 dollars !ok
7, 12 dollars !cool
[customers] customer, name
42, Anna !ok
7, Ben !cool
op meet at the reducer
[joined] customer, name, sum
42, Anna, 30 dollars !ok
7, Ben, 12 dollars !cool
::

## Why hardly anybody writes it by hand today
- After **each** step everything is written to disk and read again. A calculation with ten steps, or one that repeats 50 times (training a model), waits for disks most of the time.
- Everything must be squeezed into map and reduce. Even a simple question needs a lot of code.
- It is only for finished heaps. Not for "now".

::flow Three jobs, and disks between all of them
Job 1:s@0,0 | disk:st@1,0 | Job 2:s@2,0
Job 3:s@0,1 | disk#2:st@1,1 
Job 1 > disk
disk > Job 2
Job 2 > disk#2
disk#2 > Job 3
::

**Spark** knows the whole plan before it starts, keeps results **in memory** between the steps, and offers ready functions such as filter, join and even [SQL](sql.html). For repeated calculations it is up to 100 times faster.

::stack Old and new
cols: | MapReduce | Spark
{plain} Between the steps | Disk | Memory, disk only if needed
{plain} After a crash | Do the piece again | Calculate the lost piece again from the plan
{plain} You write | Two functions | Whole chains, or SQL
{good} The ideas | Cut, shuffle, bring together | **The same**
::

In interviews nobody wants you to program it. But the ideas are everywhere: cut the data, work side by side, bring equal keys together, avoid the network, repeat what failed.

## The official words
| They say | It means |
| **Partitioner** | Decides which word goes to which adder |
| **Data locality** | The work goes to the data |
| **Hadoop, HDFS** | The free system, and its files |
| **DAG (directed acyclic graph)** | A plan of many steps without a circle. Spark uses it |

!! Map works on each piece alone, the shuffle brings equal keys together, reduce adds them up.
!! The shuffle is the expensive part, so I add up early with a combiner, if the calculation allows it.
!! One very frequent key makes one machine slow. I split it into several keys and add up in a second step.

?? What does the shuffle do?
It sends all notes with the same key to the same machine and sorts them.
?? Why is the program sent to the data?
The program is about 1 MB, the piece of data 128 MB. So the network has much less to carry.
?? May a combiner calculate averages?
No. The average of averages is wrong. Send sum and count, and divide at the very end.
?? One machine is ten times slower than the others. What happens?
Its piece is started again on another machine, and the first finished result counts.
?? Why is Spark faster?
It keeps results in memory between the steps and does not write everything to disk each time.
