title: HTTP/1.1, HTTP/2 and HTTP/3
sum: The messages stayed the same for 30 years. What changed is how many can travel at once, and what happens when one gets stuck.
words: http1 http2 http3 quic multiplexing streams frames head of line blocking keep alive pipelining hpack server push alpn connection migration
---
GET, POST, headers and status codes are the same in all versions. Your code hardly notices. The versions differ in **how the messages travel**. Each one fixed the biggest problem of the one before.

> ex: A supermarket|HTTP/1.0: you leave the shop and come back in for every single item. HTTP/1.1: you stay inside, but there is one queue per till. HTTP/2: one till that serves everybody at once, a little bit each. HTTP/3: the same, but if one customer drops a bag, only that customer waits.

## HTTP/1.0: a new connection for everything
::lanes Three files, three connections, one after another
x: 0, 1 trip, 2 trips, 3 trips, 4 trips, 5 trips, 6 trips
lane HTTP/1.0 :: 0-1 connect:hot; 1-2 page; 2-3 connect:hot; 3-4 style; 4-5 connect:hot; 5-6 photo
::

Half of the time is spent saying hello.

## HTTP/1.1 (1997): keep the line open
The connection stays open (**keep-alive**), so there is one hello for many files. But on one connection there can be only **one question at a time**. The next one waits for the answer.

::lanes One hello, then one after another
x: 0, 1 trip, 2 trips, 3 trips, 4 trips
lane HTTP/1.1 :: 0-1 connect:hot; 1-2 page:ok; 2-3 style:ok; 3-4 photo:ok
::

If one answer is slow, everything behind it waits. So browsers cheat: they open up to **6 connections** to each site at once. That helps, but every one needs its own hello and its own slow start.

## HTTP/2 (2015): many at once on one line
HTTP/2 cuts every message into small pieces called **frames**. Each frame carries the number of the message it belongs to (its **stream**). So pieces of many answers can be mixed on one connection, and are sorted out at the other end. This is **multiplexing**.

::cells Three answers mixed on one connection
row On the line: page 1:cool, style 1:warm, photo 1:ok, page 2:cool, photo 2:ok, style 2:warm, photo 3:ok
row Page: page 1:cool, page 2:cool
row Style: style 1:warm, style 2:warm
row Photo: photo 1:ok, photo 2:ok, photo 3:ok
::

::lanes All three at the same time
x: 0, 1 trip, 2 trips, 3 trips, 4 trips
lane Hello :: 0-1 connect:hot
lane Page :: 1-2 page:ok
lane Style :: 1.6-2.6 style:ok
lane Photo :: 1.6-2.8 photo:ok
::

What else is new:
- **Small headers.** The same headers are sent again and again. HTTP/2 sends them once and then only says "same as before" (HPACK).
- **Binary.** Messages are numbers, not text. Quicker for computers, but you need a tool to read them.
- **Priorities.** The browser can say what it needs first.
- **Server push** existed too, but it helped little, and browsers have removed it.

### The problem that was left
HTTP/2 mixes many streams, but TCP underneath does not know that. For TCP it is one long line of bytes. If one packet is lost, **all** streams wait until it is sent again. This is TCP's head-of-line blocking.

::cells HTTP/2 over TCP: one lost packet stops everybody
row TCP line: page 1:ok, style 1 lost:hot, photo 1:warm, page 2:warm, photo 2:warm
brace 0: delivered
brace 2-4: already here, but TCP does not hand them over
::

On a bad mobile network this can even be slower than HTTP/1.1 with its six separate connections.

## HTTP/3 (2022): each stream on its own
HTTP/3 leaves TCP. It runs on **QUIC**, which runs on [UDP](udp.html). QUIC knows the streams. A lost packet only stops the stream it belongs to.

::cells HTTP/3 over QUIC: only the style waits
row Page: page 1:ok, page 2:ok
row Style: style 1 lost:hot, waits:warm
row Photo: photo 1:ok, photo 2:ok
::

::stack The layers, old and new
cols: HTTP/1.1 | HTTP/2 | HTTP/3
{app} HTTP as text | HTTP as frames and streams | HTTP as frames
{tcp} TLS | TLS | QUIC: streams, resending and TLS in one
{ip} TCP | TCP | UDP
{eth} IP | IP | IP
::

### A quicker hello
::lanes Time until the request can leave
x: 0, 1 trip, 2 trips, 3 trips
lane HTTP/2 :: 0-1 TCP:hot; 1-2 TLS:hot; 2-3 request:ok
lane HTTP/3 :: 0-1 QUIC + TLS:hot; 1-2 request:ok
lane HTTP/3, been here before :: 0-1 request at once:ok
::

### Changing networks without breaking
A TCP connection is known by the two addresses and ports. Walk out of the house, and your phone gets a new address, so the connection dies. QUIC gives each connection its own **ID**, so it simply goes on.

::seq From Wi-Fi to mobile in the middle of a video
Phone | Server
0>1: connection ID 77, from 192.0.2.10 || on Wi-Fi
1>0: video ...
0!: leaves the house: new address
0=>1: connection ID 77, from 198.51.100.4 || on mobile
1+>0: I know number 77. Video goes on ...
::

## All of them in one table
::stack What changed
cols: | HTTP/1.1 | HTTP/2 | HTTP/3
{plain} Year | 1997 | 2015 | 2022
{plain} Runs on | TCP | TCP | QUIC on UDP
{plain} Requests at once, per connection | 1 | about 100 | about 100
{plain} One lost packet stops | that connection | all streams | one stream
{plain} Hello with TLS 1.3 | 2 trips | 2 trips | 1 trip, or 0
{plain} Headers | repeated text | packed | packed
{plain} Good for | simple tools, old systems | most sites and gRPC | phones, bad networks
::

## How do both sides choose?
::seq The browser finds out what the server can do
Browser | Server
0>1: TLS hello: I speak h2 and http/1.1 || the ALPN list
1>0: let us use h2
1~>0: Alt-Svc: h3=":443" || by the way, I also speak HTTP/3 on UDP 443
0+>1: next time: HTTP/3 || if UDP is blocked, it stays with HTTP/2
::

You do not have to change your program. Usually the CDN or load balancer speaks HTTP/3 to the browser and HTTP/1.1 or HTTP/2 to your servers.

> note: Old tricks that are no longer needed|For HTTP/1.1 people glued many small pictures into one file and spread files over several domains. With HTTP/2 and 3 this is unnecessary, and it even hurts caching.

## The official words
| They say | It means |
| **Persistent connection** | One connection for many requests, since HTTP/1.1 |
| **Pipelining** | Several requests without waiting for answers. Hardly ever used |
| **0-RTT** | The first request travels together with the greeting |

!! HTTP/2 sends many requests at once over one connection, but one lost packet still stops them all, because TCP is underneath.
!! HTTP/3 uses QUIC over UDP: a loss only stops one stream, the hello is shorter, and the connection survives a network change.
!! Between my own services I would use HTTP/2 or gRPC. For users on phones I turn on HTTP/3 at the CDN.

?? What does multiplexing mean?
Pieces of many messages share one connection, each piece marked with its stream number, so nobody has to wait in line.
?? HTTP/2 fixed head-of-line blocking. Is that true?
Half true. It fixed it for HTTP messages. The one in TCP stayed, until HTTP/3 left TCP.
?? Why do browsers open six connections with HTTP/1.1?
Because one connection can carry only one request at a time.
?? Your phone moves from Wi-Fi to mobile. Why does an HTTP/3 download continue?
QUIC knows the connection by an ID and not by the address, so a new address does not matter.
