title: Networks, all on one page
sum: The trip of a request with its times, what costs a round trip and what does not, and the numbers you should have in your head.
words: networking recap dns tcp udp tls http2 http3 quic latency bandwidth round trip load balancer proxy api gateway cdn anycast geodns private network subnet service discovery timeout retry backoff jitter summary cheat sheet
---
Everything in this course talks over a network. This page is the short version. Every part has a link to the full story.

## The trip of one request
::flow Tap on "my orders"
Phone:c@0,0 | DNS:hl@0,1 | Load balancer:lb@1,0 | Server:s@2,0 | Database:db@2,1
Phone > DNS: 1. address?
Phone > Load balancer: 2. hello, 3. key, 4. question
Load balancer > Server: 5
Server > Database: 6
::

1. **[DNS](dns.html):** the name becomes a number. Usually remembered already.
2. **[TCP](tcp-connection.html):** say hello (one round trip).
3. **[TLS](https-tls.html):** agree on a key (one more round trip).
4. **[HTTP](http.html):** the question itself.
5. The load balancer picks a server.
6. The server asks the database, and everything goes back.

## Distance is time
::bars One round trip (there and back)
scale: log
Same data centre | 0.5 ms | 0.5 | good
Between two zones | 1 to 2 ms | 1.5 | good
Across the USA | 60 ms | 60
Europe to the USA | 90 ms | 90 | hot
USA to India | 230 ms | 230 | hot
::

You cannot make light faster. You have only two ways: **fewer trips**, or **shorter trips**.

::lanes The first request and the next one, with 100 ms per trip
x: 0, 100, 200, 300 ms
lane First time :: 0-1 hello (TCP):warm; 1-2 key (TLS):warm; 2-3 question:ok
lane Next time :: 0-1 question:ok
::

So keep the connection open and use it again ([keep-alive](tcp-connection.html), [pool](connection-pooling.html)).

### Latency and bandwidth
A truck full of disks has a huge bandwidth and a terrible latency. For many small requests latency counts, for a film bandwidth counts. ([More](latency.html))

::lanes Three questions of 50 ms: one after the other, or together
x: 0, 50, 100, 150 ms
lane One by one :: 0-1 user:warm; 1-2 orders:warm; 2-3 offers:warm
lane Together :: 0-1 all three:ok
::

## TCP or UDP
::stack Letter with receipt, or postcard
cols: | TCP | UDP
{plain} Hello first | Yes, one trip | No
{plain} Lost packets | Are sent again | Are gone
{plain} Order | Always right | As they come
{good} For | Websites, databases, almost everything | Calls, live video, games, DNS
::

::stack Three versions of HTTP
cols: Version | On top of | The point
{plain} **1.1** | TCP | One question at a time on each line
{tcp} **2** | TCP | Many at once on one line. But one lost packet stops all of them
{good} **3** | QUIC (UDP) | A lost packet stops only its own. Quicker start, survives the change from wifi to mobile
::

More: [TCP reliable](tcp-reliable.html), [UDP](udp.html), [HTTP versions](http-versions.html).

## At the entrance
::flow What may stand between the user and your servers
User:c@0,0 | CDN:cache@1,0 | Gateway:lb@2,0
Orders:s@2,1 | Search:s@1,1
User > CDN: https
CDN > Gateway: if not a copy
Gateway > Orders: /orders
Gateway > Search: /search
zone private network@1,1,2,1
::

::stack Three things that look alike
cols: Name | Its main job
{ip} **Load balancer** | Share the requests among equal servers, leave out the sick ones
{tcp} **[Reverse proxy](proxies.html)** | Stand in front: end the encryption, compress, keep copies
{app} **[API gateway](api-gateway.html)** | One door for many services: login, limits, which service?
::

One program (nginx, Envoy) can often do all three. Servers and databases have only **private** addresses. From outside only the entrance can be reached.

## Many places in the world
::stack How a user finds the nearest one
cols: | By name ([DNS](dns-load-balancing.html)) | By [anycast](anycast.html)
{plain} Idea | The name gives a different address in each country | One address, announced from many places
{plain} Who decides | The DNS server | The network itself
{plain} If a place dies | Phones remember the old address for a while | The network finds the next one in seconds
{good} Used for | Whole regions | CDN, DNS servers
::

## How services find each other
Servers come and go, and their addresses change. Two ways: a fixed name with a load balancer behind it, or a list where each one signs in ([service discovery](service-discovery.html)).

## When nobody answers
::seq Not too early, not all together, not for ever
Orders | Stock
0x>1: how many lamps?
wait 0: 300 ms, then I stop waiting
0x>1: again
wait 0: 600 ms + a bit of chance
0>1: again
1+>0: 14
::

- **Always a time limit.** Without one, a slow service pulls down everybody who waits for it.
- **Wait longer each time** (100, 200, 400 ms) and add a little **chance**, so that 1,000 clients do not all come back in the same second.
- **Two or three tries**, then give up. And only for things that are [safe to repeat](idempotency.html).
- More: [retries and circuit breakers](retries-breakers.html).

## The numbers for your head
::stack Good enough for every interview
cols: Thing | About
{good} Read from memory | 100 ns
{good} Cache in the same data centre | 1 ms
{good} Database, by index | 1 to 10 ms
{warm} New HTTPS connection | 2 trips before the first question
{warm} One trip to another continent | 80 to 250 ms
{plain} People feel "at once" | under 100 ms
{plain} Port of HTTPS, HTTP, Postgres, Redis | 443, 80, 5432, 6379
::

## The official words
| They say | It means |
| **GeoDNS** | The phone book gives each user a near address |
| **Exponential backoff, jitter** | Wait longer each time, plus a little by chance |
| **Connection timeout, read timeout** | How long to wait for the connection, and for the answer |
| **L4, L7** | Looks only at addresses, or reads the call itself |

!! I cannot make the distance shorter, but I can save trips: keep connections open, ask in parallel, put copies near the user.
!! TLS ends at the load balancer. Behind it is a private network that nobody can reach from outside.
!! Every call has a time limit, two or three tries with growing pauses, and a bit of chance.

?? How many round trips are needed before the first answer on a new HTTPS connection?
One for TCP, one for TLS 1.3, one for the question itself. DNS may come on top.
?? Three independent calls of 50 ms each. How do you get from 150 to 50 ms?
Make them at the same time.
?? What is better in HTTP/3?
A lost packet stops only one stream, the start is quicker, and changing the network does not break the connection.
?? Load balancer or API gateway?
The load balancer shares work among equal servers. The gateway is one door for different services, with login and limits.
?? Why a bit of chance in the waiting time?
So that all clients do not come back at the same moment.
