title: Staying up: nines, copies and safe changes
sum: What 99.9% really means, why chains are weak and doubles are strong, and how to change a running system without a break.
words: availability uptime downtime nines sla slo sli error budget redundancy single point of failure spof active active passive failover health check zone region bulkhead graceful degradation rolling deployment blue green canary chaos disaster recovery
---
Every part breaks some day: disks, cables, whole buildings, and most of all, new program versions. A good system does not hope that nothing breaks. It is built so that a broken part does not matter.

## Counting in nines
**Availability** is the share of time in which the system works.

::bars How long may it be down per year?
scale: log
99% (two nines) | 3.65 days | 5256 | hot
99.9% (three nines) | 8.8 hours | 526
99.99% (four nines) | 53 minutes | 52.6 | good
99.999% (five nines) | 5 minutes | 5.26 | good
::

Each nine costs much more than the one before. Five nines mean: no human can react in time, everything must heal by itself. Not every system needs that.

## A chain is weaker than its parts
If a request needs three parts **one after another**, all three must work. So the numbers are multiplied.

::flow In a row: 0.999 × 0.999 × 0.999 = 99.7%, about 26 hours down per year
Load balancer 99.9%:lb@0,0 | Server 99.9%:s@1,0 | Database 99.9%:db@2,0
Load balancer 99.9% > Server 99.9%
Server 99.9% > Database 99.9%
::

If there are two of the same **side by side**, both must fail at the same moment. Two weak ones together are strong:

::flow Side by side: 1 - (0.01 × 0.01) = 99.99%
Load balancer:lb@0,0 | Server 1, 99%:s@1,0
Server 2, 99%:s@1,1
Load balancer > Server 1, 99%
Load balancer > Server 2, 99%
::

> warn: Only if they fail for different reasons|Two servers on the same power cable, or with the same bug, die together. Then doubling helps nothing.

## Find the single points
A **single point of failure** is a part that exists only once and stops everything when it dies. Walk along your drawing with a finger and ask at each box: "and if this one dies?"

::flow Three single points
Users:c@0,1 | Load balancer:bad@1,1
Server 1:s@2,0
Server 2:s@2,2
Database:bad@3,1 | One building:bad@3,2
Users > Load balancer
Load balancer > Server 1
Load balancer > Server 2
Server 1 > Database
Server 2 > Database
::

::flow After the repair: everything twice, in two buildings
Users:c@0,1
Load balancer 1:lb@1,0 | Servers:s@2,0 | Database leader:hl@3,0
Load balancer 2:lb@1,2 | Servers#2:s@2,2 | Database copy:db@3,2
Users > Load balancer 1
Users > Load balancer 2
Load balancer 1 > Servers
Load balancer 2 > Servers#2
Servers > Database leader
Servers#2 > Database leader
Database leader > Database copy
zone Building A@1,0,3,0
zone Building B@1,2,3,2
::

## Two ways to double
::stack Both work, or one waits?
cols: | Active-passive | Active-active
{plain} How | One works, the second one waits | Both work all the time
{plain} When one dies | A short break, then the second takes over | Hardly noticed
{plain} Price | One machine stands around | Changes in two places can collide
{good} Typical for | Databases, load balancers | Web servers, regions for reading
::

### How do you notice that one is dead?
::seq Health check every 5 seconds, three misses in a row
Load balancer | Server 1 | Server 2
0>1: are you well?
1+>0: 200 OK
0x>1: are you well?
0x>1: are you well?
0x>1: are you well?
0: 3 misses: server 1 is out
0+>2: all requests go here
::

So it takes about 15 seconds. Quicker checks notice sooner, but also throw out servers that were only slow for a moment.

## Zones and regions
::stack How far apart?
cols: | Distance | Protects against
{tcp} **Zone** (building) | A few kilometres, 1 ms | Fire, power cut, cooling
{good} **Region** (part of the world) | Hundreds to thousands of kilometres, 20 to 200 ms | Earthquake, a mistake that hits a whole region
::

Two or three **zones** are normal and cheap: 1 ms is short enough to copy synchronously. A second **region** is a big step: the copies are always a little behind ([replication](replication.html)).

