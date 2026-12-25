title: Canary: let one in a hundred try it first
sum: Send a small part of the users to the new version, compare the numbers, and go on only if they are good. Who gets it, what to measure, how long to wait.
words: canary release weighted routing sticky routing hash user id percentage error rate latency p99 business metric statistical significance automated analysis rollback low traffic tail argo rollouts service mesh
---
Miners once took a small bird with them, a canary. If it became quiet, the air was bad, and everybody left. In the same way a **small part of the users** gets the new version first. If something is wrong, only they notice, and only for some minutes.

::flow 1 percent tries it
Users:c@0,1 | Load balancer:lb@1,1
Version 1:s@2,0 | Version 2:ok@2,2
Compare:hl@3,1
Users > Load balancer
Load balancer > Version 1: 99 %
Load balancer > Version 2: 1 %
Version 1 > Compare
Version 2 > Compare
::

## The steps
::lanes Each step only if the numbers are good
x: 0, 1 h, 2 h, 3 h, 4 h
lane Version 2 gets :: 0-1 1 percent:warm; 1-2 5 percent:warm; 2-3 25 percent:cool; 3-4 100 percent:ok
lane Version 1 gets :: 0-1 99; 1-2 95; 2-3 75; 3-4 0:hot
::

At any moment you can say "stop" and send everybody back to version 1. Its servers are still running, so that takes seconds.

::bars How many of 1 million users see a mistake?
Everybody at once | 1,000,000 | 1000000 | hot
Rolling, stopped at 20 percent | 200,000 | 200000
Canary with 1 percent | 10,000 | 10000 | good
::

## How do you send exactly 1 percent?
::stack Two ways
cols: | By number of servers | By weight
{plain} How | 1 of 20 servers has the new version | The load balancer has the rule "99 to 1"
{plain} Exact? | Only 5, 10, 15 percent ... | Any number, also 0.1 percent
{plain} Needs | Nothing special | A good load balancer or a [service mesh](service-mesh.html)
::

## Who gets it?
**By chance for each request** is a bad idea: Anna sees the new page, clicks, and gets the old one. She thinks the site is broken.

Better: **each user stays where they are.** Calculate a number from the user's ID, always the same one:

::cells hash(user) gives a number from 0 to 99. Below 5: new version
row User: Anna, Ben, Cara, Dev, Eve
row Number: 41, 3:ok, 77, 12, 60
row Version: 1, 2:ok, 1, 1, 1
note: at 25 percent Dev also gets it, and Ben keeps it
::

**Or choose a group:** first your own colleagues, then people who like to test, then one small country, then all.

## What do you compare?
Not "is version 2 good?", but "**is version 2 as good as version 1, at the same time?**" In the evening everything is slower, for both.

::stack Four groups of numbers
cols: What | Version 1 | Version 2 | What it says
{hot} Errors | 0.1 % | 0.9 % | Nine times more: **stop**
{plain} Time for an answer (slowest 1 %) | 400 ms | 410 ms | Fine
{plain} Memory, processor | 55 % | 58 % | Fine
{good} Orders per 100 visitors | 3.1 | 3.0 | Fine. This one finds the silent mistakes
::

The last line is important. If the "buy" button is invisible on small phones, there is no error at all in any log. Only the orders go down.

## Have you seen enough?
In ten minutes 200 people have used the new version, and one had an error. Is that 0.5 percent, or bad luck?

::stack 1 percent canary, 0.1 percent errors are normal
cols: Requests per second (all) | Canary sees in 10 minutes | Normal errors in it | Can you decide?
{hot} 10 | 60 | 0 | No, wait for days or take more users
{plain} 1,000 | 6,000 | 6 | Big problems, yes
{good} 100,000 | 600,000 | 600 | Yes, also small problems
::

With few visitors take a larger part (10 or 25 percent) or wait longer. Some things show only at night or on Monday morning. For important changes let one step run for a whole day.

## Let a machine decide
Nobody looks at curves for four hours without getting tired. So the pipeline does it:

::flow The same loop at each step
Give it more users:s@0,0 | Wait 30 minutes:w@1,0 | As good as version 1?:p@2,0
Back to version 1:bad@2,1
Give it more users > Wait 30 minutes
Wait 30 minutes > As good as version 1?
As good as version 1? +> Give it more users: yes
As good as version 1? => Back to version 1: no
::

Set the limits **before** you start: "errors at most twice as many, answers at most 10 percent slower". Afterwards everybody finds excuses.

## Where a canary does not help
- **Few visitors:** 1 percent of 50 people is nobody.
- **Rare functions:** the yearly tax report is used in January. In December the canary says nothing about it.
- **Changes in many services at once:** the new page needs the new price service. Then 1 percent must go through all of them together. A [feature flag](feature-flags.html) is easier.
- **It must be there at once for all:** a closed security hole.
- **The database:** both versions use the same one. If version 2 writes wrong data, the way back does not repair it.

> note: Canary is not an experiment|A canary asks: "Is it broken?" An [A/B test](ab-testing.html) asks: "Do people like it more?" It runs for weeks and needs half of the users.

## The official words
| They say | It means |
| **Canary release** | A few users first, then more and more |
| **Sticky routing** | The same user stays with the same version |
| **Baseline** | The old version, to compare with |
| **Error rate, p99 latency** | The two numbers that are watched first |
| **Automated canary analysis** | A program compares and decides |
| **Statistical significance** | Enough users, so that it is not only luck |
| **Argo Rollouts, Flagger** | Tools that do it by themselves |

!! A canary gets 1 percent of the users first. I compare it with the old version at the same time, and only then give it more.
!! Each user stays with one version, chosen by a hash of the user's ID.
!! I set the limits before, and besides errors and speed I look at orders, because some mistakes make no error.

?? Why compare with version 1 at the same time and not with yesterday?
Load and speed change during the day. Both versions at the same moment have the same conditions.
?? Why should each user stay with one version?
Otherwise the page changes with every click.
?? What can you do if you have few visitors?
Give the canary a larger part or let each step run much longer.
?? Which number finds a button that nobody can see?
The number of orders. There is no error message for it.
?? What does going back not repair?
Data that the new version has already written wrongly.
