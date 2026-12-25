title: Single point of failure: the one part that stops everything
sum: How to find the parts you cannot live without, how to double them, and why two of something is sometimes still one.
words: spof single point of failure redundancy failover standby n+1 n+2 spare capacity availability zone shared fate facebook outage 2021 bgp dns chaos monkey graceful degradation gradual rollout
---
> ex: One key for the shop|The shop has three sellers, but only one of them has the key. If that person is ill, the shop stays closed, although two sellers stand in front of the door. The key is a **single point of failure** (SPOF): one part, and without it nothing works.

## What does it look like?
Here somebody already doubled the servers, and still two parts can stop the whole shop:

::flow Three app servers, and two red points
Users:c@0,1 | Load balancer:bad@1,1
App 1:ok@2,0 | App 2:ok@2,1 | App 3:ok@2,2
Database:bad@3,1
Users > Load balancer
Load balancer > App 1
Load balancer > App 2
Load balancer > App 3
App 1 > Database
App 2 > Database
App 3 > Database
::

One app server dies: nobody notices. The load balancer or the database dies: everything stops.

## How to find them: walk the path
Take the thing that matters most, for example "a customer pays". Walk with the request from the phone to the database and back. At every station ask one question: **what happens if this one is gone?**

| Station | If it is gone | Single point? |
| The company that answers for our name (DNS) | Nobody finds us | Often yes |
| The certificate for HTTPS | It runs out on a Sunday, and every browser says no | Yes, and often forgotten |
| Load balancer | No request gets in | Yes, if there is one |
| App server | The others take over | No, if there are several |
| Database | Nothing can be saved | Yes, if there is one |
| Payment partner | Nobody can pay | Yes, unless there is a second one |
| The one person who knows how to restart it | Everybody waits for that person | Yes! |

> tip: People and papers count too|A password that only one person knows, a program that only one person can repair: these are single points of failure as well. The cure is a second person and a short written guide.

## Two boxes, one plug
Some single points hide **under** the picture. Two database servers look safe, until you see where they stand:

::flow They look like two, but they fail like one
Database 1:db@0,0 | Database 2:db@0,1
Same rack:bad@1,0.5
Same power line:bad@2,0.5
Database 1 > Same rack
Database 2 > Same rack
Same rack > Same power line
::

This is called **shared fate**. Typical shared things: the same room, the same power, the same network cable, the same settings service, the same login service, the same software version.

## A true story: Facebook, 4 October 2021
Facebook, Instagram and WhatsApp were gone for about six hours. No attacker, no broken disk. Many servers, many buildings, and still one shared thing.

::steps How one command took everything away
A routine command during maintenance | It cut the private network between all data centres by mistake
The name servers noticed "I cannot reach any data centre" | They were built to step back in this case
They told the internet: do not send people to us | So facebook.com had no address any more
Every app and website of the company was unreachable | The name servers themselves were running fine
The engineers' own tools needed the same network | So the repair had to be done on site, and took hours
::

What to learn: the name servers were doubled many times, but all of them depended on **one network**. And the tools for repair must not depend on the thing that is broken.

## The cure: a second one, somewhere else
::flow After the repair
Users:c@0,1 | Balancer A:ok@1,0 | Balancer B:ok@1,2
App 1:s@2,0 | App 2:s@2,2
Main database:db@3,0 | Standby:db@3,2
Users > Balancer A
Users ~> Balancer B
Balancer A > App 1
Balancer A > App 2
App 1 > Main database
App 2 > Main database
Main database ~> Standby: every change
zone Building 1@1,0,3,0
zone Building 2@1,2,3,2
::

- **App servers:** keep nothing in their own memory that would be missed ([stateless](scaling.html)). Then any of them can do any work.
- **Load balancer:** a pair. The second one watches the first and takes over its address.
- **Database:** a standby copy that receives every change and becomes the main one when needed ([replication](replication.html)).
- **Different buildings:** the providers call them availability zones.

## Leave enough room
A second server only helps if it can carry the work of the first one.

::cells Two servers at 70%: one dies, the other gets 140% and dies too
row Before: 70%:warm, 70%:warm
row One is gone: dead:hot, 140%:hot
::

::cells Three servers at 47%: one dies, the others carry 70%
row Before: 47%:ok, 47%:ok, 47%:ok
row One is gone: dead:hot, 70%:warm, 70%:warm
::

- **N + 1:** you need N machines, and you run one more. One may break.
- **N + 2:** one is being repaired or updated, and another one may still break. Used for important things.

## When all copies fall together
Copies protect you from a broken machine. They do not protect you from a mistake that you send to **all** of them at the same time: a new version with a bug, a wrong setting.

::cells Bring changes out in small steps, and look at the errors in between
row 10 am: new:hot, old:ok, old:ok, old:ok, old:ok, old:ok, old:ok, old:ok
row 10.30 am: new:hot, new:hot, old:ok, old:ok, old:ok, old:ok, old:ok, old:ok
row 11.30 am: new:ok, new:ok, new:ok, new:ok, old:ok, old:ok, old:ok, old:ok
row 1 pm: new:ok, new:ok, new:ok, new:ok, new:ok, new:ok, new:ok, new:ok
note: Errors go up at ten past ten? Stop, and go back. Only one of eight was hit.
::

More in [bringing changes out](deployment-strategies.html).

## Not everything needs a twin
Doubling costs money and work. So ask: how bad is it when this part is gone?

::stack Must have, or nice to have?
cols: Part | When it is gone | What you do
{hot} Paying | We lose money every minute | Double it, test it
{hot} Login | Nobody gets in | Double it, test it
{plain} "You may also like" | The page has an empty corner | Show the best sellers instead
{plain} Counting visitors | A gap in a chart | Live with it
::

Going on without a part, with a simpler page, is called **graceful degradation**. It turns a part you cannot live without into one you can.

## Try the switch before you need it
A standby that nobody has ever used may be days behind, or have an old password. So switch over on purpose, twice a year, in daylight. Netflix built a program, Chaos Monkey, that turns off random servers during working hours. Everybody who builds something there knows: it must survive that.

## The official words
| They say | It means |
| **Redundancy** | More than one of every important part |
| **Failover** | The spare one takes over by itself |
| **N+1, N+2** | One or two machines more than the rush hour needs |
| **Gradual rollout** | A new version goes to a few servers first, then to all |
| **Shared dependency** | Something that all copies need, for example the same power line or the same settings |

!! I walk along the most important request and ask at each station: what happens if this one is gone?
!! Two of something only count if they do not share the same rack, power, network or software release.
!! A twin needs spare room. Two servers at 70% each are not safe, because one cannot carry 140%.
?? What is a single point of failure?
One part whose loss stops the whole system or its most important function.
?? Two database servers stand in the same rack. Are you safe?
From a broken disk, yes. From a power cut or a network cut in that rack, no. They share their fate.
?? What do N + 1 and N + 2 mean?
You run one or two machines more than you need, so one or two may be missing at the same time.
?? Why did Facebook's many name servers not help in October 2021?
All of them depended on the same private network. When it was cut, all of them stepped back together.
?? Which failure do copies not protect you from?
A bug or wrong setting that is brought to all copies at once. Small steps and a quick way back help there.
