title: Work that takes minutes
sum: Say "I have it" at once, and do the work behind the scenes. How the person learns that it is finished, what happens when a worker dies, and how a big job becomes many small ones.
words: long-running task background job asynchronous 202 accepted job id status polling webhook notification sse websocket queue worker sqs rabbitmq visibility timeout heartbeat idempotent retry exponential backoff dead-letter queue progress checkpoint resume split parallel fan-out fan-in workflow engine temporal step functions cancellation maximum run time fairness per tenant autoscaling queue length
---
Anna presses "Make my photo book". 300 photos, a PDF of 180 pages. That is 300 × 1.2 seconds = **six minutes** of work.

What if the server simply does it while Anna waits?

::seq It cannot work
Anna | Balancer | Server
0>1: make my book
1>2: make my book
2: photo 1, photo 2, ...
wait 1: 60 seconds
1=>0: I give up, no answer came
2: photo 51 ...
0!: presses again
::

- Everybody on the way has a time limit. Often it is a minute.
- For six minutes a connection and memory are blocked, for one person.
- If the server is restarted meanwhile, everything is lost. And if Anna presses again, it starts a second time.

> ex: The photo shop|You do not stand at the counter until your pictures are ready. You get a **slip with a number** and go home. Later you ask, or they call you.

## The pattern: a slip with a number
::flow The quick part above, the slow part below
Anna:c@0,0 | Server:s@1,0 | Jobs:db@2,0 | Queue:q@1,1 | Worker:hl@2,1 | Storage:db@2,2
Anna > Server: make it
Server > Jobs: job 7c2
Server > Queue: 7c2
Queue > Worker
Worker > Jobs: state
Worker > Storage: PDF
::

The server only writes down the job, puts the number into the queue and answers after a few milliseconds:

```
HTTP/1.1 202 Accepted
{ "job": "7c2", "state": "waiting" }
```

**202** means: I have got it, but it is not finished yet.

::tables The jobs
[jobs] id, for, state, done, result
7c1, Ben, finished, 40 of 40, book-7c1.pdf
7c2, Anna, working, 120 of 300, !hot
7c3, Cara, waiting, 0 of 90,
::

If Anna presses twice: the app sends a [key](idempotency.html), and she gets the same number again.

## How does Anna learn it?
::stack Four ways
cols: Way | Good if
{good} The app asks every few seconds | It takes seconds or minutes. Very easy, and hardly any load
{ip} [Live message](realtime-updates.html) | She is looking at the page anyway
{plain} Mail or push message | It takes long, and she has gone
{tcp} [Webhook](webhooks.html) | The customer is not a person but another **program**: it gives you an address, and you call it
::

::seq Asking, with a bar that grows
App | Server
0>1: how is 7c2?
1>0: 120 of 300
wait 0: 3 seconds
0>1: how is 7c2?
1>0: 240 of 300
wait 0: 3 seconds
0>1: how is 7c2?
1+>0: finished, here is the link
::

The worker notes its progress every few seconds. Not after every single photo, that would only be a lot of writing.

## Queues and workers
Workers are **separate machines**. Many jobs waiting? Start more. Nothing waiting? Switch them off. The best number for this: **how old is the oldest waiting job?**

And do not put everything into one queue:

::cells The mail with the new password waits behind 900 books
row One queue: book:hot, book:hot, book:hot, ... 900, mail:ok
::

::flow Each kind has its own lane
Books:p@0,0 | Queue books:q@1,0 | Large machines:s@2,0 | Mails:p@0,1 | Queue mails:q@1,1 | Small machines:s@2,1
Books > Queue books
Queue books > Large machines
Mails > Queue mails
Queue mails > Small machines
::

## When a worker dies
The queue does not delete a job when a worker takes it. It only **hides** it for a while.

::seq Nothing gets lost
Queue | Worker 1 | Worker 2
0>1: 7c2, hidden for 2 minutes
1: photo 1 to 80
1!: dies
wait 0: 2 minutes are over
0>2: 7c2
2: works
2+>0: finished, delete it
::

But a book takes six minutes, and the job is hidden for only two. So the worker says again and again "I am still at it" ([heartbeat](heartbeats.html)):

::lanes Still alive, still hidden
x: 0 min, 1 min, 2 min, 3 min, 4 min, 5 min, 6 min
lane Worker :: 0-6 works on 7c2:ok
lane Hidden until :: 0-1 2 min; 1-2 3 min; 2-3 4 min; 3-4 5 min; 4-5 6 min; 5-6 7 min
::

If the signs stop, somebody else gets the job after two minutes.

**So a job can run twice.** Make that harmless: name the file after the job, `book-7c2.pdf`. The second time simply writes over it.

### If it fails again and again
::flow Try, but not for ever
Failed:bad@0,0 | Fifth time?:p@1,0 | Wait longer:s@1,1 | Again:ok@0,1 | For people:x@2,0
Failed > Fifth time?
Fifth time? > Wait longer: no
Wait longer > Again
Fifth time? => For people: yes
::

