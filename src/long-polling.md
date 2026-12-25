title: Long polling: ask, and wait for the answer
sum: The browser asks "anything new?", and the server simply does not answer until there is something. The oldest trick for live news, and still useful.
words: long polling short polling polling hanging get timeout empty response reconnect backoff jitter cursor last event id pub sub missed events comet notification
---
With normal [HTTP](http.html) only the browser can start. So how does it hear about news? The simple idea is to ask again and again. The better idea is to ask once and wait.

> ex: Is the pizza ready?|Short polling: you call every ten seconds. "Ready?" "No." "Ready?" "No." Long polling: you call once, and the baker says "stay on the line". When the pizza comes out of the oven, he says "now!" and hangs up. Then you call for the next one.

## First the simple way: short polling
::seq Ask every 5 seconds. Most of the calls are for nothing
Browser | Server
0>1: anything new?
1>0: no
wait 0: 5 seconds
0>1: anything new?
1>0: no
wait 0: 5 seconds
0>1: anything new?
1+>0: yes, a message! || it was already there for 4 seconds
::

You can only choose between two bad things:

::stack How often shall it ask?
cols: | Every second | Every 30 seconds
{plain} You see the news after | 0.5 s on average | 15 s on average
{plain} 100,000 open pages make | 100,000 requests per second | 3,300 requests per second
{plain} And most answers are | "no" | "no"
::

## Long polling: the server keeps the line open
::seq The server answers only when there is something to say
Browser | Server
0>1: anything new after message 41?
1: nothing yet. I keep the request
wait 1: 18 seconds
1: message 42 arrives
1+>0: message 42 || at once
0>1: anything new after message 42?
1: nothing yet. I keep the request
::

Nothing special is needed: it is a normal request with a slow answer. It works through every proxy, in every browser.

::lanes The same minute, seen from both sides
x: 0, 10 s, 20 s, 30 s, 40 s, 50 s, 60 s
lane Short :: 0-0.6 no:hot; 1-1.6 no:hot; 2-2.6 yes:ok; 3-3.6 no:hot; 4-4.6 no:hot; 5-5.6 no:hot
lane Long :: 0-1.8 waiting, then news:ok; 1.8-4.8 waiting, nothing for 30 s:cool; 4.8-6 waiting:cool
::

## When nothing happens: the timeout
A request cannot hang forever. A [load balancer](load-balancers.html) or proxy in between cuts silent lines, often after 60 seconds. So the server itself ends it before that, with an empty answer, and the browser asks again at once.

::steps Set the times like stairs, the shortest inside
Server answers "nothing" after | 30 seconds
The browser gives up after | 35 seconds
The load balancer cuts after | 60 seconds
::

If the balancer cuts first, the browser sees an error instead of a friendly "nothing".

## Do not lose anything in between
Between two requests there is a small gap. What if a message arrives exactly then? That is why the browser always says **what it has seen last**:

::seq The number closes the gap
Browser | Server
1+>0: message 42
1: message 43 arrives, and nobody is on the line
0>1: anything new after 42?
1+>0: yes, 43 || found at once in the stored list
::

So the server needs the last messages in a store, not only "who is on the line".

::steps What the server does with each request
Who is it, and may they see this? | Like for every request
Is there already something newer than the number? | Answer at once
Nothing there? Keep the request, with a note "wakes up for user 7" | It costs a little memory, no processor time
News for user 7 comes | Wake the request and answer
30 seconds are over | Answer "nothing"
::

> tip: Do not use one thread per waiting request|10,000 waiting browsers would need 10,000 sleeping threads. Use a server that waits without a thread for each one ([event loop](computer-basics.html)).

## With many servers
Anna's request hangs on server 2. The message for her is written on server 1. How does server 2 hear about it?

::flow Every server listens to the same news channel
Ben:c@0,0 | Server 1:s@1,0
Anna, waiting:c@0,2 | Server 2:s@1,2
News channel:q@2,1 | Messages:db@2,0
Ben > Server 1: "hi"
Server 1 > Messages
Server 1 > News channel
News channel > Server 2
Server 2 +> Anna, waiting: "hi"
::

First **store**, then **tell the channel** ([pub/sub](pub-sub.html)). If the telling fails, Anna still finds the message with her next request.

## When the server comes back
The server restarts. 50,000 browsers lose their line in the same second and ask again in the same second. The new server is flooded. So each browser waits a moment before it tries again: 1 second, then 2, 4, 8, up to 30, and **a bit of luck** added to each pause.

::cells When do ten browsers come back?
row No luck added: 10 at 1.0 s:hot
row With luck: 2 at 0.4:ok, 3 at 0.7:ok, 3 at 1.1:ok, 2 at 1.5:ok
::

## When is it the right choice?
| Good | Better take something else |
| News that comes now and then: "your report is ready" | Many news per second: each one needs a new request. Take [SSE](server-sent-events.html) |
| Everything in between is old and only knows plain HTTP | Both sides talk a lot: [WebSocket](websockets.html) |
| A quick solution without new parts | |

## The official words
| They say | It means |
| **Held request** | The server keeps the question open until there is news |
| **Cursor (last seen id)** | The place up to which the phone has everything |
| **Backoff, jitter** | Wait longer after each failure, plus a little chance |

!! With long polling the server holds the request until there is news or about 30 seconds are over.
!! The client always sends the number of the last thing it saw, so nothing gets lost between two requests.
!! After a restart all clients come back at once, so they wait with growing pauses and a random part.
?? What is the difference between short and long polling?
Short: ask every few seconds and mostly hear "no". Long: ask once, and the server answers when there is news.
?? Why does the server answer "nothing" after 30 seconds?
Because proxies and load balancers cut silent lines. It is better to end it in a clean way.
?? How do you avoid losing a message that arrives between two requests?
The browser sends the number of the last message, and the server looks into the stored list first.
?? Why is a random part added to the pause before trying again?
Otherwise all clients come back in the same moment and flood the server.
?? When is long polling a bad choice?
When there are many news per second. Every single one costs a new request.
