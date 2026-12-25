title: Amazon SQS: a to do list in the cloud
sum: A message is hidden, not removed. The waiting time, long polling, order or no order, the box for bad messages, and how it differs from Kafka.
words: sqs amazon simple queue service visibility timeout receive delete receipt handle long polling standard fifo message group id deduplication dead letter queue redrive maxreceivecount delay backoff claim check extended client lambda batch partial failure sns fan out fair queue noisy neighbour approximate number of messages in flight
---
SQS is a [queue](queues.html) that you do not have to look after. One program puts a task in, another one takes it out when it has time. No servers, no disks, no limit to its length.

> ex: The kitchen in a restaurant|The waiter puts the slip on the rail and goes back to the guests. The cooks take one slip after the other. If ten tables order at once, the rail gets longer, but nobody shouts.

::flow The guest does not wait for the slow part
Browser:c@0,0 | Shop:s@1,0 | SQS:q@2,0 | Worker:s@2,1 | Mail, PDF, stock:t@1,1
Browser > Shop: buy
Shop > SQS: task
SQS > Worker
Worker > Mail, PDF, stock
::

## The life of a message
::seq Hidden, not removed
SQS | Worker A | Worker B
1>0: anything for me?
0>1: task 7 || hidden for all others for 30 seconds
2>0: anything for me?
0>2: task 8
1: do the work
1+>0: delete task 7
---! What if worker B dies now?
0: 30 seconds are over. Task 8 is visible again
1>0: anything for me?
0>1: task 8, second try
::

So a message is only gone when somebody **deletes** it. Nothing is lost when a worker crashes.

### How long should it be hidden?
::lanes The work takes 45 seconds. 30 seconds hidden is too short
x: 0 s, 15 s, 30 s, 45 s, 60 s, 75 s
lane Worker A :: 0-3 works on task 7
lane Worker B :: 2-5 works on task 7 too:hot
mark 2: visible again
::

This time is called **visibility timeout**. 30 seconds is the default, 12 hours the maximum. Too short: done twice. Too long: after a crash everybody waits. If you do not know how long the work takes, the worker says from time to time "I am still busy" and gets more time.

### Do not ask empty queues
::stack Two ways to ask
cols: Way | What happens
{hot} **Short** | "Nothing there", at once. You ask again and again, and pay for each time
{good} **Long** (up to 20 s) | The queue waits with you, and answers as soon as something comes
::

## Two kinds
::stack Standard or FIFO
cols: Question | Standard | FIFO
{plain} **Order** | More or less | Exact, within one group
{plain} **Twice?** | Can happen | Double sending within 5 minutes is thrown away
{plain} **Speed** | Nearly without limit | 300 calls per second, more with a special mode
{plain} **For** | Mails, pictures, most things | Bank account, order steps
::

### Groups: order where it matters
::cells FIFO with one group per customer
row Anna: paid, packed, sent
row Ben: paid, cancelled
row Cara: paid
note: Inside a row strictly one after the other. The rows run at the same time.
::

With one single group for everybody, only one worker could work at a time. While Anna's "paid" is in work, her "packed" waits.

## Everything may come twice
Also with FIFO: the worker does the job, and crashes just before the delete. So the work itself must be safe to repeat ([Safe to repeat](idempotency.html)):

::flow Remember what is done
Task 7:t@0,0 | Number 7 already noted?:p@1,0 | Do it and note 7:ok@2,0 | Only delete the message:p@1,1
Task 7 > Number 7 already noted?
Number 7 already noted? > Do it and note 7: no
Number 7 already noted? > Only delete the message: yes
::

The work and the note should be saved in the **same** database transaction.

## The message that breaks everything
::flow After 5 tries: into another box
Queue:q@0,0 | Worker:s@1,0 | Dead letter queue:q@0,1 | A person looks:c@1,1
Queue > Worker
Worker => Queue: failed
Queue ~> Dead letter queue: 5 times failed
Dead letter queue > A person looks
::

- Without this box a broken message comes back again and again, for days.
- Set an [alarm](alerts.html) when something lies in it. Repair the program, then send the messages back with one click.
- Give it a long keeping time (14 days). A normal queue keeps 4 days, 14 at most.
- Not every failure is the message's fault. If the mail server is down, wait a little longer each time (1 minute, 2, 4), and do not count to 5 in one second.

