title: A/B tests: find out which one is really better
sum: Half of the users see the old page, half the new one. How people are divided, what is counted, how many you need, and why you must not look too early.
words: ab testing experiment control treatment variant assignment hash bucket randomization unit exposure logging metric primary guardrail p value confidence interval sample size power peeking sequential testing layer novelty effect sample ratio mismatch
---
The team fights: should the button "Buy now" be green or orange? Everybody has a feeling. An **A/B test** asks the users, without them noticing: half see A, half see B, and then you count who has bought more.

Why not simply switch to B and compare with last week? Because last week was not Christmas. If more is sold, you do not know whether it was the button. **Both groups must live at the same time**, and only the button may be different.

::flow The same time, the same shop, one difference
Users:c@0,1 | Coin:hl@1,1
A: old button:s@2,0 | B: new button:ok@2,2
Count orders:db@3,1
Users > Coin
Coin > A: old button: half
Coin > B: new button: half
A: old button > Count orders
B: new button > Count orders
::

> ex: Two rows of tomatoes|You want to know whether the new fertilizer works. So one row gets it, the other does not. Same sun, same rain. Comparing with last summer would tell you nothing.

## The four parts
::flow From the plan to the answer
The plan:st@0,0 | Who is in which group?:hl@1,0 | The page:s@2,0
The answer:ok@0,1 | Calculation:s@1,1 | Events:q@2,1
The plan > Who is in which group?
Who is in which group? > The page
The page > Events: seen, bought
Events > Calculation
Calculation > The answer
::

### 1. The plan, written before the start
::note One experiment
name: new-buy-button || each has its own name
groups: A 50 %, B 50 % || A is the old one, for comparison
who: only the USA, only phones || everybody else is not part of it
goal: orders per visitor || one number that decides
must not get worse: speed, returned goods || watchmen
runs: 14 days || fixed before the start
::

**One** goal, not ten. If you look at twenty numbers, one of them is "clearly better" by pure chance.

### 2. Who goes where?
A real coin would send Anna to A today and to B tomorrow. So again a hash of the name of the test and the user:

::cells hash("new-buy-button" + user), 0 to 99. Below 50 is A
row User: Anna, Ben, Cara, Dev, Eve, Fay
row Number: 89, 36, 54, 38, 63, 13
row Group: B:ok, A:cool, B:ok, A:cool, B:ok, A:cool
::

Always the same answer, nothing to store, and in another test the people are mixed anew.

::stack What do you divide?
cols: By | Good | Careful
{good} User | Same page on phone and laptop | Only works after login
{plain} Device (cookie) | Works without login | Phone and laptop can be in different groups
{hot} Each request | Only for invisible things, such as a faster search program | People would see the page change all the time
{plain} Whole city | When people influence each other: taxi prices, chats | Few cities, so it takes long
::

### 3. Who has really seen it?
The button is at the end of the checkout. Of 100,000 visitors only 8,000 ever get there. If you count all 100,000, the difference drowns. So write an event **at the moment when the button is shown** ("Anna has seen B"), and compare only those people.

### 4. Count
Two kinds of events, "seen" and "bought", go into a [queue](kafka.html), are cleaned (robots out, doubles out) and joined by user. Usually once a day.

## Is the difference real?
::stack After 14 days
cols: | A | B
{plain} Have seen the button | 50,000 | 50,000
{plain} Have bought | 1,500 | 1,640
{good} Share | 3.00 % | 3.28 %
::

B is better, or was it luck? Throw a coin 10 times, and 6 times heads means nothing. Two numbers help:

- **p-value: 0.011.** If both buttons were really equal, such a difference would come up by chance in about 1 of 100 tests. The usual limit is 5 of 100. So: probably real.
- **Confidence interval: +0.06 to +0.50 points.** The true gain probably lies somewhere in between. That is more useful, because it also says **how much**.

### How many people do you need?
::bars People per group to notice a change from 3.0 percent
to 3.6 percent | 13,000 | 13000 | good
to 3.3 percent | 52,000 | 52000
to 3.15 percent | 207,000 | 207000 | hot
::

Half the difference needs **four times** as many people. So with 500 visitors a day forget small colours, and test big ideas.

## Do not peek!
Every morning you look: "Is B already clearly better?" On day 4 it is, and you stop. That is cheating, even if you do not mean it. The number jumps up and down in the beginning, and if you look often enough, it is above the line once.

::plot Both buttons are equal, and still "B wins" on day 4
x: day
y: difference
xt: 0, 2, 4, 6, 8, 10, 12, 14
yt: 0, 5, 10
line Limit [dim]: 1 9.5, 2 7, 4 5, 6 4.1, 8 3.5, 10 3.2, 12 2.9, 14 2.7
line Measured [hot]: 1 4, 2 5, 3 4.6, 4 5.9, 5 3.6, 6 2.6, 7 2.1, 8 1.4, 9 1.6, 10 0.9, 11 0.8, 12 0.5, 13 0.6, 14 0.3
mark 4 5.9 ar: stop here? No!
::

Looking once at the end gives a false alarm in 5 of 100 tests. Looking 10 times and stopping at the first good moment: **19 of 100**. So fix the time before, or use special methods made for looking all the time (*sequential testing*).

But watch the **watchmen** every day: if B makes the page break, stop at once. That is not peeking, that is safety.

## Many tests at the same time
Two tests on the same button disturb each other. A test of the button and one of the search do not.

::cells Layers: in one layer only one test per person
row Users: 0 to 24, 25 to 49, 50 to 74, 75 to 99
row Layer "checkout": test 1:cool, test 1:cool, test 2:ok, test 2:ok
row Layer "search": test 3:warm, test 3:warm, test 3:warm, test 3:warm
::

## Traps
- **The groups are not equal:** planned 50 to 50, but it is 52 to 48. Then something is broken, for example B crashes on old phones before it is counted. Throw the result away and look for the reason.
- **New is interesting:** in the first days people click on everything new. So let it run at least one or two whole weeks, with weekends.
- **People talk to each other:** if Anna gets a new chat function and Ben does not, both are influenced.
- **No difference is also an answer.** Then take the simpler one.

## The official words
| They say | It means |
| **Control, treatment (variant)** | The old way, and the new way |
| **Randomization unit** | What is shared out by chance, mostly the user |
| **Primary metric, guardrail metric** | The number that decides, and those that must not get worse |
| **Sample size, statistical power** | How many are needed to see the difference |
| **p value, significance** | How likely such a difference is by luck alone. Under 5% counts |
| **Sample ratio mismatch** | You wanted half and half and got something else. Stop |
| **Novelty effect** | New things are clicked only because they are new |

!! Two groups at the same time, one difference, one goal that I write down before the start.
!! A hash of test name and user decides the group, and I count only people who have really seen the difference.
!! I fix the time before and do not stop at the first good day, otherwise I find winners that are none.

?? Why not compare with last week?
Many other things changed since then. Only two groups at the same time have the same conditions.
?? What does a p-value of 0.01 say?
If both were really equal, such a large difference would come by chance in only 1 of 100 tests.
?? Why is it bad to look every day and stop when B wins?
The number jumps. If you look often, it is above the limit once by pure luck.
?? What is a guardrail (watchman)?
A number that must not get worse, such as speed or errors, even if the goal gets better.
?? You planned 50 to 50 and got 52 to 48. What now?
Something is broken in the dividing or counting. Do not trust the result, find the reason first.
