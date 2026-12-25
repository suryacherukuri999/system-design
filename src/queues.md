title: Message queues: work that can wait its turn
sum: Do now what the user needs now, and put the rest into a queue. How messages live, die, come twice, and keep their order.
words: message queue broker producer consumer worker asynchronous decouple acknowledge ack visibility timeout at least once at most once exactly once idempotent dead letter queue dlq retry pub sub topic fan out back pressure rabbitmq sqs celery
---
Anna presses "Buy". The shop must save the order, but also send an email, write the invoice, tell the warehouse and add bonus points. If all of this happens while she waits, two bad things follow.

::seq Everything at once: slow, and one failure breaks all
Anna | Shop | Email | Invoice
0>1: buy
1>2: send an email
2>1: done, 800 ms
1>3: write the invoice
3=>1: error || the invoice program is down
1=>0: sorry, your order failed
::

> ex: The kitchen of a restaurant|The waiter does not stand beside the cook until the soup is ready. The waiter pins the order to the board and serves the next guest. The cooks take one order after another. The board is the **queue**.

::flow With a queue
Shop:s@0,1 | Queue:q@1,1
Email worker:s@2,0 | Invoice worker:s@2,1 | Warehouse worker:s@2,2
Shop > Queue: order 7
Queue > Email worker
Queue > Invoice worker
Queue > Warehouse worker
::

The shop is the **producer**, the workers are the **consumers**, and the program in the middle is the **broker**.

::seq Now Anna waits only for the important part
Anna | Shop | Queue | Worker
0>1: buy
1: save the order
1>2: order 7 is there
1+>0: thank you! || after 50 ms
2>3: order 7
3: email, invoice ...
3+>2: done, delete it
::

## Three gains
::stack Why people love queues
cols: Gain | Example
{good} **Quick answer** | 50 ms instead of 3 seconds
{tcp} **Failures stay small** | The invoice program is down for an hour? The messages wait, and nothing is lost
{ip} **Peaks become flat** | On Black Friday orders come ten times as fast. The workers go on at their own speed
::

::plot A peak arrives, the queue holds it, the workers go on calmly
x: minutes
y: orders per second
xt: 0, 10, 20, 30, 40, 50, 60
yt: 0, 100, 200, 300, 400
line [hot]: 0 60, 10 60, 15 380, 25 380, 30 60, 60 60
line : 0 60, 10 60, 13 180, 50 180, 53 60, 60 60
mark 20 380 a: orders arriving
mark 42 180 a: orders worked off
::

## The life of a message
A message is not deleted when a worker takes it. It only becomes **invisible** for a while. It is deleted when the worker says "done" (**acknowledge**, short *ack*). So nothing is lost if a worker dies.

::seq The worker dies, the message comes back
Queue | Worker 1 | Worker 2
0>1: message 7 || invisible for 30 seconds
1!: crash in the middle
wait 0: no "done" after 30 s
0=>2: message 7 || visible again
2+>0: done
0: delete message 7
::

## Once, or twice?
::stack Three promises
cols: Promise | How | Danger
{eth} **At most once** | Delete it first, then work | A message can be lost
{good} **At least once** | Work first, then delete. This is the normal way | A message can come twice
{tcp} **Exactly once** | At least once, plus a worker that notices doubles | More work for you
::

How can it come twice? The worker finished, but its "done" got lost on the way:

::seq The invoice would be sent twice
Queue | Worker | Database
0>1: message 7
1>2: is 7 already done?
2>1: no
1>2: write the invoice, note "7 is done"
1x>0: done || lost on the way
0=>1: message 7 again
1>2: is 7 already done?
2+>1: yes, so do nothing
1+>0: done
::

A worker that can do the same message twice without harm is called **idempotent**. The simplest way: a table with the numbers of all finished messages, written **in the same transaction** as the work itself.

## Messages that never work
Some message is broken, and every worker fails on it. Without a rule it would come back forever.

