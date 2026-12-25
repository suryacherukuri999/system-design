title: The five layers of a network
sum: A message passes through five layers on its way out, and the same five on its way in. Each layer has one job.
words: osi model tcp/ip five layers application transport network link physical encapsulation frame packet segment mac address switch router
---
Sending a message to another computer is a big job, so it is split into five smaller jobs. Each one is a **layer**. A layer only talks to the layer above it and the layer below it, and it does not care how the others work.

> ex: Sending a parcel|You write a letter (application). You put it in a box with a parcel number so nothing gets mixed up (transport). You write the home address on it (network). The post office puts it on a truck to the next city (link). The truck drives on a road (physical). The truck driver never reads your letter, and you never plan the road.

## All five at once
::stack The five layers, from the program down to the wire
cols: Layer | Its one job | Speaks | Its piece is called | Address it uses
{app} 5. Application | What the message means | HTTP, DNS, email | Message | Name, such as shop.com
{tcp} 4. Transport | From program to program | TCP, UDP | Segment | Port, such as 443
{ip} 3. Network | From machine to machine, across the world | IP | Packet | IP address
{eth} 2. Link | To the next machine only | Ethernet, Wi-Fi | Frame | MAC address
{bits0} 1. Physical | Move bits as light, electricity or radio | Cable, fibre, radio | Bits | None
::

Remember it from the top: **A**ll **T**ravellers **N**eed **L**ittle **P**auses (Application, Transport, Network, Link, Physical).

## Layer 5: application
This is the layer your code lives in. It decides **what is said**: "GET /shoes", "where is shop.com?", "send this email". Two programs that speak the same language can understand each other.

| Language | Used for | Usual port |
| HTTP and HTTPS | Web pages and APIs | 80 and 443 |
| DNS | Names to numbers | 53 |
| SMTP | Sending email | 25 or 587 |
| SSH | Controlling a machine from far away | 22 |

## Layer 4: transport
A computer runs many programs at the same time. The transport layer makes sure each piece of data goes to the right one, using a **port number**. It also chooses how careful to be.

::flow One machine, many programs: the port decides who gets the data
Data for 93.184.216.34:t@0,1
Transport layer:hl@1,1
Web server:s@2,0 | Database:db@2,1 | Remote login:s@2,2
Data for 93.184.216.34 > Transport layer: arrives
Transport layer > Web server: port 443
Transport layer > Database: port 5432
Transport layer > Remote login: port 22
::

- **TCP** is careful: nothing lost, right order. See [TCP](tcp-connection.html).
- **UDP** is quick: send it and hope. See [UDP](udp.html).

## Layer 3: network
This layer carries a packet **from your machine to any other machine in the world**. Every machine has an IP address. In between are **routers**. Each router reads the destination address and passes the packet one step closer. That one step is called a **hop**.

::flow A packet crosses several networks, one hop at a time
Your laptop:c@0,0 | Home router:s@1,0 | Internet company:x@2,0
Server:hl@0,1 | Data centre router:s@1,1 | Big network:x@2,1
Your laptop > Home router: hop 1
Home router > Internet company: hop 2
Internet company > Big network: hop 3
Big network > Data centre router: hop 4
Data centre router > Server: hop 5
::

## Layer 2: link
The link layer moves data across **one hop only**: from your laptop to your router, or from one router to the next. It uses **MAC addresses**. A MAC address is a number built into every network card, such as `3c:22:fb:9a:10:4e`.

A **switch** works at this layer. It connects machines in the same building and remembers which MAC address is on which of its sockets.

::flow A switch sends a frame only to the machine it is meant for
Laptop, MAC ..4e:c@0,0 | Switch:hl@1,1 | Printer, MAC ..77:c@2,0
Phone, MAC ..b2:c@0,2 | Router, MAC ..01:s@2,2
Laptop, MAC ..4e => Switch: frame for ..01
Switch => Router, MAC ..01: only here
Switch -- Printer, MAC ..77: quiet
Switch -- Phone, MAC ..b2: quiet
::

## Layer 1: physical
At the bottom everything is just ones and zeros turned into something that can travel.

| Way | A 1 or a 0 becomes | Speed | Good to know |
| Copper cable | Electricity on or off | Up to about 10 Gbit/s | Good up to 100 metres |
| Glass fibre | Light on or off | 100 Gbit/s and more | Runs under the oceans |
| Wi-Fi and mobile | Changes in a radio wave | 0.1 to several Gbit/s | Shared by everybody nearby, and easily disturbed |

## Going down: each layer adds a wrapper
On the way out, every layer puts its own small label (a **header**) in front of what it got from above. This is called **encapsulation**. It is a letter in an envelope, in a bag, in a truck.