You can also send a message with a **delay** up to 15 minutes: "ask in 10 minutes if they have paid". For longer times take a [scheduler](design-job-scheduler.html).

## Large things: send only the ticket
::flow The video does not travel through the queue
Sender:s@0,0 | S3:st@1,1 | SQS:q@1,0 | Worker:s@2,0
Sender > S3: video, 2 GB
Sender > SQS: "videos/77"
SQS > Worker
Worker > S3: fetch it
::

One message may have at most 1 MB. For more: [S3](s3.html) and the name in the message (*claim check*).

## How many workers?
::bars 100 tasks per second arrive. One worker does 4
Workers needed | 25 | 25
With some air | 32 | 32 | good
::

- Look at two numbers: **how many wait**, and **how old is the oldest**. The second one is what your customers feel.
- Rule for more workers: waiting messages per worker, not the CPU.
- Take and delete up to **10 at once**. That is cheaper and quicker.
- [Lambda](aws-lambda.html) can be the worker: it gets started by the queue. Set a maximum (for example 20 at once), so that your database survives it. If 1 of 10 fails, report only this one, or all ten come again.

## One message, several receivers
A queue gives each message to **one** worker. If the mail service *and* the stock service need it, put **SNS** in front:

::flow SNS copies, SQS keeps
Shop:s@0,1 | SNS:lb@1,1 | Queue 1:q@2,0 | Queue 2:q@2,1 | Queue 3:q@2,2 | Mail:s@3,0 | Stock:s@3,1 | Reports:s@3,2
Shop > SNS: "order 7 paid"
SNS > Queue 1
SNS > Queue 2
SNS > Queue 3
Queue 1 > Mail
Queue 2 > Stock
Queue 3 > Reports
::

If the stock service is down for an hour, its queue waits. The mails go out as usual.

## One loud customer
Customer X sends a million tasks at once. In a simple queue all others wait behind them. If you write the customer's name on every message (*fair queue*), SQS lets the quiet ones go first.

::cells Without and with the name on it
row Simple: X:hot, X:hot, X:hot, X:hot, X:hot, Anna:ok, Ben:ok
row Fair: X:hot, Anna:ok, Ben:ok, X:hot, X:hot, X:hot, X:hot
::

## SQS, RabbitMQ or Kafka?
::stack What is it for?
cols: Question | SQS | RabbitMQ | Kafka
{plain} **Is a** | To do list | Post office with clever sorting | Diary
{plain} **After reading** | Deleted | Deleted | Stays, can be read again
{plain} **Many readers** | With SNS | Yes, by rules | Yes, each at its own place
{plain} **You run it** | No | Yes | Yes, or rented
{plain} **Take it for** | Tasks in AWS | Special routes, [more](rabbitmq.html) | Streams, very many events, [more](kafka.html)
::

Not for: an answer that the user waits for (call the service directly), reading old messages again, or millions of events with several readers.

## The official words
| They say | It means |
| **Receive, delete** | Taking a message does not remove it. You delete it when done |
| **Receipt handle** | The ticket that you need to delete it |
| **In flight** | Taken, but not yet done |
| **maxReceiveCount, redrive** | After so many tries it goes aside, and later it can come back |
| **Message group ID, deduplication ID** | Keeps the order of one group, and stops copies for 5 minutes |
| **Partial batch response** | "7 of 10 worked", so only 3 come again |
| **Extended client** | Large content goes to S3, only the address goes in here |
| **Noisy neighbour** | One customer fills the queue for all |

!! The worker deletes the message only after the work is done. If it dies, the message becomes visible again.
!! It can come twice, so I note the message number in the same transaction as the work.
!! After five tries it goes to a dead letter queue, and that raises an alarm.

?? What happens to a message while a worker has it?
It stays in the queue, but hidden, until it is deleted or the time is over.
?? What goes wrong if the hidden time is too short?
A second worker gets the same task while the first one is still working.
?? When do you need FIFO?
When the order matters, for example the steps of one order or one bank account.
?? How do you send a video of 2 GB?
Put it into S3 and send only its name.
?? How do two services both get every message?
SNS copies it into one queue for each service.
