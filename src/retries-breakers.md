title: When a call fails: timeouts, retries, circuit breakers
sum: Other services are sometimes slow or silent. How to wait the right time, try again without doing harm, and stop asking when it is useless.
words: timeout retry exponential backoff jitter circuit breaker open closed half open bulkhead fallback idempotency key retry storm amplification deadline load shedding hedged request
---
Your program calls another one. Three things can happen: it answers, it says "error", or you hear **nothing**. The third one is the worst, because you do not know whether the work was done.

::seq Silence has two meanings
Shop | Payment
0x>1: charge 30 dollars || the question was lost: nothing happened
0: hears nothing
--- Or
0>1: charge 30 dollars
1: charged
1x>0: done || the answer was lost: the money is gone
0: hears nothing
::

## 1. Timeout: do not wait forever
Without a limit, one slow service pulls everybody down with it. All your threads stand and wait, and soon you are down too, although nothing is broken at your side.

::lanes Ten threads, one dead neighbour
x: 0, 1 s, 2 s, 3 s, 4 s, 5 s
lane No timeout :: 0-5 waiting, waiting, waiting:hot
lane Timeout 1 s :: 0-1 waiting:hot; 1-1.7 give up:ok; 1.7-5 serve other people:ok
::

How long? A little more than the slow but normal answers. If 99% of the answers come within 200 ms, take about 300 to 500 ms. **Always** set one; many libraries have none by default.

## 2. Retry: ask again
Many failures are gone after a moment: a lost packet, a server that just restarts. So try again. But not always:

::stack Try again?
cols: Answer | Again? | Why
{good} Timeout, 503, 502 | Yes | Probably only for a moment
{good} 429 (too many requests) | Yes, but later | The server says when: Retry-After
{hot} 400, 404, 422 | No | The question is wrong and stays wrong
{hot} 401, 403 | No | You are not allowed, again and again
{eth} 500 | Carefully | Maybe a bug, maybe not
::

### Wait longer each time
If you ask again at once, you kick somebody who is already on the ground. So double the pause: 1 s, 2 s, 4 s, 8 s. This is **exponential backoff**.

But if 1,000 clients failed at the same moment, they all come back at the same moment. So add a bit of chance, the **jitter**.

::lanes Without jitter all come back together
x: 0, 1 s, 2 s, 3 s, 4 s, 5 s, 6 s, 7 s, 8 s
lane Client A :: 0-0.7 try:hot; 1-1.7 try:hot; 3-3.7 try:hot; 7-7.7 try:hot
lane Client B :: 0-0.7 try:hot; 1-1.7 try:hot; 3-3.7 try:hot; 7-7.7 try:hot
::

::lanes With jitter they are spread out
x: 0, 1 s, 2 s, 3 s, 4 s, 5 s, 6 s, 7 s, 8 s
lane Client A :: 0-0.7 try:hot; 0.8-1.5 try:ok; 2.4-3.1 try:ok
lane Client B :: 0-0.7 try:hot; 1.5-2.2 try:ok; 4.4-5.1 try:ok
::

### The retry storm
Each service in a chain tries 3 times. How often is the last one asked?

::flow 3 × 3 × 3 = 27 questions instead of one
Gateway:s@0,0 | Orders:s@1,0 | Payment:s@2,0 | Bank, already sick:bad@3,0
Gateway => Orders: × 3
Orders => Payment: × 3
Payment => Bank, already sick: × 3
::

So only **one** place in the chain tries again, best the one next to the failure. And set a budget: at most 10% of all requests may be repeats.

## 3. Idempotency: trying again must not do harm
Reading twice is fine. Paying twice is not. So the client sends a **key** with each order, and the server remembers which keys are done.

::seq Pay exactly once
Shop | Payment
0>1: charge 30, key abc
1: charged, remember abc
1x>0: done
0=>1: charge 30, key abc || try again
1: abc is already done
1+>0: done (the same answer) || no second payment
::

The key must be stored **together** with the payment, in one [transaction](transactions.html).

## 4. Circuit breaker: stop asking
The other service has been dead for minutes. Every request waits for the timeout, although you already know how it ends. A **circuit breaker** works like the fuse in your house: after too many failures it opens, and nobody asks any more.

::flow The three states
Closed, all normal:ok@0,0 | Open, do not even ask:bad@2,0
Half open, one test:cache@1,1
Closed, all normal => Open, do not even ask: half of the calls failed
Open, do not even ask > Half open, one test: after 30 s
Half open, one test +> Closed, all normal: test works
Half open, one test => Open, do not even ask: test fails
::

::lanes How it feels for the users
x: 0, 10 s, 20 s, 30 s, 40 s, 50 s, 60 s
lane Payment service :: 0-1 well:ok; 1-3.5 dead:hot; 3.5-6 well again:ok
lane Breaker :: 0-1.5 closed:ok; 1.5-4.5 open: answer at once "not now":warm; 4.5-6 closed:ok
mark 4.5: test works
::

Two gains: your users get a quick answer instead of a long wait, and the sick service gets some quiet to recover.

