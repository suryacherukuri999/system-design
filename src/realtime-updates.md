title: Telling people at once: live updates
sum: Two halves of the problem. How the phone stays connected, and how the news finds the right server among hundreds. Plus lost messages and the storm after a crash.
words: real time updates push short polling long polling server-sent events sse websocket last-event-id eventsource upgrade stateful connection server gateway tier connection registry presence redis pub/sub channel room routing sequence number catch up heartbeat reconnect storm exponential backoff jitter push notification apns fcm draining file descriptors event loop
---
The web works like this: the phone asks, the server answers. But what if something happens **on the server**? Ben writes to Anna. The server knows it. Anna's phone does not, because it has not asked.

::flow Two halves, solve both
Ben:c@0,0 | Message service:s@1,0 | Which server?:hl@2,0 | Server 7:s@2,1 | Anna:c@1,1
Ben > Message service
Message service > Which server?
Which server? > Server 7: half 2
Server 7 +> Anna: half 1
::

1. **How does the phone stay in contact with a server?**
2. **Among 300 servers, how does the news find the one that has Anna?**

Many people talk only about the first half in the interview. The second one is the more interesting.

## Half 1: how the phone stays in contact
> ex: Waiting for a parcel|You go to the door every two minutes and look (polling). You ask the postman and he waits with you until it comes (long polling). You leave the radio on (SSE). You have a phone line open and both can talk at any time (WebSocket).

::seq Asking again and again
Phone | Server
0>1: anything new?
1=>0: no
wait 0: 2 seconds
0>1: anything new?
1=>0: no
wait 0: 2 seconds
0>1: anything new?
1+>0: yes, a message
::

One million phones that ask every 2 seconds are **500,000 requests per second**, and nearly all answers are "no". Every 30 seconds: only 33,000, but the news is up to 30 seconds late.

::stack Four ways ([more](realtime.html))
cols: Way | Direction | How late | Costs | Good for
{plain} Ask regularly | Phone asks | Up to the pause | Many empty requests | "Is my export ready?"
{plain} [Long polling](long-polling.html) | Phone asks, server waits | Hardly | One request per message | Old networks that allow nothing else
{good} [SSE](server-sent-events.html) | Only server to phone | Hardly | Small | Scores, alarms, AI answers word by word
{ip} [WebSocket](websockets.html) | Both | Hardly | A few bytes | Chat, games, writing together
::

::flow How to choose
Some seconds late is fine?:p@0,0 | Ask regularly:ok@0,1 | Does the phone send much?:p@1,0 | WebSocket:ok@2,0 | SSE:ok@1,1
Some seconds late is fine? > Ask regularly: yes
Some seconds late is fine? > Does the phone send much?: no
Does the phone send much? > WebSocket: yes
Does the phone send much? > SSE: no
::

Say the reason too: "SSE, because the news goes only one way, and the browser connects again by itself."

## Half 2: finding Anna among 300 servers
A normal request can go to any server. An open connection cannot: Anna hangs on **server 7**, and only server 7 can reach her.

So we split the work. Some servers only **hold connections**. The others do the thinking:

::flow Holders and thinkers
Anna:c@0,0 | Ben:c@0,1 | Holder 7:s@1,0 | Holder 1:s@1,1 | Message service:hl@2,1 | Database:db@2,0
Anna <> Holder 7
Ben <> Holder 1
Holder 1 > Message service: from Ben
Message service > Database: save first
::

**How many holders?** One can keep about 50,000 connections or more. A waiting connection needs hardly any processor, but memory and an open file. For 15 million people online: 15,000,000 / 50,000 = **300**.

Now, how does Ben's message get to holder 7?

### Way A: a list
::seq Look into the list
Holder 7 | List in Redis | Message service
0>1: Anna is with me (valid 60 s)
2>1: where is Anna?
1+>2: holder 7
2>0: message for Anna
::

Holder 7 repeats its note every 30 seconds. If it dies, the note runs out by itself, and nobody sends to a dead server.

### Way B: a radio channel
::flow Everybody who listens gets it
Message service:s@0,0 | Channel anna:q@1,0 | Holder 7:s@2,0 | Score service:s@0,1 | Channel match 88:q@1,1 | Holder 1:s@2,1 | Holder 3:s@2,2
Message service > Channel anna
Channel anna > Holder 7
Score service > Channel match 88
Channel match 88 > Holder 1
Channel match 88 > Holder 3
::