## Let small things fail, not everything
**Bulkhead.** A ship has walls inside, so that one hole does not fill the whole ship. Give each part its own pool of threads and connections.

::cells One pool: the slow recommendations eat everything
row 8 workers: reco:hot, reco:hot, reco:hot, reco:hot, reco:hot, reco:hot, reco:hot, reco:hot
brace 0-7: nobody is left for payments
::

::cells Separate pools: payments still work
row 8 workers: reco:hot, reco:hot, reco:hot, pay:ok, pay:ok, search:cool, search:cool, search:cool
brace 0-2: full
brace 3-4: free
brace 5-7: free
::

**Graceful degradation.** Show less instead of nothing:

| Broken | Bad answer | Good answer |
| Recommendations | Error page | Show the bestsellers |
| Search | Error page | Show the categories |
| Likes counter | Error page | Show the last known number |
| Payment company | Error page | "We take your order and charge the card a little later" |

## Most breaks come from changes
A new version is more dangerous than an old disk. So bring it out in a way that you can stop.

::cells Rolling: one server after another
row Start: v1:dim, v1:dim, v1:dim, v1:dim
row Step 1: v2:ok, v1:dim, v1:dim, v1:dim
row Step 2: v2:ok, v2:ok, v1:dim, v1:dim
row End: v2:ok, v2:ok, v2:ok, v2:ok
::

::flow Blue and green: two complete systems, one switch
Users:c@0,0 | Load balancer:lb@1,0 | Blue, version 1:x@2,0
Green, version 2:ok@2,1
Users > Load balancer
Load balancer ~> Blue, version 1: ready to go back
Load balancer +> Green, version 2: everybody
::

::flow Canary: first only 1% of the users, and you watch the errors
Users:c@0,0 | Load balancer:lb@1,0 | Version 1:s@2,0
Version 2:hl@2,1
Users > Load balancer
Load balancer > Version 1: 99%
Load balancer => Version 2: 1%
::

The name comes from the canary birds that miners took with them: if the air was bad, the bird noticed it first.

::stack Which one?
cols: Way | Good | Careful
{tcp} **Rolling** | No extra machines | Old and new run side by side for a while
{good} **Blue and green** | Back within seconds | Needs twice the machines
{eth} **Canary** | Only a few users see a mistake | Needs good [monitoring](monitoring.html)
::

## SLA, SLO, SLI
| Word | Means | Example |
| **SLI** (indicator) | What you measure | Share of requests that are good and under 300 ms |
| **SLO** (objective) | Your own goal | 99.9% in 30 days |
| **SLA** (agreement) | The promise to the customer, with money behind it | Below 99.5% you get 10% back |

**Error budget:** 99.9% also means that 0.1% **may** go wrong. With 10 million requests a month, 10,000 may fail. Is there budget left? Then bring out new things. Is it used up? Then first make it stable.

## The official words
| They say | It means |
| **Redundancy** | More than one of every important part, so that one may break |
| **Failover** | The spare part takes over, without a person |
| **Uptime, downtime** | The time it works, and the time it does not |
| **SPOF** | Short for single point of failure: the part that takes everything down with it |
| **In series, in parallel** | One after the other, so every part must work. Or side by side, so one is enough |
| **Chaos engineering** | Breaking parts on purpose, to see if the rest holds |
| **Disaster recovery** | The plan for the day when a whole region is gone |

!! I look for every part that exists only once and double it, in different buildings.
!! Parts in a row multiply their failures, parts side by side protect each other.
!! New versions go out step by step (canary), so that a mistake hits few users and can be taken back.

?? 99.9% per month: how many minutes may it be down?
About 43 minutes.
?? Two services in a row, each 99%. What is the total?
0.99 × 0.99 = 98%.
?? What is a single point of failure?
A part that exists only once and stops the whole system when it breaks.
?? The recommendation service is down. What should the shop do?
Go on without it, for example show bestsellers. A side feature must never stop the sale.
?? What is an error budget?
The failures that your goal allows. As long as some of it is left, you may take risks with new versions.
