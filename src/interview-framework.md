title: The interview: 45 minutes, step by step
sum: What to do in which minute, what to say, and one complete example (a link shortener) from the first question to the last drawing.
words: system design interview framework steps requirements functional non functional api data model high level design deep dive tradeoffs url shortener tinyurl bitly example mistakes senior questions
---
In this interview there is no single right answer. They want to see **how you think**: do you ask before you build, do you know what each part is good for, and can you say what you give up?

::lanes A good plan for 45 minutes (in the boxes: minutes)
x: 0, 5, 10, 15, 20, 25, 30, 35, 40, 45
lane 1. Ask :: 0-1 5:cool
lane 2. Rough numbers :: 1-1.6 3:cool
lane 3. API and data :: 1.6-2.4 4:cool
lane 4. The drawing :: 2.4-5 13:ok
lane 5. Go deep :: 5-8.4 17:hot
lane 6. Finish :: 8.4-9 3:cool
::

::steps The six steps
Ask | What should it do, how large, what is most important? | 5 minutes
Rough numbers | Requests per second, space | 3 minutes
API and data | The few calls, the few tables | 4 minutes
The drawing | Simple, but complete from the user to the disk | 13 minutes
Go deep | The two or three hard places | 17 minutes
Finish | Weak points, what comes next | 3 minutes
::

## 1. Ask first
Two kinds of wishes:

::stack What it does, and how well
cols: Functional: what can the user do? | Non-functional: how well?
{plain} Make a short link | Opening a link: under 100 ms
{plain} Open a short link | Never down: 99.99%
{plain} See how often it was clicked | A counter may be a minute late
::

Take only **three** functions. Say aloud what you leave out: "Logins and payment I leave out, is that all right?"

Good questions nearly always:
- How many users, and how many of them per day?
- Do they read more or write more?
- What is worse: being down for a moment, or showing something old? ([CAP](cap.html))
- Is it for one country or for the whole world?

## 2. Rough numbers
For the link shortener: 100 million new links per month, and each link is opened 100 times.

::steps Four sums
New links | 100 million / 30 days / 100,000 s | about 40 per second
Opened links | times 100 | 4,000 per second
At the peak | times 3 | 12,000 per second
Space in 5 years | 6 billion links × 500 bytes | 3 TB
::

**What does it tell us?** Very many more reads than writes: a cache will help a lot. 3 TB fits into one database, perhaps with a few shards later. ([Rough numbers](estimation.html))

## 3. API and data
::note Two calls are enough
POST /links { "url": "https://..." } || answer: 201 and { "short": "https://sho.rt/aZ4k9p" }
GET /aZ4k9p || answer: 302 and the long address in the header "Location"
::

::tables One table
[links] code, url, customer_id, created
aZ4k9p, https://example.com/a, 1, 2026-01-05 !hot
b7Qm2x, https://example.com/b, 2, 2026-01-06
::

We always look up by the code, so it is the primary key. No joins, no complicated questions: a simple key-value store would do as well.

> note: 301 or 302?|301 means "moved for ever": the browser remembers it and never asks you again. That saves work, but you can no longer count the clicks. 302 means "for now": every click comes to you. Say this aloud, it is exactly the kind of choice they want to hear.

## 4. The drawing
Begin with the simplest picture that works. Then walk one request through it with your finger.

::flow First version: works, and is easy to explain
User:c@0,0 | Load balancer:lb@1,0 | Link service:s@2,0 | Links:db@3,0
User > Load balancer
Load balancer > Link service
Link service <> Links
::

Then make it ready for the big numbers. Opening and making a link are so different (4,000 and 40 per second) that we draw them one after the other.

::flow Second version, opening a link: 12,000 per second at the peak
User:c@0,0 | Load balancer:lb@1,0 | Open service:s@2,0 | Cache:cache@3,0
Statistics:db@0,1 | Counter:s@1,1 | Clicks:q@2,1 | Read copies:db@3,1
User > Load balancer
Load balancer > Open service
Open service +> Cache: 95%
Open service > Read copies: 5%
Open service ~> Clicks
Clicks > Counter
Counter > Statistics
::

::flow Second version, making a link: 40 per second
User:c@0,0 | Load balancer:lb@1,0 | Make service:s@2,0 | Links:hl@3,0
Number blocks:s@2,1 | Read copies:db@3,1
User > Load balancer
Load balancer > Make service
Make service > Links
Number blocks > Make service: 1,000 at once
Links ~> Read copies
::

::seq Opening a link
User | Open service | Cache | Database
0>1: GET /aZ4k9p
1>2: aZ4k9p?
2+>1: https://example.com/a || 95 of 100 times
1+>0: 302, go there
--- Not in the cache
1>3: aZ4k9p?
3>1: https://example.com/a
1>2: keep it for a day
::

