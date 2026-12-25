title: AWS Lambda: code without a server
sum: One small room per request, why the first one is slow, how many at the same time, who tries again when it fails, and when a normal server is cheaper.
words: aws lambda serverless function handler execution environment init invoke shutdown warm cold start provisioned concurrency snapstart reserved concurrency throttling 429 memory vcpu 15 minutes 10 gb ephemeral tmp layers container image vpc rds proxy synchronous asynchronous poll based event source mapping batch size partial batch failure dead letter queue destination idempotency api gateway sqs kinesis dynamodb streams s3 event eventbridge step functions versions alias canary iam cost
---
You give AWS one function and say **when** it should run: "always when a picture arrives". You have no server, no operating system, no list of machines. If nothing happens, you pay nothing. If a thousand pictures arrive, it runs a thousand times.

> ex: A taxi instead of a car|You pay only for the ride. The taxi may need a few minutes to come. And if you drive eight hours every day, your own car is cheaper.

(The idea in general is in [Serverless](serverless.html). This is about the tool itself.)

::stack The limits
cols: What | At most
{hot} **Time** | 15 minutes per run
{plain} **Memory** | 128 MB to 10 GB. More memory = more CPU (1,769 MB is one whole core)
{plain} **At the same time** | 1,000 per region at the start, more if you ask
{plain} **Own memory between two runs** | None you may rely on
::

## A small room for each request
::seq The life of one room
Request 1 | Room A | Request 2
0>1: picture 1
1: only the first time: fetch the code, start Python, open connections
1: do the work
1+>0: done
2>1: picture 2
1: no preparing any more, only the work
1+>2: done
1: nobody comes for some minutes, the room is given up
::

- One room does **one** request at a time. Two at once = two rooms.
- What you prepare **outside** the function (connections, settings) stays for the next guest. Use that, but never rely on it. The next one may get a new room.
- The folder `/tmp` stays as long as the room does.

## The cold start
::lanes First request and second request
x: 0 ms, 200 ms, 400 ms, 600 ms, 800 ms
lane Cold :: 0-1 code:hot; 1-2 start:hot; 2-3 prepare:hot; 3-4 work:ok
lane Warm :: 0-1 work:ok
::

It happens when no free room is there: after a pause, after new code, and when **more** requests come than before. In normal use only a few of a hundred.

::stack What helps
cols: Way | Note
{good} Small package, few libraries | Always do this
{good} A bit more memory | More CPU, so it starts and works faster. Often it does not even cost more
{plain} Python, Node, Go rather than Java | Java needs longer to start
{tcp} **SnapStart** | Takes a photo of the prepared room and wakes it up from there. Careful with random numbers made before the photo
{tcp} **Provisioned concurrency** | A fixed number of rooms is always ready. You pay for them, also at night
::

## How many at the same time?
**Requests per second × seconds per request.** 200 per second, 0.3 seconds each = 60 rooms.

::flow The database is the weak point
1,000 rooms:s@0,0 | Proxy:lb@1,0 | Database:db@2,0 | Limit 100 rooms:ok@0,1 | Database#1:db@2,1
1,000 rooms > Proxy: 1,000 connections
Proxy > Database: 50 connections
Limit 100 rooms > Database#1: never more than 100
::

A thousand rooms open a thousand connections, and the database dies. So put a [pool](connection-pooling.html) between them (RDS Proxy), or set a **limit** for this function. A limit does two things: nobody else can take these rooms away, and this function never gets more. Whoever comes above it gets a 429.

::cells 1,000 rooms for the whole account
row Rooms: payment 200:ok, reports 100:warm, all others share 700
note: Without limits, a wild report job takes all rooms, and nobody can pay any more.
::

## Who calls, and who tries again?
::stack Three ways to be started
cols: Way | Example | If it fails
{tcp} **Somebody waits** | Website through API Gateway | No second try. The caller must decide
{plain} **Put down and go** | S3 "new picture", SNS, a timetable | Lambda tries twice more, then into a box for failures
{good} **Lambda fetches** | Queue (SQS), Kinesis, DynamoDB stream | Comes again from the queue. After some tries: [dead letters](dead-letter-queues.html)
::

