title: Many machines: what can go wrong?
sum: On one machine a call never gets lost and there is one clock. With many, all of that is gone. The ten troubles that the rest of this course solves.
words: distributed systems challenges partial failure unreliable network latency global clock ordering partition consensus fallacies of distributed computing tracing debugging single machine
---
A program on one computer lives in a safe little world. Function A calls function B, and B answers. Always. As soon as A and B live on two computers, there is a cable in between, and everything you took for granted must be thought about again.

> ex: One cook or five kitchens|One cook in one kitchen knows everything: what is on the stove, what is missing, what time it is. Now cook the same menu in five kitchens in five cities, and talk only by letters. Letters get lost, some arrive twice, and the clocks on the walls are not the same.

::stack What you lose
cols: | One machine | Many machines
{plain} A call | Always arrives | May get lost, or arrive twice
{plain} A crash | Everything stops. That is clear | One part stops, the rest goes on
{plain} Time | One clock | Every machine has its own
{plain} The data | In one place | Copies that may be different
{plain} Time for a call | 0.000001 ms | 0.5 to 200 ms
::

## Why do we do it anyway?
1. The data do not fit on one machine.
2. Too many requests for one machine.
3. Users live on all continents, and [distance costs time](latency.html).
4. One machine **will** break one day, and then everything is gone.

If none of the four is true for you, stay with one machine. Really.

## 1. The network is not reliable
You ask, and nothing comes back. What happened?

::seq Three stories, and all look the same to you
Orders | Payment
0x>1: charge 30 || the question got lost
0: no answer
--- or
0>1: charge 30
1!: crashed while working
0: no answer
--- or
0>1: charge 30
1: charged
1x>0: done || only the answer got lost
0: no answer
::

In the first story you must ask again. In the third one asking again takes the money twice. **You cannot tell them apart.** The way out: [a time limit, and requests that may safely be repeated](retries-breakers.html).

## 2. Only one part fails
On one machine it is all or nothing. Here a chain can break in the middle.

::flow Half done
Order:c@0,1
Stock, reserved:ok@1,0 | Payment, charged:ok@1,1 | Parcel service, no answer:bad@1,2
Order +> Stock, reserved: 1
Order +> Payment, charged: 2
Order => Parcel service, no answer: 3
::

And now? Try again? Give the money back? Somebody has to clean up, also when the one who should clean up crashes as well. See [one order, three databases](distributed-transactions.html).

## 3. Small waiting times add up
::bars One call
A function in the same program | 0.000001 ms | 0.000001 | good
Another machine, same building | 0.5 ms | 0.5
Another continent | 150 ms | 150 | hot
scale: log
::

::lanes Five questions of 100 ms each
x: 0, 100 ms, 200 ms, 300 ms, 400 ms, 500 ms
lane One after the other :: 0-1 1:hot; 1-2 2:hot; 2-3 3:hot; 3-4 4:hot; 4-5 5:hot
lane At the same time :: 0-1 all five:ok
::

## 4. There is no common clock
Each machine has a small crystal that swings a bit too fast or too slow. After a day two machines can be a second apart. See [why clocks are never equal](clock-synchronization.html).

## 5. So, what came first?
::lanes By the clocks, the answer was written before the question
x: 10:00:00, 10:00:01, 10:00:02, 10:00:03
lane Anna (2 s ahead) :: 2-3 question at 02:hot
lane Ben (right) :: 1-2 answer at 01:ok
::

Anna asked, then Ben answered. But her clock runs ahead, so sorted by time the answer stands above the question. The cure is not a better clock but [counting](lamport-timestamps.html).

## 6. Copies are not always equal
You keep three copies, so that one may die. You change copy 1. For a moment copies 2 and 3 are old. Who reads there gets the old value. How much of this you allow is a choice, with [names for each level](consistency-models.html).

## 7. The line between two groups breaks
All machines are fine, but the left group cannot reach the right one.

::flow Everybody lives, but nobody can reach the other side
Users in Europe:c@0,0 | Users in America:c@2,0
Machine 1:s@0,1 | Broken line:x@1,1 | Machine 2:s@2,1
Users in Europe > Machine 1: stock is 1, sell it?
Users in America > Machine 2: stock is 1, sell it?
Machine 1 -- Broken line
Broken line -- Machine 2
::

Either both sell, and perhaps you have sold one lamp twice. Or one side says "sorry, not now". There is no third way. This is the [CAP rule](cap.html).

## 8. Agreeing on anything is hard
"Who is the leader?" sounds easy. But votes get lost, voters die in the middle of the vote, and a dead one comes back and believes it is still the leader. The way out is a [majority](consensus.html).

## 9. Finding a mistake
On one machine you read one log from top to bottom. Here the story of one click lies in ten logs with ten clocks.

::flow One number travels along with the request
Phone:c@0,0 | Gateway:s@1,0 | Orders:s@2,0
Payment:s@2,1 | All logs, search for ab12:hl@1,1
Phone > Gateway: request ab12
Gateway > Orders: ab12
Orders > Payment: ab12
Gateway ~> All logs, search for ab12
Payment ~> All logs, search for ab12
::

More: [tracing](tracing.html).

## Eight beliefs that are wrong
Engineers wrote this list more than 25 years ago, and people still fall for it.

::stack "Of course ..."
cols: You believe | The truth
{hot} The network always works | Cables, switches and settings fail every week
{hot} A call costs no time | 0.5 ms next door, 150 ms to another continent
{hot} There is room for any amount of data | A full line makes everybody slow
{hot} The network is safe | Encrypt also [inside](service-mesh.html)
{hot} The machines stay where they are | They come and go, see [service discovery](service-discovery.html)
{hot} One person looks after everything | Many teams, and each changes something
{hot} Sending is free | Packing, unpacking and traffic cost money
{hot} The network is the same everywhere | Phones, offices and clouds are all different
::

> tip: Only as much as needed|One database with a copy, some servers without memory in front, a cache. That carries surprisingly many users. Cut further only when you can say which of the four reasons it is.

## The official words
| They say | It means |
| **Network partition** | The machines live, but cannot hear each other |
| **Unreliable network** | Messages get lost, come late or come twice |
| **Clock skew** | Two clocks never show quite the same |
| **Fallacies of distributed computing** | Eight wrong beliefs, like "the network is reliable" |

!! With many machines messages get lost, parts fail alone, and there is no common clock. I design for these three from the start.
!! No answer does not mean "not done". So every important request can be repeated without harm.
!! I distribute only for a reason: size, load, distance or safety against failure.
?? You send a request and hear nothing. What do you know?
Nothing. It may be lost, still running, or done with only the answer lost.
?? What is a partial failure?
Some parts have done their work and others have not. The system stands half done.
?? Why can you not simply sort all events by their time?
Each machine has its own clock, and they differ by milliseconds or even seconds.
?? Name four good reasons to use several machines.
Too much data, too many requests, users far away, and one machine may break.
?? What do you do first to be able to find mistakes later?
Give each request a number that travels through all services and stands in all logs.
