title: Peer to peer: everybody helps everybody
sum: No server in the middle. Each computer takes and gives. How BitTorrent gets quicker with more people, and how you find something when nobody has the full list.
words: peer to peer p2p bittorrent torrent swarm piece hash tracker distributed hash table dht kademlia chord flooding churn free rider tit for tat sybil webrtc stun turn blockchain napster
---
A game studio releases a new game of 60 GB. One million people want it on the first evening. That is 60 million GB from one server. But every person who already has a part of it could pass it on. That is **peer to peer**: every computer is client **and** server at once.

::flow Left: all from one. Right: from each other
Server:bad@1,0
A:c@0,1 | B:c@1,1 | C:c@2,1
A#2:ok@3,0 | B#2:ok@4,0
C#2:ok@3,1 | D:ok@4,1
Server > A
Server > B
Server > C
A#2 <> B#2
A#2 <> C#2
B#2 <> D
C#2 <> D
::

> ex: The recipe|A teacher has one recipe on paper, and 30 people want it. If each one copies it from the teacher, it takes all day. But if the first copies it, and then both let others copy, and then all four, it goes round the room in no time.

## How BitTorrent does it
::steps From nothing to the whole file
Cut | The file is cut into pieces of for example 1 MB. Each piece has a fingerprint ([checksum](checksums.html))
Find | You get a small file with all fingerprints, and learn who else is in the group (**swarm**)
Take | You fetch different pieces from different people at the same time
Check | Does the fingerprint fit? If not, throw it away and take it from someone else
Give | The pieces that you already have, others can get from you
::

::cells Each has something that the others miss
row Anna: 1:ok, 2:ok, 3:dim, 4:dim, 5:ok, 6:dim
row Ben: 1:dim, 2:ok, 3:ok, 4:ok, 5:dim, 6:dim
row Cara: 1:ok, 2:dim, 3:dim, 4:dim, 5:dim, 6:ok
note: together they have all six pieces, although nobody has the whole file
::

A clever detail: everybody first takes the **rarest** piece. If only Cara has number 6 and she goes offline, the file would be lost for all.

## More people make it quicker
With one server each new visitor takes a bit away from the others. Here each new one also **brings** something.

::plot Time until everybody has the file
x: people
y: hours
xt: 0, 250, 500, 750, 1000
yt: 0, 2, 4, 6, 8, 10
line One server [hot]: 0 0, 250 2.5, 500 5, 750 7.5, 1000 10
line Peer to peer [good]: 0 0, 50 0.5, 250 0.8, 500 1, 750 1.1, 1000 1.2
::

## The hard question: who has it?
Without a server in the middle, who knows where to look? There are three answers.

::stack Three ways to find something
cols: Way | How | Good | Bad
{tcp} **One list** | A server knows who has what. The files still go directly | Simple, quick | If the list is gone, all is over (Napster)
{eth} **Ask around** | Ask all neighbours, they ask theirs | No centre at all | Endless questions, and rare things are not found
{good} **Shared list** (DHT) | Each one keeps a small part of the list | No centre, few steps | More complicated
::

### The shared list, step by step
Every computer gets a number, and every file too (from its [hash](consistent-hashing.html)). The computer whose number is **nearest** to the file's number knows who has the file. And everybody knows some others: a few near ones and a few far ones.

::seq Looking for file 47: each step gets closer
You (3) | Computer 30 | Computer 44 | Computer 46
0>1: who knows file 47?
1>0: not me, but 44 is closer
0>2: who knows file 47?
2>0: 46 is even closer
0>3: who knows file 47?
3+>0: yes: Anna and Cara have it
::

Each step halves the distance. So even in a giant network it takes only few steps:

::bars Steps to find something
1,000 computers | about 10 | 10 | good
1 million computers | about 20 | 20 | good
1 billion computers | about 30 | 30 | good
::

## People come and go
Laptops are closed, phones lose the network. This is called **churn**. So nothing may lie in only one place: every entry of the list is kept by several neighbours, they check on each other, and entries are refreshed every hour.

And how does a new one get in? It needs the address of **at least one** member. Usually some well known starting points are built into the program.

## Those who only take
If everybody only downloads, nothing works. BitTorrent answers with "**I give to those who give to me**": you send quickly to the four people who send most to you, and from time to time you try a new one, so that newcomers have a chance.

## Whom can you trust?
::stack Without a boss you must check yourself
cols: Danger | What it is | What helps
{hot} Wrong data | Somebody sends rubbish or a virus | The fingerprint of each piece, from a source you trust
{hot} A thousand false members | One person pretends to be thousands (**Sybil attack**) | Make joining cost something: work, money, or a known identity
{eth} No secrets | Everybody in the group sees your address | A VPN, or do not use it for secret things
::

## Mostly it is a mixture
Pure peer to peer is rare. Usually there is a small centre for the **finding**, and the heavy data goes directly.

::flow A video call: the server only introduces you
Server:s@1,0
Anna:c@0,1 | Ben:c@2,1
Anna ~> Server: hello
Server ~> Ben: Anna calls
Anna <> Ben: picture and sound, directly
::

This is how [WebRTC](webrtc.html) works. If two homes cannot reach each other because of their routers, a relay server helps out.

| System | What is in the middle | What goes directly |
| BitTorrent | A starting point or the shared list | The files |
| Video call for two | Introduction | Picture and sound |
| Bitcoin | Nothing | Everything, each one keeps the whole book |
| Windows updates | The original | Pieces from computers in the same office |

## When?
**Yes:** many people want the same large thing at the same time, live talk between two, or there must not be a boss.

**No:** nearly everything else. A shop needs one truth, quick answers, and somebody who is responsible. That is [client and server](client-server.html).

## The official words
| They say | It means |
| **P2P (peer to peer)** | Everybody gives and takes, there is no boss |
| **Tracker** | A small server that knows who has the file |
| **Tit for tat** | You give to me, so I give to you |
| **Free rider** | Takes and never gives |
| **Flooding** | Asking everybody, who ask everybody |
| **NAT traversal (STUN, TURN)** | Getting through the home routers |

!! In peer to peer everybody takes and gives, so more users bring more capacity.
!! The hard part is finding things. A distributed hash table does it in about log2(n) steps, without a centre.
!! You trust nobody: every piece is checked with its fingerprint.
?? Why does a download with BitTorrent get quicker with more people?
Each one who takes a piece also gives it to others, so the capacity grows with the users.
?? Why take the rarest piece first?
If its only owner leaves, nobody could finish the file.
?? How many steps does a lookup need among one million computers?
About 20, because each step halves the distance.
?? What was the weak point of Napster?
The central list. Without it nobody found anything.
?? How do you notice that somebody sent you a wrong piece?
Its fingerprint does not fit the one in the description of the file.
