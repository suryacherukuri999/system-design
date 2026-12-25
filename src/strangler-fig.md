title: Strangler fig: replacing an old system while it runs
sum: Not everything new in one night. A door in front decides for each path whether the old or the new system answers, and the old one gets smaller month by month.
words: strangler fig pattern migration legacy monolith rewrite big bang routing facade incremental shadow traffic compare rollback anti corruption layer data sync retire
---
A shop runs on a program from 2009. Every change takes weeks, and nobody dares to touch it. "Let us write it again, properly!" Two years later the new one is still not finished, the old one has got 50 new features meanwhile, and the night of the switch goes wrong. This story has happened very often.

::lanes All at once, or piece by piece
x: 2024, 2025, 2026, 2027
lane All at once :: 0-2.4 two years of building, nobody sees anything:warm; 2.4-3 the night:hot
lane Piece by piece :: 0-0.6 reviews:ok; 0.6-1.2 search:ok; 1.2-1.9 cart:ok; 1.9-3 and so on:ok
::

> ex: The fig in the forest|A strangler fig begins as a small seed high up in an old tree. It grows down around it, year by year. One day it stands by itself, and the old tree inside is gone. At no time was there a hole in the forest.

## Step 1: a door in front
First put something in front that all requests go through: a [reverse proxy](proxies.html) or a [gateway](api-gateway.html). On the first day it changes nothing. It sends everything to the old system.

::flow The door decides, path by path
Visitors:c@0,1 | Door:hl@1,1
New reviews service:ok@2,0 | Old system:x@2,2
Visitors > Door
Door +> New reviews service: /reviews
Door > Old system: the rest
::

This is the most important part. From now on you can move any path with **one line** in the settings, and also **move it back**.

## Step 2: one round after the other
::steps Always the same four steps
Choose | One small piece with clear borders
Build | Make it new, beside the old one. Nobody uses it yet
Move | 1% of the visitors, then 10%, 50%, 100%
Remove | Delete the old code. Only now is this piece finished
::

::cells The old system shrinks
row Start: old:hot, old:hot, old:hot, old:hot, old:hot, old:hot
row After 6 months: new:ok, old:hot, old:hot, old:hot, old:hot, old:hot
row After a year: new:ok, new:ok, new:ok, old:hot, old:hot, old:hot
row At the end: new:ok, new:ok, new:ok, new:ok, new:ok, new:ok
::

### Which piece first?
::stack Reviews or payment?
cols: | Reviews | Payment
{plain} Clear borders? | Yes | Tied to everything
{plain} An hour of trouble means | Annoying | Lost money
{good} So | **A good first piece**: you learn how it goes | Later, when you have practice
::

But do not only take the easy ones. The second or third piece should be one that really helps.

## Step 3: move slowly, and compare
Before anybody gets answers from the new service, let it work **in secret**: each request goes to both. The visitor gets the old answer. You compare the two.

::seq Asking both, showing the old one
Visitor | Door | Old | New
0>1: reviews of the lamp
1>2: reviews of the lamp
1~>3: a copy of the request
2>1: 4.6 stars, 120 reviews
1+>0: 4.6 stars, 120 reviews
3~>1: 4.6 stars, 118 reviews
1: different! Write it down
::

So you find the hidden rules that nobody remembers ("reviews of deleted users still count"). Do this only with **reading**. A copied "pay now" would pay twice.

Then open slowly:

::plot Share of visitors with the new service
x: day
y: percent
xt: 0, 2, 4, 6, 8, 10, 12
yt: 0, 25, 50, 75, 100
line New: 0 0, 1 1, 3 10, 5 10, 5.2 0, 7 0, 7.2 10, 9 50, 11 100, 12 100
mark 5 10 a: errors! back to 0 in a minute
::

The same person should always land on the same side, otherwise the page changes with every click.

## Step 4: the data, the hardest part
::steps From one table to its own database
Shared | At first the new service uses the old tables. Quick, but they are still tied together
Own, kept equal | It gets its own database. Changes flow from old to new ([change data capture](change-data-capture.html))
Owner | The new one is now the truth. If the old system still needs the data, it asks, or gets news
::

At each moment there must be **exactly one** owner of a fact. If both can write, they will soon disagree.

### When old and new must talk
The old system calls customers "KDNR_04" and has strange codes. Do not let this into the new world. Put a **translator** in between (it is called an *anti-corruption layer*).

::flow The strange words stay outside
New service:ok@0,0 | Translator:hl@1,0 | Old system:x@2,0
New service > Translator: customer 7
Translator > Old system: KDNR_04 = 0007
::

## The long middle
For a year or two both systems run. That is twice the work, twice the watching. The danger is not that something breaks. The danger is that everybody **loses interest** when 70% is done, and you have two old systems for ever.

- Show the progress on the wall: "4 of 11 pieces, 38% of the requests".
- Finish each piece completely: no request comes any more, jobs switched off, tables deleted, passwords removed.
- No new features in the old system.

## When?
**Yes:** a large old system that must not stand still, and where requests can be caught in front.
**No:** a small program that you can write again in three weeks. Or if you cannot put a door in front, for example when everything happens inside one database.

## The official words
| They say | It means |
| **Strangler fig pattern** | The new system grows around the old one until that is gone |
| **Legacy system** | The old program that still earns the money |
| **Big bang rewrite** | Everything new on one day. It often goes wrong |
| **Facade (routing layer)** | The door in front that sends each path to old or new |
| **Incremental migration** | One small piece after the other |
| **Shadow traffic** | The new one gets a copy of the calls, its answers are only compared |
| **Rollback** | Back to the old one with one switch |

!! I put a door in front of the old system and move one path after the other to new services. Going back is one line.
!! First I let the new one answer in secret and compare, then I open it for 1, 10, 50, 100 percent.
!! Each fact has exactly one owner, and a piece is finished only when the old code is deleted.
?? Why is the great rewrite so dangerous?
Nothing is used for years, the old system keeps changing, and everything must work in one night.
?? What does the door in front do?
It decides for each path whether the old or the new system answers.
?? Why compare the answers in secret first?
To find hidden rules of the old system before any visitor is hurt.
?? May you do that with "pay now"?
No. The payment would happen twice. Only for reading.
?? What is the translator for?
It keeps the strange names and codes of the old system out of the new one.
