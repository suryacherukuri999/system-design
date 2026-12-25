title: Design a notification service
sum: "Your parcel is here": how one message reaches a phone, an inbox or a text message, never twice, never at 3 in the night, and also 50 million at once.
words: design notification service push notification apns fcm sms email provider webhook fan out priority queue rate limit template preferences dedup retry dead letter quiet hours
---
## What should it do?
::stack Agree on this first
cols: What it does | How well
{plain} Send push, email and text messages for all teams of the company | A login code within 5 seconds
{plain} Respect what each user has switched off | Never the same message twice
{plain} Single messages and large campaigns | 100 million per day, and at times 50 million at once
::

## Rough numbers
::steps The normal day is easy, the campaign is not
Normal day | 100 million / 100,000 s | 1,000 per second
At the peak | times 5 (a football goal) | 5,000 per second
One campaign | 50 million in 30 minutes | 28,000 per second
Diary of all messages | 100 million × 500 bytes | 50 GB per day
::

## Who really delivers?
We never talk to a phone directly. Each way has its own carrier:

::flow Our service in the middle, foreign carriers at the edge
Orders:s@0,0 | Notification service:hl@1,1 | Apple, Google:x@2,0 | Phone:c@3,0
Login:s@0,1 | Email company:x@2,1 | Inbox:c@3,1
Marketing:s@0,2 | Text message company:x@2,2 | Text:c@3,2
Orders > Notification service
Login > Notification service
Marketing > Notification service
Notification service > Apple, Google
Notification service > Email company
Notification service > Text message company
Apple, Google > Phone
Email company > Inbox
Text message company > Text
::

Why one service for all teams? Otherwise every team would write to Anna for itself: 9 messages on one day, and each team would need its own list of what she has switched off.

### How does a push message find the phone?
::seq The phone gets an address, and we keep it
Phone | Apple or Google | Our service
0>1: this app would like to get messages
1>0: your address is x7f3...
0>2: my address is x7f3...
2: saves it with user 1
--- later
2>1: to x7f3: "Your parcel is here"
1>0: shows it, also if the app is closed
::

- The phone keeps only **one** open line, to Apple or Google, for all apps together. That saves battery.
- One person may have several addresses: phone, tablet, old phone.
- If Apple answers "this address no longer exists", delete it.

## The way of one message
::flow Check first, then sort by way
Any team:s@0,1 | Entrance:hl@1,1 | Push queue:q@2,0 | Push workers:s@3,0
Settings, addresses:db@1,2 | Email queue:q@2,1 | Email workers:s@3,1
Text queue:q@2,2 | Text workers:s@3,2
Any team > Entrance
Entrance > Settings, addresses
Entrance > Push queue
Entrance > Email queue
Entrance > Text queue
Push queue > Push workers
Email queue > Email workers
Text queue > Text workers
::

Why one queue for each way? If the email company is down, emails pile up in **their** queue. Push messages go on without noticing anything ([bulkhead](retries-breakers.html)).

::steps What the entrance checks
Seen before? | The number of the message: `order-77-shipped` | known: stop
Does Anna want this? | "Orders: push yes, email yes, text no"
Is it night there? | 3 o'clock in Anna's city: wait until 8
Too many today? | At most 3 adverts per day
Write the text | "Hi {name}, your {thing} is here" in her language
Into the queues | then answer the team: "accepted"
::

## A login code may not wait behind adverts
50 million adverts are in the queue. Anna wants to log in and needs her code. If there is only one queue, she waits 30 minutes.

::flow Two roads, and the fast one is always empty
Login codes:ok@0,0 | Fast queue:q@1,0 | 20 workers only for this:s@2,0
Adverts:x@0,1 | Slow queue:q@1,1 | 100 other workers:s@2,1
Login codes > Fast queue
Fast queue > 20 workers only for this
Adverts > Slow queue
Slow queue > 100 other workers
::

