title: One program or many small ones
sum: The monolith, the microservices, and the honest price of each. How to cut, how services find and talk to each other, and how to move from one to the other.
words: monolith microservices modular monolith service discovery api gateway bff service mesh sidecar database per service bounded context event driven cqrs strangler fig kubernetes container orchestration distributed monolith conway
---
::flow A monolith: one program with everything inside
Users:c@0,1 | Web pages:s@1,1 | Orders:s@2,0 | One database:db@3,1
Payments:s@2,1
Stock:s@2,2
Users > Web pages
Web pages > Orders
Web pages > Payments
Web pages > Stock
Orders > One database
Payments > One database
Stock > One database
zone One program@1,0,2,2
::

::flow Microservices: several small programs, each with its own data
Users:c@0,1 | API gateway:lb@1,1
Orders:s@2,0 | Orders data:db@3,0
Payments:s@2,1 | Payments data:db@3,1
Stock:s@2,2 | Stock data:db@3,2
Users > API gateway
API gateway > Orders
API gateway > Payments
API gateway > Stock
Orders > Orders data
Payments > Payments data
Stock > Stock data
::

> ex: One restaurant or a food court|In one restaurant everybody works together in one kitchen: quick to talk, one bill. In a food court each stall has its own cook, its own fridge and its own opening hours. One stall can close without closing the others. But if you want one meal from three stalls, somebody has to walk.

## What you gain and what you pay
::stack The honest comparison (green: the monolith is better, blue: the small services are better)
cols: | Monolith | Microservices
{good} Beginning | Quick and simple | Much to set up first
{good} One function calls another | In a billionth of a second, never lost | Over the network: 1 ms, can fail
{good} A transaction over orders and payments | One COMMIT | Hard, see [distributed transactions](distributed-transactions.html)
{good} Finding a mistake | One log | Follow the trace through ten services
{tcp} 200 developers | In each other's way | Each team works alone
{tcp} Bringing out a change | Everything together | Only this one service
{tcp} Growing | Everything grows together | Only the busy part grows
{tcp} One part crashes | May pull everything down | The others go on
::

> tip: The usual good advice|Begin with **one** program that is cleanly divided inside (a *modular monolith*). Cut a part out when there is a real reason: it must grow differently, it needs another language, or teams are blocking each other. Many small services for a team of five people are a burden.

### Three troubles that make people cut
::lanes Friday in a large monolith: one part holds up all the others
x: 9 am, 11 am, 1 pm, 3 pm, 5 pm
lane Search team :: 0-1 ready:ok; 1-4 waits for the others:warm
lane Orders team :: 0-1.8 tests:cool; 1.8-3 a mistake!:hot; 3-4 repair:warm
lane Payment team :: 0-0.8 ready:ok; 0.8-4 waits for the others:warm
::

1. **Bringing out is blocked.** Search is ready, but everything goes out together, and Orders has found a mistake.
2. **Going back is shared.** If the new Orders part is bad, the good new Search goes back with it.
3. **Growing is wasteful.** Only the pictures need 20 machines at Christmas, but you must start 20 copies of everything.

### Three forms, not two
::stack The middle one is often the best
cols: | Monolith | Modular monolith | Microservices
{plain} Programs to bring out | One | One | Many
{plain} Borders inside | Often blurred | **Clear, checked by tools** | Clear, the network is the wall
{plain} Data | One database, all tables | One database, each part only its own tables | Each its own database
{plain} Calls between parts | Function | Function | Network
{good} Good for | The first months | Most companies | Many teams
::

## Where to cut?
Along the **business**, not along the technology. "Orders", "payments", "delivery" are good services. "Database service" or "validation service" are not, because then every small change touches all of them.

Three signs of a good cut:
1. One team can own it.
2. Most changes stay inside one service.
3. It can do its main job even if the neighbours are down for a moment.

## Each service has its own data
::flow Wrong: two services reach into the same tables
Orders:s@0,0 | Shared database:bad@1,0 | Delivery:s@2,0
Orders => Shared database
Delivery => Shared database
::

If orders renames a column, delivery breaks. They only look separate. So: nobody touches the data of another service. If you need something, you **ask**, or you are **told**.

::flow Right: ask through the API, or listen to events
Delivery:s@0,0 | Orders:hl@1,0 | Orders data:db@2,0
Delivery, own copy:db@0,1 | Events:q@1,1
Delivery > Orders: ask: GET /orders/7
Orders > Orders data
Orders > Events: "order 7 was paid"
Events > Delivery, own copy: keep what I need
::

## Asking or telling?
::stack Two ways to talk
cols: | Ask (HTTP, gRPC) | Tell (events, queue)
{plain} Feels like | A phone call | A letter
{plain} The other side is down | You are stuck too | The letter waits
{plain} Answer | At once | Later or never
{plain} Following what happens | Easy | Harder
{good} Good for | "What does it cost?" | "This has happened"
::

Remember that chains are weak: if a request needs five services one after another and each works 99.9% of the time, the whole thing works only 99.5%. Events break up such chains.

## How does one service find the other?
Containers start and die all the time, and each one gets a new address. So there is a list of who is where: **service discovery**.

::seq The address book
Payments, new | Address book | Orders
0>1: I am payments, at 10.0.3.7
0~>1: still alive (every 10 s)
2>1: where is payments?
1>2: 10.0.3.7 and 10.0.4.2
2+>0: charge 30 dollars
::

