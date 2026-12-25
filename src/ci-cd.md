title: CI/CD: from a changed line to the users, by itself
sum: What happens after you save your code: build, test, pack, try, install. Why one package goes everywhere, and how good teams measure themselves.
words: ci cd continuous integration continuous delivery continuous deployment pipeline build artifact docker image unit test integration test end to end test linter secret scanner staging smoke test promotion lock file github actions trunk based cache dora metrics lead time change failure rate
---
You change one line. By hand it would go on like this: build it, start all tests, copy it to ten servers, hope you forgot nothing. One evening you forget the tests.

A **pipeline** does all these steps by itself, always in the same order, for **every** change.

::flow From your line to the users
Your change:c@0,0 | Build:s@1,0 | Test:s@2,0
Users:ok@0,1 | Try-out world:s@1,1 | Pack:st@2,1
Your change > Build
Build > Test
Test > Pack: green
Pack > Try-out world
Try-out world +> Users
::

> ex: The assembly line in a bakery|Every bread goes the same way: weigh, bake, look at, pack. Nobody decides each morning whether to look at them today.

## Three words that sound alike
::stack CI, CD and CD
cols: Word | What it means | Who presses the last button?
{plain} Continuous integration | Everybody puts small changes together every day, each one is built and tested | (it is not about users yet)
{good} Continuous delivery | Each green change **could** go to the users at any time | A person
{good} Continuous deployment | Each green change **does** go to the users | Nobody, it goes by itself
::

Why every day? If five people work alone for three weeks and then put everything together, it takes days to untangle. Small steps fit together easily, and if something breaks, you know which 20 lines it was.

## Station by station
### 1. The start: a pull request
You send your change as a proposal. The pipeline runs **before** it is joined with the main version, a colleague reads it, and only then the button "merge" becomes green. So the main version is always healthy.

### 2. Build
The computer makes a running program out of your text. It must give the same result **everywhere and always**. So:
- Exact versions of all libraries stand in a *lock file*. Not "the newest", but "2.4.1".
- Each build starts in an empty room (a fresh container), not on somebody's laptop.

### 3. Test
::stack Three kinds of tests, many cheap ones and few expensive ones
cols: Kind | Example | Time | How many?
{good} Unit test | Does `discount(100, 20)` give 80? | Milliseconds | Thousands
{plain} Integration test | Does the program really save the order in PostgreSQL? | Seconds | Hundreds
{hot} End-to-end test | A robot opens the page, buys a lamp, sees "thank you" | Minutes | A few
::

Also useful, without starting the program at all:
- Is the text tidy, are the types right? (*linter, type checker*)
- Is there a known hole in one of the libraries?
- Has somebody written a **password** into the code by accident?

### 4. Pack once
Now everything goes into **one package**, for example a [Docker image](docker.html), with a name that never changes: `shop:4f2a91c`.

::flow The same package goes everywhere
Package shop 4f2a91c:st@0,1
Test world:s@1,0 | Try-out world:s@1,1 | Real world:ok@1,2
Package shop 4f2a91c > Test world
Package shop 4f2a91c > Try-out world
Package shop 4f2a91c +> Real world
::

If you built it again for each world, you would have tested something else than you ship. Only the **settings** differ (address of the database, passwords), and they come from outside.

### 5. The try-out world (*staging*)
A small copy of the real system. The package is installed there first. A few quick checks: does it start, can I log in, can I buy something? (*smoke test*, as with a new device: switch on, does smoke come out?)

### 6. To the users
One of [the six ways](deployment-strategies.html), for example a few servers first. After that the pipeline watches the numbers itself:

::seq The pipeline watches, and turns back if needed
Pipeline | Servers | Monitoring
0>1: version 4f2a91c on 2 of 20
wait 0: 10 minutes
0>2: errors?
2=>0: 4 percent, before it was 0.1
0>1: back to the old version
0: tells the team
::

## The plan lies beside the code
The stations stand in a small file in the same project. So changes to it are read and kept like all other changes.

::note A short pipeline (GitHub Actions)
on: [pull_request] || start with each proposal
steps: || one after the other
- run: npm ci || get exactly the libraries from the lock file
- run: npm test || tests: red means stop
- run: docker build -t shop:$SHA . || pack, with the number of the change as its name
- run: ./deploy.sh staging $SHA || install in the try-out world
::

## It must be quick
If the pipeline takes 50 minutes, people collect their changes, and all the advantages are gone. Ten minutes is a good goal.

::bars Where the time goes, before and after
Before: one after the other | 50 min | 50 | hot
Keep downloaded libraries | 41 min | 41
Tests on 5 machines at once | 15 min | 15
Only tests for changed parts | 9 min | 9 | good
::

And a test that is sometimes red for no reason must be repaired or removed at once. Otherwise people learn to ignore red.

## Is the team good at it?
Four numbers have become the common measure (called DORA):

::stack Two for speed, two for safety
cols: Number | Question | Good teams
{tcp} How often | How often do changes go to the users? | Every day, many times
{tcp} How long | From the finished line until the users have it? | Under a day
{ip} How many fail | Which part of the changes makes trouble? | Under 15 percent
{ip} How long until repaired | From the trouble until it works again? | Under an hour
::

The interesting thing: quick teams also break **less**. Small changes are easier to understand, to test and to take back.

## The official words
| They say | It means |
| **Artifact** | The finished package. The same one goes everywhere |
| **Pipeline, stage** | The line of steps, and one of them |
| **Trunk based development** | Small changes, all into one main branch, every day |
| **Promotion** | The same package moves on to the next place |
| **DORA metrics** | How often, how quickly, how many fail, how fast repaired |

!! Every change goes through the same stations: build, test, pack once, try out, roll out.
!! The same package goes through all worlds. Only the settings come from outside.
!! Small changes many times a day are safer than one big change a month.

?? What is the difference between delivery and deployment?
With delivery each green change could go out and a person decides. With deployment it goes out by itself.
?? Why build the package only once?
Otherwise you would ship something different from what was tested.
?? Why so few end-to-end tests?
They are slow and break easily. Most mistakes are found by quick unit tests.
?? What does a lock file do?
It fixes the exact version of each library, so that every build gives the same result.
?? Why must a pipeline be quick?
If it is slow, people collect many changes, and big changes are harder to test and to repair.
