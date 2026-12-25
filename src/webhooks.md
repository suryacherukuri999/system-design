title: Webhooks: "do not call us, we call you"
sum: Another company tells your server that something happened. How to receive such calls safely, and how to send them if you are that company.
words: webhook callback http post event signature hmac replay timestamp retry backoff duplicate event id idempotent queue ordering version dead letter stripe github provider consumer fanout ssrf
---
A customer pays with a bank transfer. The money arrives some hours later at the payment company. How does your shop hear about it? Asking every minute for every open order is silly. Better: you leave an address, and they call it.

> ex: The repair shop|You bring your bicycle and leave your phone number. You do not call every hour. They ring when it is done. The number is your **webhook address**.

## The way of a webhook
::seq First once the address, then a call for each event
Your shop | Payment company
0>1: when a payment succeeds, call https://shop.com/hooks/pay
wait 0: hours later
1>0: POST /hooks/pay {"id": "ev_91", "type": "paid", "order": 51}
0+>1: 200 OK || "got it"
::

It is just a normal HTTP request in the other direction: now **they** are the client and **you** are the server.

::note What is inside such a call
X-Event-Id: ev_91 || the number of this event, the same at every retry
X-Timestamp: 1782907200 || when it was sent
X-Signature: 5d41... || the seal, see below
{"type": "paid", "order": 51} || what happened
::

## Three things that surely happen
### 1. The same event comes twice
Your server did the work, but the "200 OK" got lost. So they send it again. That is right! It only means that you must be ready:

::seq Remember the numbers you have seen
Payment company | Your shop | Table "events"
0>1: ev_91: order 51 is paid
1>2: write ev_91
2+>1: new
1: send the goods
1x>0: 200 OK
0>1: ev_91: order 51 is paid || again
1>2: write ev_91
2=>1: already there
1+>0: 200 OK || and nothing else
::

This is [idempotency](idempotency.html), with the event number as the key.

### 2. They come in the wrong order
"Order shipped" may arrive before "order paid". Do not trust the order of arrival. Two cures:

- Each event carries a version number. Ignore what is older than what you have.
- Or take the event only as a **knock on the door**, and ask their API: "how is order 51 now?" Then you always have the newest state.

### 3. Your server is down
They try again: after 1 minute, 5 minutes, 30 minutes, some hours, for up to some days. So a short break loses nothing. After that they give up. For this case run a program every night that asks for everything you might have missed.

## Answer first, work later
They wait only some seconds for your answer. If you first make an invoice, send a mail and call the warehouse, they think it failed and send again.

::flow Say "got it" at once, and do the work behind
Payment company:x@0,0 | Hook server:hl@1,0 | Queue:q@2,0
Payment company#2:x@0,1 | Mail, invoice, stock:w@1,1 | Worker:s@2,1
Payment company > Hook server: POST
Hook server +> Payment company#2: 200, in 20 ms
Hook server > Queue
Queue > Worker
Worker > Mail, invoice, stock
::

::steps The small job of the hook server
Check the seal | Wrong: 401, stop
Write the event down | On a queue or into a table, so that it survives a crash
Answer 200 | Done. Everything else happens behind it
::

## Is it really them?
Your address is open to the whole internet. Anybody could send "order 51 is paid". So both sides share a secret, and every call carries a seal made with it (an HMAC, see [checksums](checksums.html)).

::seq A forged call and an old one
Payment company | Your shop | Cheater
0>1: event, time, seal
1: I calculate the seal with our secret: it fits
1+>0: 200
2>1: "order 99 is paid", some seal
1=>2: 401: the seal does not fit
2>1: the real call from yesterday, once more
1=>2: 401: the time is older than 5 minutes
::

Three details that often go wrong:
- Calculate over the **raw body**, exactly as it came. If your framework first turns it into an object and back, a space changes and nothing fits.
- Compare in constant time (a ready function exists), so nobody can guess the seal letter by letter.
- Put the **time** into the seal, otherwise an old true call can be sent again.

## When you are the one who sends
::flow The sending side
Your services:s@0,0 | Outbox table:db@1,0 | Queue per customer:q@2,0
Customer A:ok@0,1 | Sender:hl@2,1
Customer B, down:bad@0,2 | Given up, please look:w@2,2
Your services > Outbox table
Outbox table > Queue per customer
Queue per customer > Sender
Sender +> Customer A
Sender => Customer B, down
Sender ~> Given up, please look: after 3 days
::

- Write the event in the **same transaction** as the change itself, or you lose some ([outbox](outbox.html)).
- **One slow customer must not stop the others.** Own queue or at least own limits for each, and a short timeout.
- Show the customer a page with all tries, and a button "send again".
- Never call addresses inside your own network, even if a customer types one in ([SSRF](security.html)).

## Webhook or something else?
| You want | Take |
| Another company tells your **server** something | Webhook |
| Your server tells a **browser** something | [SSE](server-sent-events.html) or [WebSocket](websockets.html). A browser has no address |
| Your own services tell each other something | A [queue](queues.html). It is safer and in your hands |
| You cannot be reached from outside | Ask regularly (polling) |

## The official words
| They say | It means |
| **Callback URL** | The address that you give them |
| **Provider, consumer** | The one who calls, and the one who is called |
| **HMAC signature** | The seal made with a shared secret |
| **Replay attack** | Somebody sends an old, genuine message once more |
| **Retry with backoff** | They try again, and wait longer each time |
| **Dead letter queue** | The place for calls that never got through |

!! A webhook is an HTTP request in the other direction: they call my address when something happens.
!! I check the signature, store the event, answer 200 at once, and do the work behind a queue.
!! Events come at least once and in any order, so I remember their ids and look at versions.
?? Why does the same webhook sometimes arrive twice?
The answer "200" was lost or came too late, so the sender tried again.
?? Why should the work not be done inside the request?
The sender waits only a few seconds. If it takes longer, it counts as a failure and comes again.
?? How do you know that a call is genuine?
By a signature made with a shared secret over the raw body and the time.
?? Why is the time part of the seal?
So that a real call cannot be recorded and sent again later.
?? "Shipped" arrives before "paid". What do you do?
Compare version numbers, or ask the other side's API for the current state.
