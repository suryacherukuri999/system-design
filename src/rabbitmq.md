title: RabbitMQ: the clever post office
sum: You send to a counter, not to a queue. Four kinds of sorting, yes and no answers, copies on three machines, retries with waiting, and the difference to Kafka.
words: rabbitmq amqp broker exchange queue binding routing key direct topic fanout headers default exchange publisher confirm persistent durable acknowledgement ack nack prefetch qos dead letter exchange ttl quorum queue raft classic mirrored stream priority exclusive single active consumer rpc correlation id reply to delayed retry backoff connection channel virtual host mqtt stomp backlog kafka sqs
---
With a simple [queue](queues.html) the sender must know where the message has to go. With RabbitMQ it does not. It hands the letter in at a **counter**, writes a few words on it, and the post office sorts it into the right boxes.

> ex: The post office|You write "express, Norway" on the letter. You do not know which van drives there. If tomorrow a second van drives to Norway, you do not have to learn anything new.

::flow Sender, counter, boxes, workers
Shop:s@0,1 | Exchange:lb@1,1 | Mail box:q@2,0 | Stock box:q@2,1 | Reports box:q@2,2 | Mail:s@3,0 | Stock:s@3,1 | Reports:s@3,2
Shop > Exchange: order.new.no
Exchange > Mail box
Exchange > Stock box
Exchange > Reports box
Mail box > Mail
Stock box > Stock
Reports box > Reports
::

::stack The words
cols: Word | Meaning
{plain} **Exchange** | The counter. Sorts, but keeps nothing
{plain} **Routing key** | The words on the letter: `order.new.no`
{plain} **Binding** | The rule: "this box wants letters with ..."
{plain} **Queue** | The box. Here the letters wait
{plain} **Connection, channel** | One line to the post office, with many cheap "talks" on it. Keep the line open, do not call anew for every letter
::

## Four kinds of counters
::stack How does it sort?
cols: Kind | Rule | Example
{tcp} **Direct** | The words are exactly the same | `error` goes to the box `error`
{good} **Topic** | A pattern | `order.*.no`: all orders from Norway
{plain} **Fanout** | Everybody gets a copy | "New user" for mail, statistics and gifts
{plain} **Headers** | By several facts | format = pdf **and** size = large
::

::tables Topic: the star is one word, `#` is any number of words
[letters] words on the letter
order.new.no
order.paid.no
order.new.se
[boxes] the box wants, it gets
order.*.no, order.new.no + order.paid.no !ok
order.new.*, order.new.no + order.new.se
#, all three
::

## Nothing must get lost
There are three places where a letter can fall down. For each one there is a receipt.

::seq Three receipts
Shop | RabbitMQ | Worker
0>1: letter
1: writes it to disk (durable box, lasting letter)
1+>0: receipt 1: I have it || publisher confirm
1>2: letter
2: does the work
2+>1: receipt 2: done || ack. Only now it is removed
---! The worker crashes before the ack
1>2: the same letter to somebody else || so it can come twice
::

- Without "I have it", the shop sends again.
- Box *and* letter must be marked as lasting. If one is missing, it is gone after a restart.
- So a letter comes **at least once**, sometimes twice. The work must be [safe to repeat](idempotency.html).
- Is it only a measured value among millions? Then leave the receipts away and be faster.

### Not all to one worker
::cells Prefetch: how many letters may lie on your table at the same time?
row No limit: Anna 1 to 90:hot, Ben waits:dim
row Limit 1: Anna 1:ok, Ben 2:ok, box 3 to 90
note: Slow work: 1 to 10. Quick work: 20 to 50.
::

## When it fails
::flow Try again, each time later
Box:q@0,0 | Worker:s@1,0 | Wait 1 min:q@0,1 | Wait 5 min:q@1,1 | Dead letters:bad@2,0
Box > Worker
Worker ~> Wait 1 min: failed once
Worker ~> Wait 5 min: failed twice
Worker => Dead letters: too often
Wait 1 min > Box
::

