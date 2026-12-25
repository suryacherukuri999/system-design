title: Anycast: one address in a hundred cities
sum: Many places share the same IP address, and the network itself brings each person to a near one. How that works, and where it is used.
words: anycast unicast multicast broadcast bgp autonomous system as path routing cdn dns root servers 1.1.1.1 8.8.8.8 ddos ecmp failover withdraw route blackhole maglev
---
> ex: The emergency number|In the whole country you dial the same emergency number. Nobody asks you which station is near. The phone network connects you to one close by. If that station burns down, the same number leads to the next one. **One number, many places.** Anycast is this idea for IP addresses.

## Four ways to send a packet
Normally an [IP address](ip-addresses.html) belongs to exactly one machine. But there are other ways:

::stack Who gets the packet?
cols: Name | It goes to | Used for
{tcp} **Unicast** | Exactly this one machine | Nearly everything you do
{ip} **Broadcast** | Everybody in the same local network | "Which address may I have?" in your home Wi-Fi
{app} **Multicast** | Everybody who joined a group | TV inside a provider's network
{eth} **Anycast** | **One** of many, the nearest | DNS, CDNs, protection against attacks
::

## How can one address be in many places?
The internet is made of about 80,000 separate networks. Each has a number and is called an **autonomous system** (AS): your provider is one, Google is one, a university is one. They tell their neighbours: "you can reach these addresses through me." This telling is a protocol with the name **BGP** (see [routing](routing.html)).

With anycast, a company says the same sentence in many cities at once: "7.7.7.7 is here."

::flow Three cities announce the same address. Each person lands at the nearest
Anna in Paris:c@0,0 | Provider A:lb@1,0 | Frankfurt has 7.7.7.7:ok@2,0
Ben in Austin:c@0,1 | Provider B:lb@1,1 | Dallas has 7.7.7.7:ok@2,1
Kenji in Osaka:c@0,2 | Provider C:lb@1,2 | Tokyo has 7.7.7.7:ok@2,2
Anna in Paris > Provider A
Provider A > Frankfurt has 7.7.7.7
Ben in Austin > Provider B
Provider B > Dallas has 7.7.7.7
Kenji in Osaka > Provider C
Provider C > Tokyo has 7.7.7.7
::

For the providers this looks normal: there are several ways to 7.7.7.7, and they take the shortest. They do not know that these ways end in different buildings.

## "Nearest" means fewest networks
BGP does not know kilometres or milliseconds. It mostly counts how many networks lie on the way, and it follows contracts between the providers.

::flow The provider takes the way with fewer networks, not the shorter cable
Provider:lb@0,1
Network 1:s@1,0 | Network 2:s@2,0 | 300 km away:ok@3,0
Network 3:s@1,2 | 900 km away:ok@3,2
Provider > Network 1
Network 1 > Network 2
Network 2 > 300 km away
Provider +> Network 3
Network 3 +> 900 km away: chosen
::

Most of the time this is still a good place. Sometimes it is not, and you cannot do much about it.

## When a city goes dark
Frankfurt stops saying "7.7.7.7 is here". The neighbours pass this on, and after some seconds up to a few minutes everybody uses the next best way. No visitor has to learn a new address. No [TTL](dns-load-balancing.html) has to run out.

::seq The address stays, the way changes
Anna | Provider A | Frankfurt | Paris
0>1: to 7.7.7.7
1>2: to 7.7.7.7
2!: power is out: no more announcement
1: the next best way is Paris
0>1: to 7.7.7.7
1>3: to 7.7.7.7
3+>1: answer
1+>0: answer
::

> warn: The black hole|The dangerous case: the servers in Frankfurt are dead, but the router still says "7.7.7.7 is here". Then all packets go into nothing. So the announcement must hang on a health check: no healthy server, no announcement.

## Where it is used
- **The root of DNS:** only 13 names and addresses, but far more than a thousand machines all over the world behind them.
- **Open resolvers:** 1.1.1.1 and 8.8.8.8 are not two computers. They are in hundreds of cities.
- **[CDNs](cdn.html):** the user reaches the nearest copy of the file.
- **Against attacks:** if half a million hijacked machines shoot at one address (a DDoS attack), the shots are spread over all cities, and each takes only a part.

::cells An attack of 900 Gbit/s
row One place: 900:hot
row Nine places with anycast: 100:ok, 100:ok, 100:ok, 100:ok, 100:ok, 100:ok, 100:ok, 100:ok, 100:ok
::

## UDP is easy, TCP needs care
With **UDP** (DNS uses it) one question is one packet. Whether the next question lands in another city does not matter.

**TCP** has a long conversation. If the way changes in the middle, the packets arrive at a machine that knows nothing about it:

::seq The way changes in the middle of a download
Phone | Frankfurt | Paris
0>1: open a connection
1+>0: open
1+>0: part 1
0+>1: got part 1
--- the network changes the way
0>2: got part 2 || same address, other city
2=>0: reset: I do not know you
0: open the connection again
::

In practice routes stay the same for hours, and web requests take a second, so it works very well. For connections that stay open for hours, the program must be able to connect again without losing anything.

## Inside one city
Anycast brings the packet to a building. There it must still find one of a hundred machines:

::flow From the router to the right machine
Packets:c@0,1 | Router:lb@1,1
Balancer 1:s@2,0 | Balancer 2:s@2,1 | Balancer 3:s@2,2
Packets > Router
Router > Balancer 1
Router > Balancer 2
Router > Balancer 3
::

The router calculates a hash from the two addresses and the two ports, and picks the machine with it. So all packets of one connection go to the same machine. (The name is ECMP: several ways of equal cost.) When a machine is added, the simple calculation would move most connections. Large companies therefore use a kind of [consistent hashing](consistent-hashing.html) there.

## Anycast or DNS?
| | Anycast | [DNS](dns-load-balancing.html) |
| Who decides | The routers of the internet | Your DNS service |
| What the visitor sees | The same address everywhere | Another address in each region |
| When a place dies | Seconds to minutes, nothing to look up | After the TTL, for some later |
| Can you steer exactly? | Hardly | Yes: by country, by weight |
| Effort | Own address block, routers in many cities | A setting in a web page |

Many large systems use both. And hardly anybody builds anycast alone: you get it by using a CDN or a cloud provider's global load balancer.

## The official words
| They say | It means |
| **Advertise, withdraw** | A place says "this address is here", or takes it back |
| **Failover** | The packets simply flow to the next place |
| **Blackhole** | Packets still go to a place that no longer answers |
| **Prefix** | The block of addresses that is announced, at least a /24 |

!! Anycast: many places announce the same IP address, and routing brings each user to the nearest one.
!! Nearest means the best way for the routers, not the shortest distance.
!! The announcement must depend on a health check, otherwise a dead place becomes a black hole.
?? What is the difference between unicast and anycast?
Unicast: the address belongs to one machine. Anycast: many machines share it, and the packet reaches one of them, usually a near one.
?? Why does a failure heal without waiting for a TTL?
The address does not change. The dead place stops announcing it, and the routers use the next way.
?? Why does anycast fit so well to DNS?
A DNS question is one small UDP packet and one answer, so it does not matter which city takes the next one.
?? What can happen to a long TCP connection?
If the route changes, its packets land in another place that does not know the connection. It is reset and must be opened again.
?? How does anycast help against a flood of packets from an attack?
The attackers are all over the world, so their packets end in many different places, and each place gets only a part.