In Kubernetes this is built in: you simply call `http://payments`, and the system finds a living copy. All about it: [service discovery](service-discovery.html).

## The same helpers in every service?
Timeouts, retries, encryption, measuring: every service needs them. Instead of building them ten times, put a small helper program next to each service, the **sidecar**. All sidecars together are called a **service mesh**.

::flow Each service only talks to its own sidecar
Orders:s@0,0 | Sidecar#1:hl@1,0 | Sidecar#2:hl@2,0 | Payments:s@3,0
Orders <> Sidecar#1
Sidecar#1 <> Sidecar#2: encrypted, retried, measured
Sidecar#2 <> Payments
::

It is comfortable, but one more thing that can break. Worth it for dozens of services, not for three. More: [sidecar](sidecar.html) and [service mesh](service-mesh.html).

## A page that needs data from five services
"My order" shows the order, the payment, the delivery and the product photo. Two ways:

The helper of the first way is a [backend for frontend](backend-for-frontend.html) or a part of the [API gateway](api-gateway.html).

::flow First way: one helper asks all and puts it together
Phone:c@0,1 | Page helper:hl@1,1
Orders:s@2,0
Payments:s@2,1
Delivery:s@2,2
Phone > Page helper: one question
Page helper > Orders
Page helper > Payments
Page helper > Delivery
::

::flow Second way: a ready-made table, filled by events
Orders:s@0,0 | Events:q@1,1 | Table "my orders":db@2,1 | Phone:c@3,1
Payments:s@0,1
Delivery:s@0,2
Orders > Events
Payments > Events
Delivery > Events
Events > Table "my orders"
Phone > Table "my orders": one read
::

The second one is very quick to read, but a moment behind. Separating the tables for writing from the tables for reading is called **CQRS**.

## When one of them fails
Inside one program a call never gets lost. Over the network it does, every day. So each call needs a time limit, a careful second try, a [circuit breaker](retries-breakers.html) and a [limit on how many may wait](bulkhead.html). And work that crosses several services ("take the money, lower the stock, book the parcel") needs a [saga](saga.html), because there is no common COMMIT.

::flow Good services go on when a neighbour is ill
Product page:hl@0,1
Price:ok@2,0 | Stock:ok@2,1 | Reviews:x@2,2
Product page +> Price: 30 euros
Product page +> Stock: 5 left
Product page => Reviews: no answer, leave it out
::

## The work that comes every day
| One program | Forty services |
| 1 thing to bring out | 40 [pipelines](ci-cd.html) |
| 1 log file | [Logs from everywhere](log-aggregation.html), and [tracing](tracing.html) to follow one click |
| 1 password for the database | Many [secrets](secrets.html), each must be changed from time to time |
| Change a function and all its callers at once | Old and new form of the API must work [side by side](rest.html) |
| 1 thing to watch at night | Who gets up for which service? |

Many companies need a whole team only for this. That is a price you pay every month.

## Moving from one to many: the strangler
Never rewrite everything at once. Put a gateway in front and move one part after another. (The name comes from a [fig tree](strangler-fig.html) that slowly grows around an old tree.)

::cells Month by month the old program gets smaller
row Start: old:dim, old:dim, old:dim, old:dim, old:dim
row Month 3: photos:ok, old:dim, old:dim, old:dim, old:dim
row Month 6: photos:ok, search:ok, old:dim, old:dim, old:dim
row Month 12: photos:ok, search:ok, payments:ok, old:dim, old:dim
::

::steps One part at a time
Gateway in front | All requests still go to the old program
Build the new service | With its own data, filled from the old one
Send 1% there | Compare the answers
Send everything there | The old code stays for some weeks, just in case
Delete the old code | Do not forget this step
::

## The worst of both worlds
A **distributed monolith** has all the costs and none of the gains. The signs:

::stack Do you see one of these?
cols: Sign | What it means
{hot} Five services must be changed for one small wish | The cuts are in the wrong places
{hot} "Please bring yours out first, then I bring out mine" | They cannot live alone
{hot} Two services read the same tables | They are one service with two names
{hot} One is down and everything is down | Long chains of calls without a plan B
::

Then it is better to put them back together.

## So, when?
| Rather yes | Rather no |
| Many teams that block each other | One team of five |
| Parts that grow very differently | Everything is equally busy |
| You know the business and its borders well | A young product that changes every week |
| Somebody can take care of the platform | Nobody has time for that |

## The official words
| They say | It means |
| **Bounded context** | One area in which each word has one meaning. One service for it |
| **Database per service** | Nobody else may touch its tables |
| **Conway's law** | A system ends up looking like the teams that build it |
| **Event driven communication** | Telling the others what happened, without waiting for them |
| **Orchestration (Kubernetes)** | Starting, placing and restarting the many small programs |

!! I start with a cleanly divided monolith and cut out a service only for a clear reason: different growth, a separate team, or separate failure.
!! Each service owns its data. Others ask through its API or listen to its events.
!! I prefer events between services, because long chains of calls fail together.

?? Why should two services not share a database?
A change of a table in one breaks the other, and nobody can work alone any more.
?? What is service discovery?
A list of which copies of a service are alive and at which address, kept up to date automatically.
?? When are microservices a bad idea?
For a small team or a young product. The network, the many parts and the missing transactions cost more than they bring.
?? What is a sidecar?
A small helper program next to each service that takes care of encryption, retries and measuring.
?? How do you replace an old monolith?
Step by step: a gateway in front, then one part after another moves out, and the old code is deleted.
