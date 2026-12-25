title: Design a load balancer
sum: A million requests per second come to one address and are spread over a thousand servers. The machine in the middle must be very quick, and it must never be the one that breaks.
words: design load balancer l4 l7 layer 4 layer 7 ecmp maglev consistent hashing direct server return dsr vip health check draining sticky session tls termination control plane data plane panic mode fail open
---
What a load balancer does is in [its own lesson](load-balancers.html), and how it chooses a server is in the lesson about the [ways of choosing](load-balancing-algorithms.html). Here we go inside and build one.

> ex: At the airport|At the door somebody looks at the colour of your ticket for half a second and points: "Hall B". In hall B somebody reads your ticket carefully and sends you to gate 17. The first one is quick, the second one is clever. We need both.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} One address for a thousand servers | A million requests per second
{plain} Choose a good server for each request | Less than 1 ms extra
{hot} A server dies | After 15 seconds nobody is sent there any more
{plain} Open the encryption ([TLS](https-tls.html)) | So the servers need not do it
{hot} A balancer dies | The visitors do not notice
::

## Rough numbers

::steps The answers are the heavy part
Questions coming in | 1 million × 1 KB per second | 8 Gbit/s
Answers going out | 1 million × 15 KB per second | 120 Gbit/s
Network card of one machine | 25 Gbit/s, use only half of it | 10 machines
New visitors | 40,000 per second × 0.3 ms of work | 12 processor cores
Open connections | 2 million × 10 KB | 20 GB in all
::

Memory and processor are easy. The network card is the narrow place. So one machine is not enough, and now we have a funny problem: **who spreads the visitors over the load balancers?**

## 1. Two rows: a quick one and a clever one

::flow The upper row only looks at addresses, the lower row reads the request
Visitors:c@1,0
Router:s@1,1
Quick 1 (L4):lb@0,2 | Quick 2 (L4):lb@2,2
Clever 1 (L7):hl@0,3 | Clever 2 (L7):hl@1,3 | Clever 3 (L7):hl@2,3
Servers#1:s@0,4 | Servers#2:s@1,4 | Servers#3:s@2,4
Visitors > Router
Router > Quick 1 (L4)
Router > Quick 2 (L4)
Quick 1 (L4) > Clever 1 (L7)
Quick 1 (L4) > Clever 2 (L7)
Quick 2 (L4) > Clever 2 (L7)
Quick 2 (L4) > Clever 3 (L7)
Clever 1 (L7) > Servers#1
Clever 2 (L7) > Servers#2
Clever 3 (L7) > Servers#3
::

- **Router**: all quick balancers tell it "I am 203.0.113.10". So it knows several ways to the same address and spreads the connections over them ([more](anycast.html)).
- **Quick row, layer 4**: sees only packets with addresses and ports. It does not open anything. One machine can pass on millions of packets per second.
- **Clever row, layer 7**: opens the encryption, reads path and cookie, chooses the server, repeats if something fails.

## 2. A connection must always land at the same place
A connection consists of many packets. If packet 1 goes to clever 1 and packet 2 to clever 3, then clever 3 has no idea what it is about. So the quick row calculates: hash of both addresses and ports, then a look into a table.

::cells Machine B dies: only its four boxes get a new owner
row Box: 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11
row Before: A, B:hot, B:hot, C, C, B:hot, A, A, C, A, B:hot, C
row After: A, A:hot, C:hot, C, C, A:hot, A, A, C, A, C:hot, C
note: hash(addresses, ports) modulo 12 gives the box
::

Real tables have about 65,000 boxes. It is a form of [consistent hashing](consistent-hashing.html), known by the name **Maglev** (from Google). The nice thing: **every quick balancer calculates the same table by itself**. So if quick 1 dies, quick 2 sends the packets of all its connections to exactly the same clever machines. Nobody has to ask anybody.

In addition each one remembers the connections it already knows, in a small list. So they stay where they are, even when the table changes.

## 3. The big answer takes the short way
Questions are small, answers are big. Why should the big answer go back through the quick row?

::seq Direct server return
Visitor | Quick (L4) | Clever (L7)
0>1: small question, 1 KB
1>2: the same packet, in an envelope
2+>0: big answer, 15 KB, directly
::

The clever machine answers with the shared address 203.0.113.10 as sender, so the visitor notices nothing. The quick row carries only 8 instead of 128 Gbit/s. Three small machines are enough, and one of them may die.

## 4. Which servers are well?
Each clever balancer asks each server every 5 seconds: `GET /health`.

::flow The life of a server, seen from the balancer
New:p@0,0 | Healthy:ok@1,0 | Leaving:s@2,0 | Gone:t@3,0
Ill:bad@1,1
New > Healthy: 2 good
Healthy => Ill: 3 misses
Ill > New: answers again
Healthy > Leaving: update
Leaving > Gone: all done
::

- **3 misses**: one lost packet should not throw anybody out. So it takes up to 15 seconds.
- That is long. So the balancer also watches the **real** requests: five errors in a row, and the server gets a break of 30 seconds at once.
- **Leaving**: gets nothing new, but finishes what it has begun. That is called draining.
- A server that comes back gets only a little work at first, because its caches are still empty.

