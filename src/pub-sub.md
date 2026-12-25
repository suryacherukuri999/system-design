title: Pub/sub: tell everybody who wants to know
sum: One service shouts the news once, and every service that cares gets its own copy. How it differs from a queue, what gets lost, and how the order is kept.
words: pub sub publish subscribe topic subscription fan out event push pull ephemeral durable redis pub sub kafka sns sqs google cloud ordering key partition consumer lag outbox event schema version filter fanout
---
An order is placed. The stock must go down, a mail must go out, the numbers team wants to count it, and the fraud team wants to look at it. Shall the order service call all four?

::flow Without pub/sub: the order service must know everybody
Orders:hl@0,1 | Stock:s@2,0 | Mail:bad@2,1 | Numbers:s@2,2 | Fraud:s@2,3
Orders > Stock
Orders => Mail: down, and now?
Orders > Numbers
Orders > Fraud
::

If one of them is slow, the customer waits. If a fifth team comes, you must change the order service again. **Publish and subscribe** turns this around: the order service says once "order 51 was placed", and whoever cares has signed up before.

> ex: The newspaper|The newspaper is printed once. It does not know its readers. Whoever wants it has a subscription, and each reader gets a copy. If a new reader comes, the journalists change nothing.

::flow With pub/sub: say it once
Orders:hl@0,1 | Topic "orders":q@1,1
Stock:s@2,0 | Mail:s@2,1 | Numbers:s@2,2
Orders > Topic "orders": order 51
Topic "orders" > Stock: copy
Topic "orders" > Mail: copy
Topic "orders" > Numbers: copy
::

- **Publisher:** says that something happened.
- **Topic:** the name of a channel, like "orders".
- **Subscription:** one interested group, with its own place in the stream.

## Queue or pub/sub?
This is asked in almost every interview:

::stack Who gets the message?
cols: | Queue | Pub/sub
{tcp} Each message goes to | **One** worker | **Every** subscription, one copy each
{ip} It is for | Sharing work | Sharing news
{app} Sounds like | "Make this photo small" | "A photo was uploaded"
{plain} A new receiver | Helps the others, so the work is done faster | Gets everything too
::

And you often use both together. News go to every group, and inside a group many workers share the work:

::flow A queue behind each subscription
Topic "photos":q@0,1
Queue "make small":q@1,0 | Queue "find faces":q@1,2
Worker 1:s@2,0 | Worker 2:s@2,1 | Worker 3:s@2,2
Topic "photos" > Queue "make small": copy
Topic "photos" > Queue "find faces": copy
Queue "make small" > Worker 1
Queue "make small" > Worker 2
Queue "find faces" > Worker 3
::

## The life of one message
::seq Stored first, then given to each group, then ticked off
Orders | Topic | Mail | Numbers
0>1: order 51 was placed
1: write it down safely
1+>0: got it || the order service is finished here
1>2: order 51
1>3: order 51
2: sends the mail
2+>1: done || the sign: do not send it to me again
3!: crashes
1>3: order 51, once more || only for this group
3+>1: done
::

Each group has its own ticks. If the numbers service is down for an hour, the mail service notices nothing.

## Who starts: push or pull?
::stack Two ways to hand over the messages
cols: | Push | Pull
{tcp} How | The broker calls the receiver | The receiver asks: "give me the next 100"
{ip} Good | Quick, easy to set up | The receiver sets its own speed
{hot} Bad | A slow receiver can drown | An own program must run all the time
{plain} Take it for | Few messages, functions that sleep | Many messages: Kafka works like this
::

## Does it wait for you?
The biggest difference between products. What happens to a message when a receiver is **away for ten seconds**?

::lanes The receiver is away from second 10 to 20
x: 0, 5 s, 10 s, 15 s, 20 s, 25 s, 30 s
lane Messages :: 0-1 m1; 1-2 m2; 2-3 m3; 3-4 m4; 4-5 m5; 5-6 m6
lane Redis pub/sub :: 0-1 m1:ok; 1-2 m2:ok; 2-4 m3 and m4 are lost:hot; 4-5 m5:ok; 5-6 m6:ok
lane Kafka and others :: 0-1 m1:ok; 1-2 m2:ok; 2-4 away:dim; 4-5 m3, m4:ok; 5-6 m5, m6:ok
::

