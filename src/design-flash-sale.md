title: Design a flash sale
sum: 5,000 cheap phones, 8 million people, and everybody presses at noon. Why the most important answer is a quick "no", and how the last phone is sold exactly once.
words: design flash sale lightning deal limited stock redis lua atomic sold out cache waiting room lottery bots oversell reservation delayed queue thundering herd bulkhead
---
At 12:00 a phone costs half. There are 5,000 of them. 8 million people sit in front of the screen with a finger on the button. Ten seconds later everything is over, and the shop is either a hero or on the news.

> ex: Free ice cream|100 scoops for 5,000 children, the door opens at noon. If everybody pushes to the counter, nobody gets anything. So one person stands at the door, counts to 100, and then says to all others: "Sorry, all gone." This person is more important than the one with the ice cream.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} See the phone and the countdown | For millions at the same time
{plain} Press "buy" | An answer within a second, also "sold out" is an answer
{hot} Never sell more than there are | Not even one
{plain} Hold a phone until it is paid | 10 minutes
{plain} One phone for each person | Robots must not win
::

## Rough numbers

::steps Most people must hear "no"
Watching | 8 million people |
Pressing in the first 10 seconds | 4 million | 400,000 per second
Phones | 5,000 |
Who gets one | 5,000 of 4 million | 1 of 800
Rows in the database | only the winners | 5,000
::

Look at the last two lines. **799 of 800 answers are "sold out".** So we do not make buying fast. We make "no" fast and cheap. The rest is easy: 5,000 orders are nothing for a database.

## The idea: a row of doors

::steps Each door lets fewer through
The page itself | lies in the CDN, nobody asks us | 8 million people
The door | signed in? one press per second for each person | 4 million presses
The "sold out" note | hangs at every door after about a second | a few 100,000
The counter | one number in Redis | 5,000 times "yes"
The database | writes only the winners | 5,000 rows
::

## 1. The page and the countdown

The page is the same for everybody, so it lies ready in the [CDN](cdn.html). Only one thing must be right: **the time**. Many phones have a clock that is wrong by a minute or two.

::seq The phone asks once, then it counts by itself
Phone | CDN | Our servers
0>1: the page, please
1+>0: page with pictures
0>2: what time is it?
2>0: 11:58:40
0: counts down 80 seconds
wait 0: 12:00:00, the button opens
0>2: buy
::

The servers check the time again. A robot that sends "buy" at 11:59 gets "not yet".

## 2. The counter

The number of free phones must be changed by hundreds of thousands of people at the same time. A row in a database is much too slow for that, because everybody has to wait for the one before:

::bars How often can one number be changed per second? (roughly)
One row in a database | 500 | 500 | hot
One number in Redis | 100,000 | 100000 | good
::

[Redis](redis.html) works in memory and does one thing after the other. So a small script runs without anybody in between:

```lua
-- KEYS: left:phone, buyers:phone     ARGV: the person
if redis.call('SISMEMBER', KEYS[2], ARGV[1]) == 1 then
  return 'you have one already'
end
if tonumber(redis.call('GET', KEYS[1]) or '0') < 1 then
  return 'sold out'
end
redis.call('DECR', KEYS[1])
redis.call('SADD', KEYS[2], ARGV[1])
return 'yours'
```

Check the person, check the number, count down, write the name: **four things in one step**. Two people can never both get the last phone, and nobody gets two.

::cells The last three phones
row Asks: Ben, Cara, Ben, Dev, Eve, Finn
row Left before: 3, 2, 1, 1, 0, 0
row Answer: yours:ok, yours:ok, already:warm, yours:ok, sold out:dim, sold out:dim
::

If one Redis is not enough, the 5,000 phones are put into ten boxes with 500 each, on ten machines. How this works, and what happens when one box is empty before the others, is shown in [hot keys](hot-keys.html).

## 3. The note at the door

After about one second all phones are taken. But the people go on pressing. There is no reason to ask Redis 4 million times for a number that is 0.

So the first server that hears "sold out" tells all the others, and each one hangs a note into its **own memory**. From now on the door answers alone.

::plot The presses go on, but they do not reach the counter any more
x: seconds after 12:00
y: thousand per second
xt: 0, 5, 10, 15, 20
yt: 0, 200, 400
line pressed [hot]: 0 0, 1 400, 9 400, 14 180, 20 60
line reach the counter [good]: 0 0, 0.6 100, 1.4 90, 2.2 4, 20 1
::

If a phone comes back later, because somebody did not pay, the note is taken down for a moment.

## 4. What is fair?

"First come, first served" sounds fair. In truth the quickest line and the best robot win. There are three ways:

::stack Choose together with the shop
cols: Way | How it feels | Good for
{plain} Who presses first | exciting, robots have it easy | many pieces
{plain} Waiting room | "You are number 4,521" | concerts, long sales
{good} Drawing lots | calm, everybody has the same chance | few pieces, very many people
::

The [waiting room](design-tickets.html) is shown in the lesson about tickets. Here is the draw:

::flow No rush at all: luck decides, not speed
Sign up:c@0,0 | List of names:db@1,0 | Draw 5,000:hl@2,0
Winners:ok@2,1 | All others:x@1,1
Sign up > List of names: until 11:55
List of names > Draw 5,000: at 12:00
Draw 5,000 +> Winners: ticket for 10 minutes
Draw 5,000 ~> All others: "not this time"
::

The ticket is [signed](checksums.html) and carries the name, so it cannot be copied or sold.

## 5. From "yours" to "paid"

"Yours" means: held for 10 minutes. If somebody does not pay, the phone must come back. But who thinks of it in ten minutes? **A letter to the future**:

::seq The queue delivers it at 12:10, not earlier
Orders | Queue | Counter
0>1: deliver at 12:10: check order 88
wait 1: 10 minutes
1>0: check order 88
0: is it paid?
0+>2: no: 1 phone back, note down
::

If the order was paid, the letter is simply thrown away. A slow helper also looks through all orders each minute, in case a letter gets lost.

### Two books that must agree

The answer comes from Redis, and the order is written into the database a moment later. What if the server dies in between? Then the counter has gone down, but there is no order. So each minute somebody adds up:

::stack 5,000 at the beginning, so it must be 5,000 now
cols: Where | Phones
{plain} Still in the counter | 2,300
{plain} Held in the database | 1,200
{plain} Paid in the database | 1,490
{hot} Together | 4,990, so 10 are missing
::

If the same ten are still missing after a few minutes, they go back into the counter. It is important to make mistakes in the right direction: a phone that is offered too late is no drama. **A phone that is sold twice is one.**

## 6. Robots

::bars Time from "open" to the first press
A person | 200 ms | 200 | good
A robot | 1 ms | 1 | hot
::

::stack What robots do, and what helps
cols: What they do | What helps
{plain} 500 presses per second | one press per person and second, the rest is refused at the door
{plain} 300 accounts for one buyer | a real phone number for each account, one address, one card
{plain} Accounts made yesterday | only people who have bought something before
{plain} Press after 1 ms, 50 times, always the same | a small puzzle for such visitors only
{good} All of it at once | draw lots: being quick is worth nothing
::

## 7. The rest of the shop must live

In the same minute other people want to buy socks. So the sale gets its **own** doors, servers and Redis ([bulkhead](bulkhead.html)):

::flow If the upper row burns, the lower one still sells
Sale visitors:c@0,0 | Sale servers:hl@1,0 | Sale Redis:cache@2,0
Other visitors:c@0,1 | Shop servers:s@1,1 | Shop database:db@2,1
Sale visitors > Sale servers
Sale servers > Sale Redis
Other visitors > Shop servers
Shop servers > Shop database
Sale Redis ~> Shop database: winners, slowly
::

All these servers are started an hour before. At 12:00 it would be too late: a new server needs minutes, the rush needs seconds.

## The whole picture

::flow From left to right it gets quieter and quieter
Phone:c@0,0 | CDN:cache@1,0
Door:lb@0,1 | Sale service:hl@1,1 | Counter:cache@2,1
Bank:x@0,2 | Orders:s@1,2 | Database:db@2,2
Later queue:q@1,3
Phone > CDN: page
Phone > Door: buy
Door > Sale service: if no note hangs there
Sale service <> Counter
Sale service > Orders: only winners
Orders > Database
Orders <> Bank
Orders <> Later queue
::

## When something fails

| What happens? | What do we do? |
| Redis dies in the middle | Its copy takes over. A few last steps may be missing, so stop, add up with the database, then go on |
| The database is slow | Winners wait in a queue. They have their "yours" already |
| Too many visitors for the doors | Waiting room. Better a line than an error |
| The bank is slow | Make the 10 minutes longer for all who have started to pay |
| Everything is on fire | Say "sold out" or "a little later". Never sell without the counter |

## The official words
| They say | It means |
| **Overselling** | More sold than there is |
| **Atomic decrement** | "Take one if there is one" as a single step |
| **Virtual waiting room** | A queue in front of the shop |
| **Load shedding** | Saying "sold out" early to those who cannot win |
| **Bot protection** | Keeping machines out |
| **Pre warming** | Everything is ready and full before the start |
| **Asynchronous order** | The place is yours, the paper work follows |

!! In a flash sale almost every request fails, so I optimise for a cheap "no": CDN, rate limit, and a sold-out flag in the memory of the gateways.
!! The stock is one number in Redis, checked and reduced in one Lua script, so we never oversell. The database only sees the winners.
!! A reservation lives ten minutes. A delayed message gives it back, and a job compares Redis with the database.

?? Why do we care more about "no" than about "yes"?
Only 1 of 800 gets a phone. The answers "sold out" are nearly all the traffic, so they must be answered at the door, without counter or database.

?? Why a script in Redis and not two commands, read and then reduce?
Between two commands somebody else can read the same number. A script runs in one piece, so the last phone is given away once.

?? The counter went down, then the server died before the order was written. What now?
A job adds up counter, held and paid. If some are missing for a few minutes, they are put back. For a while they are not offered, but nothing is sold twice.

?? How does a phone come back that was not paid?
A message with a delay of 10 minutes says "check this order". If it is not paid, the counter goes up again.

?? Why is drawing lots a good cure against robots?
Because speed does not count any more. Everybody signs up in peace, and luck decides.
