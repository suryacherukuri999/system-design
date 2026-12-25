title: Why clocks are never equal, and how they are set
sum: Each computer's clock runs a little wrong. How NTP measures the difference with four time stamps, why time can jump backwards, and which clock you should use for what.
words: clock synchronization ntp ptp chrony drift skew offset stratum round trip delay slew step monotonic clock wall clock leap second smear spanner truetime commit wait cockroachdb uncertainty
---
In every computer there is a small quartz crystal that swings, and the computer counts the swings. No two crystals are exactly the same, and heat changes them. So each clock goes a little wrong. A normal one loses or gains about **1 to 4 seconds a day**.

> ex: The kitchen clocks|You set all clocks in the house on Sunday. On the next Sunday the one in the kitchen is a minute ahead and the one in the bath half a minute behind. Nobody made a mistake.

::plot Three clocks after the last setting
x: hours
y: seconds off
xt: 0, 6, 12, 18, 24
yt: 0, 1, 2, 3
line Machine A [hot]: 0 0, 24 3
line Machine B: 0 0, 24 1.6
line Machine C [good]: 0 0, 24 0.5
::

## Why is it bad?
Two copies of a database. The rule is: "the later time wins".

::seq The newer change is thrown away
Copy A (clock right) | Copy B (2 s behind)
0: 10:00:01, phone = 111
1: a second later: phone = 222, stamped 10:00:00
0>1: phone = 111, at 10:00:01
1!: 10:00:01 is later, so 111 wins
::

Somebody has saved the new number, got "thank you", and it is gone. No error, no log line. That is what makes it so nasty.

## Just ask somebody who knows
Ask a time server: "What time is it?" But the answer needs time to travel. When it arrives, it is already old. **How** old?

The trick of **NTP** (Network Time Protocol) is four time stamps:

::seq An example. My clock is 100 ms behind, but I do not know that yet
My machine | Time server
0>1: T1 = 0 || my clock
1: T2 = 130 on arrival, T3 = 135 on sending
1>0: T2 = 130, T3 = 135 || clock of the server
0: T4 = 65 on arrival, my clock
::

Now I calculate:

::steps Two small sums
How long was it on the way? | (T4 − T1) − (T3 − T2) = 65 − 5 = 60 ms, there and back
How far is my clock off? | ((T2 − T1) + (T3 − T4)) / 2 = (130 + 70) / 2 = 100 ms
So | My clock is 100 ms behind. Put it forward
::

### Where it cannot know
The sum believes that both ways take the **same time**. If the way there takes 50 ms and the way back 10 ms, the result is 20 ms wrong. You cannot see this, you can only know the limit: never more than half of the whole trip. So take a server that is near, ask several, and trust the quickest answers.

## A pyramid of clocks
::flow Everybody asks the level above
Atomic clocks, GPS:hl@1,0
Level 1 server:s@0,1 | Level 1 server#2:s@2,1
Level 2, for example your cloud:s@1,2
Your machines:c@1,3
Atomic clocks, GPS > Level 1 server
Atomic clocks, GPS > Level 1 server#2
Level 1 server > Level 2, for example your cloud
Level 1 server#2 > Level 2, for example your cloud
Level 2, for example your cloud > Your machines
::

::bars How far off, after the setting
Over the internet | about 10 ms | 10 | hot
Inside a data centre | below 1 ms | 0.5
With special hardware (PTP) | 0.001 ms | 0.001 | good
scale: log
::

So it gets better, but **never zero**.

## Setting it: jump or creep?
::plot The clock is 1 second ahead. Two ways back
x: real seconds
y: the clock shows
xt: 0, 2, 4, 6, 8
yt: 0, 2, 4, 6, 8
line Creep [good]: 0 1, 6 6.4, 8 8
line Jump [hot]: 0 1, 4 5, 4.05 4.05, 7 7
mark 4 5 a: jumps back
::

- **Jump (step):** at once right, but the same second happens twice. A file can be "older than before it was written".
- **Creep (slew):** the clock runs a tiny bit slower until it is right. No jump, but it takes long. This is normal for small mistakes.

## Two clocks in each computer
::stack The most useful part for your daily work
cols: | Wall clock | Stopwatch (monotonic)
{plain} It tells | Which day and time it is | How many seconds have passed
{plain} Can jump back? | **Yes** | **Never**
{plain} Means something on another machine? | Roughly | No
{good} Use it for | "Written on May 2 at 10:00" | **How long** did it take? Timeouts, leases
::

```
start = time.monotonic()      # not time.time()
call_payment()
took = time.monotonic() - start
```

With the wall clock `took` can be −0.8 seconds, if the clock was set back in between. Such bugs happen once a year, at night.

### The extra second
The Earth does not turn quite regularly. So in some years a second was added: 23:59:59, 23:59:**60**, 00:00:00. In 2012 this brought down several large websites. Large companies now spread the second over a whole day (*smearing*), and by 2035 these extra seconds are to be given up.

## Living with "about"
Some databases say honestly: "It is between 10:00:00.003 and 10:00:00.009."

- **Google Spanner** has GPS and atomic clocks in each data centre, so the uncertainty is only a few milliseconds. After each write it **waits** until even the slowest clock is past that moment. Only then it says "done".
- **CockroachDB** works with normal clocks. If it reads a value whose time could be before or after its own, it takes a later time and reads again. And a machine whose clock is too far off switches itself off.

::lanes Spanner waits a few milliseconds, and then the order is certain
x: 0, 2 ms, 4 ms, 6 ms, 8 ms, 10 ms
lane Write 1 :: 0-1 write:hot; 1-4 wait until it is surely past:warm; 4-5 done:ok
::

## Rules for you
1. Let a time service (chrony, NTP) run on every machine, and send an [alert](alerts.html) if one is off by more than, say, 100 ms.
2. Measure how long something takes only with the stopwatch.
3. Never let "which time is later" decide about important data of two machines. Use [version numbers or counters](lamport-timestamps.html).
4. Save times in UTC.

## The official words
| They say | It means |
| **Offset, skew** | How far a clock is off, and how far two are apart |
| **Drift** | How quickly a clock goes wrong |
| **Round trip delay** | There and back. Half of it is the guess for one way |
| **Stratum** | How many steps away from the best clock |
| **Leap second** | One extra second that the world adds now and then |
| **Commit wait (TrueTime)** | Waiting until the moment is surely over |

!! Clocks on different machines always differ, by milliseconds with NTP. So I do not use wall time to order important events.
!! For durations and timeouts I use the monotonic clock, because the wall clock can jump back.
!! NTP takes four time stamps and assumes both ways take the same time. That is where its error comes from.
?? Why do two computer clocks run apart?
Their quartz crystals swing slightly differently, and temperature changes them.
?? Why does NTP need four time stamps?
To take out the travel time and the time the server needed, and so find the real difference.
?? Which clock do you use for a timeout?
The monotonic one. It never jumps.
?? "The later time stamp wins." What can go wrong?
A machine with a slow clock loses its newer change without any error.
?? How does Spanner make the order certain?
It knows how uncertain its clocks are and waits that long before it says "done".
