title: Routing: how a packet finds its way
sum: No machine knows the whole route. Each router only knows the next step, and that is enough.
words: router hop routing table longest prefix ttl traceroute mtu fragmentation bgp ospf vpc subnet gateway nat gateway anycast
---
When you ask for directions in a big city, you may hear: "go to the main square and ask again there". Routing works like that. Nobody knows the whole way. Every router knows just the **next step**.

## The first question: neighbour or not?
Before sending, your machine compares the destination with its own network part.

::flow The first decision, made on your own machine
Packet for some address:t@0,0
Same network as me?:hl@0,1
Send it straight there:ok@1,1 | Send it to my router (the default gateway):s@0,2
Packet for some address > Same network as me?
Same network as me? +> Send it straight there: yes, a neighbour
Same network as me? > Send it to my router (the default gateway): no, far away
::

If I am 192.168.1.10/24, then 192.168.1.23 is a neighbour and 93.184.216.34 is not.

## The routing table
Every router keeps a small list: "for addresses that look like this, send to that neighbour". It looks at the destination, and **the most exact match wins** (the longest matching network part).

::tables A packet for 10.1.2.7 arrives. Three lines match, the most exact one wins
[Routing table] Destination, Next step, Matches 10.1.2.7?
0.0.0.0/0, internet router, yes (matches everything)
10.1.0.0/16, router B, yes
10.1.2.0/24, router C, yes and most exact !ok
10.9.0.0/16, router D, no !dim
::

The line `0.0.0.0/0` matches every address. It is the **default route**: "if you know nothing better, go here".

## Hop by hop
::flow Each router looks at the address again and picks the next hop
Laptop:c@0,0 | Router A:s@1,0 | Router B:s@2,0
Router D:s@1,1 | Router C:s@2,1 | Server:hl@0,1
Laptop > Router A: my gateway
Router A > Router B: best next step
Router B > Router C: best next step
Router C > Router D: best next step
Router D > Server: neighbour, deliver
::

A trip across the world takes about 10 to 20 hops. The answer may come back by a different way, and that is fine.

## TTL: packets that cannot run forever
If two routers were set up wrongly, a packet could go round in a circle for ever. So every packet carries a counter, the **TTL** (time to live). Every router takes away 1. At 0 the packet is dropped, and the router sends a short note back to the sender.

::seq The TTL counts down
Laptop | Router A | Router B | Router C
0>1: TTL 3
1>2: TTL 2
2>3: TTL 1
3!: 1 - 1 = 0: drop it
3~>0: "time exceeded" || a small ICMP message
::

The tool **traceroute** uses this in a clever way. It sends a packet with TTL 1, then 2, then 3 and so on. Each time a different router complains, and so the whole path shows itself.

::note What traceroute prints
1  192.168.1.1      2 ms || my own router
2  100.64.0.1       9 ms || my internet company
3  72.14.215.85    12 ms || a big network nearby
4  * * *                 || this router does not answer such questions, which is normal
5  93.184.216.34   81 ms || the server. The jump to 81 ms is the ocean
::

## How big can a packet be?
One packet can carry about **1,500 bytes** on most networks. This limit is called the **MTU**. Bigger data is cut into many packets, each with its own headers.

::cells A 4,000 byte answer becomes three packets
row Packet 1: IP 20:cool, TCP 20:warm, bytes 1 to 1460:ok
row Packet 2: IP 20:cool, TCP 20:warm, bytes 1461 to 2920:ok
row Packet 3: IP 20:cool, TCP 20:warm, bytes 2921 to 4000:ok
::

20 bytes are the IP label and 20 bytes the TCP label, so 1,460 bytes of real data fit. If a packet is too big for some network on the way, it is dropped or cut again. Both are slow, so senders find out the right size first.

## Inside the IP header
::bits The IPv4 header: what every router reads
width: 32
Version:4 | Header length:4 | Priority:8 | Total length:16
Identification:16 | Flags:3 | Fragment offset:13
!Time to live:8 | Protocol:8 | Header checksum:16
Source address:32
!Destination address:32
::

