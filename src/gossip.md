title: Gossip: news that spreads by itself
sum: A thousand machines should know who is alive, without a boss. Each one tells a few others, chosen by chance, and after a dozen rounds everybody knows.
words: gossip protocol epidemic push pull push-pull fanout anti entropy rumor mongering swim membership failure detection indirect ping version generation cassandra consul serf redis cluster dynamo convergence
---
A thousand machines form one database. Each one must know: who belongs to us, who is alive, who has which data? You could ask one central place. But if that fails, everybody is blind. So the machines do what people do on the stairs: they **gossip**.

> ex: A rumour in school|Anna tells two friends a secret in the first break. In the next break these three each tell two more. By lunch the whole school knows, and nobody had to use the loudspeaker.

::cells How a piece of news spreads (green knows it)
row Start: A:ok, B, C, D, E, F, G, H
row Round 1: A:ok, B, C, D:ok, E, F, G, H
row Round 2: A:ok, B, C:ok, D:ok, E, F, G:ok, H
row Round 3: A:ok, B:ok, C:ok, D:ok, E, F:ok, G:ok, H:ok
row Round 4: A:ok, B:ok, C:ok, D:ok, E:ok, F:ok, G:ok, H:ok
::

## One round
Every second each machine does the same:

::steps Very simple on purpose
Choose | One to three others, by chance
Tell | "This is what I know about everybody"
Compare | For each entry the newer one wins
::

::seq A talks to B
A | B
0>1: A:12, B:7, C:30
1: C:30 is newer than my C:25, take it
1+>0: B:9, D:4
0: B:9 is newer than my B:7, and D is new to me
::

After this both know the same.

## Which one is newer?
Each machine counts up **its own** number, and nobody else may do that. So a comparison is enough: C:30 is newer than C:25. After a restart the counter would begin at 0, so there is a second number in front: how often was it started? 2:1 is newer than 1:900.

## Why is it so quick?
In each round the number of those who know it nearly doubles.

::plot 1,000 machines, each one tells two others per second
x: round
y: machines that know it
xt: 0, 2, 4, 6, 8, 10
yt: 0, 250, 500, 750, 1000
line Know it [good]: 0 1, 1 3, 2 9, 3 27, 4 78, 5 215, 6 502, 7 820, 8 970, 9 997, 10 1000
mark 6 502 l: half after 6
::

With 10,000 machines it takes only two or three rounds more. That is the beauty of it: ten times as many machines, hardly any more time, and each one always sends the same small amount.

::bars Messages per second with 1,000 machines
Gossip, two each | 2,000 | 2000 | good
Everybody tells everybody | 999,000 | 999000 | hot
scale: log
::

## Telling, asking, or both
::stack Three ways
cols: | At the beginning (few know it) | At the end (few do not know it)
{tcp} **Push:** "I tell you" | Good | Bad: you mostly meet people who already know
{ip} **Pull:** "What is new?" | Bad: you mostly meet people who know nothing | Good: whoever is missing something finds it quickly
{good} **Push and pull** | Good | Good
::

So nearly all take both at once: A sends, B answers with what A is missing.

## Hot news, and a thorough cleaning
- **Hot news** (rumour): only the new thing is passed on, for a few rounds. Small and quick. But with bad luck somebody never hears it.
- **Cleaning** (anti-entropy): now and then two compare **everything** and fix the differences. Slow but thorough. So that they do not have to send everything, they compare [fingerprints of whole parts](merkle-tree.html).

Used together: quick, and in the end complete.

## Who is dead?
Each entry has a [heartbeat](heartbeats.html) counter. If D:4 has not grown for 10 seconds, D is suspected. But perhaps only **my** line to D is bad? A clever recipe (SWIM) asks others to look:

::seq Before I say "dead", I ask others
A | B | C | D
0x>3: are you there?
0: no answer
0>1: please ask D for me
0>2: please ask D for me
1x>3: are you there?
2>3: are you there?
3+>2: yes!
2+>0: D lives
::

Only when nobody gets an answer, A spreads: "D is suspected". D may still object by raising its number. After a while without an objection it counts as dead.

## A new one arrives
It only needs the address of one or two known machines (*seeds*). It says hello, and after a few rounds all know it.

## Who uses it?
- **Cassandra:** each second, each machine talks to up to three others: who lives, who has which data.
- **Consul** (Serf): members and failures.
- **Redis Cluster:** who has which slots, who is down.
- Amazon's Dynamo made the idea known.

## What it cannot do
::stack Gossip or agreement?
cols: | Gossip | [Raft](raft.html), agreement
{plain} Everybody has the same | After some seconds | At once, guaranteed
{plain} How many machines? | Thousands | 3 to 7
{plain} If half are gone | Goes on | Stands still
{plain} Good for | "Who is alive? How busy are you?" | "Who is the leader? Is seat 12 sold?"
::

So never use it for "exactly one gets it". For a second two can believe different things.

Three screws to turn: how often (each second), to how many (2 or 3), and after how long is somebody dead (10 seconds or more). More of each is quicker, but costs more messages or brings wrong alarms.

## The official words
| They say | It means |
| **Epidemic protocol** | News spreads like a cold |
| **Fan out** | How many are told in each round |
| **Membership list** | Who belongs to the group and is alive |
| **Anti entropy, rumor mongering** | Compare everything now and then, or pass on only the news |
| **Convergence** | The moment when all know it |
| **SWIM, indirect ping** | Ask others to try too, before calling somebody dead |

!! With gossip each node tells a few random others what it knows, and after about log N rounds everybody knows it.
!! It has no central place and each node sends the same small amount, so it works with thousands of nodes.
!! It is only eventually consistent. For a decision that must be unique I use consensus.
?? How many rounds more do 10,000 machines need than 1,000?
Only two or three, because the number of those who know it multiplies each round.
?? Why push **and** pull?
Push is good at the beginning, pull at the end. Together both phases are quick.
?? Why does A ask B and C before it calls D dead?
Perhaps only the line between A and D is broken.
?? What is anti-entropy?
Two machines compare everything from time to time and repair the differences that hot news has missed.
?? Would you choose a leader by gossip?
No. For some time different machines could believe in different leaders.