Wait 1, 2, 4, 8 minutes, each time with a little chance added. One photo is broken? Then the tenth try does not help either. The job goes into the [queue for problem cases](dead-letter-queues.html), and Anna is told honestly.

## Not from the beginning again
A worker is at photo 280 of 300, and dies. Start again at 1? Better: write down **every 20 photos** how far you are.

::cells The next worker goes on at 281
row Notes: 20:ok, 40:ok, ..., 260:ok, 280:ok
row Next worker: :gap, :gap, :gap, :gap, starts here:hot
::

It only works if a piece may be done twice, because after the last note some photos are done again.

## One big job, many small ones
Six minutes on one machine. With thirty workers?

::flow Split up, work side by side, put together
Book 7c2:p@0,1 | Split:hl@1,1 | Photos 1 to 10:s@2,0 | Photos 11 to 20:s@2,1 | Photos 291 to 300:s@2,2 | Put together:ok@3,1
Book 7c2 > Split
Split > Photos 1 to 10
Split > Photos 11 to 20
Split > Photos 291 to 300
Photos 1 to 10 > Put together
Photos 11 to 20 > Put together
Photos 291 to 300 > Put together
::

30 pieces of 10 photos, 12 seconds each, all at the same time: **about 15 seconds** instead of six minutes. And if one piece fails, only this piece is done again.

**When is everything finished?** The obvious idea is a counter. But a piece that is done twice counts twice:

::cells Do not count, tick off
row Counter: 28, 29, 30:hot
row Ticks: 1:ok, 2:ok, 2:dim, 3:ok, ..., 30:ok
note: The counter says 30 although one piece is missing. Ticking number 2 twice changes nothing.
::

The same works for sending a million mails (portions of 5,000), for an export (one month each), for a film (a few seconds each).

## Jobs with many steps
::flow Some steps wait, some run side by side
Uploaded:p@0,1 | Check:s@1,1 | Make PDF:hl@2,0 | Small preview:s@2,2 | Tell Anna:ok@3,1
Uploaded > Check
Check > Make PDF
Check > Small preview
Make PDF > Tell Anna
Small preview > Tell Anna
::

With one or two steps, queues are enough. With ten steps nobody knows any more where a job stands. Then take a *workflow engine* such as Temporal or AWS Step Functions: the plan stands in **one** place, it remembers each finished step and tries again only the one that failed.

## Three more things people forget
::stack And also
cols: Thing | How
{warm} Stop it, please | You cannot reach into a worker. Write "please stop" into the job. The worker looks there after each piece
{hot} It hangs | Each kind of job has a maximum time. Longer? Stop it and try again
{ip} One customer sends 10,000 jobs | At most 20 of them at the same time. Otherwise all others wait
::

::cells Fair: everyone in turn
row Not fair: Dev:hot, Dev:hot, Dev:hot, Dev:hot, ..., Anna, Ben
row Fair: Dev:hot, Anna:ok, Ben:ok, Dev:hot, Dev:hot, Cara:ok, Dev:hot
note: Above, Anna waits until all 10,000 jobs of Dev are done.
::

## The official words
| They say | It means |
| **Polling, webhook, SSE** | Ask again, be called, or keep a line open |
| **Worker pool** | The programs that do the work in the background |
| **Checkpoint, resume** | Note how far it is, and go on from there |
| **Fan out, fan in** | Cut into parts, and put together again |
| **Fairness** | One big customer must not block the small ones |
| **Autoscaling on queue length** | The longer the queue, the more workers |
| **Cancellation** | The worker looks now and then whether it should stop |

## In the interview
::steps Say it in this order
Which work? | What takes longer than a second, and how many of them?
The slip | Job in the database, number into the queue, 202 at once
Tell it | Ask, live, mail or webhook
Failure | Hidden not deleted, signs of life, harmless twice, limited tries
Large | Split it, tick off, write down how far you are
Fair | Own queues, limits per customer
::

!! The API only creates a job row, puts the job ID on a queue and returns 202 with the ID. The work happens in separate workers.
!! Workers extend the visibility timeout with heartbeats, and the output file is named after the job ID, so running it twice is harmless.
!! Big jobs are split into chunks that run in parallel. I mark each chunk as done in its own row instead of increasing a counter.

?? What does the answer 202 mean?
The job was accepted, but it is not finished yet. With the number you can ask for it.
?? A worker dies in the middle. Why is the job not lost?
The queue has only hidden it. When the time is over and no sign of life came, another worker gets it.
?? Why name the file after the job number?
Then a second run writes over the same file, and there is no second book.
?? Why are mails and photo books in separate queues?
Otherwise a quick mail waits behind hundreds of slow books.
?? 30 pieces, and a counter says 30. Why can one still be missing?
A piece that was done twice has been counted twice. Tick each piece in its own row instead.
