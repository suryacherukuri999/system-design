title: Design a coding site (like LeetCode)
sum: Strangers send you programs, and you run them on your own computers. How to do this without being robbed, how to judge fairly, and how to survive 80,000 people starting at the same second.
words: design leetcode online judge code execution sandbox container microvm firecracker gvisor submission queue workers verdict time limit memory limit test cases contest leaderboard hackerrank codeforces
---
A site shows a task: "Give back the longest word of a list." Anna writes ten lines of code and presses **Submit**. Some seconds later she reads "Accepted", or "Wrong answer in test 7".

> ex: Letting strangers cook in your kitchen|Everybody may come and cook. Most of them are nice. But one leaves the gas on, one looks into your drawers, and one cooks for ten hours. So you build many tiny kitchens with thick walls, a timer on the stove, and nothing worth stealing inside. After each guest, the kitchen is thrown away.

## What should it do?
::stack Agree on this first
cols: It should | It should not
{good} Show tasks | Teach courses or give a certificate
{good} Run code with an own example | Offer a chat between the users
{good} Judge a solution with hidden tests | Let one program see another one
{good} Hold contests with a live ranking | Let a slow machine decide who wins
::

Three promises: **strange code cannot do harm**, the result comes in about 5 seconds, and the same code always gets the same result.

## Rough numbers
::steps Reading is cheap, running is expensive
A normal day | 4 million runs, 46 per second, three times as many in the evening | 140 per second
One run | start, compile, 100 tests: 2 seconds of one processor core | 280 cores
A contest | 80,000 people, 20 runs each, in 90 minutes: 300 per second. At the start and near the end three times as many | 900 per second
Then we need | 900 × 2 seconds | 1,800 cores, 113 machines
Stored | 2 million solutions per day, 4 KB each | 3 TB per year
::

Look at the third column. The storage is nothing. **Processor time** is everything.

## The first idea, and why it is bad
The web server gets the code and runs it right there. Then the strange program sits on the same machine as the passwords of the database. And if 900 people press the button, the site itself has no time left to show a page.

So we separate them: the web servers only **take** the code. Other machines **run** it. Between them is a [queue](queues.html).

::flow Taking is quick, running takes its time
Browser:c@0,0 | Submit service:s@1,0 | Queue:q@2,0
Solutions:db@1,1 | Workers with boxes:hl@2,1
Tests:st@2,2
Browser > Submit service
Submit service > Queue: number 88
Submit service > Solutions: code
Queue > Workers with boxes
Workers with boxes > Solutions: result
Tests > Workers with boxes
::

::seq Anna does not hold the line
Browser | Submit service | Worker
0>1: code for task 5
1+>0: 202, your number is 88
1~>2: through the queue: 88
0>1: 88?
1>0: waiting
2: runs the tests
2>1: 88 = accepted
0>1: 88?
1+>0: accepted, 41 ms
::

Asking once per second is simple and good enough: 900 runs × 3 seconds = 2,700 small questions per second. A cache answers them easily.

## What may come out?
::flow The life of a solution
Waiting:p@0,1 | Running:p@1,1
Accepted:ok@2,0 | Wrong answer:bad@2,1 | Too slow:bad@2,2
Does not compile:bad@1,0 | Crashed:bad@1,2
Waiting > Running
Running > Accepted
Running > Wrong answer
Running > Too slow
Running > Does not compile
Running > Crashed
::

## The tiny kitchen
What could a nasty program try, and what do we do about it?

::stack For each trick a wall
cols: The program | The wall
{hot} Never ends | 2 seconds of computing, 4 seconds on the clock, then it is stopped
{hot} Eats all the memory | 256 MB, not more
{hot} Starts itself again and again | At most 32 processes
{hot} Reads our files | Nothing of ours is inside, and it can only read, except for one small folder
{hot} Calls the internet, or our database | There is no network at all
{hot} Prints 10 GB | After 1 MB it is stopped
::

Why two clocks? A program that only **sleeps** needs no computing time. Without the second clock it would keep its place forever.

## How thick must the wall be?
All these rules are kept by the operating system. But what if the program finds a hole in the system itself?

::stack Three kinds of walls
cols: Wall | Shares the system core with others? | Start | Good enough for strangers?
{hot} Container | Yes, one hole is enough | below 0.1 s | Only with extra care
{warm} Full virtual machine | No, it has its own | many seconds | Yes, but slow
{good} Small virtual machine | No, it has its own | about 0.15 s | Yes, we take this
::

And the most important rule: **one box, one program, then away with it**. Otherwise Anna could leave something behind for Ben.

A new box for each run takes time. So each worker keeps some boxes ready.

::lanes While one box works, the next one is made ready
x: 0 s, 1 s, 2 s, 3 s, 4 s, 5 s, 6 s
lane Box 1 :: 0-0.8 start:warm; 0.8-3 code of Anna:ok; 3-3.8 away:hot
lane Box 2 :: 1.6-2.4 start:warm; 2.4-3 ready; 3-5.2 code of Ben:ok; 5.2-6 away:hot
lane Box 3 :: 3.8-4.6 start:warm; 4.6-5.2 ready; 5.2-6 Cara:ok
::

## Who calls Anna's function?
Anna writes only a function. We add a small program around it. It reads the tests, calls the function and prints the answers.

```python
import json, sys, time
from solution import longest          # Anna's code

for line in sys.stdin:                # one test per line
    test = json.loads(line)
    start = time.process_time()       # computing time, not the clock
    answer = longest(test["words"])
    used = time.process_time() - start
    print(json.dumps({"answer": answer, "ms": round(used * 1000)}))
```