- **Fleeting** (Redis pub/sub): very quick, stores nothing. Good for "Anna is typing" and for live scores.
- **Stored** ([Kafka](kafka.html), Google Pub/Sub, Amazon SNS together with [SQS](sqs.html)): waits for you. Good for orders and payments. With Kafka you can even read last week once more.

## Is the order kept?
Usually **not** for the whole topic, because it is spread over many machines. But you can say what belongs together. All messages with the same **key** go to the same part ([partition](kafka.html)) and stay in order there.

::flow The key decides the lane. Inside a lane the order is kept
Orders:s@0,1
Lane 1, order 51^placed, paid, sent:q@1,0 | Lane 2, order 52^placed, cancelled:q@1,2
Reader A:s@2,0 | Reader B:s@2,2
Orders > Lane 1, order 51^placed, paid, sent
Orders > Lane 2, order 52^placed, cancelled
Lane 1, order 51^placed, paid, sent > Reader A
Lane 2, order 52^placed, cancelled > Reader B
::

The price: one very busy key fills one lane ([hot key](hot-keys.html)), and one bad message can hold up everything behind it.

If the order still goes wrong, put a version number into the event. The receiver ignores what is older than what it has.

## More speed: more readers
One lane is read by one reader of the group. So with 6 lanes, a seventh reader has nothing to do. Choose enough lanes at the start.

The number to watch is the **lag**: how many messages wait. A steady lag is fine. A growing one means that the readers are too slow.

::plot Two groups read the same topic
x: minutes
y: waiting messages, thousands
xt: 0, 5, 10, 15, 20, 25, 30
yt: 0, 10, 20, 30, 40
line Too slow [hot]: 0 2, 5 8, 10 14, 15 20, 20 27, 25 33, 30 39
line Healthy [good]: 0 2, 5 3, 10 2, 15 7, 20 4, 25 2, 30 3
::

## The hole between database and topic
The order service writes the order into its database and **then** publishes. If it falls over between the two, the order exists, but nobody hears of it. The cure is to write the event into a table in the same transaction and let another program carry it to the topic. That is the [outbox](outbox.html).

## What a good event looks like
::note Say what happened, not what others should do
"id": "e-7731" || so that a receiver can notice doubles
"type": "order.placed" || in the past: it has happened. Not "send-mail"
"time": "2026-07-01T10:00:00Z" || when it happened
"version": 2 || which shape this event has
"data": {"order": 51, "total": 40} || enough to work with, no secrets
::

- **Add** fields whenever you like. Never rename or remove one while old readers live.
- Do not make one giant topic for everything. One topic per kind of thing ("orders", "payments"), and let the receivers filter by type.

## The price
- **"A little later":** right after the click, the numbers may still be old ([eventual consistency](consistency-models.html)).
- **Harder to follow:** nobody sees in one place who reacts to an event. Give each event an id and [trace](tracing.html) it.
- **No answer:** if you need a result now ("is the card valid?"), call the service directly.

## The official words
| They say | It means |
| **Publisher, subscriber** | Who speaks, and who listens |
| **Fan-out** | One message becomes many copies |
| **Ephemeral, durable** | Only those who listen now get it, or it is kept for later |
| **Consumer group** | Several workers that share one subscription |
| **Consumer lag** | How far a listener is behind |
| **Schema evolution** | New fields without breaking old listeners |

!! In a queue each message goes to one worker. In pub/sub every subscription gets its own copy.
!! The publisher does not know its readers, so a new team can sign up without a change in the order service.
!! I ask two things about every product: does it keep messages while a reader is away, and what order does it promise?
?? What is the difference between a queue and pub/sub?
A queue shares work: one message, one worker. Pub/sub shares news: one message, a copy for every subscription.
?? A receiver was offline for one minute. What does it miss with Redis pub/sub, and what with Kafka?
With Redis everything from that minute. With Kafka nothing, it continues where it stopped.
?? How do you keep the events of one order in the right sequence?
Give them one common key. Then they all stand in one partition, in the right order.
?? Why should an event be called "order.placed" and not "send.mail"?
Because it tells what happened. The publisher should not need to know who does what with it.
?? What does a growing lag tell you?
The readers are slower than the writers. Add readers, up to the number of partitions, or make them faster.
