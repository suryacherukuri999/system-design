title: Design a rate limiter for the whole company
sum: Every request asks "may I?" before it gets in. How forty gateways count together, in one millisecond, and what happens when the counter breaks.
words: design distributed rate limiter api gateway redis lua script token bucket 429 retry-after hash tag hot key fail open fail closed throttling quota
---
A **rate limiter** decides how many requests one customer may send in a certain time. How the counting works in detail (token bucket, windows) is in [its own lesson](rate-limiting.html). Here we build it for a whole company: many entrances, millions of customers, and all entrances must count together.

> ex: One ticket, many doors|A swimming pool sells tickets for ten visits a month and has forty doors. If every door keeps its own list, you can swim 400 times. So all doors must look at the same list, and looking must take no longer than opening the door.

## What should it do?

::stack Agree on this first
cols: What it does | How well
{plain} Limit requests per customer, for each plan and each address | At most 1 to 2 ms extra per request
{plain} Know customers by key, by login, or by IP address | A few requests too many are fine, thousands are not
{plain} Say "no" clearly, and when to come back | If it breaks, the API must go on
{plain} Let the team change the rules without a new version | New rules work within a minute
::

We leave out monthly bills and very large attacks (those are stopped earlier, by the [CDN](cdn.html)).

## Rough numbers

::steps Every request is a write
Requests at the peak | 600,000 per second | 600,000 checks
Customers | 80 million | about 2 counters each
Room | 160 million counters × 100 bytes | 16 GB
One Redis machine | about 50,000 checks per second | 12 machines, plus spare
::

Notice what limits us: not the room (16 GB is little), but the **number of checks**. And each check reads **and** writes, so copies for reading do not help.

## Where does it stand?

::stack Four places
cols: Where | Good | Bad
{hot} In the app on the phone | costs us nothing | anybody can switch it off
{warm} In every service | knows the details | each team builds it again
{good} In the API gateway | every request passes here anyway | must stay very quick
{plain} In a service of its own | one place, many users | one more trip through the network
::

We take the [API gateway](api-gateway.html): bad requests are stopped at the door, before they cost anything. In the interview the separate service is also a good answer, if you mention the extra trip.

## Forty doors, one count

::flow If every gateway counts alone, the limit is 40 times too high
Anna, limit 100:c@0,1 | Load balancer:lb@1,1
Gateway 1:bad@2,0 | Gateway 2:bad@2,1 | Gateway 40:bad@2,2
Anna, limit 100 > Load balancer: 4,000 requests
Load balancer > Gateway 1: 100 pass
Load balancer > Gateway 2: 100 pass
Load balancer > Gateway 40: 100 pass
::

::stack Three ways out
cols: Idea | Trouble
{hot} Each gateway allows 100 ÷ 40 = 2.5 | Anna's requests are not spread evenly, so good requests are refused
{warm} Anna always goes to the same gateway | If it dies, her count is gone. Large customers overload one gateway
{good} All count in one place: Redis | One more call, about half a millisecond
::

With Redis the gateways remember nothing themselves. You can add or remove them at any time.

## The rules and the counters

They are very different things, so they live in different places.

::tables Few rules that rarely change, many counters that change all the time
[rules] who, where, bucket_size, refill
plan free, every address, 20, 100 per minute
plan gold, every address, 500, 5,000 per minute
IP address, /login, 5, 5 per minute !hot
[counters] key, coins, last_time
anna:plan, 13, 10:15:02.110
ben:plan, 20, 10:14:40.900
::

- The **rules** (a few thousand) are in PostgreSQL. Each gateway keeps all of them in memory and looks for changes every 30 seconds.
- The **counters** are in Redis.

::flow One request, one call to Redis
Request:c@0,0 | API gateway:hl@1,0 | Service:s@2,0
Rules in memory:cache@0,1 | Redis:db@1,1 | 429 try later:bad@2,1
Request > API gateway: 1. key of Anna
Rules in memory > API gateway: 2. which limits?
API gateway <> Redis: 3. may she?
API gateway +> Service: 4. yes
API gateway => 429 try later: 4. no
::

## Which way of counting?

We take the **token bucket**. Each customer has a bucket with coins. A request costs one coin, and coins drip back steadily. So a short burst is fine, but not a long one.

::plot Anna's bucket: room for 20, one new coin every 0.6 seconds
x: seconds
y: coins in the bucket
xt: 0, 3, 6, 9, 12, 15, 18
yt: 0, 10, 20
line coins: 0 20, 3 20, 3.2 0, 15.2 20, 18 20
mark 3.1 13 r: 20 requests at once
mark 11 13 r: a pause fills it
::

Only two values per bucket: how many coins, and when we last looked. The refill is calculated when the next request comes. No clock has to run for 160 million buckets.

## Two gateways at the same moment

Anna has one coin left and sends two requests at once. They arrive at two gateways. If each one first reads, then thinks, then writes, both see the one coin and both let her in.

The cure: do not send the numbers to the gateway. Send the **question** to Redis, as a small program (a Lua script). Redis runs one after the other, never two at once.

::steps The script inside Redis, all in one go
Time | Take the time from Redis itself, because the clocks of the gateways differ | one clock for all
Refill | Coins + seconds passed × speed, at most the bucket size
Check | Does every limit of this customer have a coin?
Take | Only if all say yes: take one coin from each
Forget later | Delete the bucket by itself when it would be full again | 12 seconds
Answer | yes or no, coins left, seconds to wait
::