## 5. Go deep
Here you show what you know. Choose the really hard places. For the link shortener:

### How does a short code come about?
::stack Three ways, one decision
cols: Way | Good | Bad
{hot} Cut the hash of the address | No counter | Two addresses can get the same code, you must check
{eth} Roll the dice | Cannot be guessed | Must check each time whether it is taken
{good} **Count and write in base 62** | Never double, no check needed | Can be guessed, so mix the numbers a bit
::

"I take the counter. Each server fetches a block of 1,000 numbers, so nobody waits." ([Unique numbers](unique-ids.html))

**How long must the code be?** Each place can hold 62 different characters (a to z, A to Z, 0 to 9). We need room for 6 billion links:

::bars Different codes by length
scale: log
5 characters | 916 million, too few | 916000000 | hot
6 characters | 57 billion, enough | 56800000000 | good
7 characters | 3,500 billion | 3521000000000
::

### What if one link becomes famous?
One code gets 50,000 requests per second. The cache holds it, but a single cache machine becomes hot. So the servers also keep the hottest links for some seconds in their own memory. ([Cache problems](cache-problems.html))

### Counting the clicks
Never write into the database at each click. Put a small message into a queue and answer the user at once. A worker adds up and writes once per minute. ([Queues](queues.html))

## 6. The end
Three sentences are enough:
1. "The weakest place is still ... If I had more time, I would ..."
2. "I would watch these numbers: errors, p99 when opening, hits in the cache."
3. "With 10 times more users, first ... would break, and I would ..."

## How to say a choice
Always the same pattern, and it always sounds good:

::flow Four parts of one sentence
I need ...:hl@0,0 | so I take ...:ok@1,0 | because ...:s@2,0 | the price is ...:bad@3,0
I need ... > so I take ...
so I take ... > because ...
because ... > the price is ...
::

> ex: For example|"I **need** very quick reads by one key. **So I take** a cache in front of the database, **because** 95% of the clicks go to few links. **The price is** that a changed link may be old for up to a minute. That is fine here."

## Which part for which problem?
::stack The toolbox on one page
cols: You hear | Think of
{good} "Read very often, seldom changed" | [Cache](caching.html), [CDN](cdn.html), read copies
{hot} "Very many writes" | [Shards](sharding.html), [LSM store](storage-engines.html), queue
{eth} "Takes long" | [Queue](queues.html) and workers, answer 202
{tcp} "At once, without asking again" | [WebSocket](realtime.html), or events from the server
{ip} "Photos, videos, files" | [Object storage](file-storage.html) + CDN
{app} "Search in text" | [Search index](search.html)
{good} "Money, seats, stock" | SQL with a [transaction](transactions.html), idempotency key
{hot} "Several services must agree" | [Saga and outbox](distributed-transactions.html)
{eth} "Must never be down" | [Doubles in several zones](availability.html)
{tcp} "Some users ask far too often" | [Rate limit](rate-limiting.html)
::

## What goes wrong most often
| Mistake | Better |
| Begins to draw at once | 5 minutes of questions |
| Names products: "Kafka, Redis, Cassandra" | First the need, then the kind of part, then the product |
| Talks for 10 minutes without a break | After each step: "Does this make sense? Should I go deeper here?" |
| Builds for the whole world at once | A simple version first, then grow |
| Hides what they do not know | "I do not know this exactly. I would think about it this way ..." |
| Never mentions a disadvantage | Each choice has a price. Say it before they ask |
| Never uses the numbers again | "12,000 per second, so one database is not enough for reading" |

> tip: Practise aloud|Take a well-known app, set a clock to 45 minutes, and explain it to the wall, with paper. Reading about it is only half. The words must have been in your mouth once.

## The official words
| They say | It means |
| **High level design** | The large picture with all the boxes |
| **Deep dive** | One part, looked at closely |
| **Bottleneck** | The part that is full first |
| **Trade off** | What you win and what you pay for it |

!! Before I draw, may I ask a few questions about size and what matters most?
!! I start with the simplest design that works, and then look what breaks first.
!! I choose this because of ..., and the price for it is ...

?? What do you do in the first five minutes?
Ask: which functions, how many users, more reading or writing, what matters most. Then agree on what is left out.
?? What are non-functional requirements?
How well it must work: speed, availability, correctness, size.
?? You do not know a product they mention. What now?
Say so openly, and explain what kind of part you need and what it must be able to do.
?? How do you explain a choice?
What I need, what I take, why, and what it costs me.
?? How deep do you go?
A complete simple drawing first, then two or three hard places really deep. Ask which one interests them most.
