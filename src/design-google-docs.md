title: Design Google Docs
sum: Ten people type in the same text at the same time, everybody sees it at once, and in the end all have exactly the same text. How that is possible.
words: design google docs collaborative editor operational transformation ot crdt real time editing cursor presence websocket conflict merge offline snapshot notion figma
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} Several people write in the same document | Others see it in under 200 ms
{plain} See the cursors of the others | In the end **everybody has the same text**
{plain} Go back to an old version, work offline | Nothing that was typed gets lost
::

At most about 100 people per document, but 100 million documents.

## Why it is hard
The text is "CAT". Anna and Ben type at the same moment.

::cells Both send only their change, with a position
row Start: C, A, T
row Anna: S:new, C, A, T
row Ben: C, A, T, S:cool
note: Anna: put "S" at place 0. Ben: put "S" at place 3
::

Anna's computer already has "SCAT". Now Ben's message arrives: "put S at place 3". Place 3 is no longer the end!

::cells The naive way: two different texts
row Anna has: S, C, A, S:hot, T
row Ben has: S, C, A, T, S:ok
note: Anna reads SCAST, Ben reads SCATS
::

> warn: Why not simply lock?|"Only one person may write at a time" would be right, but nobody wants that. And "the last one wins" would throw away the work of the others.

## Way 1: move the position (OT)
The idea: before I use your change, I look at what has happened **since then**, and move your position. Anna has put one letter in front, so Ben's 3 becomes a 4.

::flow The position is corrected
Ben, place 3:s@0,0 | Anna added 1 before it:hl@1,0 | Ben, place 4:ok@2,0
Ben, place 3 > Anna added 1 before it
Anna added 1 before it > Ben, place 4
::

This is called **operational transformation** (OT). Google Docs works this way. One server puts all changes into **one order** and gives them numbers:

::seq The server decides about the order
Anna | Server | Ben
0>1: based on 5: S at place 0
2>1: based on 5: S at place 3
1: Anna was first: this is number 6
1: Ben's place 3 becomes 4
1: this is number 7
1>0: OK, 6
1>2: number 6: S at place 0
1>0: number 7: S at place 4
1>2: OK, 7
---+ both have SCATS
::

Each one sees their own letters **at once**, without waiting for the server. That is why typing feels normal.

## Way 2: every letter gets a name (CRDT)
The other idea: do not talk about places at all. Each letter gets a **fixed name** that never changes. "Put S after the letter with the name a3" is always right, no matter what others did.

::cells Names instead of places
row Letter: C, A, T
row Name: a1, a2, a3
note: Ben: put S after a3. Anna: put S before a1
::

::cells Both changes, in any order, give the same
row Letter: S:new, C, A, T, S:cool
row Name: an1:new, a1, a2, a3, be1:cool
note: names made by Anna begin with an, those by Ben with be
::

- If two people put something at the same place, the **names** decide the order. Everybody has the same names, so everybody gets the same result.
- A deleted letter is only **marked** as deleted, because somebody else might still name it.
- No server is needed to decide. So it also works offline and from device to device.

::stack The two ways
cols: | OT | CRDT
{plain} Idea | Correct the place | Every letter has a name
{plain} Needs a server that orders? | Yes | No
{plain} Long time offline | Difficult | Its strength
{plain} Costs | Difficult rules for each kind of change | More memory for the names
{good} Known from | Google Docs | Yjs, Automerge, many newer editors
::

In the interview one of the two is enough. Say: "One server per document puts the changes in order, OT corrects the places. If offline work is very important, I would take a CRDT."

## The whole system
::flow All writers of one document meet at the same server
Anna:c@0,0 | Document server 7:hl@1,1 | Diary of changes:db@2,0
Ben:c@0,1 | Snapshots:st@2,1
Cara:c@0,2 | Who is where?:cache@2,2
Anna <> Document server 7
Ben <> Document server 7
Cara <> Document server 7
Document server 7 > Diary of changes
Document server 7 > Snapshots
Document server 7 > Who is where?
::

- Lines are [WebSockets](realtime.html), because both sides send all the time.
- Everybody who has document 42 open must reach the **same server**. A router looks it up: document number → server, with [consistent hashing](sharding.html) or a small table.
- One server handles thousands of documents, because each has only a few people.

## Saving
Do not write the whole text after each letter. Write only the change into a diary:

::tables The diary of document 42
[changes] doc, nr, who, what
42, 6, Anna, put "S" at 0
42, 7, Ben, put "S" at 4
42, 8, Anna, delete at 2
::

After a year this would be a million changes, and opening would take minutes. So from time to time write down the **whole text** (a snapshot):

::cells Opening: the last snapshot, then the few changes after it
row Diary: 1:dim, 2:dim, ...:dim, 5000:ok, 5001:cool, 5002:cool
brace 3: snapshot: whole text
brace 4-5: only replay these
::

This also gives us old versions for nothing: take the snapshot before Tuesday and replay up to Tuesday, 3 PM.

> note: Bundle a little|The browser sends one change and waits for the OK. The letters typed in the meantime are collected and go out together, as one change. So there are fewer messages, and never two of yours on the way at the same time.

## The coloured cursors
Where is Ben's cursor right now? That is different data: it changes all the time and is worthless after 5 seconds. So do not save it. It only goes through the memory of the server to the others. If one message gets lost, the next one comes soon.

## Lost connection
::seq Anna was in a tunnel
Anna | Server
0x>1: S at place 9
0: goes on typing, keeps a list
wait 0: back again
0>1: my last number is 8, and here are my 5 changes
1>0: you missed 9 to 12
0: corrects places
1: corrects places
---+ both the same again
::

Each change has its own number, so a repeat does no harm.

## When the document server dies
All changes are in the diary **before** the server says OK. So another server takes the document over: read the snapshot, replay the diary, go on. The browsers connect again by themselves. For 5 seconds they collect locally.

Only one server may be responsible at a time, otherwise there would be two orders. That is what a [lease from ZooKeeper or etcd](distributed-locks.html) is for.

## When something fails
| What happens? | What do we do? |
| 500 people open one document | Most only read. They get the changes from separate read servers |
| Two servers believe they own the document | The lease, and a number in the diary that only one can write |
| Somebody deletes everything | Old version from the diary |

## The official words
| They say | It means |
| **Collaborative editing** | Several people write in one text at once |
| **Presence (cursor)** | Where the others are in the text |
| **Conflict resolution** | Making one text out of two changes |
| **Snapshot, revision log** | The text at one moment, and all the changes since |

!! Everybody types locally at once and sends only the change. One server per document puts all changes in one order.
!! OT corrects the places when something has happened in between. A CRDT gives each letter a fixed name instead.
!! I save changes in a diary and now and then a snapshot. That also gives old versions.

?? Why is "put S at place 3" dangerous?
Somebody else may have put something in front of it in the meantime. Then place 3 is somewhere else.
?? What does OT do about it?
It corrects the place by what has happened since then.
?? What is the idea of a CRDT?
Each letter has a fixed name, so changes give the same result in any order.
?? Why must all writers of a document reach the same server?
Because one place has to decide about the order of the changes.
?? Why snapshots?
So that opening does not have to replay the whole diary from the beginning.
