title: Design a work chat (like Slack)
sum: A chat for whole companies. Channels with 5 or with 10,000 people, threads, unread numbers, a search over years, and a wall between the companies that nobody may climb over.
words: design slack teams workspace channel thread mention unread badge presence search permission multi tenant tenancy fan out websocket sharding workspace microsoft teams discord
---
You have already built a [private messenger](design-chat.html). A work chat looks the same from far away: people write, others read at once. But some things are very different.

::stack Two chats, two problems
cols: | Private messenger | Work chat
{plain} Where do people talk? | in small groups | in channels, some with 10,000 people
{plain} Old messages | on the phone | on the server, for years, with search
{plain} Who may see what? | the people in the group | the company decides, and it changes every day
{plain} When is it busy? | in the evening | at 9 in the morning, everybody at once
{plain} Must be separate | nothing | company A must never see a word of company B
::

> ex: An office building|Each company has its own floor with its own key. On a floor are many rooms with a name on the door. In some rooms sit three people, in the big hall sit all. You hear only the rooms you belong to, and somebody can call your name across the room.

## Rough numbers
::steps Many small messages, very many open lines
People | 12 million per day in 400,000 companies |
Messages | 40 each, 480 million per day. At 10 in the morning three times the average | 17,000 per second
Stored | 480 million × 300 bytes | 53 TB per year
Open lines | 5 million people are online at the same time, 100,000 lines per server | 50 servers and some reserve
::

## Anna writes into a channel
::seq First stored, then told
Anna | Message service | Database | Line servers | Ben
0>1: to #launch: "Ready?"
1: is Anna in #launch?
1>2: store, number 1002
2+>1: stored
1+>0: here is your number
1>3: news in #launch
3>4: "Ready?"
::

If the news gets lost on the way, nothing bad happens: the message is in the database. When Ben's app comes back, it asks: "What is new after number 1001?"

Each app holds one open line ([websocket](websockets.html)) for **news**. Everything else, like old messages, search or files, goes over normal requests.

::tables Messages. Everything is asked by channel and number
[messages] company, channel, number, answers to, who, text
7, launch, 1001, , Cara, Tomorrow at ten?
7, launch, 1002, , Anna, Ready? !ok
7, launch, 1003, 1002, Ben, Nearly !ok
7, launch, 1004, 1002, Cara, Yes! Dev too? !ok
::

The number is the **time** in microseconds. If two messages get the same one, the second gets one more. So sorting is easy, and each number is used once per channel.

A **thread** needs nothing new: an answer simply carries the number of the first message. In the channel you see only "Ready? 2 answers".

## Five people or ten thousand
::bars One message, how many people must hear it?
#launch | 12 | 12 | ok
#office-berlin | 900 | 900 | warm
#everybody | 10,000 | 10000 | hot
::

Sending 10,000 single packets would be slow. But look where these people are: their lines end at only 60 servers. So the message goes **once to each server**, and each server gives it to its own lines.

::flow One message, 60 copies, 10,000 lines
Message service:s@0,1
Who listens?:cache@1,0 | Sender:hl@1,1
Line server 1:s@2,0 | Line server 2:s@2,1 | Line server 60:s@2,2
Message service > Sender
Sender > Who listens?: #everybody
Sender > Line server 1
Sender > Line server 2
Sender > Line server 60
::

The list "who listens?" is small. It does not say which **people**, only which **servers** have at least one person of the channel. A line server signs up when its first member arrives, and signs off when the last one leaves.

> tip: Mute the hall|In a channel with 10,000 people nobody needs "Ben is typing...". Such small signs are switched off above 100 people. That saves more than any clever trick.

## Unread numbers
The app shows a bold name for "something new", and a red number for "somebody named you". Counting all this for every person and every message would be a lot of writing. So we remember only **how far you have read**.

::cells Dev has read up to 1001 in #launch
row #launch: 999:dim, 1000:dim, 1001:dim, 1002:cool, 1003:cool, 1004:hot
ptr 2: read up to here
brace 3-5: 3 new
note: 1004 names Dev. Only for this one a counter is written: "1"
::

Is there something new? Compare the last number of the channel with Dev's number. No counting needed.

## Does the phone make a sound?
::flow Most messages stay silent
New message:c@0,0 | Named, or direct?:p@1,0 | Only bold name:ok@2,0
Channel muted?:p@1,1 | Only red number#1:ok@2,1
Sleeping time?:p@1,2 | Only red number#2:ok@2,2
At the computer?:p@1,3 | Window shows it:ok@2,3
Phone rings:hl@1,4
New message > Named, or direct?
Named, or direct? > Only bold name: no
Named, or direct? > Channel muted?: yes
Channel muted? > Only red number#1: yes
Channel muted? > Sleeping time?: no
Sleeping time? > Only red number#2: yes
Sleeping time? > At the computer?: no
At the computer? > Window shows it: yes
At the computer? > Phone rings: no
::

