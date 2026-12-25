title: Blue-green: a second house and one switch
sum: Prepare the new version on a complete second set of servers, test it, and send everybody over in one moment. And back in seconds.
words: blue green deployment switch traffic load balancer dns ttl warm up cold cache connection draining session store rollback shared database expand contract background jobs queue cost idle environment
---
Payments. If something goes wrong there, you want to be back **in seconds**, not after five more rounds. So you build a second, complete set of servers beside the first. Blue is working. Green gets the new version, in peace, without users.

::flow Before the switch
Users:c@0,1 | Load balancer:lb@1,1
Blue, version 1:s@2,0 | Green, version 2:ok@2,2
You, testing:c@1,2
Users > Load balancer
Load balancer > Blue, version 1: everybody
You, testing > Green, version 2
::

::flow After the switch
Users:c@0,1 | Load balancer:lb@1,1
Blue, version 1:x@2,0 | Green, version 2:ok@2,2
Users > Load balancer
Load balancer +> Green, version 2: everybody
Load balancer ~> Blue, version 1: ready, just in case
::

> ex: Theatre with a turning stage|While the first scene is being played, the second one is set up behind it. Then the stage turns once.

## One release, step by step
::steps From start to end
Build green | the same number of servers as blue, with version 2 | no user notices
Test green | real settings, real database, own test address | does buying work?
Warm it up | send some real questions, fill the cache, open connections | important!
Switch | the load balancer now sends everybody to green | one second
Watch | errors, speed, number of orders | 30 to 60 minutes
Clean up | blue is removed, or becomes the next green | the way back ends here
::

## How do you turn the switch?
::stack Two switches
cols: | Load balancer | [DNS](dns.html)
{plain} How | Send to the other group of servers | The name points to another address
{plain} How fast | At once, for everybody | Minutes to hours: many computers remember the old address
{plain} Way back | At once | Just as slow
{good} Take it | Nearly always | Only if both houses stand in different places
::

## Why warm up?
Green has done nothing yet. Its cache is empty, no connection to the database is open. If 20,000 requests per second come in one moment, each of them goes to the database.

::plot Time for an answer after the switch
x: seconds after the switch
y: milliseconds
xt: 0, 10, 20, 30, 40, 50, 60
yt: 0, 500, 1000, 1500, 2000
line [hot]: 0 60, 2 1900, 8 1800, 15 1200, 25 600, 40 180, 60 90
line [good]: 0 60, 2 110, 10 90, 25 70, 60 60
mark 15 1200 r: cold: the cache is empty
mark 14 84 a: warmed up before
::

So before the switch: play some thousand real questions to it, load the most wanted things into the cache, open the connections.

## Who is in the middle of something?
**Running requests:** blue gets nothing new, but may finish what it has begun (*draining*, some 30 seconds up to minutes).

**Shopping carts and logins:** if they lie in the memory of the blue servers, everybody is logged out after the switch. So keep them outside:

::flow Memory outside of both houses
Blue:s@0,0 | Green:ok@2,0
Sessions (Redis):cache@1,0 | Database:db@1,1
Blue > Sessions (Redis)
Green > Sessions (Redis)
Blue > Database
Green > Database
::

## Both houses share one database
You can have the servers twice, but not the truth. An order that came in during the switch must be there afterwards. So blue and green use the **same** database, and it must fit both versions:

- Before the switch: only **add** things, such as a new column. Version 1 ignores it.
- Remove things only when blue is gone for good. Otherwise the way back is closed.

The full plan: [changing tables safely](schema-migrations.html).

> warn: What people forget: the workers|Green also has programs that read from the queue and jobs that start at night. If they run in blue **and** green, emails go out twice, or version 2 already changes data while you are only testing. Switch the workers on together with the users, not before.

## What it costs
::lanes Double servers only for some hours
x: 0 h, 1 h, 2 h, 3 h, 4 h
lane Blue :: 0-1.8 all users:cool; 1.8-3 ready, just in case:warm
lane Green :: 0.5-1.8 build, test, warm:warm; 1.8-4 all users:ok
mark 1.8: switch
::

In the cloud you pay for double servers for about two and a half hours, not for ever. On your own machines you need them all the time.

And one thing remains: **everybody moves at once**. A mistake that no test has found hits all users, even if only for two minutes. If that is too much, let 1 percent try first ([canary](canary.html)). Both go together: 5 percent to green, then all.

::stack Does it fit?
cols: Good | Not so good
{plain} The way back must take seconds | Double servers are too expensive (thousands of machines)
{plain} Payments, login: a mistake is expensive | The database cannot be made to fit both versions
{plain} You want to test in the real surroundings | Much lies in the memory of the servers
::

## The official words
| They say | It means |
| **Idle environment** | The one that waits |
| **Traffic switch (cutover)** | One change in the load balancer, and all go to the new one |
| **Smoke test** | A quick look at the most important things |
| **Connection draining** | Open calls may finish on the old one |
| **Shared database** | Both use the same one, so changes must fit both |
| **Instant rollback** | Switch back, that is all |

!! I prepare the new version on a second set of servers, test and warm it up, and switch everybody at the load balancer.
!! The way back is the same switch, so it takes seconds, as long as the database still fits the old version.
!! Everybody moves at once. If that is too risky, I start with a canary.

?? Why not switch by DNS?
Many computers remember the old address for minutes or hours, so both the switch and the way back are slow.
?? What happens if green is cold?
Its cache is empty, all requests go to the database at once, and answers become very slow.
?? Where must sessions lie?
Outside both houses, for example in Redis, so nobody is logged out by the switch.
?? What must you not do to the database before blue is gone?
Remove or rename anything that version 1 still needs.
?? Why are background workers dangerous here?
If they run in both houses, work is done twice, for example emails.
