title: Load balancers: sharing the visitors
sum: One address outside, many servers inside. How it chooses a server, how it notices a dead one, and what if it dies itself.
words: load balancer layer 4 layer 7 round robin least connections health check sticky session active passive failover draining autoscaling
---
One server can take, say, 1,000 requests a second. You have 5,000. So you need several servers, and somebody who sends each visitor to one of them. That is the **load balancer**.

> ex: At the airport|One line of people, ten counters, and one person who says "counter 4, please". That person sees which counters are open, which are full, and closes one when it breaks.

::flow Many visitors, one address, many servers
Visitors:c@0,1 | Load balancer:hl@1,1
Server 1:s@2,0 | Server 2:s@2,1 | Server 3 (broken):bad@2,2
Visitors > Load balancer: shop.com
Load balancer +> Server 1
Load balancer +> Server 2
Load balancer -- Server 3 (broken): no visitors
::

It gives you three things: **more power** (add servers), **no single server that can kill you**, and **updates without a break** (take one out, update it, put it back).

## How does it choose?
::stack The usual ways of choosing
cols: Way | How | Good when
{tcp} **Round robin** | 1, 2, 3, 1, 2, 3 ... | All servers and requests are alike
{tcp} **Weighted** | The big server gets 3 of 4 | Servers differ in size
{ip} **Least connections** | The one with the fewest open | Some requests take long
{ip} **Fastest answer** | The one that answers quickest now | Mixed or shared machines
{app} **Hash of the address or user** | The same visitor always lands on the same server | A server keeps something about the visitor
{eth} **Two random choices** | Look at two random ones, take the emptier | Very many servers, several load balancers
::

Round robin can go wrong when some requests are heavy:

::cells Six requests, round robin: server 1 always gets the heavy ones
row Server 1: heavy:hot, heavy:hot, heavy:hot
row Server 2: light:ok, light:ok, light:ok
note: Least connections would have sent the next ones to server 2.
::

## Layer 4 or layer 7?
The number says how far it looks into the parcel (see [the layers](network-layers.html)).

::stack Two kinds of load balancer
cols: | Layer 4 | Layer 7
{plain} Sees | Addresses and ports | The whole HTTP request
{plain} Can choose by | Connection | Path, host, header, cookie
{plain} TLS | Passes it through | Opens it
{plain} Speed | Extremely fast, millions per second | Fast, a bit more work
{plain} Good for | Databases, games, any TCP or UDP | Websites and APIs
{plain} On AWS | NLB | ALB
::

::flow Layer 7 can send different paths to different groups
Visitor:c@0,1 | Layer 7 load balancer:hl@1,1
Web servers:s@2,0 | API servers:s@2,1 | New version, 5%:w@2,2
Visitor > Layer 7 load balancer
Layer 7 load balancer > Web servers: /
Layer 7 load balancer > API servers: /api
Layer 7 load balancer ~> New version, 5%: a few, to test
::

A layer 4 balancer has a trap: it only chooses once per **connection**. HTTP/2 and gRPC keep one connection open for hours, so all requests of a client stick to one server. For those use layer 7.

## How does it notice a dead server?
It asks each server every few seconds: "are you well?" This is a **health check**.

::seq Three failed checks, then no more visitors
Load balancer | Server 2
0>1: GET /health
1+>0: 200 OK
0x>1: GET /health || no answer
0x>1: GET /health || no answer
0x>1: GET /health || no answer
0!: three times nothing: take it out
wait 0: keep asking every 5 seconds
0>1: GET /health
1+>0: 200 OK
0>1: GET /health || five seconds later
1+>0: 200 OK
0+: two good answers: put it back
::

What should `/health` check?

| Kind | Checks | Danger |
| Shallow ("I am running") | The program answers | It says OK although it cannot do its work |
| Deep ("my database works too") | Everything behind it | If the database has a hiccup, **all** servers look dead at once and the whole site is gone |

> tip: A good middle way|Let the health check test only what belongs to this one server. Show database problems in an alarm, not by taking out every server.

## Taking a server out gently
Before an update you do not want to cut anybody off. The balancer sends **no new** requests but lets the running ones finish. This is called **draining**.

