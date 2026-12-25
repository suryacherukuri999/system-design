title: IP addresses, ports and NAT
sum: How every machine gets a number, how a home shares one number, and how a port finds the right program.
words: ipv4 ipv6 cidr subnet mask private public nat port socket dhcp arp localhost gateway
---
An **IP address** is the number of a machine on a network, like a phone number. If you want to send something to a machine, you need its number.

## What the number looks like
The common kind, **IPv4**, is four numbers with dots between them. Each number goes from 0 to 255, because each one is 8 bits. Four times 8 makes **32 bits**.

::cells 192.168.1.10 is really 32 ones and zeros
row You see: 192:cool, 168:cool, 1:cool, 10:warm
row The machine sees: 11000000:cool, 10101000:cool, 00000001:cool, 00001010:warm
brace 0-3: 4 parts × 8 bits = 32 bits
::

32 bits give about **4.3 billion** addresses. That sounds like a lot, but there are more phones, laptops and servers than that. So there are two answers: sharing addresses (NAT, below) and a new, longer kind.

## IPv6: the longer kind
**IPv6** has **128 bits**, written as eight groups: `2001:db8:0:0:0:0:0:1`. A long run of zero groups can be shortened once to `::`, so this is the same as `2001:db8::1`.

| | IPv4 | IPv6 |
| Length | 32 bits | 128 bits |
| Looks like | 93.184.216.34 | 2001:db8::1 |
| How many | About 4.3 billion | More than anybody can use up |
| Sharing needed? | Yes, NAT is everywhere | No, every device can have its own |

Both are in use today. Many sites have one of each.

## The street and the house: network part and host part
An address has two parts. The first bits say **which network** (the street). The rest say **which machine** (the house). The number after the slash says how many bits belong to the network. This way of writing is called **CIDR**.

::cells 192.168.1.10/24: the first 24 bits are the network
row /24: 192:cool, 168:cool, 1:cool, 10:warm
brace 0-2: network part (24 bits): the street
brace 3: host part (8 bits): the house
::

Machines with the same network part are neighbours and can talk directly. For everybody else, the packet goes to a router first.

| Written as | Host bits | Addresses in it | Typical use |
| 10.0.0.0/8 | 24 | About 16.8 million | A very big company |
| 10.1.0.0/16 | 16 | 65,536 | One cloud network (VPC) |
| 10.1.2.0/24 | 8 | 256 | One group of servers (subnet) |
| 10.1.2.7/32 | 0 | 1 | Exactly one machine |

> tip: Quick sum|Addresses = 2 to the power of (32 minus the slash number). For /24 that is 2 to the power of 8 = 256. A bigger slash number means a smaller network.

## Public and private addresses
A **public** address is unique in the whole world. A **private** address only has meaning inside your home or company, and routers on the internet will not carry it. These ranges are private:

- `10.0.0.0/8`: 10.anything
- `172.16.0.0/12`: 172.16 to 172.31
- `192.168.0.0/16`: 192.168.anything, the usual one at home

So your laptop and your friend's laptop can both be 192.168.1.10 at the same time, without any problem.

## NAT: a whole home behind one number
Your home gets **one** public address. The router lets everybody inside share it. It rewrites each packet on the way out, and writes down who sent it, so it can deliver the answer. This is **NAT** (network address translation).

::seq A laptop and a phone share the public address 203.0.113.5
Laptop^192.168.1.10 | Router^203.0.113.5 | Website^93.184.216.34
0>1: from 192.168.1.10, port 51000
1: write a note: my port 6001 = the laptop, 51000
1=>2: from 203.0.113.5, port 6001 || the website only ever sees the router
2=>1: answer to 203.0.113.5, port 6001
1: look up 6001 in my notes
1>0: answer to 192.168.1.10, port 51000
::

::tables The router's notes (the NAT table)
[NAT table] Port outside, Who inside, Port inside
6001, 192.168.1.10 (laptop), 51000 !hot
6002, 192.168.1.23 (phone), 51000
6003, 192.168.1.10 (laptop), 51044
::

NAT has a side effect: nobody outside can **start** a conversation with your laptop, because the router has no note for it. That is a little protection, and it is also why video calls and games need extra tricks to connect two homes.

## Ports and sockets: finding the right program
The IP address finds the machine. The **port** finds the program on it. A port is a number from 0 to 65,535.

