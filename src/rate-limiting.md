title: Rate limiting: how much is allowed?
sum: Five ways to count, each one drawn, with the trap that each one has. And how to count correctly when there are many servers.
words: rate limiter rate limiting throttle 429 retry-after token bucket leaky bucket fixed window sliding window log counter redis incr lua quota ddos fairness burst
---
"Each user may send 10 requests per minute." It sounds simple. But how do you count, and what does "per minute" mean exactly?

::stack Why limit at all?
cols: Reason | Example
{hot} **Attackers** | Somebody tries a million passwords
{eth} **Mistakes** | A customer's program has a loop and asks 5,000 times per second
{tcp} **Fairness** | One large customer must not slow down all small ones
{good} **Money** | Each request to an AI model costs something. The free plan gets 100 a day
::

## What the client sees
::note The answer when it was too much
HTTP/1.1 429 Too Many Requests || the number for "slow down"
Retry-After: 30 || try again in 30 seconds
X-RateLimit-Limit: 10 || allowed per minute
X-RateLimit-Remaining: 0 || nothing left
::

::flow The check sits at the entrance, before any expensive work
Client:c@0,0 | API gateway with limiter:hl@1,0 | Services:s@2,0
Counters in Redis:cache@1,1 | 429:bad@2,1
Client > API gateway with limiter
API gateway with limiter <> Counters in Redis: how many so far?
API gateway with limiter +> Services: fine
API gateway with limiter => 429: too many
::

Who is counted? The user or the API key if there is a login, otherwise the IP address. (Careful: a whole school may share one IP address.)

## Way 1: fixed window
One counter per minute. At the full minute it starts again at 0.

::cells Limit 5 per minute
row Minute 1: 1:ok, 2:ok, 3:ok, 4:ok, 5:ok, 6:hot, 7:hot
row Minute 2: 1:ok, 2:ok, 3:ok
brace 0-2: a new minute, a new counter
::

Very simple and small. But look at the border between two minutes:

::lanes The trap: 10 requests in about half a minute, although only 5 per minute are allowed
x: 10:00:00, 10:00:30, 10:01:00, 10:01:30, 10:02:00
lane Requests :: 1.4-2 5 requests:hot; 2-2.6 5 requests:hot
lane Counter :: 0-2 minute 1: 5 of 5; 2-4 minute 2: 5 of 5
mark 2: counter back to 0
::

In the worst case they come even closer together: 5 at 10:00:59 and 5 more at 10:01:00.

## Way 2: sliding log
Write down the time of **every** request. When a new one comes, throw away all that are older than a minute, and count the rest.

::cells Now it is 10:01:20. Limit 5 per minute
row Times: 10:00:05:dim, 10:00:10:dim, 10:00:40:ok, 10:00:55:ok, 10:01:10:ok, 10:01:20:new
brace 0-1: older than a minute, throw away
brace 2-4: 3 are left
brace 5: number 4, allowed
::

Exact, no trap at the border. But it needs much memory: a user with 10,000 requests per minute has 10,000 entries.

## Way 3: sliding window counter
The clever middle way: keep only two numbers, this minute and the last minute, and take a **part** of the last one.

::lanes It is 10:01:15, so a quarter of the new minute is over
x: 10:00:00, 10:00:30, 10:01:00, 10:01:30, 10:02:00
lane Counters :: 0-2 last minute: 8; 2-4 this minute: 3
lane We look at :: 0.5-2 75% of the last minute:warm; 2-2.5 and this:ok
mark 2.5: now
::

Calculation: 8 × 75% + 3 = **9**. With a limit of 10 one more is allowed. It is not perfectly exact, but very close, and needs only two numbers per user.

## Way 4: token bucket (the most used one)
> ex: A bucket with coins|Each user has a bucket with room for 4 coins. Every second one coin falls in. If the bucket is full, the coin is lost. Each request costs one coin. No coin, no entry.

