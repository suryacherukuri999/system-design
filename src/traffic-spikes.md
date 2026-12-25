title: When everybody comes at once
sum: Why a system falls over in seconds, how to prepare for 10 o'clock, why growing by itself is too slow, waiting rooms, saying no early, and which parts to switch off first.
words: traffic spike surge flash sale thundering herd capacity planning headroom pre-warm load test autoscaling step scaling stateless cdn micro cache request coalescing queue 202 accepted idempotency key waiting room admission control token rate limiting 429 load shedding 503 retry-after priority graceful degradation feature flag cascading failure timeout backoff jitter circuit breaker bulkhead recovery
---
Normally 4,000 requests come per second. The system is built for 8,000, so there is air. Then the railway sells its cheap spring tickets at **10:00**, and 70,000 come per second. Within three seconds.

::plot One morning at the railway
x: time
y: thousand requests per second
xt: 0=9:58, 4=10:00, 12=10:04
yt: 0=0, 8=8, 70=70
line Visitors [hot]: 0 4, 3.9 4, 4.2 70, 6 66, 9 30, 12 14
line Can do [dim]: 0 8, 12 8
::

## Why it does not just become a bit slower
Say the system can do 8,000 per second, and 12,000 come. Each second 4,000 stay behind. After **one minute, 240,000** are waiting. A new visitor then waits 240,000 / 8,000 = **30 seconds**.

Nobody waits 30 seconds. They press again. So it becomes more:

::flow The circle that kills a system
Too many requests:hl@0,0 | Long waiting:s@1,0 | Time is over:x@1,1 | Everybody tries again:bad@0,1
Too many requests > Long waiting
Long waiting > Time is over
Time is over => Everybody tries again
Everybody tries again => Too many requests
::

> ex: The baker on Christmas Eve|One baker serves 60 people an hour. If 90 come, the line gets longer every hour. Working "a bit faster" does not help. You need more hands, fewer people in the shop, or a smaller choice.

## Three kinds of rush
::stack Ask first which kind it is
cols: Kind | Example | What helps
{good} You know the time | Ticket sale, football final | Prepare: machines, copies, tests
{ip} You do not know it | A star shares your link | Air, growing by itself, saying no early
{hot} You made it yourself | A thousand copies run out in the same second, all phones connect again after a break | Spread it with a bit of chance (*jitter*)
::

## Before: prepare for 10 o'clock
::steps The plan of the day
Two weeks before | Test with the traffic you expect, and more. **What breaks first?** Mostly the database
One day before | Decide what is switched off if it gets tight
9:00 | Start the additional servers
9:30 | Fill the [cache](cache-warming.html) and the [CDN](cdn.html) with the ticket pages
10:00 | Start. Everybody looks at the curves
After | Take the machines away **slowly**. A second wave often comes
::

**How many servers?** Expected 70,000, plus half as much for safety = 105,000 per second. If one server does 500, you need **210** instead of 16. But the database cannot grow like that. So most of what follows is about keeping people **away** from it.

## Growing by itself is too slow
::lanes The rush needs 3 seconds, the new server needs 3 minutes
x: 0, 1 min, 2 min, 3 min, 4 min
lane Rush :: 0-4 70,000 per second:hot
lane New servers :: 0-0.7 noticed:warm; 0.7-2 machine starts:warm; 2-3 program starts:warm; 3-4 help:ok
lane You live from :: 0-3 the air you kept:cool
::

So you need both: some free room all the time, and growing by itself for what lasts longer. It only works if any server can serve anybody ([stateless](scaling.html)). And in big steps: at 60% two more, at 80% twenty more.

## Keep them away from the kitchen
**Reading:** in a rush, all look at the same page. A copy of **one second** on the CDN is enough:

::bars Requests for the ticket page that reach you, per second
Without | 40,000 | 40000 | hot
Kept 1 second in 30 CDN places | 30 | 30 | good
scale: log
::

If the copy is missing, only **one** may fetch it, the others wait for this answer. But how many seats are left, and the price at paying, must come fresh.

**Writing:** put orders into a [queue](queues.html). The workers take as many as the database can stand.

::seq "We have your order" is not "you have the ticket"
Anna | API | Queue | Worker
0>1: order, number a81f
1>2: put it in
1+>0: 202, received. Look here for the result
3>2: next one, please
3: is a seat free? store it
3+>0: confirmed, seat 14B
::

