title: Design a CDN
sum: Machines in 180 cities keep copies of other people's files, and the nearest one answers. How a file is found within milliseconds, and how 180 cities forget it within five seconds.
words: design cdn content delivery network cloudflare akamai fastly edge pop origin shield tiered cache purge invalidation consistent hashing one hit wonder bloom filter anycast keyless ssl certificate sni logs billing
---
What a CDN is good for is shown in [its own lesson](cdn.html). Now we change sides: we **are** the CDN. A million firms give us their pictures, scripts and videos, and people in the whole world want to see them at once.

> ex: Newspaper kiosks|Nobody drives to the printing house to buy a paper. There is a kiosk around the corner. The kiosk only stocks what people there like to read. If something is missing, it asks the large store of the region, and only the store asks the printing house.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Send files to people everywhere | First byte after 20 to 30 ms, if we have it
{plain} Fetch what is missing from the customer's server (the **origin**) | As rarely as possible
{hot} Forget a file when the customer says so (**purge**) | Everywhere within 5 seconds
{plain} HTTPS for each customer's own address | One million certificates
{hot} A city fails | The next city takes over, nobody calls us
::

## Rough numbers

::steps The network is the expensive part
Requests | 8 million per second in the world | 44,000 per city
Data | × 60 KB per answer | 3.8 Tbit/s
We do not have the file | 5 of 100 | 400,000 per second
After the large stores of the regions | 9 of 10 found there | 40,000 per second
Lines in the log | 8 million × 200 bytes | 1.6 GB per second
::

The number to fight for is the **hit rate**. From 95% to 97.5% sounds like nothing. But it halves the questions to the customers' servers.

## 1. To the nearest city
All cities announce the same address, and the network brings each visitor to a near one. That is [anycast](anycast.html). If a city goes down, it stops announcing, and some seconds later its visitors land in the next one. So each city must keep some room free.

## 2. A miss climbs up, step by step

::map A file that Tokyo does not have
size: 100, 46
px: 640
area 2 4 27 38 :
area 35 4 24 38 :
area 65 4 33 38 :
text 4 9 l: America
text 37 9 l: Europe, Africa
text 67 9 l: Asia, Australia
dot 9 16 [dim] r: Seattle
dot 21 23 [dim] b: New York
dot 14 38 [dim] r: Lima
dot 41 16 [dim] r: London
dot 47 22 [dim] r: Rome
dot 45 38 [dim] r: Nairobi
dot 88 16 [hot] a: 1. Tokyo
dot 72 20 [dim] a: Delhi
dot 91 38 [dim] l: Sydney
dot 78 30 [ok] b: 2. Singapore (shield)
dot 10 30 [ok] b: 3. origin
path [hot]: 88 16, 78 30
path [hot]: 78 30, 10 30
::

1. Tokyo looks on its own shelves.
2. If the file is not there, it asks the big store of the region, the **shield** in Singapore. All 50 Asian cities ask there, so it nearly always has the file.
3. Only the shield asks the origin, and only **once**, even if 50 cities want the file at the same moment.

::bars Time until the file is found
scale: log
Memory in Tokyo | 0.1 ms | 0.1 | good
SSD in Tokyo | 1 ms | 1 | good
Shield in Singapore | 70 ms | 70 | warm
Origin in America | 250 ms | 250 | hot
::

## 3. Forty machines, one shelf
In each city stand 40 machines with 16 TB each. If each one keeps its own copies, all 40 soon have the same popular files, and there is room for only 16 TB. Better: each file has **one** owner.

::flow Any machine can take the request, but only one owns the file
Visitor:c@0,0 | Machine 3:s@1,0 | Machine 7:cache@2,0
Origin:x@0,1 | Shield:cache@2,1
zone Tokyo@1,0,2,0
Visitor > Machine 3
Machine 3 > Machine 7: hash
Machine 7 ~> Shield: miss
Shield ~> Origin: miss
::

Machine 3 opens the encryption and calculates from the address of the file who owns it. This is [consistent hashing](consistent-hashing.html): if a machine dies, only its files must be fetched again.

::bars Room for different files in one city
Each one for itself | 16 TB | 16 | hot
Each file has one owner | 640 TB | 640 | good
::

One exception: a file that everybody wants right now would overheat its owner. So the front machines keep the few **very** popular ones in their own memory as well ([hot keys](hot-keys.html)).

## 4. Not everything is worth keeping
A surprise from real CDNs: about 3 of 4 files are asked for **only once** in a city, and never again. If we stored them all, they would push out the good ones and wear out the SSDs.

::flow Only the second visit gets a place on the shelf
On the shelf?:p@0,0 | Send it:ok@1,0
Seen before?:p@0,1 | Fetch, send, store:s@1,1
Fetch, send, note it:s@0,2
On the shelf? +> Send it: yes
On the shelf? > Seen before?: no
Seen before? > Fetch, send, store: yes
Seen before? > Fetch, send, note it: no
::

"Seen before?" needs very little memory: a [Bloom filter](bloom-filter.html) with some bits per file. If the shelf is full, the file that nobody has asked for the longest goes out first ([eviction](cache-eviction.html)).