The waiting box is a trick: letters in it have an **end time**. When the time is over they fall out, and "out" is the normal box again. In the same way you make "send this in 24 hours".

A letter also goes to the dead letters when it is refused, too old, or when the box is full ([more](dead-letter-queues.html)).

## Three machines
Careful: in a group of machines everybody knows the *rules*, but a simple box lies on only **one** of them. If that one dies, its letters are away until it returns.

::flow Quorum queue: two of three must have it
Shop:s@1,0 | Leader:q@1,1 | Copy 1:q@0,1 | Copy 2:q@2,1
Shop > Leader: letter
Leader > Copy 1
Leader > Copy 2
::

::stack Three kinds of boxes
cols: Kind | How | For
{plain} **Classic** | On one machine | Simple things, tests
{good} **Quorum** | Copies, more than half must agree ([Raft](raft.html)) | Everything important. 3 or 5 machines
{tcp} **Stream** | A diary, letters stay, can be read again | Like a small [Kafka](kafka.html)
::

(The old "mirrored" boxes have gone since version 4.)

## Special wishes
- **Priority:** the password mail goes before the newsletter. Costs a bit, take few levels.
- **Order:** with several workers it gets mixed up. If it matters: *only one active worker*, the second one waits as a reserve.
- **Limit:** a box holds at most 10,000. Then throw away the oldest, or refuse new ones.
- **Private box:** only for me, disappears when I leave. For answers:

::seq Question and answer through the post
Client | RabbitMQ | Server
0>1: question, number abc, answer to box X
1>2: question
2>1: answer, number abc, to box X
1+>0: the answer to abc
::

Works, but for a normal question and answer [HTTP or gRPC](api-styles.html) is easier.

## If the box gets longer and longer
The workers are too slow. More workers, a higher prefetch, faster work. A box is a place to *pass through*, not a store: nearly empty boxes are the quickest. Measure how many wait and how many are handed out but not finished.

## RabbitMQ, Kafka, SQS
::stack Which post?
cols: Point | RabbitMQ | [Kafka](kafka.html) | [SQS](sqs.html)
{plain} Is | Post office | Diary | To do list
{plain} Sorting | Very rich | By topic only | None
{plain} After reading | Gone | Stays for days | Gone
{plain} Amount | Large | Gigantic | Large
{plain} You look after it | Yes | Yes | No
{good} Take it for | Tasks with rules, retries, priorities | Events that many read, also again | Tasks in AWS
::

## The official words
| They say | It means |
| **AMQP** | The language spoken with it |
| **Direct, topic, fanout exchange** | Exact name, name with a pattern, or to all |
| **Durable queue, persistent message** | Both are needed to survive a restart |
| **Ack, nack, requeue** | Done, not done, put it back |
| **Prefetch (QoS)** | How many a worker may hold at once |
| **Dead letter exchange, TTL** | Where failed ones go, and how long one may wait. Together they make a delay |
| **RPC, correlation ID, reply queue** | A question by message, and how the answer finds its way back |
| **Virtual host** | A separate room for each app |

!! The shop sends to an exchange and does not know who listens. A new service just adds its own queue.
!! Receipts on both sides: the broker confirms to the sender, the worker confirms after the work.
!! Important queues are quorum queues on three machines. After three tries with waiting, the message goes to the dead letters.

?? What does an exchange do?
It takes the message and puts it into all queues whose rule fits.
?? Which exchange fits "all orders from Norway"?
A topic exchange with a pattern such as `order.*.no`.
?? Why does the worker confirm only after the work?
If it crashes before, the message comes back and somebody else does it.
?? What is the prefetch for?
So that one worker does not collect all messages while others have nothing to do.
?? When do you take Kafka instead?
When messages must stay and be read again, by many readers, or when there are gigantic amounts.