**Protocol** says what is inside: 6 means TCP, 17 means UDP, 1 means ICMP (the small messages that ping uses).

## Who fills in the routing tables?
Nobody writes them by hand on the internet. Routers tell each other.

::stack Two kinds of talking between routers
cols: | Inside one company | Between companies
{plain} Name | OSPF (and similar) | **BGP**
{plain} Knows | The whole map of its own network | Only which neighbour can reach which addresses
{plain} Chooses | The fastest way | The way that fits the contracts and has few companies on it
{plain} If a link breaks | New way in about a second | New way in seconds to minutes
::

The internet is about 75,000 separate networks (each is called an **autonomous system**) that agree to carry each other's packets. BGP is how they say it: "I can reach 93.184.216.0/24".

::flow BGP: networks tell their neighbours what they can reach
Your internet company:x@0,1 | Big network 1:x@1,0 | Big network 2:x@1,2 | Company with 93.184.216.0/24:hl@2,1
Company with 93.184.216.0/24 ~> Big network 1: I have 93.184.216.0/24
Company with 93.184.216.0/24 ~> Big network 2: I have 93.184.216.0/24
Big network 1 ~> Your internet company: I can reach it
Big network 2 ~> Your internet company: me too
::

> warn: One wrong announcement can take a giant offline|In October 2021 Facebook removed its own BGP announcements by mistake. To the rest of the world its addresses simply no longer existed, for about six hours.

## When a link breaks
::flow The network finds another way by itself
Router A:s@0,1 | Router B:s@1,0 | Router C:s@1,2 | Router D:hl@2,1
Router A => Router B: broken
Router B -- Router D: old way
Router A +> Router C: new way
Router C +> Router D: new way
::

Packets that were on the broken link are lost. TCP notices and sends them again. That is why you often do not notice at all.

## Anycast: one address in many places
A big DNS or CDN company can announce the **same IP address** from 300 cities. Each router just picks the closest one. Somebody in Paris reaches the machines in Paris, and somebody in Mumbai the ones in Mumbai, with the same number.

## The same ideas in the cloud
When you build on a cloud you get your own small network, a **VPC**, and you write the routing tables yourself.

::flow A normal cloud network
Users:c@0,0 | Internet gateway:x@0,1
Load balancer:lb@0,2 | NAT gateway:s@1,2
App servers:hl@0,3 | Database:db@1,3
zone Public subnet@0,2,1,2
zone Private subnet@0,3,1,3
Users > Internet gateway
Internet gateway > Load balancer: only port 443
Load balancer > App servers
App servers > Database
App servers ~> NAT gateway: to go out, for updates
::

- The **internet gateway** is the door between your network and the world.
- A subnet is **public** when its routing table sends `0.0.0.0/0` to that door.
- A **private** subnet has no such line. Its machines go out through the **NAT gateway**, and nobody can come in.

## The official words
| They say | It means |
| **Longest prefix match** | The most exact line of the list wins |
| **MTU, fragmentation** | The largest packet that a line takes. Larger ones are cut into pieces |

!! Only the load balancer sits in the public subnet. App servers and the database are private, and they go out through a NAT gateway.
!! A router chooses the most exact match in its table, and the default route catches the rest.
!! Anycast lets many places share one address, so users reach the nearest one without any DNS trick.

?? A table has 10.0.0.0/8 to X and 10.1.2.0/24 to Y. Where does 10.1.2.9 go?
To Y. Both match, but /24 is more exact than /8.
?? What happens when the TTL reaches 0, and why does it exist?
The packet is dropped and the sender gets a short note. It stops packets from going round for ever.
?? What makes a cloud subnet public?
A line in its routing table that sends 0.0.0.0/0 to the internet gateway.
?? Why did sites vanish when BGP announcements were removed, although the servers were fine?
No router in the world knew a way to those addresses any more, so no packet could arrive.
