title: Vector clocks: who knew what?
sum: One number is not enough to see that two people changed the same thing without knowing of each other. A small list of numbers is. With an example, step by step.
words: vector clock version vector concurrent conflict siblings dotted version vector dynamo riak causality merge last write wins crdt pruning client id server id sync offline
---
Anna and Ben plan a trip and share a packing list. In the train both are offline. Anna adds "tent". Ben adds "map". Later both phones send their list. Which one is newer? **Neither.** If the system keeps only one of them, something is missing in the forest.

[Lamport numbers](lamport-timestamps.html) cannot see this. They always say "3 is smaller than 4", also when the two have nothing to do with each other. We need something that can say: "these two did not know of each other".

> ex: Which letters have you read?|Instead of "I am at letter 7" you say: "I have read 3 letters from Anna and 2 from Ben." If I have read 2 from Anna and 4 from Ben, everybody sees at once: each of us knows something that the other does not.

## One counter for each machine
A **vector clock** is a small list. The place of Anna says: "so many changes of Anna do I know."

::cells How to read [2, 1, 0]
row Clock: 2:cool, 1:ok, 0
brace 0: from Anna
brace 1: from Ben
brace 2: from Cara
::

## Three rules
::steps Nearly the same as Lamport's
Something happens at my place | Count up **my own** place
I send something | Count up my own place and put the whole list on the message
Something arrives | Take the larger one **in each place**, then count up my own place
::

::seq An example. The lists are always [Anna, Ben, Cara]
Anna | Ben | Cara
0: add "tent": [1,0,0]
2: add "soap": [0,0,1]
0>1: send [2,0,0]
1: larger ones [2,0,0], plus mine: [2,1,0]
1>2: send [2,2,0]
2: larger ones [2,2,1], plus mine: [2,2,2]
::

Cara had [0,0,1] and gets [2,2,0]. Place by place the larger one: 2, 2, 1. Then her own plus 1: [2,2,2]. Now she knows everything.

## Comparing two lists
::stack Four possible results
cols: A and B | What you see | It means
{good} [1,0,0] and [2,1,0] | B is larger or equal **everywhere** | A was before B. B is simply newer
{good} [2,2,2] and [2,1,0] | A is larger or equal everywhere | B was before A
{plain} [1,1,0] and [1,1,0] | All equal | The same
{hot} [1,0,0] and [0,0,1] | Once A is larger, once B | **Concurrent.** Neither knew of the other
::

Look at the last line: "tent" is [1,0,0], "soap" is [0,0,1]. Anna is ahead in the first place, Cara in the third. So a conflict is possible, and the system must not throw one of them away.

## In practice: version numbers of a thing
For stored data one uses the same idea for each **thing**: how many changes from which machine are in this version?

::flow The packing list splits, and comes together again
[1,0] tent:s@0,1
[2,0] tent, lamp:ok@1,0 | [1,1] tent, map:ok@1,2
Two versions:bad@2,1 | [3,1] all three:ok@3,1
[1,0] tent > [2,0] tent, lamp: Anna
[1,0] tent > [1,1] tent, map: Ben
[2,0] tent, lamp > Two versions
[1,1] tent, map > Two versions
Two versions +> [3,1] all three: join
::

[2,0] and [1,1]: neither is larger everywhere. So the database keeps **both** and gives both to the next reader. They are called **siblings**. The joined version gets the largest of each place, and one more: [3,1]. It is larger than both, so the conflict is over.

## Who decides then?
The vector clock only **finds** the conflict. It does not solve it.

::stack Four ways out
cols: Way | Example | Price
{tcp} Ask the person | "Two versions. Which one?" | Nobody likes this question
{good} A rule of the program | Packing lists: take everything from both | Something that was deleted may come back
{ip} [Data that merge by themselves](crdts.html) | Counters, sets, texts | Only for certain kinds of data
{hot} The later time wins | One is thrown away | Simple, but a change is lost without a word
::

The well-known example is Amazon's shopping cart: two versions were joined, so nothing you had put in was ever lost. But now and then a deleted book was back again.

## Whose names stand in the list?
- **One place for each phone:** exact, but with a million users the list gets endless.
- **One place for each server:** short, only 3 to 5 places. But two people who write over the same server at the same time look like one after the other, or the server collects more and more siblings. Newer systems add one little dot, "exactly this change", and that solves it (*dotted version vectors*, used in Riak).

## What does it cost?
::bars Extra data with each value of 100 bytes
3 servers | 36 bytes | 36 | good
100 phones | 1,200 bytes | 1200
10,000 phones | 120,000 bytes | 120000 | hot
scale: log
::

If the list gets too long, some throw out the oldest places. Then it can happen that something looks like a conflict although it is none. That is annoying but not dangerous.

## When?
**Yes:** several places accept writes, and no change may get lost: apps that work offline, databases without a leader.
**No:** one leader takes all writes. Then a simple number is enough: version 7, version 8.

> note: Do not mix them up|Amazon's old system **Dynamo** used vector clocks. The product **DynamoDB** that you can rent today does not: it has a leader for each part.

## The official words
| They say | It means |
| **Causality** | Which change came because of which |
| **Concurrent versions (siblings)** | Two changes that did not know of each other. Both are kept |
| **Conflict resolution** | Making one out of the two |
| **Pruning** | Cutting old entries off, so that the list stays short |
| **Last write wins (LWW)** | The easy way: the later time wins, the other is lost |

!! A vector clock has one counter per node. Comparing two of them tells me: before, after, or concurrent.
!! Concurrent means a possible conflict. I keep both versions until somebody or some rule joins them.
!! With a single leader I do not need it, a version number is enough.
?? Compare [3,1,0] and [2,2,0].
Concurrent. The first is ahead in place one, the second in place two.
?? Compare [2,1,0] and [2,3,1].
The first was before the second, because no place is larger.
?? You are Ben with [1,4,0] and get [3,2,5]. What is your new list?
The larger ones are [3,4,5], plus one for Ben: [3,5,5].
?? What are siblings?
Two versions of the same thing that arose without knowing of each other. The database keeps both.
?? Does a vector clock solve conflicts?
No, it only shows them. The solution is a rule, a person or a special data type.
