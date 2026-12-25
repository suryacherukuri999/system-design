title: Design a build and release system (CI/CD)
sum: Somebody pushes code. A machine builds it, tests it and brings it to the users, and stops everything if one test is red. This is how systems like GitHub Actions or Jenkins work inside.
words: design ci cd pipeline continuous integration delivery deployment github actions jenkins gitlab build system runner worker artifact yaml dag stages jobs flaky test cache container secrets rollout
---
What the words mean: **CI** (continuous integration) builds and tests every change at once. **CD** (continuous delivery) brings the tested change to the users.

> ex: The kitchen of a restaurant|The cook prepares a plate. Somebody tastes it. Somebody looks at it. Only then does the waiter carry it out. If it tastes wrong, this one plate stops, and all others go on. And each cook has a clean board, so that no fish lands in the cake.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Start by itself after a push | The first step runs within 30 seconds
{plain} Steps one after the other, or side by side | As the team wrote it down
{hot} Each run in its own clean room | It is code of strangers
{plain} Watch the output live | And find it again for 30 days
{plain} Bring the finished package to the users | With a quick way back
::

## Rough numbers

::steps Few requests, very many minutes
Runs | 50,000 a day | only 2 per second at the peak
Each takes 8 minutes | 400,000 minutes a day | 280 at the same time
In the middle of the morning | 4 times more | 1,100 at the same time
Finished packages | 50,000 × 60 MB | 3 TB a day
Kept for 30 days | | 90 TB
::

So the hard part is not the number of requests. It is **1,100 machines in the morning and nearly none at night**.

## 1. The plan is a file next to the code

```yaml
build:       { run: make }
unit-tests:  { needs: [build], run: make test }
style:       { needs: [build], run: make lint }
big-tests:   { needs: [unit-tests, style], run: make e2e }
test-site:   { needs: [big-tests], deploy: staging }
real-site:   { needs: [test-site], deploy: production }
```

::flow "needs" makes a map with one direction
Build:s@0,0 | Unit tests:s@1,0 | Style:s@1,1
Big tests:s@2,0 | Test site:s@3,0 | Real site:ok@3,1
Build > Unit tests
Build > Style
Unit tests > Big tests
Style > Big tests
Big tests > Test site
Test site > Real site
::

Unit tests and style run at the same time, because they do not need each other. Such a map without circles is called a **DAG** (directed acyclic graph). If somebody writes a circle, the plan is refused at once: nothing could ever begin.

## 2. What comes next?
Each step is one row. When one is finished, we look who was waiting for it.

::tables "Style" was the last one that "big tests" waited for
[before] step, state
unit tests, done
style, runs !hot
big tests, waits
op style is done
[after] step, state
unit tests, done
style, done
big tests, in the queue !ok
::

Changing "done" and putting the next step into the queue is **one transaction** ([outbox](outbox.html)). And because messages can still get lost, a small job looks every 30 seconds for steps that could run but are not in the queue.

## 3. From the push to the first step

::seq The developer gets an answer at once
Git server | Pipeline service | Database | Queue
0>1: push on "main", commit 7f3a || signed, so nobody can fake it
1: read the plan at commit 7f3a
1>2: one run, six steps
1>3: "build" can start
1+>0: run 812 has begun
::

The Git server sends the message again if it gets no answer. So "same repository, same commit, same plan" is a key that may exist only once ([idempotent](idempotency.html)).

## 4. The queue is not simply first come, first served

::stack Four queues. The upper one is always emptied first
cols: Queue | What is in it
{hot} Urgent | The repair of a broken site
{plain} Main | Changes that go to the users next
{plain} Branches | Work in progress, the biggest part
{plain} Night | Big tests, reports. Nobody waits for them
::

A second rule: each team gets at most, for example, 100 machines at the same time. Otherwise one team that starts 2,000 runs makes everybody else wait.

## 5. One step on one machine

::seq A clean room, used once
Worker | Queue | Secrets | Container
0>1: give me work
1+>0: "build" of run 812, for 60 s
0>3: start an empty one, 2 CPUs, 4 GB
0>2: what does this step need?
2+>0: one key, valid for 15 minutes
0>3: code at 7f3a, then "make"
0~>1: still working (every 20 s)
3+>0: finished, code 0
0>1: done
0=>3: throw it away
::

The job is only **lent** to the worker. If the sign of life stops, the job goes back into the queue, and another machine takes it. This loan is explained in the lesson about the [job scheduler](design-job-scheduler.html).

## 6. Strangers' code
Everybody may write any command into the plan. How thick must the wall be?

::stack Three walls
cols: | Starts in | Wall | Good for
{plain} Container | 1 to 3 s | shares the kernel | your own company
{good} Small virtual machine | below 1 s | own kernel | code from the whole internet
{plain} Full virtual machine | 30 to 60 s | own kernel | Windows, Mac, special tests
::

And the secrets, for example the key for the real site?
- They are given only to the step that needs them, and only for a few minutes.
- The log service replaces them with `***` before anybody sees the text.
- A proposal from a stranger ("pull request") gets **none**. Otherwise the stranger's test could simply print them.

## 7. Make it quick
Developers wait for this machine many times a day. Most of the time goes into things that were done before.

::lanes The same build, without and with a store of old results
x: 0 min, 1, 2, 3, 4, 5, 6, 7, 8
lane Before :: 0-1 image:warm; 1-4 libraries:warm; 4-6 compile; 6-8 tests
lane After :: 0-1 compile:ok; 1-2 tests:ok
::

- **Images** are already on the machine, because the ten most used ones are loaded early.
- **Libraries** are taken from a store. The key is a fingerprint of the file with the list of libraries. Same list, same fingerprint, nothing to load.
- **Compiling** only touches what has changed.
- **Tests** are split among several machines.

