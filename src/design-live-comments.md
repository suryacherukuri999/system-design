title: Design live comments
sum: A football final, 5 million viewers, and everybody sees comments and hearts within a second. How one message reaches millions of open lines.
words: design live comments facebook live youtube live chat twitch websocket sse fan out pub sub sampling reactions viewer count hot room
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} Write a comment on a live video | Everybody sees it in about 1 second
{plain} See the comments of the others | 5 million viewers on one video
{plain} Send hearts, see the number of viewers | Whoever comes later sees the last ones
::

It looks like the [chat](design-chat.html), but the shape is different: in a chat 2 to 500 people talk to each other. Here **few write and millions read**.

## Rough numbers
::steps One comment becomes 5 million
Viewers of the final | 5 million
Comments per second | 2,000
If everybody got everything | 2,000 × 5 million | 10 billion messages per second
::

That is impossible. And also senseless: **nobody can read 2,000 comments per second**. A person can read about 3. That thought is the key to the whole question.

## Getting it to the viewers
One server holds about 100,000 open [lines](realtime.html). So 5 million viewers need 50 servers.

::flow One comment, 50 servers, 5 million lines
Ben writes:c@0,1 | Comment service:s@1,1 | Distributor:hl@2,1 | Line server 1:s@3,0
Comments:db@1,2 | Line server 2:s@3,1
Line server 50:s@3,2
Ben writes > Comment service
Comment service > Comments
Comment service > Distributor
Distributor > Line server 1
Distributor > Line server 2
Distributor > Line server 50
::

The trick is the two stages. The distributor sends **one** message to each of the 50 servers, not 5 million. Each server passes it on to its own 100,000 viewers.

::seq Who tells whom
Line server | Distributor | Comment service
0>1: I have viewers for video 7
0: Anna, Cara and 90,000 others
2>1: new for video 7: "Goal!"
1>0: "Goal!"
0: sends it to all 90,000
---! the last viewer has gone
0>1: nothing more for video 7, please
::

So servers without viewers of video 7 get nothing. For the distributor take Redis Pub/Sub or [Kafka](kafka.html): one topic for each video.

> note: SSE is enough here|The viewer mostly only listens. So server-sent events are enough, and writing a comment is a normal POST. WebSocket would also work.

## 2,000 comments per second, but only 3 are readable
::stack What does each viewer see?
cols: How many come? | What do we do?
{good} Up to 5 per second | Show all
{tcp} Up to 100 per second | Each viewer gets a different selection
{hot} 2,000 per second | Choose: friends, language, verified people, good ones. Throw the rest away
::

::seq Collect for a short moment, then choose
Distributor | Line server | Anna
0>1: 2,000 comments in 1 second
1: chooses for Anna: 1 friend, 2 others
1>2: 3 comments in one packet
wait 1: 1 second
0>1: 1,950 comments
1>2: 3 comments in one packet
::

- Only **sending** is thinned out. All comments are saved.
- Your **own** comment is always shown to you at once. Otherwise you think it is lost, and write it again.

## Hearts
A million people press the heart in the same minute. Nobody needs to know who exactly. So only count:

::flow Add up at each stage
1 million taps:c@0,0 | 50 line servers:s@1,0 | 50 sums per second:cache@2,0
All phones, new total:c@0,1 | 50 line servers#2:s@1,1 | Counter for video 7:hl@2,1
1 million taps > 50 line servers
50 line servers > 50 sums per second
50 sums per second > Counter for video 7
Counter for video 7 > 50 line servers#2
50 line servers#2 > All phones, new total
::

From 17,000 messages per second you get 50. The phone draws flying hearts according to the number. They are not the real ones, only as many as fit.

The number of viewers works in the same way: every server reports its open lines every 5 seconds, and somebody adds them up. "5.1 million" does not have to be exact.

## Saving the comments
::tables Always asked in the same way: the newest of one video
[comments] video, time, nr, who, text
7, 20:15:03, 8812, Ben, Goal!
7, 20:15:03, 8811, Cara, Wow
7, 20:15:02, 8810, Dev, Come on!
::

2,000 writes per second, questions only "for video 7, by time": a [wide-column store](cassandra-dynamo.html) with the video as the key. For a very hot video add the minute to the key (`7 + 20:15`), so that not everything lands on one machine.

### Somebody comes later
::seq First sign up for the news, then fetch the old ones
Anna | Line server | Storage
0>1: video 7, please
1: notes: Anna wants news from now on
0>2: the last 50 comments
2>0: 8763 to 8812
1>0: 8812 || arrives twice
0: I have 8812 already, ignore it
1>0: 8813 || new, show it
::

The order is important: **first** subscribe, **then** get the old ones. The other way round there would be a gap in between. Doubles are easy to see by their number.

### Watching the recording later
Each comment has the second of the video at which it was written. So the player can load the comments for minute 34 together with the pictures of minute 34. And because nothing changes any more, all this comes from the [CDN](cdn.html).

## All come at the same time
::plot Kick-off is at 20:00
x: time
y: new lines per second
xt: 0=19:55, 5=20:00, 10=20:05
yt: 0, 20000, 40000
line [hot]: 0 500, 3 3000, 4.4 24000, 5 40000, 5.6 20000, 7 3500, 10 800
::

- A new line costs much more than an open one (login, TLS, the last 50 comments). So have enough servers **before** the match.
- Keep the last 50 comments of each large video in memory. Then 5 million questions do not reach the database.
- If a line server dies, 100,000 phones come back at once. They wait a **random** time of 0 to 10 seconds first ([jitter](retries-breakers.html)).

## Bad comments
Insults must be gone within seconds. A quick filter works before sending (word list, small model). Doubtful ones are checked afterwards, and then the message goes out: "delete 8811". For a comment that only its writer can see (**shadow ban**), the troll does not even notice.

## All over the world
Viewers in Europe are connected to line servers in Europe. A comment crosses the ocean only **once**, to the distributor there, and is spread on that side.

::flow Only one message over the ocean
Comment in New York:c@0,0 | Distributor US:hl@1,0 | Line servers US:s@2,0
Distributor Europe:hl@1,1 | Line servers Europe:s@2,1
Comment in New York > Distributor US
Distributor US > Line servers US
Distributor US > Distributor Europe: once
Distributor Europe > Line servers Europe
::

## When something fails
| What happens? | What do we do? |
| A line server dies | Phones connect to another one and ask for everything after number 8812 |
| The distributor loses a message | One comment of 2,000 is missing, nobody notices |
| Everything is overloaded | Send fewer comments per second. The **video** itself must never suffer |

## The official words
| They say | It means |
| **Fan out** | One comment goes to everybody who watches |
| **Sampling** | With too many comments only some are shown |
| **Room (channel)** | All who watch the same video |
| **Batching** | Many reactions in one message |

!! One comment goes to 50 servers and from there to 5 million lines. Two stages instead of one.
!! Nobody can read 2,000 comments per second, so I choose about 3 for each viewer and save all of them.
!! A viewer first subscribes and then loads the old comments, so there is no gap.

?? What is the difference from a normal chat?
Few people write and millions read. So the spreading is the hard part, not the delivery to each single one.
?? Why do you not simply send all comments to everybody?
That would be billions of messages per second, and nobody could read them.
?? How do you count a million hearts per minute?
Each server adds up its own taps and reports only the sum once per second.
?? Why first subscribe and then load the old comments?
Otherwise comments that arrive between the two steps would be missing.
?? What do 100,000 phones do when their server dies?
They wait a random short time and then connect to another one, so they do not all come at once.
