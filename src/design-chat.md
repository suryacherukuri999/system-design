title: Design a chat like WhatsApp
sum: How a message reaches the other phone in under a second, what happens when it is switched off, and where the grey and blue ticks come from.
words: design whatsapp messenger slack chat system interview websocket connection server presence delivery receipt group message fan out offline push notification sequence number end to end encryption
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} Send a message to one person | Arrives in under half a second
{plain} Groups of up to 1,000 people | Nothing gets lost, right order in each chat
{plain} One tick, two ticks, blue ticks | Works also if the other phone is off
{plain} See who is online | 500 million people per day
::

Left out for now: calls, stories, payment.

## Rough numbers
::steps Four sums
Messages per day | 500 million × 40 | 20 billion
Per second | 20 billion / 100,000 | 200,000
At the peak | times 3 | 600,000
Space | 20 billion × 100 bytes | 2 TB a day
::

Very many writes, small messages, always asked by chat. And about 100 million phones are connected **at the same moment**.

## Why not normal requests?
With HTTP the phone would have to ask every second "is there something new?" So it keeps a line open: a [WebSocket](realtime.html). Through it the server can speak at any time.

::flow First drawing
Anna's phone:c@0,0 | Chat server 1:s@1,0
Who is where? (Redis):cache@2,1
Ben's phone:c@0,2 | Chat server 2:s@1,2
Messages:db@3,1
Anna's phone <> Chat server 1
Ben's phone <> Chat server 2
Chat server 1 > Who is where? (Redis)
Chat server 1 > Chat server 2: for Ben
Chat server 1 > Messages
::

One server holds about 100,000 open lines, so for 100 million phones we need about **1,000 chat servers**. They remember nothing except the open lines.

## Sending one message
::seq Anna writes to Ben, both are online
Anna | Server 1 | Server 2 | Ben
0>1: "Lunch?" (own number a1)
1: gives it number 58 in this chat, saves it
1+>0: saved, one tick
1: Redis: Ben is on server 2
1>2: message 58 for Ben
2>3: "Lunch?" (58)
3>2: received 58
2>1: Ben has 58
1+>0: two ticks
3>2: read up to 58
2>1: Ben has read 58
1+>0: blue ticks
::

- **First save, then deliver.** The tick is a promise: from now on it cannot get lost.
- **Anna's own number (a1)** is there for a repeat. If the tick does not come, her phone sends a1 again, and the server notices: I have that already ([idempotency](retries-breakers.html)).
- **Number 58** comes from a counter for each chat. So the order is the same for everybody, without trusting [clocks](clocks-order.html).

## Ben's phone is off
::seq The message waits
Anna | Server 1 | Push service | Ben
0>1: "Lunch?"
1: saves it as 58
1+>0: one tick
1: Redis: Ben is not connected
1>2: "Ben has a new message"
2~>3: small push notification
wait 3: later, phone on
3>1: I have everything up to 55
1>3: 56, 57, 58
1+>0: two ticks
::

The trick: Ben's phone always says the last number it has. Then it does not matter what went wrong before. It simply gets everything after that.

## Where are the messages stored?
Many writes, always the question "the newest of this chat": a [wide-column store](cassandra-dynamo.html).

::tables The key does all the work
[messages] chat_id = where, number = order, sender, text
chat 7, 56, Anna, Are you there?
chat 7, 57, Anna, Hello?
chat 7, 58, Anna, Lunch? !ok
::

And one small table for each person: which chats do I have, and up to which number have I read? "3 unread" is then simply 58 minus 55.

## Groups
Anna writes into a group of 500 people. Do we store it 500 times?

::stack Two ways
cols: | Copy for everybody (on writing) | Store once (on reading)
{plain} Writing | 500 writes | 1 write
{plain} Reading | Very simple: look into my box | Ask for each chat
{good} Good for | Small groups | Large groups and channels
::

Our choice: store the message **once** per chat, and only send the news to all who are online. Who was offline asks later with their last number, exactly as before.

::flow One message, 500 receivers
Anna:c@0,0 | Chat server:s@1,0 | Messages, once:db@2,0
Group queue:q@1,1 | Sender workers:s@2,1
Chat servers, 390 people:s@3,0
110 offline, push:x@3,2
Anna > Chat server
Chat server > Messages, once
Chat server > Group queue
Group queue > Sender workers
Sender workers > Chat servers, 390 people
Sender workers > 110 offline, push
::

It sends to each **server** only once, with a list of the people there. For 390 people that saves little, because they sit on about 320 of our 1,000 servers. But in a channel with a million people it is 1,000 messages instead of a million.

## "Online" and "last seen"
Each phone sends a small sign every 30 seconds. In Redis we write "Ben is here" with an end after 60 seconds. If no sign comes, the entry disappears by itself.

::lanes One lost sign does not make Ben offline
x: 0, 30 s, 60 s, 90 s, 120 s, 150 s, 180 s
lane Signs :: 0-0.5 yes:ok; 1-1.5 yes:ok; 2-2.5 lost:hot; 3-3.5 yes:ok
lane Shown as :: 0-5 online:ok; 5-6 offline:dim
::

Do not tell all 300 contacts at every change. Only ask when somebody opens the chat with Ben.

## Photos
A photo never goes through the chat server. The phone puts it directly into [object storage](file-storage.html) and then sends a normal small message with the link in it.

## Nobody else may read it
With **end-to-end encryption** only the two phones have the keys. The server only passes on closed envelopes. The price: the server cannot search in the messages, and a new phone needs the old history from a backup.

## The weak places
| What happens? | What do we do? |
| A chat server dies | 100,000 phones connect again, each after a random moment, and ask for everything after their last number |
| The "who is where" list is wrong | The message was saved. Ben gets it at the next contact |
| New version of the servers | Take one after another out, send its phones gently to others |
| New Year's Eve | Ten times more messages. The queue catches it, ticks come a little later |

## The official words
| They say | It means |
| **Presence** | Who is online now |
| **Delivery receipt, read receipt** | It arrived, and it was read |
| **Fan out** | One message goes to all in the group |
| **Sequence number** | A counter in each chat, so that the order is clear |
| **Session registry** | The list of who hangs on which server |
| **Offline sync (inbox)** | What waits for a phone that was off |

!! The line is a WebSocket, and a small list in Redis says who is connected to which server.
!! I save first and deliver afterwards. Each chat has its own counter, so phones can ask for "everything after 55".
!! In groups I store the message once and send it once per server, not once per person.

?? How does server 1 know where Ben is?
From a list in Redis: person to server. It is written when Ben connects.
?? What happens if Anna's phone gets no tick?
It sends the same message with the same own number again. The server sees that it already has it.
?? Why does each chat need its own counter?
For a fixed order, for "3 unread", and so that a phone can ask for everything after its last number.
?? How do you store the messages?
In a wide-column store. The chat is the partition key, the number is the sort key.
?? How many chat servers do you need for 100 million open lines?
About 1,000, if one holds 100,000. With some reserve 1,300.
