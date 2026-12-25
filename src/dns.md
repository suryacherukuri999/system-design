title: DNS: from a name to a number
sum: You know the name, the network needs the number. DNS finds it by asking step by step, and remembers it for next time.
words: dns recursive iterative resolver root tld authoritative a record cname mx ttl cache dig domain name system
---
People remember names such as `www.example.com`. Networks deliver to numbers such as `93.184.216.34`. **DNS** (domain name system) is the phone book in between. No single machine holds the whole book. It is cut into millions of small pieces, and each owner keeps their own piece.

## Read a name from right to left
A name is a path through a tree. The dots separate the steps, and the biggest step is on the right.

::cells www.example.com, read from the right
row Name: www:ok, example:warm, com:cool, (root):dim
brace 0: one machine or service
brace 1: the owner's name
brace 2: the ending (TLD)
brace 3: an invisible dot at the end
::

::tree The DNS tree: each level only knows who is one step below
(root)*
  com*
    example*
      www*
      mail
      api
    google
  org
    wikipedia
  in
    amazon
::

## The four kinds of helpers
::stack Who takes part when a name is looked up
cols: Helper | What it knows | Who runs it
{app} **Resolver** (recursive resolver) | Nothing by itself. It goes and asks for you, and remembers | Your internet company, or 8.8.8.8 and 1.1.1.1
{tcp} **Root server** | Who is in charge of .com, .org, .in | 13 names, copied to more than 1,500 places
{ip} **TLD server** | Who is in charge of example.com | One company per ending
{eth} **Authoritative server** | The real answer: www.example.com is 93.184.216.34 | The owner, often through a DNS company
::

## Two ways of asking: recursive and iterative
This is the most asked question about DNS, and it is easy once you see who does the work.

::stack The difference in one look
cols: | Recursive question | Iterative question
{plain} Meaning | "Get me the final answer, whatever it takes" | "Tell me the best you know"
{plain} Who runs around | The one who was asked | The one who asks
{plain} Possible answers | The number, or "it does not exist" | The number, or "ask that one instead" (a **referral**)
{plain} Who uses it | Your computer asking its resolver | The resolver asking root, TLD and authoritative servers
::

> ex: In a big office|Recursive: you ask the receptionist for Mr Rao's room, and they make all the calls and come back with "room 412". Iterative: you ask the receptionist, who says "ask floor 4", and floor 4 says "ask the finance team", and you walk there yourself.

### Recursive: one question, one final answer
::seq Your computer asks once and waits
Your computer | Resolver
0=>1: What is the address of www.example.com? || please find it for me, completely
1: does all the work
1+>0: 93.184.216.34 || final answer
::

### Iterative: a chain of "ask that one"
::seq The resolver walks down the tree, one step at a time
Resolver | Root server | .com server | example.com server
0>1: www.example.com?
1~>0: I do not know. Ask the .com server || here is its address
0>2: www.example.com?
2~>0: I do not know. Ask example.com's server || here is its address
0>3: www.example.com?
3+>0: 93.184.216.34 || I am in charge of it, this is the answer
::

### Both together: the real life of one lookup
In practice both kinds are used in the same lookup: **recursive** from you to the resolver, **iterative** from the resolver to everybody else.

::flow One full lookup, in order
Your computer:c@0,1 | Resolver:hl@1,1
Root server:x@2,0 | .com server:x@2,1 | example.com server:x@2,2
Your computer => Resolver: 1. recursive
Resolver <> Root server: 2. "ask .com"
Resolver <> .com server: 3. "ask example.com"
Resolver <> example.com server: 4. the number
Resolver +> Your computer: 5. final answer
::

> note: Could the root do it recursively?|In theory yes. In real life root and TLD servers refuse, because then they would have to do the work for the whole world and remember every open question.

## Most lookups stop much earlier: caches
Asking all of them takes 50 to 200 ms. So everybody on the way keeps a copy of the answer for a while.

::steps Where the answer may already be waiting, in this order
The browser | Its own small list | 0 ms
The operating system | Shared by all programs. It also reads the `hosts` file | 0 ms
The home router | Shared by the whole home | 1 ms
The resolver | Shared by thousands of people, so popular names are nearly always here | 5 to 20 ms
The authoritative server | Only if nobody had it | 50 to 200 ms
::

How long may a copy be kept? The owner writes that on the answer: the **TTL** (time to live), in seconds.

::lanes A TTL of 300 seconds
x: 0 s, 100 s, 200 s, 300 s, 400 s, 500 s
lane Resolver's copy :: 0-3 copy is good, answers at once:ok; 3-4 ask again:hot; 4-5 new copy:ok
mark 0: first lookup
mark 3: TTL is over
::