::wrap The same message, wrapped once per layer
5. Application | GET /shoes:app
4. Transport | TCP header^ports 51000 to 443:tcp, GET /shoes:app
3. Network | IP header^from 10.0.0.5 to 93.184.216.34:ip, TCP header:tcp, GET /shoes:app
2. Link | Ethernet header^MAC to MAC:eth, IP header:ip, TCP header:tcp, GET /shoes:app, check:eth
1. Physical | 1 0 1 1 0 0 1 0 1 1 1 0 0 1 0 1 1 0 1 0 ...:bits
::

On the other side the same thing happens in reverse. Each layer reads its own label, takes it off, and hands the rest up.

## Who opens what
Not every device on the way opens the whole parcel. Each one reads only as far as it needs.

::stack How far each device looks inside
cols: Device | Reads up to | What it does
{bits0} Cable or repeater | 1. Physical | Just passes the signal on
{eth} Switch | 2. Link | Reads the MAC address, sends the frame to the right socket
{ip} Router | 3. Network | Reads the IP address, chooses the next hop
{tcp} Firewall or layer 4 load balancer | 4. Transport | Also reads the port
{app} Layer 7 load balancer, or the server itself | 5. Application | Reads the real message, such as /shoes
::

::flow The trip through a switch and a router: up only as far as needed
Laptop, layers 5 to 1:c@0,0 | Switch, layers 1 to 2:s@1,0
Server, layers 1 to 5:hl@0,1 | Router, layers 1 to 3:s@1,1
Laptop, layers 5 to 1 > Switch, layers 1 to 2: bits
Switch, layers 1 to 2 > Router, layers 1 to 3: bits
Router, layers 1 to 3 > Server, layers 1 to 5: bits
::

## What changes on the way, and what does not
At every hop the link layer label is thrown away and a new one is written, because it is only good for one hop. The IP label stays.

::tables The labels on the packet at each hop
[Hop 1: laptop to router] Label, From, To
MAC (link), laptop, router !hot
IP (network), 10.0.0.5, 93.184.216.34 !ok
op the router rewrites the MAC label
[Hop 2: router to server] Label, From, To
MAC (link), router, server !hot
IP (network), 10.0.0.5, 93.184.216.34 !ok
::

> note: One exception|A home router also rewrites your private IP address to its own public one. That is called NAT, and it is in the next lesson.

## Seven layers or five?
Books also show a model with **seven** layers, called OSI. It is the same idea, with the top layer cut into three. In real life people use the five layers but keep the OSI numbers. That is why a load balancer that reads HTTP is called "layer 7".

::stack The two models side by side
cols: OSI (seven layers) | What it covers | Five layers
{app} 7. Application | The message itself: HTTP, DNS | 5. Application
{app} 6. Presentation | Format and encryption: JSON, TLS | 5. Application
{app} 5. Session | Keeping a conversation open | 5. Application
{tcp} 4. Transport | TCP, UDP, ports | 4. Transport
{ip} 3. Network | IP, routers | 3. Network
{eth} 2. Data link | Ethernet, Wi-Fi, switches | 2. Link
{bits0} 1. Physical | Cables, light, radio | 1. Physical
::

## Why layers are such a good idea
Because each layer hides its details, you can swap one without touching the others. Your browser does not change when you move from Wi-Fi to a cable. HTTP/3 moved from TCP to UDP, and your web pages stayed the same.

## Finding the broken layer
Start at the bottom and go up.

::steps "The internet is not working": check from the bottom
Physical | Is the cable in, is Wi-Fi on? | look at the light
Link | Are you connected to the router? | Wi-Fi symbol
Network | Does `ping 8.8.8.8` answer? Then you can reach the world by number | ping
Transport | Does the port answer? `nc -vz shop.com 443` | nc, telnet
Application | Does DNS know the name? Does the site answer with 200? | dig, curl
::

## The official words
| They say | It means |
| **TCP/IP model** | The practical version with 4 or 5 layers. The OSI model has 7 |
| **Protocol** | The rules that two sides keep to when they talk |
| **Payload** | The real content inside the envelope |
| **L4, L7** | Layer 4 sees addresses and ports. Layer 7 can read the HTTP request |

!! I check from the bottom up: ping for the network layer, a port check for transport, then curl for the application.
!! A layer 4 load balancer sees only addresses and ports. A layer 7 one reads the HTTP request, so it can route by path.
!! IP addresses stay the same from end to end, MAC addresses change at every hop.

?? Which address changes at every hop, and which one stays?
The MAC address changes, because it only names the next machine. The IP address stays, because it names the final one.
?? What does a router read that a switch does not?
The IP address. A switch stops at the MAC address, one layer lower.
?? You can ping 8.8.8.8 but you cannot open any website by name. Which layer?
The application layer: DNS. The network works, but names are not turned into numbers.
?? What is a segment, a packet and a frame?
The same data with one more wrapper each time: a segment has the TCP header, a packet adds the IP header, a frame adds the Ethernet header.
