title: Sharing the load with DNS
sum: The phone book can give different callers different numbers. How that spreads visitors over continents, and why it is slow to react.
words: dns load balancing round robin dns ttl failover health check weighted routing geolocation latency based routing route 53 resolver cache region global traffic management gslb migration
---
A [load balancer](load-balancers.html) shares visitors over the servers in one building. But who decides **which building** a visitor goes to? The first step of every visit is the question to [DNS](dns.html): "what is the address of shop.com?" So the answer to this question can already do some sharing.

> ex: One pizza service, three kitchens|The pizza service has one name but three kitchens. When you ask the phone service for the number, a caller from the north gets the number of the north kitchen, a caller from the south gets the south one. After that you talk to the kitchen directly. The phone service is out of the game.

## A short reminder: how a name is looked up
::seq The answer is written down on the way, for as long as the TTL says
Phone | Resolver of your provider | DNS of shop.com
0>1: address of shop.com?
1>2: address of shop.com?
2+>1: 5.5.5.5, valid 60 s
1+>0: 5.5.5.5
--- the next caller, 20 seconds later
0>1: address of shop.com?
1+>0: 5.5.5.5 || from its notes. shop.com is not asked at all
::

This note taking makes DNS quick. It is also the reason for most of the trouble below.

## The simplest way: take turns
You write three addresses under one name. The DNS server turns the order each time, and most programs try the first address:

::cells Round robin DNS: each answer starts with another address
row 1st question: 1.1.1.10:cool, 2.2.2.20, 3.3.3.30
row 2nd question: 2.2.2.20:cool, 3.3.3.30, 1.1.1.10
row 3rd question: 3.3.3.30:cool, 1.1.1.10, 2.2.2.20
::

Free, and set up in a minute. But look at the four weak points:

::stack Why taking turns in DNS is not enough
cols: Weak point | What happens
{hot} It does not know who is alive | Server 2 is dead, and still every third answer is server 2
{hot} Notes are kept | One big provider asks once and sends 50,000 people to the same address
{hot} It does not see the load | A server at 100% gets as many new people as an empty one
{hot} Programs choose themselves | Some sort the addresses, or always take the one that worked last
::

## Better: ask the servers how they are
Services such as Amazon Route 53 or Cloudflare test each address every few seconds from several places. A dead one is no longer given out.

::seq A whole region goes down
Visitor | DNS service | Europe | USA
1>2: are you well?
2+>1: yes
1>2: are you well?
1!: no answer, three times
1: from now on I only give out USA
0>1: address of shop.com?
1+>0: the one in the USA
0>3: GET /
3+>0: 200 OK
::

This is called **failover**. But it only helps people who ask **after** the change. The others still have the old address in their notes.

## The TTL decides how quickly you can react
::lanes Europe dies at minute 15. Who still calls the dead address?
x: 0, 15 min, 30 min, 45 min, 60 min, 75 min, 90 min
lane TTL 5 min :: 0-1 Europe:ok; 1-1.5 dead:hot; 1.5-6 USA:ok
lane TTL 1 hour :: 0-1 Europe:ok; 1-5 dead address for up to an hour:hot; 5-6 USA:ok
::

| TTL | Good | Bad |
| 30 to 60 seconds | Most people move within one or two minutes | More questions, a little slower at the start |
| 1 hour | Fewer questions, quicker answers | After a failure, many people are lost for an hour |

> warn: Even 60 seconds is not a promise|Some providers keep answers longer than you allow, and some programs look up the address only once, when they start. Plan for a few percent who come late. Never switch the old address off at once.

## Sending a small part first: weights
You can say how often each address is given out. This is useful when you move to a new system:

::cells Moving to the new system over some days
row Monday: old 95%, new 5%:warm
row Tuesday: old 75%, new 25%:warm
row Thursday: old 50%, new 50%:ok
row Friday: old 0%:dim, new 100%:ok
note: Errors go up? Turn the weight back.
::

The weights count **answers**, not visits. If a provider with a million customers happens to get the "new" answer, far more than 5% arrive for a while. For an exact 5%, use a [load balancer](load-balancers.html).

## By place, or by speed
::flow Each visitor gets the best region
Anna in London:c@0,0 | DNS service:lb@1,1 | Kenji in Tokyo:c@0,2
Europe, for Anna:s@2,0 | Asia, for Kenji:s@2,2
Anna in London > DNS service
Kenji in Tokyo > DNS service
DNS service > Europe, for Anna
DNS service > Asia, for Kenji
::

- **By place:** a list says "from Germany goes to Frankfurt". Good when the law wants data to stay in a country.
- **By speed:** the provider has measured which region answers quickest from each network. The nearest on the map is not always the quickest, because cables do not go straight.

> note: DNS does not see you, it sees your resolver|The question comes from the resolver of your provider, not from your phone. If you live in Spain and use a resolver in the USA, you may be sent to the USA. Many resolvers therefore send a part of your address along.

## Two floors, two jobs
DNS is good for the big decision, and bad for the small ones. So real systems use both:

::flow DNS picks the region, the load balancer picks the server
Visitor:c@0,1 | DNS:s@1,0
Balancer Europe:lb@1,1 | Balancer USA:lb@1,2
Server 1:s@2,0 | Server 2:s@2,1 | Server 3:s@2,2
Visitor > DNS: which region?
Visitor > Balancer Europe
Balancer Europe > Server 1
Balancer Europe > Server 2
Balancer USA > Server 3
::

| What happens | Who takes care | How fast |
| A visitor comes from Asia | DNS: gives the address in Asia | At the lookup |
| A whole region is down | DNS: gives another region | Minutes |
| One server is down | The load balancer of the region | Seconds |
| One server is busy | The load balancer of the region | At once |

## When to use it
- You run in more than one region, or with two providers.
- You move from an old system to a new one, step by step.
- **Always** with health checks, a short TTL, and addresses that point to load balancers, not to single servers.

The other way to spread people over the world is one address in many places at once: [anycast](anycast.html).

## The official words
| They say | It means |
| **Weighted routing** | 90% of the answers show the old place, 10% the new one |
| **Geolocation routing** | The answer depends on the country of the visitor |
| **Latency-based routing** | The answer is the region with the quickest way |
| **GSLB (global server load balancing)** | Choosing between regions with the help of DNS |
| **Failover record** | If the health check fails, the answer is the other region |

!! DNS chooses the region, the load balancer in the region chooses the server.
!! DNS reacts slowly, because answers are kept for the length of the TTL and sometimes longer.
!! Round robin DNS alone has no idea who is alive or busy, so I add health checks.
?? Why does a dead server still get visitors with simple round robin DNS?
The DNS server only gives out addresses in turn. Nobody tells it that one is dead, and old answers are still kept by others.
?? What does a short TTL give you, and what does it cost?
People move to a new address quickly. It costs more lookups.
?? You give the new system a weight of 5%, but 20% arrive. How can that be?
The weight counts answers. A large resolver that got the new address sends all its users there until the TTL is over.
?? Why can DNS send a visitor to the wrong continent?
It sees the address of the resolver, not of the visitor. A resolver far away leads to a region far away.
?? Who should handle one broken server, DNS or the load balancer?
The load balancer. It notices within seconds, and nothing has to change for the visitors.