::cells Bucket with room for 4, one new coin per second
row Second 0, full: o:warm, o:warm, o:warm, o:warm
row 3 requests come: o:warm, used:dim, used:dim, used:dim
row Second 1: o:warm, o:warm, used:dim, used:dim
row 3 requests come: used:dim, used:dim, 429:hot, -:dim
row Second 2: o:warm, -:dim, -:dim, -:dim
::

Two numbers to set:
- **Size of the bucket:** how large a sudden rush may be (**burst**).
- **Refill speed:** how much is allowed in the long run.

That fits real people: they do nothing for a while and then click five times quickly. And you do not need a clock that ticks. For each user you store only "coins" and "time of the last visit", and calculate the new coins at the next request.

## Way 5: leaky bucket
Requests go into a bucket with a small hole. They come out at an **even** speed. If the bucket is full, new ones are refused.

::plot What goes in, and what comes out
x: seconds
y: requests per second
xt: 0, 2, 4, 6, 8, 10
yt: 0, 2, 4, 6, 8
line going in [hot]: 0 1, 2 1, 2.5 8, 4 8, 4.5 0, 8 0, 8.5 3, 10 3
line coming out [good]: 0 1, 2 1, 2.3 2, 8.4 2, 10 2
::

Good when something behind it must never be hurried, for example an old system that can do exactly 2 per second.

## Side by side
::stack Which one?
cols: Way | Memory per user | Good | Bad
{eth} **Fixed window** | 1 number | Simplest | Twice the limit at the border
{hot} **Sliding log** | Every request | Exact | Much memory
{tcp} **Sliding counter** | 2 numbers | Nearly exact, small | A little rough
{good} **Token bucket** | 2 numbers | Allows short rushes | Two settings to choose
{ip} **Leaky bucket** | A queue | Even output | A rush has to wait
::

## Many servers: count in one place
If each of 10 servers counts for itself, a user gets 10 times the limit. So the counter lies in a shared, quick store such as **Redis**. But careful with "read, then write":

::seq Both servers read 9, and both let one through
Server 1 | Redis | Server 2
0>1: GET count
1>0: 9
2>1: GET count
1>2: 9
0>1: SET 10
2=>1: SET 10 || should be 11
::

::seq Right: one step that adds and answers
Server 1 | Redis | Server 2
0>1: INCR count
1>0: 10, still fine
2>1: INCR count
1=>2: 11, too many
::

For a token bucket the few steps (calculate coins, take one) are put into a small script that Redis runs in one go (Lua).

### And if Redis is down?
- **Fail open:** let everybody in. Good for normal pages: a missing limit is better than a closed shop.
- **Fail closed:** let nobody in. Right for logins and payments.

### Even quicker
Asking Redis costs half a millisecond for each request. Very large systems let each server count for itself and exchange the numbers every second. A little less exact, but nearly free.

## Several limits at once
Real services combine them: 10 per second **and** 1,000 per hour **and** a stronger limit for expensive things (login: 5 per minute; search: 30 per minute). A request must pass all of them.

## The official words
| They say | It means |
| **Throttling** | Slowing somebody down instead of refusing |
| **Quota** | How much a customer may use per day or month |
| **Load shedding** | When everything is full, the least important requests are refused |
| **Concurrency limit** | At most so many requests at the same time |

!! I use a token bucket: the size allows a short rush, the refill speed is the long-term limit.
!! The counters are in Redis and change in one atomic step, so many servers count together.
!! I answer with 429 and Retry-After, and I decide per feature whether to fail open or closed.

?? What is wrong with a fixed window?
At the border of two windows a client can send twice the limit within a short time.
?? A bucket has room for 10 coins and gets 2 per second. What is the largest rush, and what is the long-term speed?
A rush of 10 requests, and in the long run 2 per second.
?? Why INCR and not GET and SET?
Between GET and SET another server can count too, and one request is lost. INCR does it in one step.
?? Limit 100. Last minute 80, this minute 30, and half of the minute is over. Is a new request allowed?
80 × 50% + 30 = 70, so yes.
?? Where do you place the limiter?
At the entrance (gateway), before expensive work is done.
