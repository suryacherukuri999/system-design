title: Outbox: save it and tell it, without losing either
sum: A service must change its database and send a message. Why doing both one after the other always has a hole, and how one extra table closes it.
words: transactional outbox pattern dual write problem inbox idempotent consumer at least once change data capture cdc debezium polling publisher kafka events ordering partition key poison message skip locked relay cleanup
---
Order 7 is saved. Now the stock, the email service and the delivery must hear about it, over a [queue](queues.html). Two lines of code. What could go wrong?

```
db.save(order)          // 1. save it
queue.send("created")   // 2. tell it
```

## The hole between two lines
::seq The program dies exactly in between
Orders | Database | Queue
0>1: save order 7
1+>0: saved
0!: crash
--- The order exists. Nobody will ever pack it
::

Turn it round? Tell first, then save:

::seq Now the opposite is wrong
Orders | Database | Queue
0>2: "order 7 created"
2>0: got it
0>1: save order 7
1=>0: error, not saved
--- The parcel is packed for an order that does not exist
::

And the third case is the nastiest: the queue does **not answer**. Did it get the message or not? You cannot know.

This is the **double write**: two systems, one change, and no common [transaction](transactions.html). A `try` and `catch` does not help, because the program itself can die at any line.

## The idea: write the message into the same database
> ex: The letter tray|You do not run to the post office after each letter. You put the letter into the tray on your desk, together with your note "letter to Ben written". Once an hour somebody empties the tray and carries everything to the post.

::flow One transaction for both, and a messenger who comes later
Orders:s@0,0 | Table orders:db@1,0
Table outbox:db@1,1 | Messenger:hl@1,2 | Queue:q@0,2
Orders > Table orders: order 7
Orders > Table outbox: message about 7
Table outbox > Messenger
Messenger > Queue
zone One transaction@1,0,1,1
::

```
BEGIN;
INSERT INTO orders (id, status) VALUES (7, 'created');
INSERT INTO outbox (id, about, type, content)
  VALUES (901, 'order-7', 'OrderCreated', '{"id": 7, "sum": 80}');
COMMIT;
```

Either **both** rows are there or none. The hole is gone. If the messenger or the queue is dead for an hour, the messages simply wait in the table.

## What stands in the table?
::tables The outbox
[outbox] id, about, type, version, status, created
901, order-7, OrderCreated, 1, sent, 10:00:01 !dim
902, order-8, OrderCreated, 1, sent, 10:00:03 !dim
903, order-7, OrderPaid, 2, new, 10:00:09 !ok
::

- `id`: the number of the message. The receiver recognises doubles by it.
- `about`: which order it is about. This keeps the right order of messages.
- `type` and `content`: what happened, with all that the others need.
- `version`: the how-manieth message about this order.
- `status` and `created`: sent or not, and since when it has been waiting.

## The messenger: two ways
### Way 1: look again and again
::seq Every second: is there anything new?
Messenger | Outbox | Queue
0>1: give me 100 new rows
1>0: 903
0>2: OrderPaid, number 903
2+>0: got it
0>1: mark 903 as sent
::

Simple, and works with every database. The price: up to a second of delay, and a question every second even when nothing happened. If several messengers run at the same time, each must take **other** rows. In SQL that is `FOR UPDATE SKIP LOCKED`: "take what nobody else has in hand".

### Way 2: read the diary of the database
Each database writes all changes into a log anyway. A tool such as Debezium reads this log and passes the new rows on: [change data capture](change-data-capture.html).

::flow Nobody has to ask any more
Orders:s@0,0 | Database:db@1,0 | Its log:db@2,0
Kafka:q@1,1 | Debezium:hl@2,1
Orders > Database
Database > Its log
Its log > Debezium
Debezium > Kafka
::

::stack Which messenger?
cols: | Asking the table | Reading the log
{plain} Delay | About a second | Milliseconds
{plain} Load on the database | A question all the time | Nearly none
{plain} What you need | A few lines of code | One more system to look after
{good} Good for | Small and medium systems | Many messages, several services
::

## Doubles are normal
The messenger sends message 903 and dies before it can write "sent". After the restart it sends 903 **again**. That cannot be avoided: the message comes **at least once**.

So the receiver has its own small table, the **inbox**:

::seq The second time is ignored
Queue | Stock service | Its database
0>1: 903 for order 7
1>2: in one transaction: note 903, take the lamp
2+>1: done
0>1: 903 again
1>2: note 903
2=>1: 903 is already there
1+: nothing to do, finished
::

Noting the number and doing the work must be in **the same transaction**. Otherwise the hole is back, on the other side.

## The right order
"Paid" must not come before "created". Two things keep the order:

::flow All messages about one order take the same lane
order-7, 1:s@0,0 | order-7, 2:s@0,1 | order-8, 1:s@0,2
Lane A:q@1,0 | Lane B:q@1,2
Stock:c@2,0
order-7, 1 > Lane A
order-7, 2 > Lane A
order-8, 1 > Lane B
Lane A > Stock: in this order
::

1. The key of the message is `about` (order-7). So all messages about one order land in the same part of the [queue](kafka.html).
2. The `version` counts 1, 2, 3 for each order. If 3 arrives and 2 is missing, the receiver waits or asks.

Between **different** orders the sequence does not matter.

## In daily use
- **A message that always fails** (broken content) must not block the others. After 5 tries it goes to a separate list, and a person looks at it.
- **Watch two numbers:** how many rows are waiting, and how old the oldest one is. If the oldest is 10 minutes old, the messenger is dead.

::plot The messenger dies at minute 20, and the pile grows
x: minutes
y: rows waiting
xt: 0, 10, 20, 30, 40
yt: 0, 500, 1000
line Waiting [hot]: 0 60, 10 80, 20 60, 25 290, 30 530, 35 760, 40 1000
mark 20 60 al: dead since here
::

- **Clean up.** Delete sent rows after some days, in small portions, or the table grows for ever.

## When do you need it?
- Yes: a change in the database **must** be heard by others: orders, payments, each step of a [saga](saga.html).
- No: it does not matter if a message gets lost now and then: "somebody looked at this page".
- No: the reader can simply look into the same database.

## The official words
| They say | It means |
| **Transactional outbox pattern** | The change and the news are saved in one transaction |
| **Dual write problem** | Saving in two places, and only one of them works |
| **Message relay (publisher)** | Reads the box and sends the news |
| **Polling, CDC (Debezium)** | Looking again and again, or reading the log of the database |
| **Inbox (idempotent consumer)** | The list of numbers already done |
| **Poison event** | One that breaks the sender each time. Put it aside |

!! Saving and telling are two systems. I write the message into an outbox table in the same transaction, and a messenger sends it later.
!! The message can come twice, so each receiver notes the numbers it has done, in the same transaction as the work.
!! I watch the age of the oldest unsent message. It tells me at once when the messenger is dead.

?? Why does it not help to send the message first and save afterwards?
Then the saving can fail, and the others act on an order that does not exist.
?? What makes the outbox safe?
The order and the message are written in one transaction of one database: both or none.
?? Why can a message still arrive twice?
The messenger can die after sending and before marking it as sent. Then it sends it again.
?? How does the receiver notice doubles?
It keeps the numbers of the messages it has done, and writes them in the same transaction as the work itself.
?? How do messages about one order stay in the right order?
They all use the order number as key, so they go through the same part of the queue, and a version number shows gaps.
