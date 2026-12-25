title: When too much must be written
sum: Why copies do not help here. Write less, write in bundles, let a queue swallow the peak, split the data, and decide what may be lost.
words: write heavy high write traffic scaling writes b-tree lsm tree index cost batching bulk insert queue kafka buffer consumer lag backlog idempotent sharding shard key hot shard composite key split counter aggregate before writing overwrite latest value sampling durability acks write behind time series
---
For readers you can make copies. For writers you cannot: **every new piece of data must really be stored**, and each copy has to store it too.

::flow Copies make reading easier, but not writing
Writers:c@0,1 | Leader:hl@1,1 | Copy 1:db@2,0 | Copy 2:db@2,2
Writers => Leader: 100%
Leader => Copy 1: again 100%
Leader => Copy 2: again 100%
::

And one single `INSERT` is more work than it looks:

::steps What the database does for one row
Write it into the [safety log](transactions.html) | On the disk, before it says "done"
Put it into the table | At its place
Change **every** index | Five indexes = five more places
Lock, if somebody else touches the same row | And others wait
::

> ex: The electricity meters|12 million homes have a meter that reports **every 10 seconds**. 12,000,000 / 10 = **1.2 million writes per second**. One good SQL database takes perhaps 20,000 to 40,000 simple rows per second.

## 1. First question: must all of it be written?
The cheapest write is the one that never happens.

::stack Three ways to write less
cols: Way | Example | What you give up
{good} **Add up first** | Not 300 times "+1 view", but once "+300" | Some seconds of numbers, if a server dies
{good} **Overwrite** | The screen shows only the power **now**. One place per meter, always replaced | The history (store it elsewhere, more roughly)
{ip} **Take samples** | Store one value per minute instead of six | The details in between
::

For our meters: the bill needs one value per minute, not six. That is already 200,000 per second instead of 1.2 million.

## 2. Make each write cheap
**Fewer indexes.** For reading, an index is a gift. For writing, it is a tax. Keep only those that a question really uses.

**The right kind of database:**

::stack Two ways to store
cols: Point | [B-tree](b-trees.html): PostgreSQL, MySQL | [LSM tree](lsm-trees.html): Cassandra, ScyllaDB
{plain} A new row | Find the page, change it, somewhere on the disk | Put it into memory, later write a whole sorted file at once
{good} Writing | Good | Very fast
{plain} Reading | Fast | May look into several files
{ip} Good for | Orders, accounts | Measurements, messages, positions
::

**In bundles.** Each trip to the database costs time, no matter how much you carry:

::lanes 1,000 rows
x: 0 s, 0.25 s, 0.5 s, 0.75 s, 1 s
lane One by one :: 0-4 1,000 trips, 1,000 times "done":hot
lane In one bundle :: 0-0.5 1 trip:ok
::

Collect until you have 1,000 rows **or** 1 second has passed, whichever comes first. Without the second rule, the last few rows would wait for hours at night.

> warn: What lies in memory can be lost|If the server dies, the collected rows are gone. Fine for measurements. Not for a payment.

## 3. A queue in front, for the peaks
At 7 in the evening everybody switches on the oven. Put a [queue](queues.html) in between, for example Kafka. It can swallow a lot, because it only appends to a file.

::plot The queue fills and drains
x: time
y: writes per second
xt: 0=18:00, 4=19:00, 8=20:00
yt: 3=normal, 8=peak
line arrive [hot]: 0 3, 3 3, 4 8, 5.2 8, 6 3, 8 3
line stored [good]: 0 3, 3 3, 3.4 5, 8 5
mark 4.6 8 a: more comes than the database can take
mark 7 5 a: it catches up
::

You buy the database for "stored", not for the peak. But know the prices:

- **Later visible.** The answer "got it" comes before the row is in the database.
- **Twice.** A worker may crash after storing and before saying "done". Then the message comes again. So each message has a number, and storing it a second time must change nothing ([idempotent](idempotency.html)).
- **No cure for ever.** If the workers are **always** too slow, the queue only grows. Watch how far they are behind (*lag*). More workers help only up to the number of partitions.