- Anna presses twice? The order has a number of its own, so the second one does nothing ([idempotency](idempotency.html)).
- The queue needs a limit too. If the oldest order waits longer than five minutes, say honestly "not now".

## Let them in one after the other
Sometimes even the visitors are too many. Then there is a **waiting room** in front:

::flow Only as many as the shop can stand
500,000 people:c@0,0 | Waiting room:hl@1,0 | Shop:s@2,0 | Database:db@2,1 | Simple page on the CDN:st@1,1
500,000 people > Waiting room
Waiting room +> Shop: 3,000 a minute
Shop > Database
Waiting room -- Simple page on the CDN
::

"You are number 41,200. About 14 minutes." That is better than an error page, and fair: pressing "reload" does not help. Who is let in gets a signed ticket for 10 minutes, so the shop need not ask anybody. The waiting room itself must be very cheap: a finished page and one small question "what is my number?".

**Robots:** a script asks 200 times a second, a person 3 times. A [limit per visitor](rate-limiting.html) at the door (answer 429) stops the robots. But a million honest people are all under the limit. Against them it does not help.

## If it is still too much
::stack Two ways to survive
cols: Way | Idea | Example
{hot} Say **no** early (*load shedding*) | A quick "503, try again in 30 seconds" is cheaper than a slow answer that nobody waits for | Statistics and suggestions first, paying last
{good} Do **less** (*graceful degradation*) | Every visitor gets a page, but a simpler one | No reviews, no "others also bought", an older list
::

::cells The ticket page in the rush
row Normal: seats:ok, buy:ok, map, reviews, suggestions
row In the rush: seats:ok, buy:ok, map, off:dim, off:dim
note: Prepared switches (feature flags) turn parts off without a new release.
::

When is a server "full"? If its line is longer than a limit, or the slowest answers take too long. Decide the order **before** the day, not in the middle of it. And afterwards switch on one thing after the other.

## One slow part must not pull down the rest
The bank answers slowly. Now every order waits for the bank, all workers of the order service are busy waiting, and even those who only want to look get nothing.

::stack Four safety belts ([more](retries-breakers.html))
cols: Belt | What it does
{tcp} Time limit | Wait 2 seconds for the bank, not forever
{plain} Try again with care | Wait longer each time, plus a bit of chance, at most 3 times
{hot} [Circuit breaker](retries-breakers.html) | After many failures do not ask at all for 30 seconds
{ip} [Separate rooms](bulkhead.html) | 20 workers for the bank, 80 for all else. A slow bank can only fill its own room
::

## All together
::steps The way of a visitor at 10:00
Waiting room | 3,000 a minute may go on
CDN | Pictures and the ticket page
Gateway | Robots get 429
App servers | Enough of them, and they can say no
Queue | Orders wait here
Workers | As fast as the database can stand
::

## The official words
| They say | It means |
| **Flash crowd (surge)** | Very many people at the same minute |
| **Capacity planning, headroom** | How much we have, and how much is still free |
| **Pre warming** | Machines and caches ready before the start |
| **Load levelling** | A queue in front turns the peak into a flat line |
| **Admission control (token bucket)** | Only so many may come in |
| **Retry storm** | Everybody tries again and makes it worse |

!! First I ask how high the peak is, how fast it comes and whether we know the time. Autoscaling takes minutes, a spike takes seconds.
!! For a known event I scale ahead, warm the caches and use a waiting room, so the backend sees a rate that we have tested.
!! If it is still too much I shed low priority work with 503 and Retry-After, and keep checkout alive.

?? 8,000 per second can be done, 10,000 come. What happens in 2 minutes?
2,000 stay behind each second, so 240,000 are waiting, and a new visitor waits 30 seconds.
?? Why is growing by itself not enough?
A new server needs some minutes until it helps. The rush is there in seconds.
?? What is the difference between a rate limit and a waiting room?
The limit stops a single visitor who asks too often. The waiting room controls how many honest visitors are inside at the same time.
?? Why is a quick "no" better than a slow "yes"?
The slow answer uses the server for a long time, and the visitor is gone before it is ready. The quick no keeps the server free for others.
?? All caches were filled at 9:30 and live for 30 minutes. What happens at 10:00?
They all run out at the start of the rush. Give them a longer time and a random part.
