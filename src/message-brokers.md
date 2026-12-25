title: Message brokers: the post office in the middle
sum: What stands between sender and receiver. RabbitMQ with its clever sorting, Kafka with its long log, and how to choose between them.
words: message broker rabbitmq kafka exchange direct fanout topic routing key binding partition offset log durability replication ack acknowledge publisher confirm failover duplicates backpressure flow control page cache zero copy batching sqs sns
---
In [queues](queues.html) and [pub/sub](pub-sub.html) there is always something in the middle that takes the messages and hands them out. This program is the **message broker**. Pub/sub is an idea. A broker is a machine that you must run, watch and pay for.

> ex: The post office|You drop a letter and go home. The post office keeps it safe, sorts it by address, brings it, and tries again tomorrow if nobody opens. You and the receiver never have to be there at the same time.

::steps The four jobs of a broker
Keep | Write the message down so that it survives a crash
Sort | Decide who gets it
Deliver | Hand it over, or let it be fetched
Remember | Who has finished what, and what must be sent again
::

There are two big families, and they think very differently.

## Family 1: the clever post office (RabbitMQ)
The sender does not choose a queue. It gives the message to a sorting place, the **exchange**, with a word on it, the **routing key**. Rules decide into which queues it goes.

::flow The word on the letter decides
Shop:c@0,1 | Exchange:hl@1,1
Queue "US orders":q@2,0 | Queue "all orders":q@2,1 | Queue "payments":q@2,2
Shop > Exchange: order.new.us
Exchange > Queue "US orders": order.*.us
Exchange > Queue "all orders": order.#
Exchange ~> Queue "payments": payment.#
::

The star stands for exactly one word, the hash for any number of words. So `order.new.us` lands in the first two queues, and not in the third.

::stack Four ways of sorting
cols: Exchange | Puts a message into
{tcp} **Direct** | The queues with exactly this word
{ip} **Fanout** | All queues, the word does not matter
{app} **Topic** | The queues whose pattern fits
{eth} **Headers** | The queues whose list of labels fits
::

When a worker says "done", the message is **deleted**. The broker remembers every single message and its state.

## Family 2: the long log (Kafka)
[Kafka](kafka.html) does not sort and does not delete. It writes each message at the end of a file and never touches it again. The reader only remembers a number: "I have read up to here".

::cells One lane of a topic. Reading takes nothing away
row Lane 0: 12, 13, 14, 15, 16, 17, 18, 19
ptr 2: mail service has read to 14
ptr 6: numbers service has read to 18
note: a new service can begin at 12 and read everything once more
::

Messages are thrown away by **age**, for example after seven days, not because somebody has read them.

::stack Two ways of thinking
cols: | RabbitMQ | Kafka
{tcp} Who is clever | The broker sorts and remembers | The reader remembers its place
{ip} After reading | The message is gone | It stays until it is too old
{app} Reading again | Not possible | Any time
{eth} How many per second | Tens of thousands | Hundreds of thousands and more
{plain} Best for | Jobs, each with its own path | Streams of events that many want
::

## Will my message survive?
A broker that keeps messages only in memory loses them when the power goes. So there are three steps, each a little slower and safer:

::steps From quick to safe
Written to disk | Survives a restart of the broker
Copied to two more brokers | Survives the death of one machine
The sender waits for "stored and copied" | Only now may the sender forget it
::

::seq Do not believe before you hear the "yes"
Sender | Broker 1 | Broker 2
0>1: message 7
1>2: copy
2+>1: have it
1+>0: safe || now the sender may forget it
0>1: message 8
1!: dies before the copy is made
0: no "yes" for 8
0>2: message 8 || broker 2 is the new boss
2+>0: safe
::

> warn: This is where doubles are born|If broker 1 had copied message 8 and died just before the "yes", the sender would send it again, and it would be there twice. That is normal. Receivers must cope with it ([delivery semantics](delivery-semantics.html)).