### When exactly does it open?
The breaker keeps a list of the last calls, for example the last 10 (real ones take 100, or "all calls of the last minute").

::cells The last 10 calls to Payment
row 9 am: ok:ok, ok:ok, ok:ok, error:hot, ok:ok, ok:ok, ok:ok, ok:ok, ok:ok, ok:ok
row 10 am: ok:ok, error:hot, ok:ok, error:hot, error:hot, ok:ok, error:hot, error:hot, ok:ok, error:hot
note: 9 am: 1 of 10, stay closed. 10 am: 6 of 10 is more than half, so open
::

Two numbers belong to it:
- **From how many failures?** For example 50%.
- **From how many calls?** At least 20. At night only two calls come, one fails, that is "50%", and the breaker would open for nothing.

::stack Does it count as a failure?
cols: What came back | Counts? | Why
{hot} Nothing (timeout), connection refused | Yes | The other side is ill
{hot} 500, 502, 503 | Yes | The other side is ill
{eth} An answer, but after 5 seconds | Better yes | Slow is often worse than dead
{good} 400, 404: "no such order" | No | It answered well. The question was wrong
::

If you counted 404, a few wrong links would switch off a perfectly healthy service.

### Where does it sit?
- In the **caller**, not in the service that is called.
- **One for each** service you call. Payment is dead, but Stock must still be asked.
- Each copy of your program has its own. Ten copies notice it ten times, at about the same time. That is fine.
- You take a ready library (Resilience4j for Java, Polly for .NET), or the [service mesh](service-mesh.html) does it outside of your code. The mesh does not know your fallback, though: "show the bestsellers" is something only your code can do.

Watch it: write down each opening and closing, and send an [alert](alerts.html) if one stays open. An open breaker means that somebody is ill.

> tip: When you do not need one|If the work waits in a [queue](queues.html) anyway, simply try again later. And for a function inside your own program there is nothing to break.

## 5. Fallback: what do you show instead?
| Failed call | Instead |
| Recommendations | Bestsellers from the cache |
| Exchange rate | The last known one, with its date |
| Delivery date | "3 to 5 days" |
| Payment | Take the order, charge later from a queue |

## 6. One deadline for the whole way
The user waits at most 1 second. If each service has its own timeout of 1 second, the last one still works long after the user has gone. So pass on how much time is **left**.

::flow The time that is left travels along
Phone:c@0,0 | Gateway:s@1,0 | Orders:s@2,0 | Stock:s@3,0
Phone > Gateway: 1000 ms
Gateway > Orders: 900 ms
Orders > Stock: 400 ms
::

If the time is over, everybody stops at once. gRPC can do this by itself ([gRPC](grpc.html)).

## 7. The other side: refuse early
And if **you** are the one who is overloaded? Then a quick "no" is better than a late "yes". Serve as many as you can do well, and answer the rest at once with 503. This is **load shedding**.

::plot With shedding the good answers stay, without it everything collapses
x: requests per second
y: good answers per second
xt: 0, 500, 1000, 1500, 2000
yt: 0, 500, 1000
line refuse the rest [good]: 0 0, 500 500, 1000 1000, 1500 970, 2000 950
line accept everything [hot]: 0 0, 500 500, 1000 1000, 1200 800, 1500 350, 2000 80
::

Drop the unimportant first: recommendations before payments.

## 8. Limit how many may wait
A timeout says how **long** you wait. A [bulkhead](bulkhead.html) says how **many** may wait at the same time, for example 20 calls to Reviews. The 21st gets a "no" at once, and the other workers stay free for the rest of the shop.

## All together, in the right order
::steps What a good client does
Deadline | How much time is left at all?
Breaker | Is it open? Then use the fallback at once
Call with timeout | 300 ms, not forever
Retry | At most twice, with backoff and jitter, with the same key
Fallback | Something useful instead of an error page
::

## The official words
| They say | It means |
| **Retry amplification (retry storm)** | Every level tries again, and the load is many times bigger |
| **Hedged request** | Ask a second machine if the first is slow, and take the quicker answer |
| **Retry budget** | Only a small share of all calls may be second tries |
| **Cascading failure** | One slow part takes the next ones down |

!! Every call over the network gets a timeout. I retry only what may help, with backoff and jitter, and at one place in the chain.
!! Before I retry something that changes data, it needs an idempotency key.
!! When a service is clearly down, a circuit breaker answers at once and gives it time to recover.

?? Your call timed out. Do you know that nothing happened?
No. Perhaps only the answer was lost. So the retry must be harmless (idempotent).
?? Why jitter?
Without it all clients that failed together also come back together and hit the server again at the same moment.
?? Do you retry a 404?
No. The thing does not exist, and asking again does not change that.
?? What does "half open" mean?
After a pause the breaker lets one test call through. If it works, everything goes back to normal.
?? A chain of five calls, and each one is tried 3 times. What is the danger?
For one single request up to 3 × 3 × 3 × 3 × 3 = 243 calls arrive at the last service. Retry in only one place.
