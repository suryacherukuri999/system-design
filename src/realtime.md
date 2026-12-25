title: Real-time: how news reaches you by itself
sum: Five ways to get an update to a user, from "ask every few seconds" to an open line. When each one is right.
words: polling long polling server sent events sse websocket webhook push notification chat live updates pub sub heartbeat reconnect
---
HTTP has one rule: the client asks, the server answers. The server cannot simply call and say "you have a new message". So how do chats, live scores and maps work? There are five ways. We start with the simplest.

> ex: Waiting for a parcel|**Polling:** you walk to the door every 5 minutes and look. **Long polling:** you stand at the door until it comes. **SSE:** the postman has a pipe into your room and drops letters in. **WebSocket:** you are on the phone with the postman, both can speak. **Webhook:** you give the postman your office address, and he brings it there.

## 1. Polling: ask again and again
::seq Every 5 seconds the same question
Browser | Server
0>1: anything new?
1>0: no
wait 0: 5 seconds
0>1: anything new?
1>0: no
wait 0: 5 seconds
0>1: anything new?
1+>0: yes: "Anna: hi!"
::

Very easy, works everywhere. But most questions are wasted, and the news comes up to 5 seconds late. 100,000 users who ask every 5 seconds are **20,000 requests a second**, almost all for nothing.

Good for: a job status, a page that may be a minute old.

## 2. Long polling: ask, and the server waits
The server does not answer "no". It keeps the question open until there is something, or until about 30 seconds are over.

::seq The answer comes when there is news
Browser | Server
0>1: anything new?
wait 1: nothing yet, keep it open ...
1+>0: "Anna: hi!" || the moment it happens
0>1: anything new? || asks again at once
wait 1: ... 30 seconds, nothing
1>0: nothing
0>1: anything new?
::

News comes at once, and it is plain HTTP. But every message costs a new request, and a message that arrives between two requests must be kept for the user.

## 3. Server-Sent Events (SSE): a pipe from the server
One request, and the answer simply **never ends**. The server writes a line whenever something happens.

::seq One request, many messages
Browser | Server
0>1: GET /news, Accept: text/event-stream
1>0: 200 OK, the answer stays open
1>0: id: 1, data: goal, 1 : 0
1>0: id: 2, data: goal, 1 : 1
1x>0: id: 3, data: goal, 2 : 1
0!: connection lost
0=>1: GET /news, Last-Event-ID: 2 || the browser reconnects by itself
1+>0: id: 3, data: goal, 2 : 1 || nothing is missed
::

Only the server can send. For many things that is enough: live scores, share prices, notifications, and the AI answer that appears word by word. Browsers reconnect by themselves.

## 4. WebSocket: an open line for both
The first message is still HTTP. It asks: "may we change the language?" After that the connection is no longer HTTP. Both sides send small messages at any time.

::seq First the upgrade, then free talk
Browser | Server
0>1: GET /chat, Upgrade: websocket
1=>0: 101 Switching Protocols || from now on: WebSocket
---+ An open line in both directions
0>1: "hi Anna"
1>0: "Anna is typing"
1>0: "Anna: hello!"
0>1: "how are you?"
1~>0: ping || still there?
0~>1: pong || yes
::

- A message needs only 2 to 14 extra bytes, instead of hundreds of bytes of HTTP headers.
- **Ping and pong** (a **heartbeat**) every 30 seconds find dead connections, and stop routers from closing a quiet line.
- Your program must handle reconnecting itself.

## 5. Webhook: server calls server
This one is not for browsers. Another company calls an address of yours when something happens.

::seq A payment arrives
Your shop | Payment company
1: customer has paid
1=>0: POST https://shop.com/hooks/paid, signature: a91f.. || {"event": 551, "order": 42}
0: is the signature right? Is 551 new?
0+>1: 200 OK || answer quickly, do the work later
--- if there is no 200, it tries again: after 1 minute, 10 minutes, 1 hour ...
::

Three rules: **check the signature** (anybody could call that address), **expect doubles** (remember the event number), **answer at once** and do the work in the background.

## Side by side
::stack The five ways
cols: Way | Who sends | News arrives | Use it for
{bits0} **Polling** | Client asks | Late | Job status, slow data
{eth} **Long polling** | Client asks, server waits | At once | Old networks, plan B
{ip} **SSE** | Only the server | At once | Scores, notifications, AI text
{tcp} **WebSocket** | Both | At once | Chat, games, drawing together
{app} **Webhook** | Server to server | At once | Payments, partners
::

::flow Which one?
Who must be told?:hl@0,0
Another company's server:s@1,0 | Webhook:ok@2,0
A user's browser or app:s@0,1
May it be a minute old?:s@0,2 | Polling:ok@2,2
Does the user send a lot too?:s@0,3 | WebSocket:ok@2,3
SSE:ok@0,4
Who must be told? > Another company's server
Another company's server > Webhook
Who must be told? > A user's browser or app
A user's browser or app > May it be a minute old?
May it be a minute old? > Polling: yes
May it be a minute old? > Does the user send a lot too?: no
Does the user send a lot too? > WebSocket: yes
Does the user send a lot too? > SSE: no
::

If the app is **closed**, none of these work. Then you need a **push notification**, which goes through Apple or Google.

## Growing: which server has Anna?
With WebSockets a server is no longer stateless: it **holds** the open lines. Ben is connected to server 1, Anna to server 2. How does Ben's message get to Anna?

::flow A message bus connects the servers
Ben:c@0,0 | Server 1:s@1,0
Message bus (Redis or Kafka):q@1,1
Anna:c@0,2 | Server 2:s@1,2
Ben => Server 1: "hi Anna"
Server 1 => Message bus (Redis or Kafka): for Anna
Message bus (Redis or Kafka) => Server 2: Anna is mine
Server 2 => Anna: "hi Anna"
::

Each server listens on the bus for its own users (**publish and subscribe**). Or a small table says who is connected where: `anna = server 2`.

| Question | Usual answer |
| How many lines can one server hold? | 100,000 to 1,000,000, mostly a matter of memory |
| Does the load balancer cope? | Yes, if it allows long connections and has a long idle timeout |
| What happens on an update? | All lines of that server break. Clients must reconnect after a **random** wait, or they all come back in the same second |
| What if Anna is offline? | Save the message in the database first, then send. She gets it when she comes back |

## Do not lose a message
The line can break at any moment. So give every message a number that goes up.

::seq The client says where it stopped
Anna | Server
1>0: message 41
1>0: message 42
1x>0: message 43
0!: tunnel, no network
0=>1: I am back. My last one is 42
1+>0: message 43
1+>0: message 44
::

## The official words
| They say | It means |
| **Pub/sub** | One speaks into a channel, all listeners hear it |
| **Persistent connection** | A line that stays open |

!! For one-way updates I take SSE, it is plain HTTP and reconnects by itself. For chat I take WebSockets.
!! WebSocket servers hold state, so I connect them with a message bus and save messages before sending them.
!! After a restart clients reconnect with a random delay, so they do not all come at the same second.

?? Why does an AI chat use SSE and not a WebSocket?
Only the server sends a long stream after one question. SSE is enough, simpler, and works through normal HTTP.
?? What is wrong with polling every second?
Almost all requests bring nothing, and with many users they become a huge load.
?? What is the heartbeat for?
To notice dead connections, and to keep routers from closing a line that is quiet.
?? Your webhook handler takes 20 seconds. Why is that a problem?
The sender thinks it failed and sends the event again. Answer 200 at once and work in the background.
