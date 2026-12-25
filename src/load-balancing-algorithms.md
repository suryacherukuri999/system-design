title: How a load balancer chooses: ten ways, one by one
sum: Taking turns, weights, luck, the fewest open, the quickest, two choices, hashing, the nearest. How each one works, where it fails, and which to name.
words: load balancing algorithms round robin weighted round robin smooth random least connections least requests least response time ewma moving average power of two choices p2c ip hash sticky session consistent hashing rendezvous locality aware zone adaptive slow start herd
---
The [load balancer](load-balancers.html) has three servers behind it and a new request in its hand. Which server gets it? That small decision is made millions of times a day, and there are about ten known ways to make it.

> ex: Which queue at the supermarket?|You can go to the next desk in turn. To a random one. To the one with the shortest line. Or to the one that moved fastest in the last minutes. Each way sounds sensible, and each has a day on which it is wrong.

## Two families
::stack Look, or do not look?
cols: | Fixed rule (static) | Looks first (dynamic)
{tcp} Knows | Only the list of servers | How busy or how quick each one is
{tcp} Examples | Take turns, weights, luck, hash | Fewest open, quickest answer, two choices
{ip} Good | Simple, nothing to measure | Reacts when one server gets slow
{hot} Bad | Sends on, even if a server drowns | Needs fresh numbers, can overreact
::

## 1. Take turns (round robin)
First server 1, then 2, then 3, then 1 again.

::cells Nine requests, three servers
row Server 1: 1:cool, 4:cool, 7:cool
row Server 2: 2:ok, 5:ok, 8:ok
row Server 3: 3:warm, 6:warm, 9:warm
::

```
servers = ["s1", "s2", "s3"]
turn = 0
def choose():
    global turn
    server = servers[turn % len(servers)]
    turn += 1
    return server
```

**Good when** all servers are equally strong and all requests take about the same time.

**It fails when** requests differ. It counts requests, not work:

::lanes Everybody got two requests. Server 1 got two heavy ones
x: 0, 1 s, 2 s, 3 s, 4 s, 5 s
lane Server 1 :: 0-2.5 report:hot; 2.5-5 report:hot
lane Server 2 :: 0-0.7 small:ok; 0.7-1.4 small:ok
lane Server 3 :: 0-0.7 small:ok; 0.7-1.4 small:ok
::

## 2. Take turns with weights
Server A is four times as strong as B and C. So it gets weight 4, the others weight 1. Of six requests A gets four. But in which order?

::cells The same share, in two orders
row Simple: A:cool, A:cool, A:cool, A:cool, B:ok, C:warm
row Smooth: A:cool, A:cool, B:ok, A:cool, C:warm, A:cool
note: The simple order hits A four times in a row. The smooth order mixes them. Nginx does it the smooth way.
::

The smooth way in three lines: each server has an account. In each round everybody gets its weight, the richest is chosen, and pays the sum of all weights.

| Round | A, B, C after getting 4, 1, 1 | Chosen | After paying 6 |
| 1 | 4, 1, 1 | A | -2, 1, 1 |
| 2 | 2, 2, 2 | A | -4, 2, 2 |
| 3 | 0, 3, 3 | B | 0, -3, 3 |
| 4 | 4, -2, 4 | A | -2, -2, 4 |
| 5 | 2, -1, 5 | C | 2, -1, -1 |
| 6 | 6, 0, 0 | A | 0, 0, 0 |

**It fails when** the weights are old. A server that got slow today still has yesterday's weight.

## 3. By luck (random)
Throw a dice for each request. It sounds careless, but with many requests it evens out, and nobody has to remember whose turn it is. That is nice when there are many load balancers that do not know each other.

**It fails** a little all the time: some servers have bad luck and get clearly more than others. See way 6.

## 4. The fewest open (least connections)
The balancer knows how many requests each server is working on right now, and takes the one with the fewest.

::flow Server 2 has the fewest open requests, so it gets the new one
New request:c@0,1 | Load balancer:lb@1,1
Server 1, 7 open:s@2,0 | Server 2, 3 open:ok@2,1 | Server 3, 5 open:s@2,2
New request > Load balancer
Load balancer +> Server 2, 3 open
Load balancer -- Server 1, 7 open
Load balancer -- Server 3, 5 open
::

**Good when** some requests take 10 ms and others 10 seconds. A slow server keeps its requests open longer, so it gets fewer new ones by itself.

Two traps:

- **Count requests, not connections.** With HTTP/2 one connection carries a hundred requests at once. One "open connection" may mean nothing or very much.
- **The new server.** It has 0 open, so it gets **everything** for a moment, while its cache is still empty. The cure is a slow start: its share grows over a minute.

::plot A new server joins. With a slow start its share grows gently
x: seconds since it joined
y: share of the requests, %
xt: 0, 30, 60, 90
yt: 0, 25, 50, 75, 100
line Without slow start [hot]: 0 97, 8 90, 20 70, 40 50, 65 40, 90 37
line With slow start [good]: 0 1, 20 6, 45 14, 70 20, 90 22
::

## 5. The quickest answer (least response time)
The balancer measures how long each server takes, and prefers the quick ones. One slow answer should not change much, so it keeps a **moving average**: 80% of the old value and 20% of the new one.

| Answer | Time | Average before | Average after |
| 1 | 100 ms | 100 | 100 |
| 2 | 600 ms | 100 | 0.8 × 100 + 0.2 × 600 = 200 |
| 3 | 100 ms | 200 | 0.8 × 200 + 0.2 × 100 = 180 |

