title: Rolling: replace the servers one after the other
sum: The normal way to install a new version. What happens to each server, how many at a time, and why two versions must get along.
words: rolling deployment batch size maxunavailable maxsurge readiness liveness probe graceful shutdown connection draining sigterm expand contract static assets cdn two versions backward compatible rollback zone region kubernetes
---
Ten servers, version 1. You take **two** out, put version 2 on them, bring them back, and go on with the next two. After five rounds everything is new, and the shop was open all the time.

::cells Five rounds
row Round 1: new:warm, new:warm, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool
row Round 2: 2:ok, 2:ok, new:warm, new:warm, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool
row Round 5: 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, new:warm, new:warm
::

> ex: New tyres on a bus fleet|The buses drive all day. So each evening two of them go to the garage, and the other eight carry the passengers.

## What happens to one server
::seq Leaving politely, coming back ready
Load balancer | Server 3
0: no new requests for server 3
1: finishes what it has begun
1: old version stops
1: version 2 starts, connects, fills its cache
0>1: are you ready?
1=>0: not yet
wait 0: 5 seconds
0>1: are you ready?
1+>0: yes
0+>1: new requests
::

Two of these steps are forgotten again and again: **finishing** and **being ready**.

### Finish first (*graceful shutdown*)
Somebody is just paying on server 3. If you simply switch it off, the payment breaks in the middle. So the platform says "please stop" (the signal SIGTERM), the server takes nothing new, finishes its work, closes its connections and goes. If it is not done after 30 seconds, it is switched off anyway.

### Two different questions
::stack Alive, or ready?
cols: | "Are you alive?" (*liveness*) | "Are you ready?" (*readiness*)
{plain} Example of a "no" | The program hangs | It is still loading its cache
{plain} What happens after a "no" | It is started again | It just gets no visitors for the moment
{hot} Typical mistake | It asks the database too. Then the database is slow for a minute, and **all** servers are started again | It says "yes" too early, and the first visitors see errors
::

If a new server never says "ready", the roll-out **stops**. Eight servers still run version 1, and nobody has noticed anything. This is the most important protection of this way.

## How many at once?
::stack Ten servers
cols: At a time | Rounds | If one round takes 3 minutes | Missing meanwhile
{plain} 1 | 10 | 30 minutes | A tenth
{good} 2 | 5 | 15 minutes | A fifth
{hot} 5 | 2 | 6 minutes | Half!
::

Small steps are safe but slow. Big steps are quick, but the rest must carry everything. If ten servers work at 70 percent and two are missing, the other eight work at 88 percent.

There are two ways out: do it at quiet times, or **first add new ones, then remove old ones**. Kubernetes has two settings for it:

::flow Two directions
maxSurge 2:hl@0,0 | 12 servers for a moment:s@1,0 | never fewer than 10:ok@2,0
maxUnavailable 2:hl@0,1 | 8 servers for a moment:s@1,1 | no additional machines:ok@2,1
maxSurge 2 > 12 servers for a moment
12 servers for a moment > never fewer than 10
maxUnavailable 2 > 8 servers for a moment
8 servers for a moment > no additional machines
::

## For some minutes both versions live
The same user can get version 1 with the first click and version 2 with the second. So both must get along.

### Example 1: the page and its files
::seq The new page asks an old server
Browser | Server 1 (new) | Server 9 (old)
0>1: the page, please
1>0: here, it needs app-v2.js
0>2: app-v2.js, please
2=>0: 404, I do not know that file
::

**Way out:** put such files into a [CDN](cdn.html) or storage first, under their own names, and leave the old ones there. Then every server is right.

### Example 2: a column gets a new name
Version 2 wants `full_name` instead of `name`. If you rename the column before the roll-out, version 1 breaks. If you do it after, version 2 breaks. So never rename in one step:

::steps Add, move, remove
Add the new column | both versions are happy | database
Roll out: write into both columns | old rows are filled in the background | code
Roll out: read only the new one | the old one is still filled, so you can go back | code
Remove the old column | days later, when nobody needs it | database
::

More about this: [changing tables safely](schema-migrations.html). The same rule holds for messages in a [queue](queues.html) and for the [API](rest.html) between two services.

## The way back
Going back is just another round of the same: version 1 again, two at a time. So it takes as long as going forward, here 15 minutes. If a mistake makes real damage each second, that is too slow.

## Not everywhere at once
With several places in the world, the roll-out goes from small to large:

::flow First the smallest place, then wait
2 test servers:s@0,0 | Ireland, zone 1:s@1,0 | Ireland, all:s@2,0
Rest of the world:ok@1,1 | USA:s@2,1
2 test servers > Ireland, zone 1: 1 hour
Ireland, zone 1 > Ireland, all: 1 hour
Ireland, all > USA: next day
USA > Rest of the world: 1 hour
::

So a mistake never hits all places at the same time.

::stack When does it fit?
cols: Situation | Rolling?
{good} Several equal servers without memory | Yes, this is the normal case
{hot} The way back must take seconds | Better [blue-green](blue-green.html)
{hot} Risky change, millions of users | Better [canary](canary.html), with comparing
{hot} Only one server | There is nothing to roll. It gives a break
{hot} Both versions cannot live together | Recreate or blue-green
::

## The official words
| They say | It means |
| **Batch size** | How many are changed at the same time |
| **Readiness probe** | A new one gets users only when it says "ready" |
| **Connection draining** | The old one finishes its work first |
| **Backward compatible** | Old and new run side by side and understand the same data |
| **Expand and contract** | Add the new column, move over, then drop the old one |

!! I replace a few servers at a time. Each one finishes its requests, gets the new version, and comes back only when it is ready.
!! If the new version never gets ready, the roll-out stops by itself.
!! For some minutes both versions run, so database, messages and files must fit both.

?? What is the difference between alive and ready?
Not alive means: start it again. Not ready means: send it no visitors for the moment.
?? Why must a server finish its requests before it stops?
Otherwise people lose what they are doing, for example a payment in the middle.
?? What does maxSurge do?
It allows additional new servers for a moment, so that there are never fewer than normal.
?? Why can you not simply rename a column?
For some minutes both versions run, and one of them would look for a column that does not exist.
?? How long does the way back take?
As long as the roll-out itself, because it is done in the same rounds.