## When too much arrives
Ten times more messages come in than are worked off. What does the broker do?

::flow Two answers to a flood
RabbitMQ, memory is full:hl@0,0 | Sender must wait:bad@1,0
Kafka, backlog on disk:hl@0,1 | Readers catch up later:ok@1,1
RabbitMQ, memory is full => Sender must wait: stop!
Kafka, backlog on disk +> Readers catch up later: no problem
::

- RabbitMQ likes **short** queues. A long one costs memory and makes everything slow, so it slows the senders down.
- Kafka does not care if one million or one billion messages wait. They are only a file. But they must be read before they are too old.
- Kafka's readers **pull** and so set their own speed. RabbitMQ **pushes**, with a limit like "at most 50 unfinished messages per worker".

## Why is Kafka so quick?
::steps Four simple tricks
Only write at the end | A disk is very quick when it does not have to jump
Let the system keep fresh data in memory | Most readers read what was just written, so the disk is not even touched
Send in bundles | 500 messages in one packet instead of 500 packets
Do not look inside | The bytes go from the file straight to the network
::

RabbitMQ does more for each message: sorting, remembering, deleting. That costs speed, but gives you comfort.

## You do not have to run it yourself
| Service | In one line |
| [Amazon SQS](sqs.html) | A simple queue, nothing to look after |
| Amazon SNS | Pub/sub that pushes into queues, mails, functions |
| Google Pub/Sub | Stored pub/sub, grows by itself |
| Managed Kafka | Kafka, and somebody else gets up at night |
| [Redis](redis.html) streams | A small log, if you have Redis anyway |

## How to choose
::flow Three questions
Do several teams read the same events, or read them again?:hl@0,0 | Kafka:ok@2,0
Does each message need its own path or priority?:s@0,1 | RabbitMQ:ok@2,1
Only "do this job later"?:s@0,2 | SQS or similar:ok@2,2
Do several teams read the same events, or read them again? > Kafka: yes
Do several teams read the same events, or read them again? > Does each message need its own path or priority?: no
Does each message need its own path or priority? > RabbitMQ: yes
Does each message need its own path or priority? > Only "do this job later"?: no
Only "do this job later"? > SQS or similar: yes
::

It is fine to use two: Kafka for the river of events, and a simple queue for the jobs.

## What it costs you
- Some milliseconds more on the way.
- One more part that must **never** be down: at least three machines.
- Errors are harder to find, because sender and receiver do not see each other.

If a direct call is good enough, make a direct call.

## The official words
| They say | It means |
| **Exchange, binding** | The sorting place in RabbitMQ, and the rule that leads to a queue |
| **Partition, offset** | One row of messages in Kafka, and the place in it |
| **Durability, replication** | It survives a restart, and other machines have it too |
| **Publisher confirm** | The broker says "I have it safely" |
| **Backpressure** | The full broker slows the senders down |
| **Zero copy, page cache** | Kafka sends straight from the memory of the system. That makes it quick |

!! A broker keeps, sorts, delivers and remembers. Sender and receiver never need to be there at the same time.
!! RabbitMQ is a clever sorter that deletes finished messages. Kafka is a log that stays, and each reader remembers its own place.
!! The sender must wait for "stored and copied". Without that, a crash loses messages that everybody believed were safe.
?? What is an exchange in RabbitMQ?
The sorting place. The sender gives it a message with a routing key, and rules decide into which queues it goes.
?? What happens to a message in Kafka after it was read?
Nothing. It stays until its time is over, so others can read it, and you can read it again.
?? Why can a message be stored twice after a crash?
The broker stored it but died before saying "yes", so the sender sent it once more.
?? Why does Kafka cope with a backlog of millions of messages?
They are just bytes in a file on the disk, and the readers continue from their place.
?? You only want to resize photos later. Which one do you take?
A simple queue like SQS. Kafka would be far too much.