::cells 800 tests, 4 machines, all finished at about the same time
row Machine 1: 200 tests, 2 min:ok
row Machine 2: 260 tests, 2 min:ok
row Machine 3: 90 tests, 2 min:ok
row Machine 4: 250 tests, 2 min:ok
note: divided by the time of the last run, not by the number of tests
::

## 8. Watch the output live

::flow Each line goes two ways
Worker:w@0,0 | Log service:s@1,0 | Pub/sub:q@2,0
Files, 30 days:st@1,1 | Browser:c@2,1
Worker > Log service: lines
Log service > Pub/sub: now
Log service > Files, 30 days: every 5 s
Pub/sub > Browser: live
Files, 30 days ~> Browser: from the start
::

Who opens the page in the middle of the run first gets the old lines from the file, then the new ones live. Each line has a number, so none is missing and none comes twice.

## 9. Build once, use it everywhere

::flow The same package goes all the way
Build:s@0,0 | Package 7f3a:st@1,0
Test site:s@0,1 | Real site:ok@2,1
Build > Package 7f3a
Package 7f3a > Test site
Package 7f3a > Real site
::

If we built a second time for the real site, it could be another program: a library may have got a new version in between. So the package is built **once**, gets the commit as its name and a [checksum](checksums.html), and is never changed.

After 30 days it is deleted, except the packages that are running now, and the last good ones before them. We need those for the way back.

## 10. Slowly to the users

::flow A new version has to earn its place
5% of the servers:s@0,0 | Errors, speed as before?:p@1,0 | All servers:ok@2,0
Back to the old package:bad@1,1
5% of the servers > Errors, speed as before?
Errors, speed as before? +> All servers: yes
Errors, speed as before? => Back to the old package: no
::

The way back is the same step with an older package. That takes seconds, not a new build. The different ways are in the lessons about [rolling](rolling-deployment.html), [blue-green](blue-green.html) and [canary](canary.html) releases.

Only **one** release per site at the same time. Two would overtake each other. So this step takes a [lock](distributed-locks.html) for "real site of shop".

## 11. Red. Whose fault is it?

::flow Not every red is the fault of the code
Did the machine or the network break?:p@0,0 | Again, up to 3 times:s@1,0
Is it green when tried once more?:p@0,1 | Mark the test as shaky:bad@1,1
Tell the author now:bad@0,2
Did the machine or the network break? > Again, up to 3 times: yes
Did the machine or the network break? > Is it green when tried once more?: no
Is it green when tried once more? > Mark the test as shaky: yes
Is it green when tried once more? => Tell the author now: no
::

A **flaky** (shaky) test is sometimes green and sometimes red with the same code. It is dangerous, because people learn to ignore red. So the system counts, and its owner gets a task.

## 12. Many machines by day, few at night

::plot Machines needed on a working day
x: hour of the day
y: machines
xt: 0=0, 6=6, 12=12, 18=18, 24=24
yt: 0, 400, 800, 1200
line Always 1,200 [hot]: 0 1200, 24 1200
line Needed: 0 60, 6 80, 8 400, 10 1100, 12 850, 14 1050, 17 600, 20 150, 24 60
::

- **By the clock:** at 7:30 there are already 400 machines, before the first people come.
- **By the queue:** if jobs wait longer than 30 seconds, more machines start.
- **Cheap ones:** cloud companies sell unused machines for much less, but take them back at any moment. For tests that is fine: the job simply starts again. For the release step it is not.

## The whole picture

::flow From the push to the users
Git server:c@0,0 | Pipeline service:s@1,0 | Runs, steps:db@2,0
Queues:q@1,1 | Files:st@2,2
Workers:w@1,2 | Servers of the site:ok@0,2
Git server > Pipeline service: push
Pipeline service <> Runs, steps
Pipeline service > Queues
Queues > Workers
Workers > Files: packages, logs
Workers > Servers of the site: release
::

## When something fails
| What breaks | What happens |
|---|---|
| A worker dies | No sign of life. After 60 seconds another one gets the job |
| The pipeline service | A second one is running. All it knows is in the database |
| The queue | It is filled again from the rows "waits, but could run" |
| The Git server sends nothing | Every few minutes we ask: is there a commit without a run? |
| A release stops in the middle | Old and new servers both work. The step is started again, or back |

## The official words
| They say | It means |
| **Runner** | The machine that does one step |
| **Artifact, dependency cache** | The finished package, and loaded parts kept for the next time |
| **Ephemeral environment** | A fresh room for each run, thrown away afterwards |
| **Webhook** | GitHub calls us when somebody saves |
| **Canary, rollback** | A few users first, and back if it goes wrong |
| **Secret masking** | Passwords are blacked out in the log |

!! "The load is not requests per second, it is machine minutes. So the worker pool must grow and shrink with the day."
!! "Steps form a DAG. When one is done, I mark it and queue the next ones in one transaction, and a sweeper finds what was lost."
!! "Every job gets a fresh sandbox and short-lived secrets. The artifact is built once and the same one goes to every stage."

?? Why can unit tests and style check run at the same time?
Both need only the build, and neither needs the other.
?? What happens if a worker dies in the middle of a step?
Its sign of life stops, the loan ends, and another worker does the step from the beginning.
?? Why is the package not built again for the real site?
It could become a different program. Only the tested one should reach the users.
?? Why does the pull request of a stranger get no secrets?
The stranger decides what the test does. It could print the secrets or send them away.
?? What is a flaky test, and why is it bad?
It is sometimes green, sometimes red with the same code. People stop believing red.
