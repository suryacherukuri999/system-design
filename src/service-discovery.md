title: Service discovery: where do you live today?
sum: Small services start, stop and move all day, and each time they get a new address. How the others find them: a register, a sign of life, and a name.
words: service discovery registry consul etcd zookeeper eureka kubernetes dns coredns health check readiness liveness client side server side self registration heartbeat ttl stale
---
The order service wants to call the payment service. In the code stands `10.0.1.17`. At noon two more copies of Payment are started, and nobody calls them. At 2 o'clock the first one breaks and a new one starts at `10.0.4.9`. Now every order fails, although Payment is perfectly fine.

> ex: The travelling circus|The circus is in another town each week. You do not keep its street address. You call the information number and ask: "Where are you today?" And the circus itself reports there every Monday.

## Why addresses change all the time
::stack It is not only accidents
cols: What happens | Fixed addresses mean
{tcp} More copies at noon | Nobody uses the new ones
{ip} Fewer copies at night | Calls to machines that are gone
{hot} One breaks, a new one starts | Errors until somebody changes the setting
{app} A new version goes online | All addresses are new, several times a day
::

## The register
A **registry** is a list: for each service name, which addresses are alive right now?

::tables The phone book of the services
[registry] service, address, last sign of life
payment, 10.0.1.18:8080, 2 s ago !ok
payment, 10.0.4.9:8080, 1 s ago !ok
payment, 10.0.1.17:8080, 45 s ago !hot
stock, 10.0.2.5:8080, 3 s ago
op the red one is removed
::

::seq A copy comes, lives and dies
Payment copy | Registry | Orders
0>1: I am payment, at 10.0.4.9
0>1: still alive || every 10 seconds
2>1: who is payment?
1+>2: 10.0.1.18 and 10.0.4.9
0!: broken
1: no sign for 30 seconds, so remove it
2>1: who is payment?
1>2: only 10.0.1.18
::

### Who writes into the list?
- **The service itself** at the start. Simple, but every service in every language needs this code. And when it crashes, it cannot say goodbye. That is what the time limit is for.
- **Somebody else**, usually the platform (Kubernetes). It started the copy, so it knows the address. The service knows nothing of all this. This is the normal way today.

### Alive is not the same as ready
| Question | If no |
| **Liveness:** does it live at all? | Restart it |
| **Readiness:** can it take work now? | Do not send anything yet. It may still be loading |

## Three ways to ask
### 1. The caller asks and chooses
::flow The caller does the work
Orders:hl@0,0 | Registry:db@1,0
Payment 1:s@2,0 | Payment 2:s@2,1
Orders > Registry: 1. who?
Orders > Payment 2: 2. I choose this one
::

One hop less, and the caller can choose cleverly (the nearest, the least busy). But the code for it must be in each service.

### 2. Something in the middle does it
::flow The caller knows only one address
Orders:s@0,0 | Load balancer:hl@1,0
Payment 1:s@2,0 | Payment 2:s@2,1 | Registry:db@1,1
Orders > Load balancer: "payment"
Load balancer > Payment 1
Load balancer > Payment 2
Load balancer ~> Registry: who is alive?
::

Orders stays simple. The price: one more hop, and this middle must never fail.

### 3. Just a name (DNS)
Orders calls `http://payment`, and the [name system](dns.html) gives an address. Every language can do that. But careful: answers are **remembered** for some time. If a copy dies, some callers still go to the old address for 30 seconds.

::stack The three side by side
cols: | Caller chooses | Middle chooses | DNS name
{plain} Who picks the copy? | The caller | The load balancer | Chance
{plain} Code in the caller | Much | None | None
{plain} One more hop | No | Yes | No
{plain} Notices a dead copy | Quickly | Quickly | After the memory time
::

## How Kubernetes does it
You never see any of it. You write `http://payment`, and this happens:

::flow A name, a fixed address, and living copies
Orders:s@0,0 | DNS:s@1,0
payment^fixed address 10.96.0.8:lb@0,1 | Copy 1:ok@1,1 | Copy 2:ok@2,1 | Copy 3, not ready:x@2,0
Orders > DNS: payment?
Orders > payment^fixed address 10.96.0.8
payment^fixed address 10.96.0.8 > Copy 1
payment^fixed address 10.96.0.8 > Copy 2
::

The name leads to an address that **never changes**. Behind it the platform keeps the list of the copies that are ready. So the memory of DNS does no harm.

## If the register itself fails
Then nobody finds anybody. So it always runs on 3 or 5 machines. And there are two kinds of thinking (see [CAP](cap.html)):
- **Rather no answer than a wrong one** (etcd, ZooKeeper, Consul): a majority must agree.
- **Rather an old answer than none** (Eureka): perhaps one address is dead, but you can work.

For finding services the second is often fine, because the caller must cope with dead addresses **anyway**.

## The list is always a bit old
Between "it dies" and "it is off the list" some seconds pass. So every caller still needs a timeout, a second try with **another** copy, and keeps the last known list in case the register does not answer. More: [retries and breakers](retries-breakers.html).

## Do I need this?
| Your system | Answer |
| Kubernetes or a cloud platform | You already have it. Use the names |
| Many services on normal machines | Yes: Consul or something similar |
| Three services that never move | No. A load balancer or a line in the settings is enough |

## The official words
| They say | It means |
| **Service registry** | The list of who is alive and where |
| **Client side, server side discovery** | The caller looks itself, or something in the middle does |
| **Self registration** | A service writes itself into the list |
| **Health check** | The question "are you well?" every few seconds |
| **Heartbeat, TTL** | "I am here" again and again. No sign for a while, and the line goes |
| **Stale entry** | A line for a machine that is gone |
| **CoreDNS, Consul, Eureka** | Three that are often named |

!! Copies come and go, so I call services by name. A registry knows which addresses are alive.
!! Each copy shows signs of life. If they stop, it is taken off the list after some seconds.
!! In Kubernetes the name leads to a fixed address, and the platform keeps the list of ready copies behind it.
?? Why not write the addresses into the settings?
They change with every new copy, crash and release, several times a day.
?? What is the difference between alive and ready?
Alive: it runs, otherwise restart it. Ready: it can take work now, otherwise send nothing yet.
?? Who chooses the copy in client-side discovery?
The caller itself. It asks the register and picks one.
?? What is the trouble with plain DNS?
The answer is remembered for a while, so some callers still use a dead address.
?? The register is a few seconds behind. How do callers live with that?
With timeouts and a second try at another copy.
