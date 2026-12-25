title: Heartbeats: are you still there?
sum: A small message every second says "I live". How often, how long to wait, why healthy machines are declared dead, and why being alive is not the same as working.
words: heartbeat failure detection interval timeout push pull suspect gossip swim phi accrual false positive jitter liveness readiness worker thread kafka session timeout
---
A machine that dies does not send a message saying "I am dead now". It is just silent. So we turn it around: everybody says again and again "**I am alive**". When that stops, something is wrong.

> ex: The mountain hut|A climber promises: "I will call every evening at six." One evening there is no call. Maybe the battery is empty. After the second evening the people in the valley send somebody up.

::seq A life in heartbeats
Worker 3 | Watcher
0>1: alive
0>1: alive || every second
0!: power cut
1: 1 second of silence
1: 3 seconds of silence
1!: worker 3 is dead, give its work to others
::

The watcher only keeps a small table:

::tables Who was heard when?
[workers] worker, last sign, state
1, 0.4 s ago, alive !ok
2, 0.9 s ago, alive !ok
3, 5.2 s ago, dead !hot
op limit: 5 s
::

## Two ways: call, or be called
::stack Who starts?
cols: | They report (push) | The watcher asks (pull)
{plain} How | "I am alive" | "Are you alive?" "Yes"
{plain} The watcher must know everybody before | No, new ones report by themselves | Yes
{plain} Can it check more? | Only what they say | It can ask real questions: "is the database reachable?"
{plain} Example | Workers in Hadoop, consumers of Kafka | [Load balancer](load-balancers.html), Kubernetes, Prometheus
::

## Two numbers decide everything
**How often** (interval) and **how long do I wait** (timeout).

::lanes Every second a sign, dead after five seconds
x: 0, 1 s, 2 s, 3 s, 4 s, 5 s, 6 s, 7 s, 8 s
lane Signs :: 0-0.5 ok:ok; 1-1.5 ok:ok; 2-2.5 ok:ok
lane Machine :: 0-2.7 lives:ok; 2.7-8 is dead:hot
lane Watcher :: 0-7 believes it lives:warm; 7-8 "dead":hot
::

From the last sign to the word "dead" it takes 5 seconds. In this time requests still go to the dead machine.

::stack Short or long timeout?
cols: | 2 seconds | 60 seconds
{plain} A real death is noticed | At once | After a minute of errors
{plain} A short pause of a healthy one | **Wrong alarm** | Nobody minds
::

A wrong alarm is not harmless: the work of the machine is moved, data are copied, everybody gets more to do. Then the next one is late too. So a simple rule: **the timeout is several times the interval**. One lost message must not kill anybody. For example every second, dead after 5 to 10.

## Why does a healthy machine stay silent?
- The network has lost or delayed the message.
- The processor is at 100%, the little message has to wait.
- The program is cleaning up its memory and stands still for 8 seconds.
- The virtual machine is being moved to another computer.

So silence never means "dead" for sure. It means "**I do not know**".

### A step in between: suspected
::flow Three states instead of two
Alive:ok@0,0 | Suspected, no new work:cache@1,0 | Dead, move its work:bad@2,0
Alive > Suspected, no new work: 3 missed
Suspected, no new work => Dead, move its work: 10 missed
Suspected, no new work +> Alive: a sign!
::

Clever systems do not use a fixed number at all. They learn how regular the signs of this machine usually are and calculate how strange the silence is (*phi accrual*, used by Cassandra).

## With a thousand machines
::bars Messages per round with 1,000 machines
All report to one | 1,000 | 1000 | good
Each tells 3 others (gossip) | 3,000 | 3000 | good
Everybody tells everybody | 999,000 | 999000 | hot
scale: log
::

- **All to one:** simple. But if this one dies or is cut off, everything looks dead.
- **Everybody to everybody:** nobody does this with many machines.
- **[Gossip](gossip.html):** each tells a few others what it knows. No single weak place, and it grows well.

## The letter can carry something
If you send a message anyway, put something useful in it: "I am alive, I have 3 free places, my disk is 80% full." So the watcher knows at the same time where to send the next work.

## The trap: alive, but useless
In many programs an own small thread sends the heartbeat. The worker thread hangs forever, and the heartbeat happily goes on: "I am alive!"

::flow The heart beats, the hands stand still
Heartbeat thread:ok@0,0 | Watcher:s@2,0
Worker thread, stuck for 20 minutes:bad@0,1 | Queue is growing:q@2,1
Heartbeat thread +> Watcher: alive, alive, alive
Queue is growing => Worker thread, stuck for 20 minutes: nobody takes it
::

So ask for **progress**, not only for life:
- Kafka has two limits. The heartbeat, and a second one: "you must come and fetch new messages within 5 minutes, otherwise you are out".
- Kubernetes asks two questions: **alive?** (otherwise restart) and **ready?** (otherwise send no requests).

> warn: Do not ask too much either|If "alive?" also checks the database, and the database is down for a minute, then **all** servers are restarted at the same moment. Now you have two problems. "Alive?" should only look at the program itself.

## Good habits
1. Timeout = several missed signs, not one.
2. Not everybody at the same moment: add a bit of chance to the interval.
3. "Dead" must be safe also when it was wrong: use [numbers against the old one](split-brain.html).
4. Let the heartbeat stop when the real work stops.

## The official words
| They say | It means |
| **Failure detection** | Finding out that somebody is gone |
| **False positive** | Called dead, but only slow |
| **SWIM** | Ask others to try too, before calling somebody dead |
| **Liveness, readiness probe** | Is it alive, and can it take work already |

!! Nodes send a small sign of life. If several are missing, the node is treated as failed.
!! A short timeout finds failures quickly but gives wrong alarms. I take several intervals.
!! Alive is not the same as working. I check progress too, not only the heartbeat.
?? Why is silence not a proof of death?
The message may be lost, or the machine is only paused or overloaded.
?? Every 2 seconds a sign, timeout 10 seconds. How many may get lost?
Four in a row. When the fifth is missing too, the machine is declared dead.
?? What is the advantage of push over pull?
New machines report by themselves. The watcher does not have to know their addresses.
?? Why should "alive?" not check the database?
If the database is down for a moment, all servers would be restarted together.
?? A worker hangs but its heartbeat goes on. How do you notice?
By asking for progress, for example "has fetched new work in the last 5 minutes".