When Anna connects, holder 7 starts to listen to the channel `anna`. Who sends, need not know where she is. With [pub/sub](pub-sub.html), groups are easy: one goal is published **once**, and every holder that has fans of this match gets it and tells its own people.

::stack Which one?
cols: Point | List | Channel
{plain} Must the sender know the server? | Yes, it looks it up | No
{good} Groups | One look for each member | One message for all
{plain} You must take care of | The list, when people come, go, move | Who listens to what
{ip} Good for | Very large systems, more control | Most cases, and most interviews
::

## And if Anna is not there at this moment?
Phones go through tunnels. Redis channels do not keep anything: who does not listen now, gets nothing. So the most important rule:

> tip: First save, then send|Write the message into the database, with a number that grows: 1, 2, 3... Only then send it live. The live way is for speed, the database is for safety.

::seq Back from the tunnel
Anna | Holder | Database
0>1: I am back. My last one was 41
1>2: everything after 41
2+>1: 42, 43, 44
1+>0: 42, 43, 44
1>0: 44 || also arrives live
0: I have 44 already, ignore it
::

- **Both sides knock** every 30 seconds ([heartbeat](heartbeats.html)). Otherwise a dead connection looks just like a quiet one.
- **App in the background?** The phone cuts all connections to save the battery. Then use the push service of Apple or Google, and let the app fetch the rest when it opens ([notifications](design-notifications.html)).

## The storm after a crash
A holder with 50,000 people dies. All 50,000 connect again **in the same second**, and all ask for what they missed. The next server falls over, now it is 100,000.

::plot 50,000 people come back
x: seconds after the crash
y: thousand new connections per second
xt: 0=0, 2=2, 10=10, 20=20
yt: 0=0, 50=50
line All at once [hot]: 0 0, 0.5 50, 1 50, 1.5 0, 20 0
line Random wait [good]: 0 2.5, 20 2.5
mark 8 2.5 a: 2,500 a second, for 20 seconds
::

The cure is in the app: wait a **random** time before connecting, and longer after each failure: up to 1 second, up to 2, up to 4, up to 8 ([backoff and jitter](retries-breakers.html)).

The same happens when you bring out a new version. So send people away from a server slowly, over some minutes, not all at once.

## The official words
| They say | It means |
| **EventSource, Last-Event-ID** | The part in the browser for SSE, and where it had stopped |
| **Upgrade** | The call that turns HTTP into a WebSocket |
| **Connection gateway** | The servers that only hold the open lines |
| **Connection registry** | The list of who hangs on which server |
| **Presence** | Who is online now |
| **APNs, FCM** | The post services of Apple and Google for phones that sleep |
| **Connection draining** | Old servers let their people go slowly |
| **Thundering herd** | After a break all come back in the same second |

## In the interview
::steps Say it in this order
Ask | Which direction? How fast? How many online at once? May something be lost?
Half 1 | Polling, SSE or WebSocket, and **why**
Half 2 | Holders, and a list or channels
Nothing lost | Save first, numbers, catch up after a break
Large | How many holders, slow restarts, a random wait before connecting again
::

!! There are two parts: the transport between client and server, and routing the update to the server that holds the connection.
!! I persist the message with a sequence number first and then push it. After a reconnect the client asks for everything after its last number.
!! After a crash the clients come back with growing, random pauses. So the next server is not run over by all of them at once.

?? Why can the server not simply send something to the phone with normal HTTP?
In HTTP an answer needs a question. Without an open connection from the phone, the server has no way in.
?? When is SSE better than a WebSocket?
When the news goes only from the server to the phone. It is normal HTTP, and the browser connects again and tells its last number by itself.
?? Ben is on holder 1, Anna on holder 7. How does the message get there?
Holder 7 listens to Anna's channel, or it has written into a list that Anna is with it.
?? The phone was in a tunnel for a minute. How does it get the missing messages?
It sends the number of its last message, and the server reads all later ones from the database.
?? Why may a message arrive twice, and what do you do?
Once live and once from the catch-up. The phone ignores numbers that it already has.