In two of three cases the same thing may come **twice**. So the function must be [safe to repeat](idempotency.html): note the number of the event before you do something that cannot be undone.

### Ten at once from the queue
::cells One of ten fails
row Without care: 1:hot, 2:hot, 3:hot, 4:hot, 5:hot, 6:hot, 7:hot, 8:hot, 9:hot, 10:hot
row With a report: 1:ok, 2:ok, 3:hot, 4:ok, 5:ok, 6:ok, 7:ok, 8:ok, 9:ok, 10:ok
note: Red comes again. Without care all ten, with a report only number 3.
::

In a *stream* the order counts, so one bad event stops everything behind it. Say how often it may be tried, cut the pack in halves to find the bad one, and put it aside.

## Three typical uses
::flow Pictures
Phone:c@0,0 | S3:st@1,0 | Lambda:hl@2,0 | Small versions:st@2,1
Phone > S3
S3 ~> Lambda: event
Lambda > Small versions
::

::flow A small API
Browser:c@0,0 | API Gateway:lb@1,0 | Lambda:hl@2,0 | DynamoDB:db@2,1
Browser > API Gateway
API Gateway > Lambda
Lambda > DynamoDB
::

::flow Several steps
Step Functions:hl@1,0 | Check order:s@0,1 | Take money:s@1,1 | Send mail:s@2,1
Step Functions > Check order
Step Functions > Take money
Step Functions > Send mail
::

For several steps do not let one function call the next and wait for it: you pay for both. Let **Step Functions** lead. It remembers where it is, tries again, and can wait for days ([Saga](saga.html)).

## Rights, versions, watching
- Every function gets its own small rights: "may read this folder, nothing else".
- Passwords come from a [safe](secrets.html), not from the code.
- Each version is kept. A name (*alias*) `live` points to one: 95% to version 7, 5% to version 8 ([Canary](canary.html)).
- Watch: errors, duration, how many at the same time, how many were refused, and how old the oldest message in the queue is.
- In your own network (VPC) it can reach a private database, but then it needs a separate way to the internet.

## What does it cost?
Per request, plus memory × time.

::plot Cost per month
x: requests per second, all day
y: dollars
xt: 0=0, 10=few, 50=many
yt: 0=0
line Server: 0 12, 60 12
line Lambda [hot]: 0 0, 60 30
mark 24 12 al: here they are equal
::

Seldom or in waves: Lambda is nearly free. Busy day and night: a server or container is cheaper.

## When not
::stack Take something else
cols: You have | Better
{hot} Work of an hour | A container, AWS Batch
{hot} Busy all the time | Containers or servers ([Kubernetes](kubernetes.html))
{hot} Always under 10 ms | A server that is already running
{hot} Open connections for hours (chat) | A server with [WebSockets](websockets.html)
{hot} Graphics cards, 100 GB of memory | Your own machine
::

## The official words
| They say | It means |
| **Handler** | The function that is called |
| **Execution environment** | The small room it runs in: init, invoke, shutdown |
| **Reserved, provisioned concurrency** | A fixed share, or some that are always warm |
| **Throttling** | Too many at once. The rest get "429" |
| **Event source mapping** | Lambda itself fetches messages from the queue |
| **Partial batch response** | Only the failed messages come again |
| **Destination, dead letter queue** | Where the result or the failure goes |
| **Layer, container image** | Shared code beside it, or everything in one package |
| **IAM role** | What it may do in the cloud |

!! Thumbnails are made by a Lambda that an S3 event starts. It can come twice, so it writes to the same name again.
!! I limit how many run at the same time, so a rush cannot kill the database.
!! The first call can be slow. If that matters for users, I keep some rooms warm.

?? What is a cold start?
No free room is there, so Lambda must fetch the code and start everything before the work begins.
?? How many rooms are needed for 200 requests per second of 0.3 seconds?
200 × 0.3 = 60.
?? Why can Lambda be dangerous for a database?
Each room opens its own connection. A thousand at once are too many.
?? Who tries again when a function started by S3 fails?
Lambda itself, twice more. After that the event goes to a box for failures.
?? When is a normal server cheaper?
When there is a lot to do day and night.
