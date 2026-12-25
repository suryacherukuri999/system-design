title: Dead letter queues: a place for broken messages
sum: One message fails again and again. Where to put it so that the others can go on, and how to bring it back once the mistake is repaired.
words: dead letter queue dlq poison message retry backoff visibility timeout maxreceivecount redrive rabbitmq exchange ttl kafka retry topic transient permanent failure replay monitoring retention owner
---
A worker takes a message, tries, fails. It goes back into the queue, comes again, fails again. If the message itself is broken, it will fail for ever.

::seq One bad message, all day long
Queue | Worker
0>1: message 13
1=>0: error: no address in it
0>1: message 13
1=>0: error: no address in it
0>1: message 13
1=>0: error: no address in it
0: 14, 15, 16 are still waiting
::

Such a message is called a **poison message**. The answer: after some tries, put it aside into a second queue, the **dead letter queue** (DLQ).

> ex: The post office again|A letter with no readable address is not carried around for ever, and it is not thrown away either. It goes on a special shelf. Once a day somebody looks at the shelf and finds out what is wrong.

::flow After five tries it goes to the side
Queue:q@0,0 | Worker:s@1,0 | Done:ok@2,0
Dead letters:q@1,1 | A person:c@2,1
Queue > Worker
Worker +> Done
Worker => Dead letters: 5 tries
Dead letters > A person: alarm
A person ~> Queue: repaired, once more
::

## Two kinds of mistakes
::stack Will it work if I just wait?
cols: | Passing | Lasting
{tcp} Examples | The database is restarting, the network hiccups, "too many requests" | A field is missing, the customer does not exist, a bug
{ip} Trying again | Helps | Never helps
{good} So | Wait a bit longer each time, then try again | Straight to the dead letters, do not waste time
::

::lanes A passing mistake: wait longer each time
x: 0, 1 min, 2 min, 3 min, 4 min, 5 min, 6 min, 7 min, 8 min
lane Tries :: 0-0.5 1:hot; 1-1.5 2:hot; 3-3.5 3:hot; 7-7.5 4:ok
lane Pause :: 0-1 1 min:dim; 1-3 2 min:dim; 3-7 4 min:dim
::

And if the database is down for **all** messages, stop the worker for a while instead of sending ten thousand good messages to the dead letters.

## How the products do it
::stack Three systems, three ways
cols: | How a message gets there | How you wait between tries
{tcp} **[SQS](sqs.html)** | A setting: "after 5 times, move it to that queue" | Make the message invisible for longer
{ip} **[RabbitMQ](rabbitmq.html)** | A worker refuses it, it is too old, or the queue is too full | A waiting queue with a time limit, which leads back
{app} **[Kafka](kafka.html)** | You build it yourself: the worker writes it to another topic | Several topics: "again in 1 minute", "again in 10 minutes"
::

In Kafka this matters more than elsewhere. The lane is read in order, so **one** message that is tried for ever stops all messages behind it.

## What to write on the shelf
A broken message alone does not tell you much. Put a note on it:

::note The note on a dead letter
from: orders, lane 3, place 8812 || where it came from
error: "address is empty" || what went wrong, with the line in the code
tries: 5 || so nobody tries the same thing again
first: 10:02, last: 10:31 || since when? Did it start with a new version?
worker: mail-service 4.2 || who failed
body: {"order": 51, "address": ""} || the original, unchanged
::

## Somebody must look
A dead letter queue without an alarm is a bin. Three numbers to watch:

- **How many** are in there? For payments, one is enough for an alarm.
- **How fast** do new ones come? Suddenly 200 per minute: probably a new version is broken.
- **How old** is the oldest? Messages are deleted some day. Give the dead letters a much longer time than the normal queue, for example 14 days instead of 4.

And write a name on it: which team does it belong to?

## Repair and bring back
::steps In this order
Sort them by error | 480 times "address is empty", 3 times "unknown customer"
Find the cause | A new form lets people skip the address
Repair it, and put the repair live | If you bring them back first, they fail again
Bring back ten | Look whether they go through
Bring back the rest, slowly | Not 50,000 at once, or the workers and the database drown
::

Before you bring something back, ask two questions:
- **Is it still wanted?** A mail "your taxi arrives in 3 minutes" from yesterday is not.
- **Can it be done twice?** Perhaps half of the work was done before the error. So the worker must cope with [doubles](delivery-semantics.html).

## And the right order?
Order 51: "placed" fails and goes to the shelf. "Paid" and "sent" come through. Later "placed" comes back, after the others. Three ways to live with it:

::stack When one message of a chain is on the shelf
cols: Way | What happens | Price
{tcp} Hold back only this order | All messages of order 51 go to the shelf too, others go on | You must remember which orders are held
{ip} Make the worker patient | It sees "paid" before "placed" and stores it for later | More code
{hot} Stop the whole lane | Nothing overtakes anything | Everybody waits
::

The first is usually the best.

## The official words
| They say | It means |
| **Transient failure, permanent failure** | Gone after a while, or wrong for ever |
| **Max receive count** | How many tries are allowed |
| **Redrive (replay)** | Sending the repaired messages back |
| **Exponential backoff** | Waiting longer after each try |
| **Retention** | How long the messages are kept there |

!! After a few tries a broken message goes to a dead letter queue, so that the good ones behind it can go on.
!! Passing mistakes get more tries with longer pauses. Lasting ones go to the side at once.
!! A dead letter queue needs an alarm, an owner and a safe way to bring messages back.
?? What is a poison message?
One that fails every time, however often you try, because the message or the code is wrong.
?? Which mistakes are worth another try?
Passing ones, like a restart or a full service. A missing field never repairs itself.
?? Why is one bad message worse in Kafka than in SQS?
A Kafka lane is read in order, so everything behind it waits. In SQS other messages are simply taken first.
?? What must you do before you bring dead letters back?
Repair the cause first, then try with a few, then the rest slowly.
?? Why must the dead letters be kept longer than normal messages?
People need days to look at them. If they are deleted before, the data is lost for good.