How many questions is that? 12 balancers × 1,000 servers every 5 seconds: 2,400 per second in all, and 2.4 for each server. No problem.

> warn: When everybody looks ill, do not believe it|The test page asks the database, and the database is slow for a moment. Now 8 of 10 servers "fail" the test. If the balancer believes it, the other two get everything, and they die too.

::cells Eight of ten do not answer the test
row Server: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
row Believe it: 500%:hot, 500%:hot, 0, 0, 0, 0, 0, 0, 0, 0
row Ignore it: 100%:ok, 100%:ok, 100%:ok, 100%:ok, 100%:ok, 100%:ok, 100%:ok, 100%:ok, 100%:ok, 100%:ok
::

The rule: if more than half of the servers look ill, the test is probably wrong. Then send to **all** of them again. (It is called panic mode or fail open.) And the test page should only answer "is this server itself all right?", and not ask the database.

## 5. Always back to the same server?
Best is if every server can serve everybody. Then nobody has to come back to the same one ([more](session-or-token.html)). But some old programs keep the shopping cart in their own memory. Then a cookie helps.

::seq The note says which server it was
Browser | Clever (L7) | Server 2 | Server 5
0>1: first visit
1>2: chooses server 2
1+>0: page, and a note: server = 2
0>1: next click, with the note
1>2: back to server 2
---! server 2 is gone
0>1: next click, with the note
1>3: takes server 5
1+>0: page, and a new note: server = 5
::

The note lies in the browser, so all balancers can use it, and we need no shared memory. It is signed, so nobody can write "server = 3" by hand.

## 6. Two halves that move at different speeds

::stack What lies where
cols: What | Where | How often it changes
{good} List of servers, who is well, how busy | in the memory of each balancer | all the time
{plain} Rules, groups, certificates | in a small safe store (etcd) | some times a day
{hot} A request on its way | **never** asks another machine | a million times per second
::

The quick half (**data plane**) only works with what is in its own memory. The slow half (**control plane**) takes changes, checks them and pushes them to all balancers. If the slow half is down, nothing can be changed, but all visitors are still served.

```http
POST /groups/shop/servers
{ "address": "10.0.3.17", "port": 8080, "weight": 2 }

DELETE /groups/shop/servers/17
{ "state": "leaving", "still_running": 42 }
```

New rules go to **one** balancer first, then to some, then to all. One wrong line sent to everybody at once is the most common way to switch off a whole company.

## 7. Encryption
The [certificate](https-tls.html) lies only on the clever row, and not on a thousand servers. A visitor who comes back can skip half of the handshake with a ticket. All balancers must know the same key for these tickets, otherwise the visitor who lands at another one starts from zero.

Between balancer and server: inside our own network it may be open, but many encrypt again, because "inside" is not always safe.

## The whole picture

::flow Above the visitors, below the people who change things
Visitors:c@0,0 | Router:s@1,0 | Quick row (L4):lb@2,0
Numbers, logs:db@1,1 | Clever row (L7):hl@2,1 | 1,000 servers:s@3,1
Our team:c@0,2 | Settings service:s@1,2 | Settings (etcd):db@2,2
Visitors > Router
Router > Quick row (L4)
Quick row (L4) > Clever row (L7)
Clever row (L7) <> 1,000 servers
Clever row (L7) ~> Numbers, logs
Our team > Settings service
Settings service > Settings (etcd)
Settings (etcd) ~> Clever row (L7)
::

## When something fails
| What breaks | What happens |
|---|---|
| A server | Out after 15 seconds, after errors at once. A request that only reads is tried again at another server |
| A clever balancer | The quick row notices it and fills its boxes anew. Its open connections break, the browsers connect again |
| A quick balancer | The router notices it within a second. The others calculate the same table, so the connections go on |
| The settings store | Everything stays as it is. Nothing can be changed for now |
| An attack with millions of connections | The quick row throws away most of it, before anything expensive happens ([limits](rate-limiting.html)) |

## The official words
| They say | It means |
| **VIP (virtual IP)** | One address that several machines can take over |
| **ECMP, anycast** | Routers spread the calls over many balancers |
| **DSR (direct server return)** | The answer goes straight to the user, not back through it |
| **Connection draining** | No new calls, the old ones may finish |
| **Sticky session** | The same user comes to the same server |

!! "I use two layers. L4 balancers spread packets by consistent hashing, behind them L7 balancers terminate TLS and route by path."
!! "With direct server return the large responses bypass the L4 layer, so a few small machines can carry a million requests per second."
!! "If more than half of the servers fail the health check, I distrust the check and send traffic to all of them."

?? Why two rows of load balancers and not one?
Reading a request costs work, so many clever machines are needed. The quick row spreads the packets over them, and it is so simple that a few machines are enough.
?? A quick balancer dies. Why do the connections survive?
All of them calculate the same table from the same hash. So another one sends the packets to the same clever machine.
?? Why does the big answer not go back through the quick row?
It would need 15 times more network there, for nothing. The clever machine can send it directly, with the shared address as sender.
?? Eight of ten servers fail the health test. What do we do?
We do not believe it, and send to all of them. Otherwise two servers would get the work of ten and die as well.
?? What happens to the visitors if the settings store is down?
Nothing. Each balancer has all it needs in its own memory. Only changes have to wait.
