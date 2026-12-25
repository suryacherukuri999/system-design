title: Design a monitoring and alarm system
sum: 8,000 servers report 200,000 numbers per second. The system keeps them, checks 5,000 rules all the time, and wakes one person, not fifty, when it matters.
words: design monitoring alerting system metrics prometheus time series agent push pull scrape kafka ingestion tsdb retention downsampling rule evaluator pending firing resolved grouping silence escalation pagerduty on call
---
In [the four golden numbers](monitoring.html) you saw what to measure, and in [good alarms](alerts.html) when to wake somebody. Now we build the machine behind it: it collects, keeps, checks and calls.

> ex: The fire station of a town|Smoke detectors in 8,000 houses send a sign of life every ten seconds. In the station somebody watches the signals. One short beep means nothing. Smoke for five minutes means: send a car. And if a whole street beeps, send **one** team, not a hundred.

## What should it do?
::stack Agree on this first
cols: It should | It should not
{good} Collect numbers from all servers | Collect sentences ([logs](log-aggregation.html)) or [traces](tracing.html)
{good} Keep them for two years, older ones roughly | Keep every single number forever
{good} Check rules like "above 90% for 5 minutes" | Repair the problem by itself
{good} Tell the right person, by phone, chat or mail | Tell everybody everything
::

And the hard promise: it must work **exactly when everything else is broken**.

## Rough numbers
::steps What comes in
Lines | 8,000 servers × 250 numbers each | 2 million lines (series)
Points | one point per line every 10 seconds | 200,000 per second
Raw | 200,000 × 16 bytes | 280 GB per day
Squeezed | neighbours are nearly equal, so about 1.4 bytes per point | 24 GB per day
30 days | 24 GB × 30, three copies | about 2 TB
Rules | 5,000, each checked every 30 seconds | 170 checks per second
::

So the amount of data is small. The difficult part is the **number of points per second**, and that nothing may stop the alarm.

## Two roads in one system
::flow Above: the numbers come in. Below: the rules are checked
Servers:c@0,0 | Door:lb@1,0 | Line:q@2,0 | Writers:w@3,0
Phone, chat:x@0,1 | Alarm manager:s@1,1 | Rule checkers:hl@2,1 | Points:db@3,1
Servers > Door
Door > Line
Line > Writers
Writers > Points
Rule checkers > Points: every 30 s
Rule checkers > Alarm manager
Alarm manager > Phone, chat
::

## Collecting
On each server runs a small **helper**. It reads the numbers of the machine and of the programs on it, and sends them on.

Should the helper **bring** the numbers, or should we **fetch** them? Both work, and [here is the comparison](time-series-databases.html). Fetching has one nice side: if a server does not answer, you know at once that it is dead. Bringing is easier when servers come and go every minute, or live behind a wall. We let the helpers bring them, and we also **miss** them: a server that is silent for one minute is an alarm by itself.

The helper sends all its numbers in one packet.

::bars Requests per second at the door
scale: log
Every number alone | 200,000 | 200000 | hot
One packet per server | 800 | 800 | ok
::

If the door does not answer, the helper keeps the last packets and tries again later.

## Why a line in between?
The database needs a restart, and that takes three minutes. Without the line, three minutes would be lost. With it, 36 million points simply wait.

All points of one series must stay in order. So the name of the series decides the partition, and with it the writer.

::flow One series always takes the same way
cpu of server 7:c@0,0 | cpu of server 9:c@0,1 | orders of server 7:c@0,2
Line 0:q@1,0 | Line 1:q@1,2
Writer A:w@2,0 | Writer B:w@2,2
cpu of server 7 > Line 0
cpu of server 9 > Line 0
orders of server 7 > Line 1
Line 0 > Writer A
Line 1 > Writer B
::

## Keeping: new is exact, old is rough
Nobody asks how busy server 7 was at 14:03:10 last year. But "how was December last year?" is a good question.

::lanes The older, the coarser
x: now, 2 hours, 30 days, 2 years
lane In memory, 3 copies :: 0-1 every 10 s:hot
lane On fast disks :: 0.3-2 every 10 s, in blocks of 2 hours:warm
lane In the object store :: 1-3 one value per hour (average, highest):ok
::

::stack How large is it?
cols: Layer | Points of one series | Asked by
{hot} 2 hours in memory | 720 | the alarms, all the time
{warm} 30 days on disk | 259,000 | people who look for a mistake
{good} 2 years, hourly | 17,500 | people who plan
::

Old data is thrown away in whole blocks. That costs nothing. How the points are squeezed, and how a block looks inside, is shown in [time series databases](time-series-databases.html).

> warn: The label that kills|Each new combination of labels is a new series. Somebody adds the **user number** as a label, and 2 million series become 200 million over night. So the door counts: a service may have at most 50,000 series. What is above is refused, and the team gets a message.

## One question on its way
"How long do the orders take, on average, in the last hour?"

::steps From the question to a line on the screen
Find the lines | "service = orders" and "name = duration". A list of labels says which 40 series fit
Choose the layer | One hour: everything is still in memory
Read | 40 series × 360 points, from several machines at the same time
Calculate | Put together into 60 values, one per minute
Remember | Ten people look at the same picture. The answer is kept for 10 seconds
::