"@channel" calls all members, "@here" only those who are online. In the big hall only a few people are allowed to do this.

## Search, but only where you may look
"The price list from Ben, last spring". The words are found with an [inverted index](search.html). The special part is **permission**.

::flow Above, new messages go into the index. Below, Anna asks
Message service:s@0,0 | Line:q@1,0 | Indexer:w@2,0
Index:db@2,1
Anna:c@0,2 | Search service:hl@1,2 | Anna's channels:db@1,3
Message service > Line
Line > Indexer
Indexer > Index
Anna > Search service: price list
Search service > Anna's channels: which?
Search service > Index: words + company 7 + her channels
::

::stack Where is the permission checked?
cols: Way | Result
{hot} Search everywhere, then throw away what she may not see | "10 results" become 2. And the number 10 already tells a secret
{good} Give the list of her channels into the search | The forbidden channels are not even looked at
::

If Anna leaves a channel today, tomorrow's search does not find it any more, because the list is asked fresh each time.

## Nine o'clock
Everybody opens the laptop at the same time. If each app loaded everything, the servers would drown.

::steps Only what is on the screen
At once | The names of the channels and the "read up to" numbers | about 20 KB
Next | The last 50 messages of the one open channel
When she clicks | The other channels, one by one
For the people she sees | Green dots, only for the 20 faces on the screen, not for 40,000 colleagues
::

More about green dots and lost signs is in the [messenger lesson](design-chat.html).

## A floor for each company
All data has the company number in front, and the data is [cut](sharding.html) by it. So everything of one company lies together.

::flow Small companies share a machine, a giant gets several
400 small companies:c@0,0 | One giant:c@0,1
Machine 1:db@1,0 | Machine 2:db@1,1 | Machine 3:db@1,2
400 small companies > Machine 1
One giant > Machine 2: channels A to M
One giant > Machine 3: channels N to Z
::

::stack Three locks, one behind the other
cols: Lock | What it does
{good} The login | The token of Anna says "company 7", and nobody can change it
{good} The service | Adds "company = 7" to every single question, by itself, not by hand
{good} The database | Refuses questions without a company number
::

One forgotten line of code must not be enough to show company A the messages of company B.

## Files
A film of 200 MB does not travel through the chat. The app asks for a [special link](s3.html), sends the file directly into the store, and posts a message with its number. Who may open the file? Everybody who may read the channel. A worker makes the small preview.

## The whole picture
::flow Above the open lines, below the normal requests
Apps:c@0,1 | Line servers:hl@1,0 | Sender:s@2,0
Door:lb@1,1 | Message service:s@2,1 | Messages:db@3,1
Search service:s@1,2 | Index:db@2,2 | Line (Kafka):q@3,2
Line servers > Apps: news
Sender > Line servers
Apps > Door
Door > Message service
Message service > Sender
Message service > Messages
Message service > Line (Kafka)
Line (Kafka) > Index
Door > Search service
Search service > Index
::

## When something fails
| What breaks | What happens |
|---|---|
| A line server | 100,000 apps connect again, each after a random short wait. Then they ask "what is new after my last number?" |
| The sender | Messages are stored. The apps see them a little later, when they ask |
| The search | Chatting goes on. New messages are added to the index later |
| One database machine | Only the companies on it are touched, and its copy takes over |

## The official words
| They say | It means |
| **Workspace (tenant)** | One company with its own people and channels |
| **Fan out** | One message goes to all who have the channel open |
| **Presence** | Who is online now |
| **Unread count, mention** | How many are new, and who was called by name |
| **Sharding by workspace** | All of one company lies together |
| **Multi tenancy** | Many companies in one system, well apart |

!! "I store the message first and then announce it. The live line may lose something, the app can always ask for everything after its last number."
!! "For big channels I send one copy per connection server, not one per person."
!! "Every row, every index entry and every token carries the workspace id. Search gets the list of allowed channels as a filter."

?? Why does the message go to line servers and not to each person?
10,000 people are connected to only about 60 servers. One copy per server is enough, and the server gives it to its own lines.
?? How does the app know that there is something new without a counter for each message?
It compares the last number of the channel with the number up to which Anna has read.
?? Why is it wrong to search first and remove the forbidden results afterwards?
Pages become empty or short, and the number of hits already tells that something exists. The allowed channels must be part of the question.
?? How do threads work in the table?
An answer carries the number of the first message in the column "answers to". All answers are found by asking for this number.
?? At 9 o'clock millions open the app. What is loaded first?
Only the list of channels with the read numbers, then the messages of the one channel that is open. Everything else when somebody clicks.