::stack Three classes
cols: Class | Example | Rules
{good} **At once** | Login code, fraud warning | Also at night, no limit per day
{tcp} **Soon** | Parcel, new message | Within a minute
{plain} **Some time** | Advert, weekly report | Only by day, few, may be thrown away
::

## Never twice, never lost
::seq The worker dies at the worst moment
Queue | Worker 1 | Email company | Worker 2
0>1: message 77
1>2: send it, number 77
2: sends it to Anna
1!: dies before "done"
wait 0: 30 seconds without an answer
0>3: message 77 again
3>2: send it, number 77
2+>3: I had this already
3+>0: done
::

- The queue gives every message **at least once**. So nothing gets lost, but it may come twice.
- So the same number goes along to the carrier. Good carriers ignore a repeated number. For others we look into our own diary first.
- 100% is not possible: if the carrier has no such number, there remains a tiny gap. Say this honestly. For a text message "twice" is better than "never".

### When the carrier says no
| Answer | What do we do? |
| "Too fast" (429) | Wait, then slower |
| "Trouble here" (5xx) | Try again after 1, 2, 4, 8 minutes ([retries](retries-breakers.html)) |
| "Address wrong" | Never again. Delete the address |
| 5 times in vain | Into the box for problem cases, a person looks at it |
| The company is down completely | Switch over to a second company |

## 50 million at once
Marketing presses "send". Do **not** write 50 million rows in one go.

::flow Large order, cut into small parcels
Campaign:s@0,0 | Cutter:hl@1,0 | 50,000 parcels of 1,000 users:q@2,0 | Workers:s@3,0
Campaign > Cutter
Cutter > 50,000 parcels of 1,000 users
50,000 parcels of 1,000 users > Workers
::

- A worker takes one parcel, reads settings and addresses of 1,000 users **in one question**, and sends them.
- A brake sits in front of the carriers: "at most 30,000 per second", because more is not allowed.
- And think of your **own** shop: 50 million people get "50% off" in the same minute, and 5 million press on it. Better spread it over an hour.
- A stop button: if the text is wrong, the rest of the parcels must be stoppable.

## Did it arrive?
::steps The life of a message, in the diary
accepted | by us
sent | the carrier has taken it
delivered | the carrier tells us later ([webhook](realtime.html))
opened | the app or a tiny picture in the email tells us
::

::tables The diary
[messages] number, user, way, state
order-77, 1, push, opened !ok
order-77, 1, email, delivered !ok
sale-9, 2, push, address gone !hot
::

Millions of rows per day, never changed much, always asked by user and time: a [wide-column store](cassandra-dynamo.html) fits well, and after 90 days the rows disappear by themselves.

## When something fails
| What happens? | What do we do? |
| Our service is down | The teams' messages wait in their [outbox](distributed-transactions.html) |
| Settings database is slow | Cache the settings for some minutes |
| A team sends the same thing 1,000 times by mistake | The number stops it, and a limit per team |

## The official words
| They say | It means |
| **APNs, FCM** | The post services of Apple and Google |
| **Template** | The text with empty places for the names |
| **User preferences, opt out** | What somebody wants to get, and what not |
| **Priority queue** | The login code goes before the advertising |
| **Deduplication** | The same message is not sent twice |
| **Exponential backoff, dead letter queue** | Wait longer each time, and put aside what never works |
| **Quiet hours** | Nothing at night |

!! Each way has its own queue and workers, so a broken email company does not slow down push messages.
!! Login codes have their own fast road that adverts can never fill.
!! The queue delivers at least once, and the message number makes sure nobody gets it twice.

?? Why does the phone not keep a line to each app's server?
Fifty open lines would empty the battery. One line to Apple or Google is enough for all apps.
?? Why a queue for each way?
So that trouble with one carrier does not hold up the others.
?? How do you keep a login code quick during a campaign?
A separate queue with its own workers, only for urgent messages.
?? What do you do if the carrier says "this address does not exist"?
Delete the address and do not try again.
?? What is the danger of a campaign for your own shop?
Millions of people press on the message in the same minute. So spread the sending.