::flow Try a few times, then put it aside
Queue:q@0,0 | Worker:s@1,0 | Done:ok@2,0
Dead letter queue:bad@1,1 | A person looks at it:c@2,1
Queue > Worker
Worker +> Done: works
Worker ~> Queue: error, later again
Worker => Dead letter queue: failed 5 times
Dead letter queue > A person looks at it
::

- Wait longer before each new try: 1 s, 2 s, 4 s, 8 s (**backoff**). See [retries](retries-breakers.html).
- After the last try the message goes to the **dead letter queue**. Set an alarm for it: it should always be empty.

## One receiver, or all of them?
::flow Queue: each message goes to ONE worker (share the work)
Orders:q@0,0 | Worker A, message 1:s@1,0
Worker B, message 2:s@1,1
Orders > Worker A, message 1
Orders > Worker B, message 2
::

::flow Topic (publish and subscribe): each message goes to EVERY group
Order 7 is paid:c@0,1 | Topic orders:q@1,1
Email service:s@2,0
Warehouse:s@2,1
Statistics:s@2,2
Order 7 is paid > Topic orders
Topic orders > Email service
Topic orders > Warehouse
Topic orders > Statistics
::

The beauty of a topic: next month a new service "bonus points" can listen too, and nobody has to change the shop.

## Order: a hidden trap
With several workers, a later message can overtake an earlier one.

::lanes "Paid" is handled before "created"
x: 0, 1 s, 2 s, 3 s
lane Worker A :: 0-3 order 7 created (slow):hot
lane Worker B :: 0.5-1.5 order 7 paid
::

Help: all messages of **one order** go to the same worker, one after another. Different orders can still run side by side. That is what a message group (SQS) or a key in [Kafka](kafka.html) does.

::cells The order number decides the lane
row Lane 1: 7 created:cool, 7 paid:cool, 7 sent:cool
row Lane 2: 8 created:warm, 9 created:ok, 8 paid:warm
::

## How many workers?
Count: 200 messages come per second, and one takes half a second. So 200 × 0.5 = **100 messages are in work at the same time**, and you need at least 100 workers, better 130 to have some air.

Watch one number: **how old is the oldest message?** If it grows, the workers are too slow. Then:
- start more workers (this can happen by itself),
- or tell the producers to slow down (**back pressure**): "try again later" is better than a queue that grows for hours.

## Which one?
| Product | Known for |
| **RabbitMQ** | Classic queue, flexible rules for where messages go |
| **Amazon SQS** | No machines to look after, simple, grows by itself |
| **[Kafka](kafka.html)** | A log for huge streams, messages stay and can be read again |
| **Redis streams, PostgreSQL table** | Good enough for small systems |

> warn: When not to use a queue|If the user needs the answer now ("is my password right?"), a queue only makes it slower and harder. Use it for work that may happen a moment later.

## The official words
| They say | It means |
| **Asynchronous** | Nobody waits for the result |
| **Decoupling** | Both sides may be slow, broken or new without the other noticing |
| **Visibility timeout** | A taken message is hidden for a while. Without a "done" it comes back |
| **Competing consumers** | Several workers at one queue, each message goes to one of them |
| **Queue depth (backlog)** | How many messages are waiting |
| **Dead letter queue (DLQ)** | The place for messages that fail again and again |

!! I do only the needed part while the user waits, and put the rest into a queue. So peaks and failures do not reach the user.
!! Most queues deliver at least once, so my workers must be idempotent.
!! After some tries a message goes to a dead letter queue with an alarm, so one bad message does not block the others.

?? What happens to a message when the worker crashes?
It was never acknowledged, so after the time limit it becomes visible again and another worker takes it.
?? What does idempotent mean?
If the same message is done twice, nothing is different from doing it once.
?? What is the difference between a queue and a topic?
In a queue each message goes to one worker. In a topic every subscribed group gets it.
?? 500 messages per second, 200 ms each. How many workers at least?
500 × 0.2 = 100.
?? What do you watch first in a queue system?
The age of the oldest message, and whether the dead letter queue is empty.
