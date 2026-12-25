title: Cassandra and DynamoDB up close
sum: Databases for enormous amounts of writes. Why you must know your questions first, how three copies vote, and how one famous key can ruin everything.
words: cassandra dynamodb wide column nosql partition key clustering key sort key quorum consistency level replication factor hinted handoff read repair hot partition gsi global secondary index single table design tombstone scylla bigtable
---
A chat app stores 100 billion messages per day. No single leader can take that. Here databases help that have **no leader at all**: every machine can take every write.

## The most important thing: the key
A table has a key with two parts:

::tables Messages: the first part finds the machine, the second part sorts
[messages] chat_id = where, time = order, sender, text
chat 7, 10:00, Anna, Hi Ben
chat 7, 10:01, Ben, Hi Anna
chat 7, 10:05, Anna, Lunch?
chat 9, 09:30, Cara, Good morning
::

::stack Two parts, two jobs
cols: Part | Job | Names
{hot} **Partition key** | Decides on which machine the data lies. All rows with the same one are together | partition key (in both)
{good} **Sort key** | The order inside this group | clustering key (Cassandra), sort key (DynamoDB)
::

"The last 50 messages of chat 7" is now extremely quick: one machine, one place, read 50 rows that lie side by side.

But: "all messages of Anna, in all chats"? The database would have to ask **every** machine. So the rule is the opposite of [SQL](schema-design.html):

::stack Think the other way round
cols: | First ask | Then
{plain} **SQL** | Which things are there? | Tables for the things, and any question later
{good} **Cassandra, DynamoDB** | Which questions will I ask? | One table for each question
::

If you need both questions, you store the message **twice**, sorted differently. Disk space is cheap, searching everywhere is not.

## How the machines share the data
All machines stand on a [ring](sharding.html). Each key belongs to one place, and the copies lie on the next machines.

::ring Key "chat 7" belongs to B, copies on C and D
nodes: A@0, B@72, C@144, D@216, E@288
keys: chat 7@40>B
::

There is no boss. Your program may ask any machine, and this one passes the question on.

## Voting: how many must say yes?
There are N = 3 copies. For each question you may choose how many must answer.

::seq Writing with 2 of 3
Program | Machine B | Machine C | Machine D
0>1: write "Hi"
0>2: write "Hi"
0x>3: write "Hi" || D is just restarting
1+>0: done
2+>0: done
0+: 2 of 3 is enough
::

::stack The rule: if W + R is larger than N, you always see the newest
cols: Writing (W) | Reading (R) | What you get
{good} 2 of 3 | 2 of 3 | Always at least one machine that knows the newest. The usual choice
{tcp} 1 of 3 | 1 of 3 | Quickest, but perhaps old
{eth} 3 of 3 | 1 of 3 | Very quick reading, but writing stops when one is down
::

::cells Why 2 + 2 works: the two groups always share one machine
row Written on: B:ok, C:ok, D:dim
row Read from: B:dim, C:hot, D:cool
note: C is in both groups, so the newest version is among the answers
::

### And what about D, which has missed it?
1. **Hinted handoff:** B keeps a note: "give this to D when it is back".
2. **Read repair:** when somebody reads and D has something old, it is corrected at once.
3. **Repair at night:** copies compare themselves with a [Merkle tree](clever-structures.html).

If two copies differ, the one with the later time wins. (That can go wrong, see [clocks](clocks-order.html).)

## Why writing is so quick
Each machine only adds the write to a log and to its memory. Later it writes sorted files. No searching for the right place on the disk. That is the [LSM tree](storage-engines.html).

The other side: deleting is also only a note ("this is gone", a **tombstone**). Who constantly deletes, for example uses the table as a queue, soon reads thousands of such notes. Do not do that.

## The great danger: a hot key
::cells One famous chat gets everything
row Machine: A, B, C, D, E
row Load: 5%:ok, 96%:hot, 6%:ok, 4%:ok, 5%:ok
::

More machines do not help: the key still lies on B. The cure is a key with more parts:

::stack Spread the hot key
cols: Before | After | Effect
{good} chat 7 | chat 7 + day | A new group each day. No group gets endlessly large
{eth} video 1 (likes) | video 1 + number 0 to 9 | Ten places write. When reading, add up all ten
::

In DynamoDB one partition can take about 1,000 writes and 3,000 reads per second. That is the number to remember.

## Asking by something else
In DynamoDB you can add a second key order (**global secondary index**). In the background it is simply a second table that is filled a little later. So it can be a moment behind, and it costs writes as well.

## Which of them?
::stack Three well known ones
cols: | Cassandra | DynamoDB | MongoDB
{plain} Who runs it | You | Amazon, nothing to care for | You or a service
{plain} Data looks like | Rows in groups | Rows in groups, up to 400 KB each | JSON documents, up to 16 MB
{plain} Leader | None | One per partition (you do not see it) | One per shard
{plain} Questions | Only along the key | Only along the key, or an extra index | Quite free, many indexes
{good} Take it for | Enormous writes, several regions | The same on AWS without work | Data without a fixed form
::

> tip: What to say|"The access is always by chat, sorted by time, and there are very many writes. So a wide-column store such as Cassandra, with the chat as partition key and the time as sort key." That is one sentence with need, choice and key.

## The official words
| They say | It means |
| **Replication factor** | How many copies there are, often 3 |
| **Consistency level (ONE, QUORUM, ALL)** | How many copies must answer |
| **Quorum** | More than half of the copies |
| **ScyllaDB, Bigtable** | A quicker sister, and the one from Google |

!! First I write down my questions, then I choose the partition key so that each question goes to one machine.
!! With 3 copies I write to 2 and read from 2. So I see the newest value, and one machine may fail.
!! If one key gets too hot, I add a second part to it, for example the day or a number.

?? What does the partition key decide?
On which machine the row lies. All rows with the same key are together.
?? N = 3, W = 1, R = 1. Do you always read the newest value?
No. You can hit a copy that has not got it yet. W + R must be larger than N.
?? Why do you store the same data twice here?
Because each table answers only one kind of question quickly.
?? What is a tombstone?
A note that something was deleted. Too many of them make reading slow.
?? The likes of one video get 20,000 writes per second. What do you do?
Split the counter into many parts (video + 0 to 49) and add them up when reading, or collect the likes first and write only sums.