> warn: The server that fails quickly|A broken server answers "500 error" in 2 ms. It looks like the quickest of all and gets even more visitors! So errors must count as bad: take it out, or add a penalty.

## 6. Two random choices
Pick **two** servers by luck, look at both, take the one with less work. That is all. It sounds like almost nothing, but the effect is large:

::bars 10,000 requests on 100 servers: how many does the busiest one get? (100 would be perfect)
One random choice | 126 | 126 | hot
Two random choices, take the better | 102 | 102 | good
::

And there is a second gift. If many load balancers all look for the **emptiest** server, they all find the same one and run it over at the same moment. With two random choices each of them looks at other servers, so this does not happen.

::cells Four balancers have a request at the same moment. Server 5 is the emptiest
row "Always the emptiest": 0, 0, 0, 0, +4:hot, 0
row "Two random ones": 0, +1:ok, +1:ok, 0, +1:ok, +1:ok
::

This is a very good answer in an interview: simple, no shared memory, and nearly as good as looking at all.

## 7. By the address (IP hash)
Calculate a [hash](consistent-hashing.html) from the visitor's address. The same visitor always lands on the same server. This is needed when a server keeps something about the visitor in its own memory.

**It fails** in two ways:

- A whole company sits behind **one** address. 5,000 people land on one server.
- One server more or less, and almost everybody moves, because "modulo 4" became "modulo 5".

## 8. By a key, but gently (consistent hashing)
The second problem above has a known cure: the [ring](consistent-hashing.html). When a server comes or goes, only a small part moves. Its sister is **rendezvous hashing**: calculate a score for every server and take the highest.

::stack Rendezvous hashing: each user has its own ranking of the servers
cols: User | Score of A | Score of B | Score of C | Goes to
{plain} anna | 31 | **87** | 54 | B
{plain} ben | **92** | 12 | 40 | A
{plain} cara | 25 | **66** | 61 | B
{good} B dies | | gone | | anna to C, cara to C, ben stays
::

Take a hash when the same key should meet the same server again and again, for example for a [cache](caching.html): the server already has the data.

## 9. The nearest first
Servers stand in several buildings (zones). Going to another building costs one or two milliseconds and often money. So stay at home, as long as home has room.

::flow Stay in zone 1. Only what does not fit goes over
Zone 1 balancer:lb@0,0.5
Server 1:s@1,0 | Server 2:s@1,1
Server 3:s@2,0 | Server 4:s@2,1
Zone 1 balancer > Server 1: 45%
Zone 1 balancer > Server 2: 45%
Zone 1 balancer ~> Server 4: 10%
zone Zone 1@1,0,1,1
zone Zone 2@2,0,2,1
::

**It fails when** the zones are uneven: two servers in zone 1, eight in zone 2, and most visitors arrive in zone 1. Then the rule needs a limit: above 80% load, send the rest over.

## 10. Let the servers speak (adaptive)
Each server reports its own state: processor 70%, memory 40%, 12 requests waiting. The balancer turns this into weights. This knows the most, and it is the hardest to get right. The reports are always a little old, so everybody runs to the server that **was** empty:

::plot Old reports make the load jump from side to side
x: seconds
y: load of the server, %
xt: 0, 10, 20, 30, 40
yt: 0, 25, 50, 75, 100
line Server 1 [hot]: 0 20, 5 90, 10 95, 15 25, 20 15, 25 85, 30 92, 35 25, 40 20
line Server 2: 0 90, 5 25, 10 15, 15 88, 20 95, 25 28, 30 18, 35 86, 40 90
::

The cure: change weights only in small steps, and smooth the numbers.

## Which one do I take?
| Situation | Good start |
| Same servers, small similar requests | Take turns |
| Servers of different size | Take turns with weights |
| Some requests much longer than others | Fewest open |
| Many load balancers, very many servers | Two random choices |
| gRPC and HTTP/2 | Fewest open **requests** (layer 7) |
| The server keeps something about the user, or a cache | Consistent hashing |
| Several buildings | Nearest first, with a limit |

> tip: Say it like this|"I start with round robin. If the requests take very different times I change to least requests, and with many balancers to two random choices." One sentence, three ideas, and each with its reason.

## The official words
| They say | It means |
| **Power of two choices (P2C)** | Pick two servers by chance and take the less busy one |
| **EWMA** | A moving average in which new measurements count more |
| **Thundering herd** | All run to the same "least busy" server, and it drowns |
| **Locality-aware routing** | First the servers in the same building, others only if needed |
| **Sticky session (session affinity)** | The same user always goes to the same server |

!! Round robin counts requests, not work. When requests differ, I take the server with the fewest open requests.
!! Two random choices give almost perfect balance without any shared memory, and avoid that everybody runs to the same server.
!! I use hashing only when the same user or key should meet the same server again, for example for a cache.
?? Round robin gives every server the same number of requests. Why can one still be overloaded?
Because the requests are not equal. One server may get all the heavy ones.
?? What is the danger of "least connections" when a new server joins?
It has zero open, so it gets all new requests at once while it is still cold. A slow start helps.
?? A server answers errors in 2 ms. What does "quickest answer" do?
It sends even more requests there. Errors must count as bad.
?? How do two random choices work?
Pick two servers by luck, compare their open requests, and take the one with fewer.
?? Why is a hash of the IP address risky?
Many people can share one address, and with simple modulo a change in the number of servers moves almost everybody.
