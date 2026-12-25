title: Serverless: only the function, no server to care for
sum: You write one small function. The cloud starts it when something happens, a thousand times side by side if needed, and you pay per run. The good sides and the traps.
words: serverless function as a service faas lambda cloud functions azure functions trigger event cold start scale to zero pay per use stateless provisioned concurrency vendor lock in step functions connection pool
---
At 3 in the morning nobody uploads photos. At noon 2,000 per minute arrive. With your own servers you must have enough for noon, and at night they stand around and cost money. **Serverless** means: you give the cloud only a small function. It runs when it is needed, as many times as needed, and otherwise it does not exist.

> ex: Taxi or own car|Your own car costs money also when it is parked. A taxi costs only while you drive, and if ten friends come, you call ten taxis. But you wait a minute until it is there, and if you drive all day, every day, your own car is cheaper.

There are still servers, of course. They are just not **your** job.

::stack Who looks after what?
cols: Job | Own servers | Serverless
{plain} Buy or rent machines | You | The cloud
{plain} Updates, security fixes | You | The cloud
{plain} More machines at noon | You | The cloud
{good} Your code and its rights | You | **You**
::

## Something happens, the function runs
A function never starts on its own. It needs a **trigger**.

::flow What can start a function
Web request:c@0,0 | New file:s@0,1 | Message in a queue:q@0,2 | Clock, every night:s@0,3
Your function:hl@1,1 | Result:db@2,1
Web request > Your function
New file > Your function
Message in a queue > Your function
Clock, every night > Your function
Your function > Result
::

```
def make_small(event):
    photo = storage.get(event["file"])
    storage.put("small/" + event["file"], shrink(photo, 300))
```

That is the whole program. No loop, no port, no server.

::seq A photo becomes a small photo
Phone | Storage | Cloud | Function
0>1: photo.jpg
1>2: event "new file"
2>3: start, here is the event
3>1: get photo.jpg
3>1: put small/photo.jpg
3+>2: finished
2: nothing to do, stop it later
::

## From zero to a thousand
Each running copy handles **one** event at a time. 200 photos at once? 200 copies.

::plot It follows the work
x: hour of the day
y: running
xt: 0, 6, 12, 18, 24
yt: 0, 50, 100, 150, 200
line Functions [good]: 0 2, 3 0, 6 8, 9 90, 12 190, 15 120, 18 140, 21 40, 24 5
line Own servers [hot]: 0 200, 24 200
::

## You pay per run
The price has two parts: a little per call, and the time × the memory.

::bars Rough price per month (0.2 s per run, half a GB of memory)
scale: log
Small tool, 10,000 runs | less than 1 dollar | 0.02 | good
App, 1 million runs | about 2 dollars | 2 | good
Busy all day, 500 runs per second | about 2,400 dollars | 2400 | hot
::

For the last line a few normal servers would cost a few hundred dollars. So: great for a little, for sudden peaks and for pauses. Dear for steady heavy work.

## Trap 1: the cold start
If no copy is waiting, one must first be built: get the code, start the language, connect. The first person waits.

::lanes Cold and warm
x: 0, 200 ms, 400 ms, 600 ms, 800 ms
lane First call :: 0-1 get the code:hot; 1-2 start:hot; 2-3 your setup:warm; 3-3.6 work:ok
lane Next call :: 0-0.6 work:ok
::

What helps: small packages, a language that starts quickly (Go, JavaScript, Python rather than Java), doing the setup once outside of the function, or paying for some copies that always stay warm.

## Trap 2: it forgets everything
After a pause the copy is gone, with everything in its memory. So all that must stay goes into a database, a cache or a storage. And there is a time limit, for example 15 minutes for one run. Long jobs must be cut into pieces.

## Trap 3: too many for the database
1,000 copies open 1,000 connections, and the database falls over. Put a [connection pool](connection-pooling.html) in between, or let a queue feed them slowly.

::flow The function grows, the database does not
Events:q@0,0 | 1,000 functions:s@1,0 | Pool, 50 lines:lb@2,0
Database:db@2,1
Events > 1,000 functions
1,000 functions > Pool, 50 lines
Pool, 50 lines > Database
::

## Trap 4: hard to leave, hard to follow
Your code uses the triggers, the rights and the logs of **this** cloud. Moving to another one means rewriting (vendor lock-in). And when one click runs through 12 functions, you need good [tracing](tracing.html) to find out where it got stuck.

## Rules for good functions
- **One job each.** "Make the photo small", not "do everything with photos".
- **It may run twice.** Many triggers deliver at least once, so repeating must do no harm: [idempotency](idempotency.html).
- **Do not call one function from another and wait.** You pay for both while one is only waiting.
- **Only the rights it needs.** The photo function may read one bucket, nothing else.

::flow Bad chain, good chain
A:s@0,0 | B:s@1,0 | C:s@2,0
A#2:s@0,1 | Queue:q@1,1 | B#2:s@2,1
A => B: waits
B => C: waits
A#2 +> Queue: done, goodbye
Queue +> B#2
::

If there are many steps ("check, charge, send, and if it fails give the money back"), a **workflow service** keeps the order and remembers which step comes next.

## The cousin: containers without servers
There is a middle way: you give a whole [container](docker.html), and the cloud runs it and lets it grow (Cloud Run, Fargate).

::stack Function or container?
cols: | Function | Container without servers
{plain} You give | One function | A whole program
{plain} Requests per copy | One | Many at the same time
{plain} Longest run | Some minutes | Hours or for ever
{plain} Moving to another cloud | Hard | Easier
::

## When yes, when no
**Yes:** reacting to files and messages, small tools, jobs at night, a new product with few visitors, wild peaks.

**No:** steady heavy traffic, answers that must always come within milliseconds, long calculations, lines that stay open for hours ([WebSockets](websockets.html)).

## The official words
| They say | It means |
| **FaaS (function as a service)** | You give only a function, the cloud runs it |
| **AWS Lambda, Azure Functions** | Two well known ones |
| **Stateless** | Nothing is remembered from one call to the next |
| **Provisioned concurrency** | Paying for some that are always warm |

!! Serverless means I give a function, the cloud starts copies per event and stops them again. I pay per run.
!! The traps are cold starts, no memory between runs, too many database connections, and being tied to one cloud.
!! It is good for events, peaks and pauses. For steady heavy load normal servers are cheaper.
?? Does serverless mean there are no servers?
No. It means that you do not have to look after them.
?? What is a cold start?
No copy is ready, so the cloud must first load and start one. The first call waits for that.
?? Why must a function not keep the shopping cart in its memory?
The copy may be gone a minute later, and the next call may go to another one.
?? Why can functions break a database?
Each copy opens its own connection. A thousand copies are a thousand connections.
?? Your service has 500 requests per second, day and night. Is serverless a good idea?
Probably not. You never use the pauses, so normal servers are much cheaper.