::flow IP address = the building, port = the door
Request to 93.184.216.34, port 443:t@0,1
Machine 93.184.216.34:hl@1,1
Web server on 443:s@2,0 | Database on 5432:db@2,1 | Remote login on 22:s@2,2
Request to 93.184.216.34, port 443 > Machine 93.184.216.34
Machine 93.184.216.34 => Web server on 443: door 443
Machine 93.184.216.34 -- Database on 5432
Machine 93.184.216.34 -- Remote login on 22
::

| Port | Who listens there |
| 80, 443 | Websites: HTTP and HTTPS |
| 53 | DNS |
| 22 | Remote login (SSH) |
| 5432, 3306 | PostgreSQL, MySQL |
| 6379 | Redis |
| 49152 and up | Given to clients for a short time |

An IP address and a port together are a **socket address**, such as `93.184.216.34:443`. One connection is known by **four** things: from-address, from-port, to-address, to-port. That is why one server port can serve thousands of people at once: the other two numbers are different for each of them.

::tables Three connections to the same port 443, and no confusion
[Connections] From address, From port, To address, To port
203.0.113.5, 6001, 93.184.216.34, 443 !cool
203.0.113.5, 6002, 93.184.216.34, 443 !warm
198.51.100.7, 51000, 93.184.216.34, 443 !new
::

## How your device gets its address: DHCP
When you join a Wi-Fi you do not type a number. Your device asks, and the router lends it one for some hours. Four messages, easy to remember as **DORA**: Discover, Offer, Request, Acknowledge.

::seq DHCP: borrowing an address
New laptop | Router (DHCP server)
0~>1: Discover || Hello everybody, I am new. Who can give me an address?
1>0: Offer || You could take 192.168.1.10.
0>1: Request || Yes, I would like 192.168.1.10.
1=>0: Acknowledge || It is yours for 24 hours. Router: 192.168.1.1. DNS: 192.168.1.1.
::

The laptop also learns the **default gateway** (the router to use for everybody who is not a neighbour) and which DNS server to ask.

## From IP address to MAC address: ARP
To hand a packet to the machine next door, the link layer needs its MAC address. The laptop knows only the IP address, so it shouts a question to the whole local network. This is **ARP**.

::seq ARP: who has this address?
Laptop | Everybody nearby | Router^192.168.1.1
0~>1: Who has 192.168.1.1? Tell me your MAC address
2=>0: Me. I am 3c:22:fb:00:00:01
0: remember this for a few minutes
0>2: here is my packet
::

## Addresses with a special meaning
| Address | Meaning |
| 127.0.0.1 (localhost) | This machine itself. The packet never leaves it |
| 0.0.0.0 | "Every address of this machine", when a server starts listening |
| 169.254.x.x | No address was given (DHCP failed) |
| 192.168.1.0 in a /24 | The name of the network itself |
| 192.168.1.255 in a /24 | Everybody on this network (broadcast) |

> warn: A very common beginner bug|A server that listens on 127.0.0.1 can only be reached from the same machine. In a container or on a cloud machine it must listen on 0.0.0.0.

## The official words
| They say | It means |
| **CIDR notation** | The way to write a block of addresses, for example 10.0.0.0/20 |
| **Subnet mask** | Says which part of the address names the network |
| **Prefix** | The first bits. They are the same for every address in the block |
| **Static IP, dynamic IP** | An address that stays, or one that changes from time to time |
| **VPC (virtual private cloud)** | Your own fenced network at the cloud company |
| **VPN** | A locked tunnel into a private network |
| **X-Forwarded-For** | The header in which a proxy writes down the real address of the user |

!! I would put the database in a private subnet with no public address, and only the load balancer in a public one.
!! One server port can hold many thousands of connections, because each is known by four numbers, not one.
!! For the cloud network I would take a /16 and cut it into /24 subnets, one per zone and per layer.

?? How many addresses are in a /26?
32 minus 26 is 6 host bits, and 2 to the power of 6 is 64.
?? Two people at home open the same website at the same moment. How does the router know whose answer is whose?
By the port. It gave each connection its own outside port and wrote it in its NAT table.
?? What does a new device learn from DHCP?
Its own IP address, the network size, the default gateway and the DNS server.
?? Your app works on your laptop but nobody else can reach it. What do you check first?
Whether it listens on 127.0.0.1 instead of 0.0.0.0, and then whether a firewall blocks the port.