## Checking the rules
::note One rule, as the team writes it
name: payments are slow || so that a human understands it
value: average duration, service = payments || the question
is above: 500 ms || the border
for: 5 minutes || not at the first beep
how loud: wake somebody || or only a chat message
team: payments || who gets it
::

The rules live in a normal database, because they change seldom and must be exact. The checkers keep them in memory.

::flow The life of an alarm
Fine:p@0,0 | Waiting:p@1,0 | Ringing:hl@2,0
Over:p@1,1 | Somebody cares:p@2,1
Fine > Waiting: above 500 ms
Waiting > Ringing: for 5 minutes
Ringing > Somebody cares: "I have it"
Somebody cares > Over: below again
Over > Fine
::

::lanes A short peak does not ring
x: 0 min, 5 min, 10 min, 15 min, 20 min
lane Duration :: 0-0.8 fine:ok; 0.8-1.2 high:hot; 1.2-2 fine:ok; 2-3.6 high:hot; 3.6-4 fine:ok
lane Alarm :: 0-0.8 fine:ok; 0.8-1.2 wait:warm; 1.2-2 fine:ok; 2-3 waiting:warm; 3-3.6 rings:hot; 3.6-4 over:ok
::

**Who checks what?** The 5,000 rules are shared among 5 checkers. Each rule is checked by **two** of them, so that no rule is forgotten when one dies. Then two may ring for the same thing, but the alarm manager knows the name of the alarm and lets only one through.

## One failure, one call
The database of the orders dies. 40 services depend on it, and each has 20 rules.

::bars Messages for this one failure
Every rule by itself | 800 | 800 | hot
One per service | 40 | 40 | warm
Only the cause: "orders database is down" | 1 | 1 | ok
::

::steps What the alarm manager does
Wait | 30 seconds, to collect what belongs together
Group | Same service, same region: one message with a list
Hush | "Orders database down" is ringing. Then all alarms that depend on it stay silent
Look at the calendar | Planned work between 2 and 3 o'clock? No call
Choose | "Wake somebody": phone. "Look at it today": chat. "Good to know": mail once a day
::

## Nobody answers
::lanes The alarm climbs the ladder
x: 0 min, 5 min, 10 min, 15 min, 20 min
lane Anna, on duty :: 0-1 phone:warm; 1-2 phone again:warm
lane Ben, second :: 1-3 phone:warm
lane Head of the team :: 3-3.6 phone:hot
mark 3.6: "I have it"
::

As soon as somebody says "I have it", the ladder stops.

## Who watches the watcher?
If the monitoring dies, it is very quiet, and quiet looks like "all is well". So a second, tiny system in **another place** gets a sign of life every minute. If the sign does not come, it calls ([dead man's switch](alerts.html)).

And one more rule: the monitoring must not depend on the things it watches. It has its own machines, its own database, its own way to the phone network.

## The whole picture
::flow Numbers from left to right, alarms from right to left
Helpers:c@0,0 | Door:lb@1,0 | Line:q@2,0 | Writers:w@3,0
Pictures:c@0,1 | Questions:s@1,1 | Memory, 2 hours:cache@2,1 | Disks:st@3,1
Phone, chat:x@0,2 | Alarm manager:s@1,2 | Rule checkers:hl@2,2 | Rules:db@3,2
Helpers > Door
Door > Line
Line > Writers
Writers > Disks
Writers > Memory, 2 hours
Pictures > Questions
Questions > Memory, 2 hours
Rule checkers > Memory, 2 hours
Rules > Rule checkers
Rule checkers > Alarm manager
Alarm manager > Phone, chat
::

## When something fails
| What breaks | What happens |
|---|---|
| A writer | The points wait in the line, another writer goes on from the bookmark |
| A checker | Its rules are checked by a second one anyway |
| The disks | The alarms still work, they need only the memory |
| The phone company | A second one is used, and the chat as well |
| The whole system | The tiny watcher in another place calls |

## The official words
| They say | It means |
| **Pull, push** | The server fetches the numbers, or they are sent |
| **Agent, scrape** | The small helper on each machine, and fetching from it |
| **TSDB (time series database)** | A database for numbers over time |
| **Cardinality** | How many different rows of numbers |
| **Downsampling, retention** | Coarser with age, and gone at some time |
| **Alert evaluator** | Checks the rules every minute |
| **Silence, escalation** | Quiet for a while, and who is next if nobody answers |

!! "Writes are many and append only, so points go through Kafka into a time series store. Recent data stays in memory, because the alerts read only the last minutes."
!! "An alert has states: pending, firing, resolved. The 'for 5 minutes' avoids noise, and a stable alert name avoids duplicates."
!! "Grouping and inhibition turn 800 alerts into one call. And an independent heartbeat tells me when the monitoring itself is dead."

?? Why do the helpers send packets instead of single numbers?
200,000 single requests per second would be mostly overhead. With one packet per server every 10 seconds there are only 800.
?? Why is there a line (Kafka) in front of the database?
If the database is slow or restarts, the points wait there and nothing is lost. Peaks are smoothed too.
?? The duration is above the border for 2 minutes and then fine again. The rule says "for 5 minutes". What happens?
The alarm goes to "waiting" and back to "fine". Nobody is called.
?? A database dies and 800 rules are broken. Why does only one person get one call?
The manager groups what belongs together, and alarms that depend on the dead database stay silent while its own alarm rings.
?? The monitoring itself is dead. How do you notice?
A small independent system expects a sign of life every minute. When it does not come, it calls.
