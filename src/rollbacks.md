title: Going back: never repair a server, replace it
sum: Why servers that are patched by hand cannot be trusted, how finished images make the way back easy, and what no way back can undo.
words: rollback roll forward immutable infrastructure mutable configuration drift image ami docker container stateless golden image terraform infrastructure as code automated rollback versioned artifact config change feature flag bad data
---
Ten servers have been running for two years. Now and then somebody logged in and changed something: here a newer library, there a setting "just for a test". Officially all ten are equal. In reality no two are.

::cells What is really on them
row Server: 1, 2, 3, 4, 5
row Java: 17, 17, 21:hot, 17, 17
row Memory setting: 4 GB, 4 GB, 4 GB, 8 GB:hot, 4 GB
row Test file left: no, no, no, no, yes:hot
::

A customer has an error, but only sometimes: when the request lands on server 3. And "go back to yesterday" does not work, because nobody knows what yesterday was. This slow growing apart is called **drift**.

> ex: Paper cups|A china cup gets a crack, is glued, gets another one. With paper cups you never repair: you take a new one, and it is exactly like all the others.

## Never change, always replace
::stack Two ways to update
cols: | Change the running server | Replace it
{plain} New version | Log in, install, restart | Start new servers from a finished image, remove the old ones
{plain} Are all equal? | Less and less | Always, they come from the same image
{plain} Way back | Undo by hand, and hope | Start the image from yesterday
{plain} A sick server | Search and repair | Throw it away, take a new one
{good} Name in books | *Mutable* | *Immutable* infrastructure
::

An **image** is a finished, frozen package: operating system, libraries, your program. It has a number and is never changed ([Docker](docker.html)).

::flow From the code to the servers
Code, version 42:c@0,0 | Pipeline:s@1,0 | Shelf of images:st@2,0
New servers with 42:ok@1,1 | Image 41:x@2,1
Code, version 42 > Pipeline
Pipeline > Shelf of images: image 42
Shelf of images > New servers with 42
Shelf of images -- Image 41
::

### What must be true for it
If servers are thrown away at any time, nothing important may lie on them.

::stack Where things live instead
cols: What | Not here | But here
{plain} Uploaded pictures | Disk of the server | [Object storage](object-storage.html)
{plain} Who is logged in | Memory of the server | [Redis](redis.html), or in the token
{plain} Log lines | A file on the server | Sent away at once ([log collection](log-aggregation.html))
{plain} Settings, passwords | Typed in by hand | Given from outside at the start ([secrets](secrets.html))
::

The price: also for a tiny change you must build an image and exchange servers, some minutes instead of ten seconds. A good [pipeline](ci-cd.html) makes that bearable.

## Four ways back, from quick to slow
::bars Time until users are well again
Switch the [flag](feature-flags.html) off | 1 second | 1 | good
Turn the [blue-green](blue-green.html) switch | 5 seconds | 5 | good
Old image, server by server | 5 to 15 minutes | 600
Build the old code again | 30 minutes | 1800 | hot
::

The last one is no good plan: perhaps a library has disappeared from the internet in the meantime. So **keep the last images**.

## What no way back can undo
::flow Version 42 has run for one hour
Version 42:bad@0,1
Programs: back in minutes:ok@1,0
Wrong prices in the database:bad@1,1
4,000 emails sent, 200 cards charged:bad@1,2
Version 42 +> Programs: back in minutes
Version 42 => Wrong prices in the database
Version 42 => 4,000 emails sent, 200 cards charged
::

- **Wrong data** stays wrong. You need a program that repairs it, or a [copy from before](reliability.html).
- **Things done outside** (emails, payments) can only be made good again: an apology, money back.
- **Changed tables:** if version 42 has removed a column, version 41 cannot start. So only [add, and remove much later](schema-migrations.html).

That is why the first minutes matter, and why a [canary](canary.html) is worth it: it makes the damage small **before** you notice it.

## Settings are changes, too
Many of the biggest failures did not come from new code, but from **one changed line in a setting**, sent to all servers in the same second. So treat settings like code: stored with versions, read by a second person, rolled out step by step, with a way back.

## Back, or quickly forward?
::flow In the night at 2 o'clock
Do users suffer, and is the reason unclear?:p@0,0 | Go back:ok@1,0
Is the way back closed (data, tables)?:p@0,1 | Repair, small step forward:s@1,1
Do users suffer, and is the reason unclear? +> Go back: yes
Do users suffer, and is the reason unclear? > Is the way back closed (data, tables)?: no
Is the way back closed (data, tables)? > Repair, small step forward: yes
::

The rule for the night: **first back, then think.** Nobody writes good code at 2 o'clock with 100 angry customers. Looking for the reason can wait until everything works again.

### The machine can do it
After each roll-out the pipeline watches for 10 to 30 minutes: errors, speed, orders. If one of them crosses its limit, it goes back by itself and tells the team. Take limits that react to real trouble, not to every small wave, otherwise nobody trusts it.

## The official words
| They say | It means |
| **Immutable infrastructure** | A server is never changed, only replaced |
| **Golden image (AMI)** | The ready picture that every new server starts from |
| **Infrastructure as code (Terraform)** | The servers are written down like a program |
| **Automated rollback** | A bad number, and it goes back by itself |
| **Roll forward** | Not back, but quickly on to a repaired version |

!! I never repair a running server. I start new ones from a numbered image and throw the old ones away.
!! So the way back is simple: start the image from yesterday. It must still be on the shelf.
!! A way back does not repair wrong data or sent emails. So I add to tables first and remove much later.

?? What is configuration drift?
Servers that should be equal become different, because each was changed by hand now and then.
?? Why must servers be without memory of their own?
They can be replaced at any time. Files, sessions and logs must lie outside.
?? Why not build the old version again?
It takes long, and the result can differ, for example because a library has changed. Keep the finished image.
?? What can a rollback not undo?
Wrong data, sent emails, charged cards, removed columns.
?? When do you go forward instead of back?
When the way back is closed or the reason is clear and the repair is tiny.
