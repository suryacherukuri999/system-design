title: Event-driven: say what happened, and others react
sum: Instead of calling five services one after the other, you announce one fact. How events differ from orders, what goes in them, and how to live with doubles, delays and disorder.
words: event driven architecture event command producer broker consumer thin event fat event choreography orchestration eventual consistency idempotent ordering outbox dual write schema evolution correlation id consumer lag dead letter
---
Anna buys a lamp. Now the stock must go down, an email must go out, the parcel must be packed, the points must be added, and the boss wants a report. If the order service calls all five one after the other, Anna waits for all of them. And if the email service is down, she cannot buy.

::seq The chain: everybody waits for everybody
Anna | Orders | Stock | Email | Points
0>1: buy
1>2: take one lamp
2>1: ok
1>3: send email
3=>1: down, error
1!: and now? Cancel the order because of an email?
1=>0: sorry, please try later
::

**Event-driven** turns this around. The order service only says: "**An order was placed.**" Whoever is interested listens.

::flow One announcement, many listeners
Orders:s@0,1 | Events:q@1,1
Stock:s@2,0 | Email:s@2,1 | Points:s@2,2
Orders > Events: "order placed"
Events > Stock
Events > Email
Events > Points
::

> ex: The school bell|The bell does not go to each class and say "now you go home, you eat, you have sports". It rings. Everybody knows what to do. And if a new class comes next year, nobody has to change the bell.

## A fact, not an order
::stack Two kinds of messages
cols: | Command | Event
{plain} Says | "Send this email!" | "Order 51 was placed"
{plain} Tense | Please do it | It has happened
{plain} Who receives it | Exactly one, who should do it | Anyone, or nobody
{plain} Can it be refused? | Yes | No, it is already true
{plain} The sender knows the receiver? | Yes | **No**
::

This is the heart of the matter: the sender does not know who listens. If tomorrow a team wants to look for fraud, it simply listens too. The order service is not changed.

## What stands in the event?
::note A thin one: only "look it up"
{ "type": "order_placed", || what happened
"id": "ev-9001", || its own number, to notice doubles
"order": 51 } || the rest you ask for
::

::note A fat one: everything you need
{ "type": "order_placed", || what happened, as before
"id": "ev-9001", "order": 51, || as before
"customer": 7, "items": ["lamp"], || **who**, and **what**
"total": 30, "at": "2026-05-02T10:00Z" } || how much, and when
::

| | Thin | Fat |
| Size | Small | Larger |
| Listener must ask back | Yes, and Orders must be up | No |
| Data in it may be old | No | Yes, it shows that moment |

Most teams send the important facts along, but not everything.

## Queue or stream?
In a [queue](queues.html) a message is gone after it was done. In a stream ([Kafka](kafka.html)) all events stay in order for days or years, each listener has its own bookmark, and a new one can start at the very beginning. For "many listeners, and later perhaps more" take a stream.

## What you gain
- Anna gets her answer after 50 ms, not after 2 seconds.
- If Email is down for an hour, the events wait. Afterwards it works through them. Nobody notices.
- Each part grows on its own.
- New listeners need no change in the old parts.

::lanes Email is down, the shop goes on
x: 10:00, 10:20, 10:40, 11:00, 11:20
lane Orders :: 0-4 takes orders all the time:ok
lane Email :: 0-1 sends:ok; 1-2.6 down:hot; 2.6-3.4 catches up:warm; 3.4-4 sends:ok
::

## What it costs
### Not everything is true at the same moment
For a second there is an order, but the points are not there yet. So the page must be honest: "Your points will arrive soon." And what **must** be sure before you say yes (is there a lamp left?) is still asked directly.

### Twice
Events normally come **at least once**. So each listener remembers the numbers that it has seen, or does things that do no harm twice. See [delivery promises](delivery-semantics.html).

### In the wrong order
"Order cancelled" may arrive before "order placed". Give all events of one order the same key, then they stay in one line, one behind the other. And add a version: an older one than the one you know is ignored.

### Saved but not said
The order is in the database, and right then the program dies, before it could send the event. Nobody hears of the order. The cure is the [outbox](outbox.html): write the event into a table in the same transaction, and let a helper send it.

### One that always fails
After some tries put it aside, into the [dead letter queue](dead-letter-queues.html), and look at it later.

### The shape changes
Someone wants to rename `total` to `amount`. Twenty listeners break. So: **adding** is fine, **renaming or removing** is not. For a big change send a second kind of event for a while.

## Who leads the dance?
If several steps must follow each other, there are two ways.

::flow Choreography: each one reacts to the one before
Orders:s@0,0 | Payment:s@1,0 | Shipping:s@2,0
Orders > Payment: placed
Payment > Shipping: paid
::

::flow Orchestration: one leader tells everybody
Leader:hl@1,0
Stock:s@0,1 | Payment:s@1,1 | Shipping:s@2,1
Leader > Stock: 1
Leader > Payment: 2
Leader > Shipping: 3
::

::stack Which one?
cols: | Each reacts | One leads
{plain} Good | Loose, no centre | You see the whole way in one place
{plain} Bad | After ten steps nobody knows the whole way | The leader must know all, and must not fail
{plain} Take it for | 2 to 3 steps, side effects | Long ways with money, see [saga](saga.html)
::

## Finding out what happened
A click causes 8 events in 5 services. To follow it, the first service makes up a number (**correlation id**), and everybody copies it into their events and logs. Searching for this number shows the whole story.

And watch the **lag**: how many events are waiting for a listener? If the number only grows, the listener is too slow.

## When?
**Yes:** one thing causes many others, work can happen a bit later, there are bursts, new listeners will come.

**No:** you need the answer right now ("is this password correct?"), or the whole thing is a small program with three functions.

## The official words
| They say | It means |
| **Producer, consumer** | Who tells the news, and who listens |
| **Event broker** | The post office in the middle, like Kafka |
| **Eventual consistency** | The others are right a little later |
| **Idempotent consumer** | A second copy of the same news changes nothing |
| **Dual write problem** | Saving and telling are two steps, and the second may fail |
| **Schema evolution** | New fields without breaking old listeners |

!! A command tells one receiver what to do. An event says what has happened, and the sender does not know who listens.
!! I gain speed and independence, and pay with "a bit later", doubles and disorder.
!! Every listener must cope with the same event twice, and saving plus sending is done with an outbox.
?? "Send the invoice" and "Invoice was sent": which is the event?
"Invoice was sent". It is a fact in the past.
?? Email is down for an hour. What happens to the orders?
Nothing. The events wait, and Email works through them later.
?? Why can the thin event be a problem?
The listener must ask back, so the sender must be up, and many listeners ask at once.
?? How do you keep "placed" before "cancelled"?
The same key for all events of one order, so they stay in one line, plus a version number.
?? What is a correlation id?
One number for the whole story, copied into every event and log line, so you can follow it through all services.