## 5. Forget it, everywhere, now
A shop had a wrong price on a picture. It must disappear in 180 cities and on 7,200 machines.

```http
POST /purge
{ "customer": 7, "tags": ["product-12"] }

202 Accepted
{ "order": 8841, "done_in": "0 of 180 cities" }
```

::flow One list of orders, read by every city
Customer:c@0,1 | Purge service:s@1,1 | List of orders:q@2,1
Tokyo:cache@3,0 | Paris:cache@3,1 | Lima:cache@3,2
Customer > Purge service
Purge service > List of orders
List of orders > Tokyo
List of orders > Paris
List of orders > Lima
::

Each city says "done" when it has worked off an order. So the customer can see: 178 of 180.

**What does a machine do with the order?** To search and delete 10 million files would take far too long. The trick: do not delete. Only write down **from when on** a file counts as old.

::tables 10:15: "Forget everything under /shop/"
[orders of customer 7] what, old if stored before
/shop/*, 10:15
op compare, only when somebody asks
[on the shelf] file, stored at
/shop/lamp.jpg, 10:12 !hot
/shop/cup.jpg, 10:18 !ok
/about.html, 09:00 !ok
::

The lamp is older than the order, so it is fetched again at the next visit. The cup is newer, it is fine. This takes the same time for 10 files and for 10 million. With **tags** it works the same way: the origin writes "product-12" on a file, and one order is enough for everything that has this tag.

## 6. A city that has missed something
::seq Better slow than wrong
Lima | List of orders
0: last done: order 8836
---! the line to the list is cut
0!: no news for 60 s: ask the origin about each file
--- the line is back
0>1: I am at 8836
1+>0: here are 8837 to 8841
0+: done, normal work again
::

Because the orders are numbered, a city always knows whether it has missed one. That is the same idea as in [Kafka](kafka.html).

## 7. A million certificates
One machine speaks for a million customers. How does it know which certificate to show? The visitor says in the very first message which address they want (this is called **SNI**). The machine loads the right one and keeps it for a while.

Behind each certificate is a secret key. Do we really want it in 180 cities? A bank may say no. Then the key stays in a safe place:

::seq The key never leaves the safe house (keyless)
Visitor | Tokyo | Key house
0>1: hello, I want bank.com
1>2: please sign this
2+>1: here is the signature
1+>0: signed, let us begin
::

This costs one extra trip, but only at the beginning of a connection.

## 8. Who used how much?
The customers pay for the data, so we must count. 8 million lines per second cannot all travel home.

::steps Add up as early as possible
Each machine | customer 7: 1,200 requests, 72 MB in this minute | 1 line for 1,200
Each city | adds up its 40 machines | 1 line for 40
The centre | adds up the cities, for the bill and the charts | every minute
The full lines | only 1 of 100, to look for faults | kept for 3 days
::

## The whole picture
::flow In the middle the files, above the orders, below the numbers
Customer:c@0,0 | Control service:s@1,0 | Orders, settings:q@2,0
Visitors:c@1,1 | 180 cities:cache@2,1 | 8 shields:cache@3,1
Sums, bills:db@2,2 | Origins:x@3,2
Customer > Control service
Control service > Orders, settings
Orders, settings ~> 180 cities
Visitors > 180 cities
180 cities > 8 shields
8 shields > Origins
180 cities ~> Sums, bills
::

## When something fails
| What breaks | What happens |
|---|---|
| One machine | Its files get new owners, and are fetched again from the shield |
| A whole city | It stops announcing the address. The next city takes over within seconds |
| A shield | The cities ask the shield of the next region |
| The origin | We send the old copy, and say so in the header (stale-if-error). Old is better than nothing |
| The control service | No new settings and no purges for a while. The files keep flowing |
| An attack with 2 Tbit/s | It is spread over 180 cities. Each one gets 11 Gbit/s, and that is bearable |

## The official words
| They say | It means |
| **PoP (edge)** | One of the many small places near the users |
| **Anycast, GeoDNS** | One address in many places, or a near address for each |
| **Origin shield (tiered cache)** | One more level in front of the origin |
| **Purge (invalidation)** | Forget this copy now, everywhere |
| **Cache key** | What counts as the same thing |
| **TLS termination** | The lock is opened near the user |
| **One hit wonder** | Asked for only once. Not worth a place on the disk |

!! "Inside a location I use consistent hashing, so each object has one owner and the disks of all machines add up to one large cache."
!! "Misses go to a regional shield first. It collapses them into one request, so the origin sees each object only once."
!! "A purge is an entry in a numbered log. The edges do not search and delete, they compare the time of the entry with the time the object was stored."

?? Why does each file have only one owner in a city?
Otherwise all 40 machines would store the same files. With one owner there is room for 40 times as many different files.
?? Why is a file not stored at its first visit?
Most files are never asked for again. They would only push out the ones that people really want.
?? How can 10 million files be forgotten in a second?
Nobody deletes them. We write down "everything stored before 10:15 is old", and compare when somebody asks.
?? What does the shield do for the customer?
50 cities ask the shield and not the customer's server. So the server gets one question and not 50.
?? A city was cut off for some minutes. Could it now show old files?
No. Without news it first asks the origin about each file. Later it fetches the missing orders by their numbers.