| | Long TTL (1 day) | Short TTL (60 seconds) |
| Speed | Nearly always from a cache | More real lookups |
| A change of server | Some people use the old address for a day | Everybody has the new one after a minute |
| If your DNS is down | Many people still have a copy | Trouble starts within a minute |

> tip: Moving to a new server|A day before, lower the TTL to 60 seconds. Then change the address. When all is well, raise the TTL again.

## The kinds of records
The owner's list holds different kinds of lines, called **records**.

| Record | Says | Example |
| A | Name to IPv4 address | www.example.com is 93.184.216.34 |
| AAAA | Name to IPv6 address | www.example.com is 2606:2800:220:1::1 |
| CNAME | This name is just another name for that one | shop.example.com is example.myshop.com |
| MX | Who takes the email for this name | mail1.example.com, first choice |
| NS | Which servers are in charge of this name | ns1.example.com |
| TXT | Any text, often to prove that you own the name | v=spf1 include:... |
| SRV | Machine **and** port of a service | used by chat and games |
| PTR | The other way round: number to name | used to check email senders |

::flow A CNAME means one more step
shop.example.com:s@0,0 | example.myshop.com:s@0,1 | 23.227.38.65:ok@0,2
shop.example.com > example.myshop.com: CNAME: I am only another name for
example.myshop.com > 23.227.38.65: A: my address is
::

A CNAME is handy: when the shop company moves its servers, you do not have to change anything. But the bare name `example.com` cannot have a CNAME, so DNS companies offer their own special record for it (often called ALIAS).

## DNS can also share the load
One name may have several addresses, and the DNS server can choose what to say.

::flow The same name, a different answer for each person
Person in France:c@0,0 | Person in India:c@0,1
Smart DNS server:hl@1,0
Paris 23.1.1.1:s@2,0 | Mumbai 23.2.2.2:s@2,1
Person in France > Smart DNS server: www?
Person in India > Smart DNS server: www?
Smart DNS server +> Paris 23.1.1.1: for France
Smart DNS server +> Mumbai 23.2.2.2: for India
::

- **Round robin:** give out the addresses in turn.
- **By place:** give the nearest one.
- **By weight:** 95% to the old version, 5% to the new one.
- **Failover:** check the servers, and stop giving out one that is dead.

The weak point is always the cache: after a failure some people keep the dead address until the TTL is over. So for quick failover use a [load balancer](load-balancers.html), and DNS only for the big choice between regions.

## What travels on the wire
DNS uses **UDP, port 53**. One packet out, one packet back. If the answer is too big for one packet, it is asked again over TCP. You can look yourself with `dig`:

::note What dig www.example.com shows
;; QUESTION SECTION: || what was asked
;www.example.com.    IN  A || the A record, please
;; ANSWER SECTION: || the answer
www.example.com. 300 IN  A  93.184.216.34 || 300 is the TTL, how many seconds it may be kept
;; Query time: 14 msec || short, so the resolver had it in its cache
;; SERVER: 192.168.1.1#53 || who answered: my router, port 53
::

`dig +trace www.example.com` shows the whole iterative walk from the root down.

## What can go wrong, and the protection
| Problem | What happens | Protection |
| Cache poisoning | An attacker sneaks a false answer into a resolver, and people land on a fake site | **DNSSEC**: answers are signed, so a false one is noticed |
| Somebody listens | Plain DNS is readable, so others see which sites you visit | **DNS over HTTPS** or over TLS: the question is encrypted |
| Your DNS company is down | Nobody finds you, although your servers are fine | Use two DNS companies, and not too short a TTL |
| Too many questions (attack) | The servers drown | Anycast: the same address in hundreds of places |

!! From the client to the resolver the query is recursive. From the resolver to root, TLD and authoritative servers it is iterative.
!! TTL is a trade: long is fast and safe if DNS fails, short lets me switch servers quickly.
!! I use DNS to choose the region, and a load balancer for quick failover inside it, because DNS answers stay in caches.

?? What is the difference between a recursive and an iterative query?
Recursive: the one asked must come back with the final answer. Iterative: the one asked may answer "ask that server", and the asker goes on alone.
?? Does the root server know the address of www.example.com?
No. It only knows who is in charge of .com.
?? You changed your server's address, but some people still reach the old one. Why?
Their computer or resolver still holds the old answer until its TTL runs out.
?? What is the difference between an A record and a CNAME?
An A record gives the number. A CNAME gives another name, and that name must be looked up again.
?? Why does DNS use UDP?
A question and its answer fit in one packet each, so a TCP handshake would only cost time.
