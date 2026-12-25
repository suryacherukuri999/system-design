title: WebSocket: an open line for both sides
sum: How a normal web request turns into a line where both may talk at any time, what travels on it, and how a million open lines are spread over many servers.
words: websocket websockets ws wss upgrade 101 switching protocols frame ping pong persistent connection full duplex pub sub presence sticky reconnect resume chat scaling connection registry draining backplane
---
In a chat both sides speak whenever they want. In a game thirty times per second. Asking for every message with a new request would be slow and wasteful. A **WebSocket** is one connection that stays open, and both sides may send at any time.

> ex: Letters and a phone call|HTTP is like writing letters: one letter, one answer, and each envelope carries the full address. A WebSocket is a phone call: you dial once, then both talk, even at the same time, until somebody hangs up.

## It begins as a normal request
::seq The upgrade: from HTTP to an open line
Browser | Server
0>1: GET /chat, Upgrade: websocket || a normal HTTP request
1+>0: 101 Switching Protocols || "fine, from now on we just talk"
--- the same TCP connection, but no more HTTP
0>1: "hi Ben"
1>0: "Ben is typing"
1>0: "hi Anna!"
0>1: ping
1>0: pong
::

Because it starts as HTTP on the usual port, it passes most firewalls. Always use `wss://`, the encrypted form.

## What travels on the line
Messages go in small packets called **frames**. The header is only 2 to 14 bytes. A normal HTTP request carries many hundred bytes of headers, each time.

::bars Extra bytes for one "hi"
HTTP request and answer | about 800 bytes | 800 | hot
WebSocket frame | 6 bytes | 6 | good
::

| Kind of frame | For |
| Text | Mostly JSON |
| Binary | Sound, pictures, compact formats |
| Ping and pong | "Are you still there?" |
| Close | "Goodbye", with a reason |

## One server: easy
The server keeps a list: which user is on which line.

::seq Anna writes to Ben, both on the same server
Anna | Server | Database | Ben
0>1: to Ben: "hi"
1>2: store it first
1: where is Ben? Line 88
1+>3: "hi"
1>0: delivered
::

> warn: Store first, then deliver|If the server falls over between the two, the message is still there. Ben gets it when he comes back.

## Many servers: where is Ben?
One server can hold many ten thousand, with care some hundred thousand open lines. For more you need many servers. Now Anna is on server 1 and Ben is on server 3, and server 1 has no line to Ben.

::stack Two ways to find Ben
cols: | Tell everybody | Look it up
{tcp} How | Every server hears every message and looks: is Ben with me? | A list says "Ben: server 3". Send it only there
{ip} Good | Very simple | Little traffic
{hot} Bad | 100 servers read every message | The list must be right, also after a crash
{plain} For | Small systems, big rooms | Chats with millions of users
::

::seq With a channel for each user
Anna | Server 1 | Channels | Server 3 | Ben
4>3: connects
3>2: I listen to channel "ben"
0>1: to Ben: "hi"
1>2: into channel "ben"
2>3: "hi"
3+>4: "hi"
::

The channels are a [pub/sub](pub-sub.html) system, for example Redis. The full design is in [the chat lesson](design-chat.html).

## Load balancing is different here
- With HTTP the [balancer](load-balancers.html) chooses again at **every request**. Here it chooses **once**, at the start, and then the line stays for hours.
- So a new server gets nothing for a long time. Only new lines go there.
- "Fewest open lines" is a good rule.

**Updating a server:** no new lines, then close the old ones slowly, a few hundred per second, with a reason "please connect again". Never all at once.

## The line breaks. It always breaks some day
::steps What a good client does
Notice it | No pong for 30 seconds means the line is dead, even if it looks open
Wait a moment | 1, 2, 4, 8 seconds, plus a bit of luck, so that not everybody comes in the same second
Open a new line and show who you are | The new server knows nothing about you
Say where you were | "In room 5 I have seen everything up to message 4,711"
Get what is missing | From the database, then go on live
::

A WebSocket does none of this for you. It is only a line. (With [SSE](server-sent-events.html) the browser does the first three by itself.)

## Who is allowed in?
The first request is normal HTTP, so check the [login](login-auth.html) there. Two more things:

- Check from which page the request comes (`Origin`). Otherwise a foreign page can open a line in the user's name.
- The line lives for hours, but rights may change. Check at every important message, not only at the start.

## When do you really need it?
::flow Who has something to say?
Does the server send without being asked?:hl@0,0 | Normal HTTP:ok@2,0
Does the browser also send often?:s@0,1 | SSE:ok@2,1
Is it sound or video?:s@0,2 | WebRTC:ok@2,2
WebSocket:ok@0,3
Does the server send without being asked? > Normal HTTP: no
Does the server send without being asked? > Does the browser also send often?: yes
Does the browser also send often? > SSE: no
Does the browser also send often? > Is it sound or video?: yes
Is it sound or video? > WebRTC: yes
Is it sound or video? > WebSocket: no
::

Good for: chat, games, working together on one document, trading screens. Too much for: a small red number that changes twice a day.

## The official words
| They say | It means |
| **Full duplex** | Both sides may speak at the same time |
| **Upgrade handshake (101)** | A normal HTTP request that turns into a WebSocket |
| **Persistent connection** | The line stays open |
| **Sticky connection** | The line hangs on one certain server until it ends |
| **Backplane (pub/sub)** | The channel behind the servers. A message reaches the server that holds the line |
| **Presence** | Who is online right now? |
| **Heartbeat (ping, pong)** | A small sign of life in both directions |

!! A WebSocket starts as an HTTP request with an upgrade and then stays open, so both sides can send at any time.
!! With many servers I need a way to find the right one: a pub/sub channel per user, or a list of who is where.
!! The hard part is not the sending. It is coming back: growing pauses, a new login, and "give me everything after message X".
?? How does a WebSocket start?
With a normal HTTP request that asks for an upgrade. The server answers 101, and then the same connection carries messages.
?? Anna and Ben are on different servers. How does her message reach him?
Through a channel both servers know, or by looking up which server holds Ben's line.
?? Why store the message before delivering it?
If the server dies in between, the message is not lost and can be fetched later.
?? What are ping and pong for?
To notice dead lines, and to keep proxies from closing silent ones.
?? Why is a new server empty for a long time?
Because lines stay open for hours and the balancer only chooses when a new line is opened.