::lanes Updating server 1 without anybody noticing
x: 0, 30 s, 60 s, 90 s, 120 s, 150 s
lane Server 1 :: 0-1 normal:ok; 1-2 drain:warm; 2-3.4 update:hot; 3.4-5 normal:ok
lane Server 2 :: 0-1 normal:ok; 1-3.4 takes more:cool; 3.4-5 normal:ok
::

## Sticky sessions: the same server every time
Say server 1 keeps your shopping cart in its own memory. Your next click goes to server 2, and the cart is empty.

::flow The servers keep nothing, the cart lives in a shared store
Visitor:c@0,0 | Load balancer:lb@1,0
Server 1:s@2,0 | Server 2:s@2,1
Shared store (Redis):cache@3,0
Visitor > Load balancer
Load balancer > Server 1: any server
Load balancer > Server 2: will do
Server 1 > Shared store (Redis): cart
Server 2 > Shared store (Redis): cart
::

1. **Sticky session:** the balancer gives you a cookie and always sends you to the same server. Easy, but the load gets uneven, and when that server dies your cart is gone.
2. **Shared store** (better, as in the picture): servers keep nothing themselves. They are **stateless**, and any of them can serve you.

## And if the load balancer itself dies?
Then everything is down, so there are always at least two.

::flow A pair: one works, one watches
Visitors:c@0,0 | Shared address 203.0.113.7:t@1,0
Load balancer A (active):hl@1,1 | Load balancer B (waiting):lb@2,1
Servers:s@1,2
Visitors > Shared address 203.0.113.7
Shared address 203.0.113.7 > Load balancer A (active): belongs to A
Load balancer A (active) <> Load balancer B (waiting): alive? every second
Load balancer A (active) > Servers
Load balancer B (waiting) ~> Servers: ready to
::

If B hears nothing from A for a few seconds, B takes over the shared address. The visitors do not have to change anything. This is **active and passive**. With **active and active** both work, and DNS gives out both addresses.

In the cloud you do not build this yourself. The provider runs the balancer on several machines in several zones.

## Between regions
Inside one region the load balancer decides. Between regions it is done one step earlier, by **DNS** or by **anycast** (one address in many places).

::flow First the region, then the server
User in France:c@0,0 | User in India:c@2,0
DNS or anycast:hl@1,0
Load balancer Paris:lb@0,1 | Load balancer Mumbai:lb@2,1
Servers Paris:s@0,2 | Servers Mumbai:s@2,2
User in France > DNS or anycast
User in India > DNS or anycast
DNS or anycast > Load balancer Paris: nearest
DNS or anycast > Load balancer Mumbai: nearest
Load balancer Paris > Servers Paris
Load balancer Mumbai > Servers Mumbai
::

## Adding servers by itself
A load balancer goes well with **autoscaling**: when the servers are more than 60% busy for some minutes, start two more. When they are bored, stop some. New servers need a minute or two, so start early, and always keep a little spare.

## The official words
| They say | It means |
| **Backend pool** | The group of servers behind the balancer |
| **TLS termination** | The balancer opens the lock, so the servers need not |
| **Failover** | The second balancer takes over by itself |
| **High availability (HA)** | It goes on although one machine is gone |
| **Connection draining** | A leaving server finishes its work but gets nothing new |
| **Virtual IP** | The one address that everybody uses. It can move to another machine |

!! I use a layer 7 load balancer for HTTP, with health checks, and keep the servers stateless so any of them can take any request.
!! Least connections is safer than round robin when some requests take much longer than others.
!! The balancer must not be a single point of failure, so it runs as a pair or as a managed service over several zones.

?? Round robin or least connections for a service where some requests take 10 seconds?
Least connections, because round robin may pile several long ones on the same server.
?? Why can a deep health check be dangerous?
If a shared part such as the database has a short problem, all servers fail the check together and the whole site goes down.
?? Why do gRPC calls often land on just one server behind a layer 4 balancer?
It chooses once per connection, and gRPC keeps one connection open. Use layer 7 or balance in the client.
?? What does draining mean?
A server gets no new requests but may finish the ones it has, before it is taken out.
