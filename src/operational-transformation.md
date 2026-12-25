title: Typing together: operational transformation
sum: Two people type in the same document at the same moment. How each sees their own letters at once and both still end with the same text, the way Google Docs does it.
words: operational transformation ot google docs collaborative editing insert delete position transform function tp1 tp2 central server revision pending acknowledged etherpad sharedb cursor undo crdt comparison
---
Anna and Ben have the same document open. Anna types at the top, Ben at the bottom, in the same second. Both want to see their own letters **at once**, not after a trip over the ocean. And in the end both must have the same text.

## Simple ideas, and why they are bad
::stack Three tries
cols: Idea | Trouble
{hot} Lock the document | Only one can write, the others watch
{hot} The last one who saves wins | The work of the others is gone
{hot} Send the change itself: "insert S at position 3" | Nearly right. But position 3 is not the same for everybody
::

## The trouble with positions
The text is `HAT`. We count from 0.

::cells Both begin with the same word
row Letter: H, A, T
row Position: 0:gap, 1:gap, 2:gap
::

- Anna puts a `C` in front: insert C at 0. She sees `CHAT`.
- Ben puts an `S` at the end: insert S at 3. He sees `HATS`.

Now each gets the change of the other:

::cells Without a correction the two texts are different
row Anna: C:cool, H, A, S:hot, T
row Ben: C:cool, H, A, T, S:ok
note: "insert S at 3" was meant for HAT. In CHAT, 3 is before the T
::

> ex: The queue|"I stand behind the fourth person." If somebody jumps in at the front, you now stand behind the fifth. Your place is the same, only the number has changed.

## The idea: correct the number
Before Anna carries out Ben's change, she asks: "What have I done that he did not know about?" She put one letter in front. So his 3 becomes a 4.

::flow Transforming
Ben: insert S at 3:s@0,0 | Transform:hl@1,0 | insert S at 4:ok@2,0
Anna: insert C at 0:s@1,1
Ben: insert S at 3 > Transform
Anna: insert C at 0 ~> Transform: happened before it
Transform +> insert S at 4
::

And Ben corrects Anna's: she inserts at 0, he inserted at 3, further back. So nothing changes. Both have `CHATS`.

## The rules for correcting
::stack My change is at position p. The other one happened first
cols: The other one | Is before my position | Is behind my position
{tcp} inserted one letter | p + 1 | p stays
{ip} deleted one letter | p − 1 | p stays
::

An example with deleting. The text is `CHATS`. Anna deletes the C (position 0). Ben deletes the S (position 4).

::seq Both arrive at HAT
Anna | Ben
0: delete 0: HATS
1: delete 4: CHAT
0>1: delete 0
1>0: delete 4
0: one letter before it is gone, so delete 3: **HAT**
1: nothing before 0, so delete 0: **HAT**
::

### Two tricky cases
- **Both insert at the same place.** Anna types X, Ben types Y, both at 2. Without a rule Anna gets XY and Ben gets YX. So: for example, the one with the smaller number stands first. For everybody.
- **Both delete the same letter.** The second deletion becomes "do nothing". Otherwise it would hit the innocent letter next to it.

## The rule that must always hold
::flow Two ways, the same goal
HAT:s@0,1 | CHAT:s@1,0 | HATS:s@1,2 | CHATS:ok@2,1
HAT > CHAT: Anna's
HAT > HATS: Ben's
CHAT +> CHATS: corrected
HATS +> CHATS: corrected
::

First Anna's and then Ben's corrected one must give the same as first Ben's and then Anna's corrected one. (The books call it TP1.) With **three** people who send to each other directly it gets much harder, and many published recipes turned out to be wrong. That is why nearly everybody takes the simple way out:

## One server makes the order
Everything goes through one server. It gives each change a number: 1, 2, 3 ... So there is one true order, and only two are ever compared: "mine" and "what the server had meanwhile".

::seq The server corrects what comes late
Anna | Server (version 7) | Ben
0>1: insert C at 0, I am at version 7
2>1: insert S at 3, I am at version 7
1: Anna first: this is version 8
1+>0: saved as 8
1>2: version 8: insert C at 0
1: Ben did not know 8. His 3 becomes 4. Version 9
1+>2: saved as 9
1>0: version 9: insert S at 4
::

## On your own screen
Your letter appears **at once**. In the background there are three piles:

::cells What your browser remembers
row Piles: confirmed by the server:ok, sent and not yet confirmed:warm, typed since then:cool
::

It sends only one packet at a time and waits for the "saved". What you type meanwhile is collected for the next packet. If something from Ben comes in between, it is corrected against the yellow and the blue pile before it appears on your screen, and your piles are corrected against his.

## More than letters
- **Bold, colours, tables:** each new kind of change needs a correction rule against **every** other kind. With 5 kinds that is 25 rules, with 10 kinds 100.
- **The cursor** of the others is corrected the same way, otherwise it stands in the wrong word.
- **Undo** must take back **my** last change, not the last one of all. So "undo" is corrected against everything that has come since.

## OT or CRDT?
::stack Two ways to type together
cols: | Operational transformation | [CRDT](crdts.html)
{plain} A place in the text is | A number that is corrected | A name for each letter that never changes
{plain} Needs a server? | Practically yes | No
{plain} Offline for a week | Difficult, much to correct | Easy
{plain} Extra data | Little | More: a name for each letter, marks for deleted ones
{plain} Hard part | The rules for each pair | Keeping it small
{good} Used by | Google Docs, Etherpad, ShareDB | Yjs, Automerge
::

For a new project most people take a ready CRDT library today. For the interview question "[design Google Docs](realtime-updates.html)" both answers are good, as long as you can explain **why** the number must be corrected.

## The official words
| They say | It means |
| **Transform function** | The rule that does the shifting |
| **Revision number** | Which state somebody has seen |
| **Pending operation** | Sent, but not yet confirmed |
| **Convergence, intention** | All end with the same text, and it is what each one meant |

!! In OT an edit is an operation such as "insert S at 3". Before I apply yours, I adjust its position for what I did in the meantime.
!! A central server gives all operations one order, so only two sides ever have to be compared.
!! CRDTs give each letter a fixed name instead. They need no server but more memory.
?? Text HAT. Anna inserts C at 0, Ben inserts S at 3. What does Ben's become on Anna's side?
Insert S at 4.
?? The other one deleted a letter before my position. What do I do?
Make my position smaller by one.
?? Both delete the same letter. What does the second deletion become?
Nothing at all.
?? Why is a central server so helpful?
It makes one order for all changes. Without it the rules for three and more people get very hard.
?? Why does your own letter appear before the server has seen it?
Because waiting for a trip over the network for each key would feel terrible. It is corrected later if needed.
