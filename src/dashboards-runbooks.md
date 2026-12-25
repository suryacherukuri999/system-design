title: One screen to look at, one page that says what to do
sum: How to build a screen that answers questions in ten seconds, and written steps that somebody half asleep can follow.
words: dashboard grafana panel red use overview service drill down annotation deploy marker heatmap runbook playbook on call incident mitigation escalation automation post mortem dashboards as code
---
The phone rings at 3 AM: "Payment, 4 percent errors." You open the screen with the numbers. There are 60 small pictures on it, in twelve colours. Which one matters? And when you have found something: what do you do now? The person who knows is on holiday.

Two things help: a **screen** (*dashboard*) that shows at one glance where it hurts, and a **written plan** (*runbook*) that says what to do.

::flow From the ring to the end
Alarm:bad@0,0 | Screen: where?:s@1,0 | Plan: what to do?:hl@2,0
Works again:ok@2,1 | Learn, improve the plan:s@1,1
Alarm > Screen: where?
Screen: where? > Plan: what to do?
Plan: what to do? +> Works again
Works again > Learn, improve the plan
::

> ex: The cockpit|A pilot has a few big instruments right in front. And for "engine 2 is burning" there is a list on paper. Nobody thinks it up at that moment.

## Three floors of screens
::stack From far away to very near
cols: Floor | Answers | Who looks at it
{good} The whole business | Do people buy? Orders per minute, logins, errors of all services | Everybody, on the wall
{tcp} One service | Is payment healthy? Requests, errors, time | The team
{plain} One machine or database | Why is it full? Processor, memory, connections, locks | Whoever is searching
::

From each floor a click leads to the one below. So you go from "fewer orders" to "payment" to "database connections 100 of 100" in one minute.

## A good screen for one service
::cells Read from top to bottom
row Row 1: requests:cool, errors:hot, time p99:warm
row Row 2: database:cool, bank:cool, queue:cool
row Row 3: processor:dim, memory:dim, disk:dim
::

- **Top:** what users feel. If this row is fine, close the screen.
- **Middle:** those that this service depends on. Is the bank slow?
- **Bottom:** the machines.

::stack The right picture for each kind of number
cols: Question | Picture
{plain} How does it change? | Line
{plain} How much is it right now? | One big number, with a colour
{plain} How are the slow ones spread? | Boxes over time (*heat map*), or p50 and p99 as two lines
{plain} Which ten customers make the most load? | Table, sorted
{hot} Shares of errors by kind | Not a round cake. Lines or bars can be compared better
::

### Typical mistakes
- Sixty pictures. Nobody finds anything. Eight to twelve are enough.
- Only averages. ([They lie](metrics.html))
- No limit drawn. Is 400 ms good or bad? A thin line at the goal says it.
- Each picture has another time span.

### Draw the changes in, too
The most useful line on the screen is the one that says "here a new version was installed":

::plot The reason can be seen at once
x: time
y: errors in percent
xt: 0=19:30, 10=19:40, 20=19:50, 30=20:00
yt: 0, 2, 4, 6
line Errors [hot]: 0 0.1, 11 0.1, 12 3.9, 16 4.3, 21 4.1, 22 0.2, 30 0.1
mark 11 0.1 al: new version
mark 21 4.1 ar: old version again
::

And keep the screens **as text beside the code**, like everything else. Otherwise somebody drags something around, and nobody knows how it was before.

## The written plan
For each alarm there is one short page. The link to it stands **in the alarm**.

::note Plan: payment, too many errors
What it means || More than 2 % of the payments fail. Customers cannot buy.
Look first || Screen "payment", row 1. All countries or only one?
New version in the last hour? || Yes: go back. Command: ./deploy.sh payment --previous
Is the bank slow (row 2)? || Yes: switch the flag "second-bank" on
Database connections 100 of 100? || Yes: start two more servers. Command: ...
Still not better after 15 minutes? || Call the person on duty of the database team
Afterwards || Write down what it was. Was this page right?
::

### What makes it good
::stack Bad and good sentences
cols: Bad | Good
{plain} "Check the database" | "Open this link. If the number is above 90, go to step 4"
{plain} "Restart if needed" | `kubectl rollout restart deploy/payment`, takes 1 minute, does no harm
{plain} 14 pages of background | The next step fits on a phone
{plain} "Ask Ben" | "Call the database team: number ..."
::

- **First stop the pain,** then search for the reason. Going back to the old version needs no understanding.
- Write beside each command what it does and whether it can break something.
- Somebody who has never seen the service should try it out **on a quiet afternoon**.

### It gets old quickly
A plan that names a server that no longer exists is worse than none. So: date and owner at the top, and after each use one minute for corrections. Who used it knows best what was missing.

## Let the machine do it
If the same page says "restart the server" for the third time, a program should do it.

::steps From paper to a robot
Written steps | a person reads and types | 20 minutes
A button | a person decides, the program does it | 2 minutes
By itself | the program does it and tells the team afterwards | 10 seconds
::

But careful: the robot needs a limit. "Restart at most two servers in ten minutes, then call a person." Otherwise it restarts everything, all night, and the true reason stays hidden.

## After it is over
When it works again, the team writes one page: what happened when, why, what helped, what will we change? Without "who is guilty?". Whoever is afraid tells only half, and then the same thing happens again.

## The official words
| They say | It means |
| **Overview, drill down** | The large picture first, then click into one part |
| **Panel, heatmap** | One picture on the board, and one that shows by colour |
| **Annotation** | A mark on the curve: here a new version went out |
| **Runbook (playbook)** | What to do, step by step, at night |
| **Incident, mitigation** | Something is broken, and first the bleeding is stopped |
| **MTTR (mean time to recovery)** | How long until it works again |
| **Post mortem (blameless)** | Written afterwards: what happened and what we change, blaming nobody |

!! My screen has what users feel at the top, below it what the service depends on, and the machines at the bottom.
!! Each alarm links to a page with clear steps: look here, if this then do that, then call these people.
!! First stop the pain, then look for the reason. Steps that repeat are done by a program, with a limit.

?? What stands at the top of a service's screen?
Requests, errors and time per answer: what the users feel.
?? Why draw new versions into the picture?
Most failures begin with a change. The line shows the connection at once.
?? What is a runbook?
A short page for one alarm: what it means, where to look, what to do, whom to call.
?? How do you keep it from getting old?
It has an owner, is tried out now and then, and is corrected after each use.
?? What must an automatic repair have?
A limit, and a message to the team, so that it does not hide a real problem.
