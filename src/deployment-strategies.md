title: Bringing a new version to the users: six ways
sum: Ten servers run version 1. How do you get version 2 onto them without a break, and with a quick way back? Six ways compared.
words: deployment strategies recreate rolling blue green canary shadow feature flag dark launch release deploy rollback downtime exposure maxunavailable maxsurge zero downtime
---
Your shop runs on ten servers, with version 1. Version 2 is ready and tested. Now it must get onto the servers while people are shopping.

All tests were green. Still something can go wrong: real data is dirtier than test data, real load is higher, and a setting is different. Most big failures happen **right after a change**. So the question is not only "how do we install it?", but "**how do we notice quickly, and how do we get back?**"

> ex: A new soup in a restaurant|You can close for an hour and change the menu. You can change it table by table. You can prepare a second kitchen. Or you let two guests taste first.

## Four questions for each way
::stack What you compare
cols: Question | Meaning
{plain} Is there a break? | Can people shop during the change?
{plain} How many are hit by a mistake? | All, a tenth, or a hundred people
{plain} How quick is the way back? | Seconds or half an hour
{plain} What does it cost? | Additional servers, additional work
::

## 1. Stop, install, start (*recreate*)
::lanes All ten at the same time
x: 0, 1 min, 2 min, 3 min, 4 min
lane 10 servers :: 0-1 version 1:cool; 1-2.4 closed:hot; 2.4-4 version 2:ok
::

The simplest way. There are never two versions at once. But the shop is closed, and going back means closing again. Good for tools in the office, night jobs, or when both versions cannot live side by side.

## 2. One after the other (*rolling*)
::cells Two servers at a time
row Start: 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool
row A bit later: 2:ok, 2:ok, new:warm, new:warm, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool, 1:cool
row Nearly done: 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, new:warm, new:warm
row Done: 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok, 2:ok
::

No break, no additional servers. But for some minutes both versions run side by side, and the way back is just as slow. This is the normal case in [Kubernetes](kubernetes.html). ([Step by step](rolling-deployment.html))

## 3. A second house (*blue-green*)
::flow The switch
Users:c@0,1 | Switch:lb@1,1
Blue: version 1:s@2,0 | Green: version 2:ok@2,2
Users > Switch
Switch > Blue: version 1: now
Switch ~> Green: version 2: soon
::

A second, complete set of servers is prepared and tested in peace. Then one switch sends everybody over. Way back: turn the switch again, seconds. Price: double servers for some hours, and if there is a mistake, **everybody** sees it at once. ([Step by step](blue-green.html))

## 4. A few people first (*canary*)
::flow 1 of 100 gets the new version
Users:c@0,1 | Load balancer:lb@1,1
Version 1:s@2,0 | Version 2:ok@2,2
Compare:hl@3,1
Users > Load balancer
Load balancer > Version 1: 99 %
Load balancer > Version 2: 1 %
Version 1 > Compare
Version 2 > Compare
::

If the numbers of the new version are good, it gets 5, then 25, then 100 percent. A mistake hits only a few. But you need good [measuring](monitoring.html) and enough visitors. ([Step by step](canary.html))

## 5. The new one works, but nobody sees it (*shadow*)
::seq Each request goes to both
User | Load balancer | Version 1 | Version 2
0>1: calculate the price
1>2: calculate the price
1~>3: the same, as a copy
2+>1: 30 dollars
1+>0: 30 dollars
3: 31 dollars? Write it down
::

Users always get the answer of version 1. The new one gets a **copy** of the real requests, and you compare its answers and its speed. Wonderful for a new price calculation or a new search. Careful: the shadow must not **do** anything. No second payment, no second email!

## 6. Installed, but switched off (*feature flags*)
The code is on all servers, but behind a switch: `if flag("new_checkout")`. So two things become separate:

- **Deploy:** the code gets onto the servers. Nobody notices.
- **Release:** the switch goes on. For 1 percent, for one country, for all.

Something wrong? Switch off, in a second, without installing anything. ([Step by step](feature-flags.html))

## All six at a glance
::stack Compared
cols: | Break | A mistake hits | Way back | Additional servers
{hot} Recreate | Yes | Everybody | Minutes, with a break | None
{plain} Rolling | No | More and more | Minutes | None or few
{good} Blue-green | No | Everybody, for a short time | Seconds | Double, for hours
{good} Canary | No | 1 percent | Seconds to minutes | Few
{plain} Shadow | No | Nobody | Not needed | Up to double
{good} Feature flag | No | As few as you like | A second | None
::

### Which one?
| Situation | Take |
| Tool for ten colleagues | Recreate, at lunch time |
| Normal service with several servers | Rolling |
| Payments: the way back must take seconds | Blue-green |
| Millions of users, a risky change | Canary |
| New calculation, you want to compare results | Shadow |
| A new button that marketing switches on at 9 | Feature flag |

They go together well: roll out the code, switched off, then switch it on for 1 percent.

> warn: The database does not switch with you|Nearly always both versions use the **same** database. If version 2 renames a column, version 1 breaks, and the way back is blocked. So first change the database in a way that both understand. ([How](schema-migrations.html))

## The official words
| They say | It means |
| **Zero downtime** | Nobody notices |
| **Blast radius (exposure)** | How many are hit when it goes wrong |
| **Dark launch** | The new code runs already, but nobody sees its result |
| **Rollback** | Back to the old version |
| **maxSurge, maxUnavailable** | How many more, and how many fewer, during the change |

!! Most failures come right after a change, so I choose the way by: how many are hit, and how fast can I go back?
!! Rolling is my normal way. For risky changes I take a canary, for seconds back blue-green.
!! Deploying is not releasing: with a feature flag the code is there, and I switch it on when I want.

?? Why can a tested version still fail?
Real data, real load and real settings are different from the test world.
?? What is the difference between blue-green and canary?
Blue-green switches everybody at once and back in seconds. Canary starts with a few and grows.
?? What must a shadow version never do?
Anything that others notice, such as charging a card or sending an email.
?? What is the difference between deploy and release?
Deploy puts the code on the servers. Release lets users see the function.
?? What can block the way back in all of them?
A change of the database that the old version does not understand.
