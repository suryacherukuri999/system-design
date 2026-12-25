title: Server-sent events: the server keeps talking
sum: One request, and an answer that never ends. How prices, scores and AI answers flow into a page, and what happens when the line breaks.
words: sse server-sent events eventsource text/event-stream last-event-id retry reconnect stream one way push heartbeat backpressure slow client draining redis pub sub kafka token streaming ai chat http/2
---
Many pages only need to **listen**: a price, a score, the progress of a long job, the words of an AI answer. For that there is a very simple tool inside plain HTTP: the server gives an answer and just does not finish it.

> ex: The radio|You turn on the radio and choose a station once. From then on it plays. You do not call the studio for each song, and you cannot talk back. SSE is a radio for your page.

## One request, many answers
::seq Football scores
Browser | Server
0>1: GET /scores
1>0: 200, type: event stream || and the line stays open
1>0: 0 : 0
wait 1: 12 minutes
1>0: 1 : 0
wait 1: 30 minutes
1>0: 1 : 1
::

In the browser it takes three lines:

```
const news = new EventSource("/scores");
news.onmessage = (e) => { score.textContent = e.data; };
// that is all: it also connects again by itself after a break
```

And what goes over the wire is plain text that you can read:

::note One event. An empty line ends it
id: 57 || the place in the stream, for coming back later
event: goal || the kind of news (you may leave it out)
data: {"home": 1, "away": 1} || the news itself
retry: 3000 || after a break, wait 3 seconds
::

## The line breaks. What now?
Phones go through tunnels. The good news: the browser connects again **by itself**, and tells the server which event it saw last.

::seq Coming back without missing a goal
Browser | Server
1>0: event 57, score 1 : 1
0!: tunnel: the line is gone
1: event 58, score 2 : 1. Nobody hears it
0>1: GET /scores, Last-Event-ID: 57
1+>0: event 58, score 2 : 1 || sent afterwards
1>0: event 59, score 3 : 1
::

For this the server must keep the last events for some minutes. If it cannot, it sends the whole current state at the start.

## With many servers
::flow News come in once and go out to everybody
Score service:s@0,1 | News channel:q@1,1
SSE server 1:hl@2,0 | SSE server 2:hl@2,2
50,000 browsers:c@3,0 | 50,000 more:c@3,2
Score service > News channel
News channel > SSE server 1
News channel > SSE server 2
SSE server 1 > 50,000 browsers
SSE server 2 > 50,000 more
::

- **Redis pub/sub** as the channel: very quick, but who is not listening at that moment misses it.
- **[Kafka](kafka.html):** keeps the events, so a server that restarts can read what it missed.

## Slow listeners
A phone with a bad connection cannot take 50 events per second. The unsent ones pile up in the memory of your server. Decide what to do **before** it happens:

::stack Four ways to treat a slow listener
cols: Way | Good for
{tcp} Keep up to 100 events, then see below | Short hiccups
{ip} Send only the newest state | Prices, scores: the old price is worthless anyway
{app} Throw away the oldest | Live charts
{eth} Close the line, let the browser come back | When nothing may be missing: it reads from its last id
::

## Quiet lines get cut
If nothing is said for a minute, proxies in between think the line is dead. So send a tiny sign of life every 15 to 30 seconds. A line that starts with a colon is ignored by the browser:

```
: still here
```

And two settings that people forget: the proxy must not **collect** the answer before passing it on (buffering off), and it must allow long lines.

> note: Six lines at most|With old HTTP/1.1 a browser opens only six connections to one address. Seven open tabs with SSE, and the seventh hangs. With HTTP/2 all of them share one connection, and the problem is gone.

## Updating the servers
You cannot just switch off a server that holds 50,000 open lines. Let it take no new ones, and close the old ones slowly over some minutes. The browsers come back by themselves and land on the new servers.

::plot Emptying a server gently
x: minutes
y: open lines, thousands
xt: 0, 2, 4, 6, 8, 10
yt: 0, 10, 20, 30, 40, 50
line Old server: 0 50, 2 40, 4 30, 6 19, 8 9, 10 0
line New server [good]: 0 0, 2 10, 4 20, 6 31, 8 41, 10 50
::

## The famous example: AI answers
A language model needs perhaps 20 seconds for a long answer, but the first word is ready after half a second. With SSE you read while it writes:

::lanes The same answer, with and without a stream
x: 0, 5 s, 10 s, 15 s, 20 s
lane All at the end :: 0-4 you look at an empty page:hot
lane With SSE :: 0.1-4 you read along, word by word, from the first half second on:ok
::

One small thing: `EventSource` can only send a GET without own headers. A chat needs a POST with a long text. So these apps read the same format with `fetch` instead.

## SSE or something else?
| | SSE | [Long polling](long-polling.html) | [WebSocket](websockets.html) |
| Direction | Server to browser | Server to browser | Both |
| New request for each event | No | Yes | No |
| Comes back by itself | Yes, built in | You write it | You write it |
| Works through old proxies | Mostly | Yes | Sometimes not |
| Take it for | Scores, progress, AI words | Rare news | Chat, games |

The browser can still talk to the server while an SSE line is open: with a normal POST. For many apps this is all they need.

## The official words
| They say | It means |
| **text/event-stream** | The content type of this never-ending answer |
| **Heartbeat** | A small sign of life, so that nobody closes the silent line |
| **Backpressure** | A slow reader cannot keep up, so its messages pile up at the server |
| **Connection draining** | Before an update, the lines are moved away slowly |

!! SSE is one HTTP request with an answer that never ends. It is the simplest choice when only the server has news.
!! Reconnecting is built in: the browser sends the id of the last event, and the server sends what was missed.
!! I decide early what to do with slow listeners: newest state only, drop old ones, or close the line.
?? In which direction does SSE work?
Only from the server to the browser. The browser sends with normal requests.
?? What does the browser do when the line breaks?
It connects again by itself and sends the last event id it saw.
?? Why send a sign of life every 20 seconds?
Because proxies close connections that are silent for too long.
?? Why do AI chats like SSE?
Words come out one after the other. The user reads from the first half second on instead of waiting for the end.
?? What happens to a server's memory when a listener is slow?
Unsent events pile up. You need a limit and a rule for what to throw away.
