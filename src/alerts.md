title: Alarms: wake people only when it matters
sum: What a good alarm looks like, how not to miss anything and not to cry wolf, error budgets and burn rate, and who watches the watchman.
words: alerting monitoring symptom cause threshold for duration rate of change anomaly absence slo error budget burn rate severity page ticket escalation on call pagerduty alertmanager grouping deduplication inhibition silence alert fatigue dead man switch heartbeat black box synthetic
---
There are two ways to do it badly:

::stack Too few, or too many
cols: | Too few alarms | Too many alarms
{hot} What happens | Customers write on the internet that nothing works. You did not know | The phone rings 40 times a night, for nothing
{hot} The end | You learn of failures last | People put the phone away, and miss the real one
::

> ex: The smoke detector|If it screams each time you make toast, you take out the battery. Then it is silent when the house burns.

**Watching** (monitoring) means: numbers are collected all the time. **Alarming** means: a rule decides that a **person must do something now**.

## The test for each alarm
Before you make one, answer three questions. If one answer is no, it is not an alarm, but a line on a screen.

::flow May it wake somebody?
Do users suffer, or will they soon?:p@0,0 | Must it be done now?:p@1,0 | Can a person do something?:p@2,0
Only a picture on the screen:c@0,1 | A ticket for tomorrow:s@1,1 | Ring!:bad@2,1
Do users suffer, or will they soon? > Must it be done now?: yes
Must it be done now? > Can a person do something?: yes
Can a person do something? => Ring!: yes
Do users suffer, or will they soon? > Only a picture on the screen: no
Must it be done now? > A ticket for tomorrow: no
::

### What hurts, not why
"Processor at 95 percent" is a **cause**, perhaps. Perhaps the server is just working well. "3 percent of the payments fail" is what **users feel**. Ring for that. There are a hundred causes, but only a few things that users feel. So a few alarms are enough, and they also catch causes that you have never thought of.

::stack Cause or symptom
cols: Look at it when searching | Ring for this
{plain} Processor at 95 % | Answers take more than 2 seconds
{plain} One server of 20 is dead | More than 1 % of the requests fail
{plain} The queue is a bit longer | Emails arrive 30 minutes late
{good} The exception | Disk full in 3 hours: users feel nothing yet, but soon everything will stand still
::

## Kinds of rules
**1. Above a limit, for some time.** The "for some time" is important, otherwise every small peak rings:

::plot Errors in percent. The rule: above 2, for 5 minutes
x: minutes
y: percent
xt: 0, 5, 10, 15, 20, 25, 30
yt: 0, 2, 4, 6
line Limit [dim]: 0 2, 30 2
line Errors [hot]: 0 0.3, 5 0.4, 6 3.8, 7 0.5, 14 0.4, 16 2.8, 18 4.1, 21 4.6, 24 4.9, 30 5.1
mark 6 3.8 a: too short, quiet
mark 21 4.6 al: ring!
::

**2. Quick change.** "Orders are 60 percent lower than ten minutes ago." No limit is crossed, but something has happened.

**3. Different from usual.** The system learns: Monday at 9 there are always 2,000 per second. Today 300. Good for things with a daily rhythm, but it gives false alarms on holidays.

**4. Silence.** "For 10 minutes no backup has reported." A dead program sends no errors! So give an alarm if something that should come does **not** come.

## Alarm by budget
Your promise: 99.9 percent of the requests succeed in 30 days ([SLO](availability.html)). So 0.1 percent may fail. That is your **budget**. The question is not "is there an error?" but "**how fast are we using it up?**"

::stack The burn rate, with a promise of 99.9 %
cols: Errors now | Speed | Budget is gone in | What to do
{plain} 0.1 % | 1 × | 30 days | Nothing, as planned
{tcp} 0.3 % | 3 × | 10 days | A ticket for this week
{warm} 0.6 % | 6 × | 5 days | Ring, if it lasts for 6 hours
{hot} 1.44 % | 14.4 × | 2 days | Ring, if it lasts for 1 hour
{hot} 100 % | 1,000 × | 43 minutes | Ring at once
::

The big advantage: you no longer have to guess limits. A small, long problem and a short, big one are both found, and a blink rings nobody.

## From the rule to the person
::flow One failure, one call
40 rules ring at once:bad@0,0 | Sort and join:hl@1,0 | One message:s@2,0
Person on duty:c@2,1 | After 5 minutes, second person:c@1,1 | After 15 minutes, the boss:c@0,1
40 rules ring at once => Sort and join
Sort and join > One message
One message > Person on duty
Person on duty > After 5 minutes, second person: no answer
After 5 minutes, second person > After 15 minutes, the boss: no answer
::

- **Join** (*grouping*): 40 servers have lost the database. That is one message with 40 names, not 40 calls.
- **Once** (*deduplication*): the same alarm every minute rings only the first time.
- **Be quiet if the reason is known** (*inhibition*): if the whole data centre is dead, nobody needs "server 7 does not answer".
- **Pause** (*silence*): tonight from 2 to 3 the database is being moved.

::stack How loud?
cols: Level | Example | Way
{hot} 1 | Nobody can pay | Call, at any time
{warm} 2 | Search is slow, one country is affected | Call during the day, message at night
{tcp} 3 | A certificate ends in 14 days | Ticket
::

## The message itself
::note Read at 3 AM with one eye open
Payment: 4.2 % errors (normal 0.1), for 6 minutes || what, how bad, since when
About 300 customers per minute cannot pay || what it means
Started 2 minutes after version 4f2a91c || what has changed
Picture: ..., what to do: ... || [the screen and the instructions](dashboards-runbooks.html)
::

## Keep it quiet
Once a month look at the list: which alarm has rung how often, and what was done? Whoever rang ten times and nobody did anything is changed or deleted. More than two calls per shift are too many.

## Who watches the watchman?
If the alarm system itself is dead, everything is quiet. Wonderful silence! Two tricks:

::seq The dead man's switch
Alarm system | Watcher outside | Person
0>1: I am alive
wait 0: 1 minute
0>1: I am alive
0!: crashes
1: nothing for 3 minutes
1=>2: the alarm system is dead!
::

And **look from outside**: a small robot in another place opens the page every minute, logs in and puts something into the cart. It also finds what no server knows about: a wrong [DNS](dns.html) entry, an expired certificate.

## The official words
| They say | It means |
| **Threshold** | The line that must not be crossed |
| **Severity** | Wake somebody up, or a ticket for tomorrow |
| **On call, escalation** | Who is on duty, and who is next if nobody answers |
| **Alert fatigue** | So many alarms that nobody looks any more |
| **Black box, synthetic monitoring** | Testing from outside like a user |
| **Dead man's switch (heartbeat alert)** | An alarm because the usual sign did not come |
| **PagerDuty, Alertmanager** | Two well known tools |

!! An alarm means that a person must do something now. Everything else is a ticket or a line on a screen.
!! I ring for what users feel, and by how fast the error budget is being used up.
!! One failure gives one call. And something outside watches the alarm system itself.

?? What is the difference between a symptom and a cause?
A symptom is what users feel, such as failed payments. A cause is, for example, a full disk. Ring for symptoms.
?? Why "for 5 minutes" in a rule?
So that a short peak, which is over by itself, wakes nobody.
?? What does a burn rate of 14 mean?
The allowed errors of 30 days are being used up 14 times too fast, so they are gone in about 2 days.
?? Why do you need an alarm for silence?
A dead program sends no errors. Only the missing sign of life shows it.
?? What is a dead man's switch?
The alarm system sends "I am alive" regularly to somebody outside. If it stops, the one outside calls.