## 4. Share it among many machines
::flow Split by the number of the meter
Meter 8812:c@0,1 | which part?:p@1,1 | Part 1:db@2,0 | Part 2:db@2,1 | Part 30:db@2,2
Meter 8812 > which part?
which part? > Part 1
which part? > Part 2: 8812
which part? > Part 30
::

If one part takes 40,000 per second, 1.2 million need 30 parts, better 40, so that there is air ([sharding](sharding.html)).

::stack The key decides everything
cols: Split by | Writes | Reading | Result
{good} Number of the meter (hashed) | Even | One home = one part | Good
{hot} Time | Everything new goes to **one** part, the newest | Easy | Bad
{plain} Pure chance | Even | You must ask all parts | Only if you never read single homes
{good} Meter + day | Even | One home, one day | Best for long histories
::

- With `number % 30`, a 31st part moves nearly everything. [Consistent hashing](consistent-hashing.html) moves only a small part.
- Try to keep one action inside one part. Moving money between two parts needs a [saga](saga.html).

**One single row that everybody changes** (likes of a star) is not cured by splitting. That is a [hot key](hot-keys.html).

## What may be lost?
Speed is often bought with risk. So sort your data into two boxes **before** you choose:

::stack Two boxes
cols: Box | Examples | Say "done" when | You may use
{hot} Never lose | Payments, orders, chat messages | It is on several disks | Copied database, queue with `acks=all`, repeat safely
{good} A little loss is fine | Views, clicks, positions | It has arrived | Memory, bundles, adding up, samples
::

::cells From fast to safe
row Where it lies: only memory:hot, one disk:warm, three machines:ok
row When it dies: gone:hot, maybe gone:warm, still there:ok
row Speed: fastest, middle, slowest
::

## All together: the meters
::flow Two ways out of one queue
Meters:c@0,0 | API servers:s@1,0 | Kafka:q@2,0 | Now-writer:s@2,1 | Bundle-writer:s@1,1 | Redis (now):cache@2,2 | Cassandra (history):db@1,2 | App of the home:c@0,2
Meters > API servers
API servers > Kafka: by meter
Kafka > Now-writer
Kafka > Bundle-writer
Now-writer > Redis (now): overwrite
Bundle-writer > Cassandra (history): bundles
App of the home > Cassandra (history)
::

The two writers do not disturb each other. If the history is slow, the "now" picture still works.

## The official words
| They say | It means |
| **Write heavy** | More comes in than one database can take |
| **Bulk insert (batching)** | Many rows in one go |
| **Consumer lag, backlog** | How much is still waiting |
| **Composite partition key** | Two facts in one key, so that it spreads better |
| **Coalescing** | Many changes of one thing become the last one |
| **Durability** | After the "ok" it is never lost |
| **Load shedding, backpressure** | Drop the unimportant, or slow the senders down |

## In the interview
::steps Say it in this order
Ask | How many per second, and at the peak? May it be late? May some be lost? All values, or only the newest?
Calculate | Is one database enough?
Write less | Add up, overwrite, samples, bundles
Choose the database | Much that is only added: LSM
A queue | If there are peaks, or nobody has to wait for it
Split | Which key, and what about a hot one?
Safety | What is never lost, and how
::

!! Replicas do not help with writes, because each replica repeats every write. I reduce, batch, buffer and then shard.
!! I partition by meter ID, not by time, because with time all new writes would hit the newest shard.
!! Payments are confirmed only after they are replicated. View counts may sit in memory for a second.

?? Why do read replicas not help against too many writes?
Every copy must store every write as well. So the work is not divided, it is repeated.
?? You collect rows and write them in bundles of 1,000. What else do you need?
A time limit, so that a half full bundle does not wait forever. And you must accept that the rows in memory may be lost.
?? The queue grows and grows all day. What does it tell you?
The workers are slower than the arrivals all the time. A queue helps only with short peaks. Add workers and partitions, or write less.
?? Why is time a bad key for splitting?
Everything new has the newest time, so one part gets all writes and the others sleep.
?? For which data may you say "done" before it is on a disk?
For data where a small loss does not hurt, like views or positions. Never for orders or payments.