> tip: Why deleting is safe|A bucket for 20 coins with 100 coins per minute is full after 12 seconds. A full bucket and no bucket mean the same. So Redis only remembers customers who were here just now.

A [lock](distributed-locks.html) for each customer would also work, but it needs several trips. One script is one trip.

## Many Redis machines

600,000 checks per second need 12 machines and more. Redis Cluster cuts the keys into 16,384 groups and gives each machine a part of them. But our script wants to look at **two** buckets of Anna at once, and they could lie on different machines.

The trick is a pair of curly brackets. Redis then uses only the part inside them to choose the machine.

::note The part in brackets decides
{anna}:plan || goes to machine 7
{anna}:reports || also to machine 7, so one script can see both
{203.0.113.9}:login || counts by IP address: another machine, so a second call
::

::flow Everything about one customer lies together
Gateway:hl@0,1 | Redis 1:cache@1,0 | Redis 7:cache@1,1 | Redis 12:cache@1,2
its copy#1:db@2,0 | its copy#2:db@2,1 | its copy#3:db@2,2
Gateway > Redis 7: all buckets of Anna
Gateway ~> Redis 12: login, by IP address
Redis 1 ~> its copy#1
Redis 7 ~> its copy#2
Redis 12 ~> its copy#3
::

If a machine dies, its copy takes over. The copy may be a second behind, so a few customers get a few requests more. That is allowed: we said so at the beginning.

## Less work for Redis

### Somebody who does not stop

A broken program sends 10,000 requests per second, although only 10 are allowed. Each "no" would cost a call to Redis. So the gateway **remembers the no**: "Anna, blocked until 10:15:09".

::seq The second "no" is free
Program | Gateway | Redis
0>1: request
1>2: may it?
2=>1: no, wait 7 seconds
1: writes down: blocked until 10:15:09
1=>0: 429, Retry-After: 7
0>1: request
1=>0: 429 || straight from memory, Redis is not asked
::

### A giant customer

One customer may send 50,000 requests per second. All of them would hit one single key on one machine. So each gateway fetches **a handful of coins at once** and spends them itself.

::cells Coins in packets of 100
row In Redis: 50 thousand coins:cool
row Gateway 1 takes: 100 coins:ok
row Gateway 2 takes: 100 coins:ok
note: One call for every 100 requests. Coins that are not used go bad after a second
::

It is less exact: gateway 1 may say no although gateway 2 still has coins. For giants this does not matter. For small limits you would not do it.

## When Redis is down

::stack Let everybody in, or nobody?
cols: Rule | Without Redis | Why
{good} Normal limits | let them in (fail open) | A broken counter must not stop the whole shop
{hot} Login, password, payment | count strictly in each gateway | Otherwise somebody tries a million passwords in this time
::

And never wait long for Redis: after 5 to 10 ms the gateway decides without it.

## Several parts of the world

::flow Each region counts for itself
Europe:s@0,0 | Redis Europe:cache@0,1
America:s@1,0 | Redis America:cache@1,1
Asia:s@2,0 | Redis Asia:cache@2,1
Europe > Redis Europe: 0.5 ms
America > Redis America: 0.5 ms
Asia > Redis Asia: 0.5 ms
::

One shared counter for the world would cost 100 ms per request. So each region has its own. Somebody who uses all three at once gets three times the limit. That is known, it has an end, and hardly anybody does it. If a limit must really hold worldwide, the regions exchange their counts every few seconds.

## The answer to the customer

::note Polite and useful
HTTP/1.1 429 Too Many Requests || you were too fast
Retry-After: 7 || try again in 7 seconds
RateLimit-Limit: 100 || your limit per minute
RateLimit-Remaining: 0 || what you have left
::

Good programs read these lines and slow down by themselves, before they hit the wall.

## When something fails

| What happens? | What do we do? |
| One Redis machine dies | Its copy takes over in seconds, a few requests too many |
| All of Redis is slow | Stop asking after 5 ms, normal limits open, login counted locally |
| A new rule is wrong | First only write down whom it **would** block, then switch it on |
| A customer complains | The logs show which rule said no, and when |

## The official words
| They say | It means |
| **Token bucket, leaky bucket** | Coins that come back slowly, or a bucket with a hole |
| **Fixed window, sliding window** | Counted by the clock minute, or over the last 60 seconds |
| **Lua script (atomic)** | Read and count as one step in Redis |
| **Fail open, fail closed** | When the counter is broken: let all in, or nobody |
| **HTTP 429, Retry-After** | "Too many", and when to come again |
| **Quota, throttling** | How much in all, and slowing somebody down |
| **Hash tag** | Keeps all keys of one user on the same Redis machine |

!! The limiter sits in the gateway, and all gateways count in Redis, because separate counters would multiply the limit by the number of gateways.
!! A small script in Redis refills, checks and takes the coin in one step. So two requests can never use the same last coin.
!! If Redis fails, normal limits let people in, but the login is still counted locally.

?? Why can the gateways not simply count for themselves?
A customer's requests are spread over all of them. With 40 gateways the real limit would be 40 times too high.
?? What is wrong with "read, think, write"?
Two gateways can read the same last coin at the same moment, and both let the request in.
?? What do the curly brackets in the key do?
Redis uses only the part inside to choose the machine. So all buckets of one customer lie on the same machine.
?? Why does the script take the time from Redis?
The clocks of the gateways differ a little. One clock for each bucket gives no negative times.
?? When is it right to refuse everybody if Redis is down?
For places where a missing limit is dangerous, such as login attempts.