> warn: The right answers never go into the box|Anna's code runs in the same program as our reader. If the right answers were in there, a clever guest could simply print them. So the box gets only the questions. The worker compares **outside**.

::steps What the worker does with number 88
Look | Is there already a result for 88? Then stop here
Fetch | The code, and the tests of task 5, version 3. The tests are already on its own disk since yesterday
Compile | Errors here: "does not compile", with the message
Run | All 100 tests in one go. That is much faster than 100 starts
Compare | Stop at the first difference: "Wrong answer in test 7"
Write | The result, but only if 88 has none yet
::

Some tasks have many right answers, for example "in any order" or "3.33 is fine too". Such a task brings its own small checking program.

## Is it fair?
Two programs on one core get in each other's way.

::lanes The same program, alone and with a neighbour
x: 0 s, 1 s, 2 s, 3 s, 4 s
lane Alone :: 0-1.8 A computes:ok
lane Shared :: 0-0.6 A:ok; 0.6-1.2 B; 1.2-1.8 A:ok; 1.8-2.4 B; 2.4-3 A:ok; 3-3.6 B
::

On the clock A needs 1.8 seconds alone, and 3 seconds with a neighbour. So:

- Every box gets **its own core**, and we count computing time.
- All machines of a contest are of the same kind.
- Each language has its own limit. Python may take longer than C++.
- Very close to the limit? Run it three times and take the middle.

## A contest begins
At 16:00:00, 80,000 people open the same four tasks. New machines need two minutes to start, so waiting for the crowd would be too late. But we **know** when it starts.

::plot Worker machines on a contest day
x: time
y: machines
xt: 0=15:00, 1=15:30, 2=16:00, 3=16:30, 4=17:00, 5=17:30, 6=18:00
yt: 0, 40, 80, 120, 160
line [good]: 0 18, 1.4 18, 1.5 120, 5.1 120, 5.2 18, 6 18
mark 1.5 120 a: all ready at 15:45
mark 2 120 b: start at 16:00
::

::flow Practice cannot get in the way of the contest
Submit service:s@0,1
Contest queue:q@1,0 | Practice queue:q@1,2
120 machines:hl@2,0 | 18 machines:w@2,2
Submit service > Contest queue
Submit service > Practice queue
Contest queue > 120 machines
Practice queue > 18 machines
::

The tasks themselves are put into the [cache](cache-warming.html) at 15:55, but the door only opens at 16:00. And nobody may press "Submit" more than once in 5 seconds.

## A worker dies in the middle
::seq The message comes back
Queue | Worker 1 | Worker 2 | Solutions
0>1: number 88 || hidden for 60 s
1!: dies
wait 0: 60 seconds
0>2: number 88
2: runs it
2>3: write, if 88 has no result
3+>2: done
2>0: delete 88
::

After three tries the message is put aside, Anna reads "our mistake, please send it again", and we get an [alarm](alerts.html).

## The live ranking
Points first, then time. Both are put into one number: `points × 1,000,000 − seconds`.

::tables More points always win. With equal points, less time wins
[ranking] who, points, seconds, number
Ben, 13, 5200, 12994800 !ok
Anna, 12, 3000, 11997000
Cara, 12, 4100, 11995900
::

A sorted list in memory gives the first 50 and "you are number 4,211" at once. How this works for millions is a lesson of its own: [design a leaderboard](design-leaderboard.html).

## The whole picture
::flow Above the reading, below the running
Browser:c@0,1 | Door:lb@1,1
Task service:s@2,0 | Tasks and cache:cache@3,0
Submit service:s@2,1 | Solutions:db@3,1
Two queues:q@2,2 | Workers with boxes:hl@3,2
Ranking:cache@3,3
Browser > Door
Door > Task service
Task service > Tasks and cache
Door > Submit service
Submit service > Solutions
Submit service > Two queues
Two queues > Workers with boxes
Workers with boxes > Solutions: result
Workers with boxes > Ranking: points
::

## When something fails
| What breaks | What happens |
|---|---|
| A worker | The message comes back after 60 seconds, another one takes it |
| All workers | Solutions wait in the queue. Reading tasks still works |
| The ranking in memory | It is calculated again from the stored results |
| A wrong hidden test | The tests get a new version, and all solutions of this task are judged again |

## The official words
| They say | It means |
| **Sandbox** | A closed room for strange code |
| **Container, microVM (Firecracker), gVisor** | Three walls of different thickness |
| **Resource limit (cgroup)** | So much time and memory, and no more |
| **Seccomp, no network** | What the code may not ask the system for |
| **Submission queue** | Codes wait until a worker is free |
| **Verdict** | Right, wrong, too slow, too much memory |

!! "Untrusted code runs in a micro virtual machine with its own kernel, no network, hard limits, and it is used only once."
!! "Submitting only stores the code and puts a message into a queue. That keeps the site fast, and the queue takes the peak."
!! "Contests are known in advance, so I start the workers 15 minutes before, with their own queue."

?? Why does the web server not run the code itself?
The strange code would sit next to our secrets, and many runs at the same time would leave no computing power for the pages.
?? Why is there a limit for computing time and also one for the clock?
A program that only sleeps uses no computing time. Without the second limit it would block its box forever.
?? Why are the right answers not sent into the box?
The user's code runs there. It could read them and print them. So the box gets only the inputs, and the comparison happens outside.
?? Why are the machines for a contest started before it begins?
A new machine needs about two minutes, but the crowd comes within seconds. The start time is known, so we are ready before.
?? A worker writes the result and dies before it deletes the message. What happens?
The message comes back and a second worker sees that there is a result already. It only deletes the message. The first result counts.
