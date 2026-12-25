title: Feature flags: the code is there, the switch is off
sum: Install a new function without showing it, then switch it on for 1 percent. How flags work inside, who gets it, and how to get rid of them again.
words: feature flag toggle release flag kill switch experiment flag permission flag targeting rule percentage rollout sticky hash sdk streaming update evaluation local default client side server side flag debt expiry audit log launchdarkly unleash
---
The new checkout page is half finished. You want to put your code together with the others every day, but users must not see it yet. And when it is ready, you want to give it to a few people first, and take it back in a second if it is bad.

A **feature flag** is a switch in the program that can be changed from outside, without installing anything:

```
if flags.is_on("new-checkout", user):
    show_new-checkout()
else:
    show_old_checkout()
```

> ex: Light switches in a new house|The electrician puts all cables into the wall while the house is being built. Which lamp is on is decided later, by a finger on the switch. Nobody opens the wall for it.

## Two things that used to be one
::stack Deploy and release
cols: | Deploy | Release
{plain} What happens | The code gets onto the servers | Users can see the function
{plain} Who does it | The [pipeline](ci-cd.html), many times a day | A person with a mouse, when it suits
{plain} Takes | Minutes | A second
{plain} Way back | Install the old version | Switch off
::

## How does the program know the answer so quickly?
The check runs thousands of times per second. Asking another server each time would be much too slow. So a small library in your program holds **all rules in memory** and gets only the changes.

::seq Rules come once, answers are local
Your program | Flag server | Person
0>1: at the start: all rules, please
1>0: 40 rules
0: is_on("new-checkout", Anna)? Answer from memory, under 0.001 ms
2>1: new-checkout to 10 percent
1+>0: one rule has changed || within a second, on all servers
::

And if the flag server is dead? Nothing happens. The program goes on with the rules it has. If it starts new and gets no rules, it takes the **default value** written in the code. Choose it with care: for a new function "off", for something that has worked for two years "on".

## Who gets it?
The rules are read from top to bottom, the first one that fits wins:

::flow The rules of "new-checkout"
Works here?:p@0,0 | Tester?:p@1,0 | In the 10 percent?:p@2,0
On:ok@1,1 | Off:c@2,1
Works here? > Tester?: no
Tester? > In the 10 percent?: no
Works here? +> On: yes
Tester? +> On: yes
In the 10 percent? +> On: yes
In the 10 percent? > Off: no
::

### 10 percent, but always the same ones
Do not throw dice for each click. Calculate a number from the name of the flag **and** the user:

::cells hash("new-checkout" + user) gives 0 to 99. Below 10: on
row User: Anna, Ben, Cara, Dev, Eve
row Number: 12, 3:ok, 75, 1:ok, 60
row At 10 percent: off, on:ok, off, on:ok, off
row At 30 percent: on:ok, on:ok, off, on:ok, off
::

- Ben sees the same thing every time, on every server. Nobody has to store it.
- If you go from 10 to 30 percent, Ben and Dev stay in, and Anna comes in as well.
- The name of the flag is part of it. Otherwise it would always be **the same** ten percent who must try everything.

## Four kinds of flags
::stack They look alike, but live differently
cols: Kind | For what | How long
{good} New function | Hide it, then switch it on step by step | Days to weeks
{tcp} Experiment | Half see A, half see B ([A/B test](ab-testing.html)) | Weeks
{hot} Emergency switch | Turn off something heavy when the system is in trouble | For ever
{plain} Rights | Only paying customers have it | For ever
::

The **emergency switch** (*kill switch*) is worth gold: "recommendations off". The page is a little poorer, but the shop still sells. Try it out on a quiet day, so that you know it works.

## In the server or in the browser?
Rules and names in the browser can be read by everybody: `black_friday_price_50_percent`. So decide on the server, and send only the answer to the browser. And never use a flag in the browser as protection: whoever wants can switch it on.

## Several services
The page says "new checkout" for Anna, but the payment service asks for itself and says "old", because it got the new rule a second later. Now both do not fit together.

::flow Ask once, take the answer along
Anna:c@0,0 | Gateway asks once:hl@1,0 | Page:s@2,0
Payment:s@2,1
Anna > Gateway asks once
Gateway asks once > Page: new = yes
Gateway asks once > Payment: new = yes
::

## The dark side: old flags
Each flag doubles the ways through your program. With 3 flags there are 8 combinations, with 10 there are 1,024. Nobody can test that.

::plot Combinations
x: number of flags
y: ways through the program
xt: 0, 2, 4, 6, 8, 10
yt: 0, 256, 512, 1024
line Ways [hot]: 0 1, 2 4, 4 16, 6 64, 8 256, 9 512, 10 1024
::

And some day somebody finds an old switch, does not know what it is for, and presses it. One trading company once used the name of an old flag again. On one server the old code was still there, and it lost over 400 million dollars in less than an hour.

So:
- Each flag has an **owner** and a clear name.
- Flags for new functions have an **end date**. When the function is on for everybody, the flag and the old code are deleted.
- Never use an old name again.
- Write down who has switched what and when. In a failure, "what was changed?" is the first question.

::stack Flag, canary, A/B test
cols: Tool | Its question
{plain} [Canary](canary.html) | Is the new **version** broken?
{plain} Feature flag | **Who** may see this function?
{plain} [A/B test](ab-testing.html) | Is it **better**?
::

## The official words
| They say | It means |
| **Feature toggle** | Another name for the same switch |
| **Targeting rule** | For whom it is on |
| **Percentage rollout** | 1%, 10%, 50%, 100% |
| **Sticky bucketing** | The same user always gets the same answer |
| **Flag debt** | Old switches that nobody took out |
| **LaunchDarkly, Unleash** | Two well known tools |

!! A flag separates deploy from release: the code is on the servers, and I switch it on for 1 percent, then for all.
!! The rules lie in the memory of each program, so the check is quick and works even if the flag server is dead.
!! A hash of flag name and user keeps each person on the same side. Finished flags are deleted.

?? Why is the check so fast?
All rules lie in the memory of the program. The flag server only sends changes.
?? What happens if the flag server is dead?
The program uses the last known rules, or the default value from the code when it has just started.
?? Why does the flag's name go into the hash?
Otherwise the same people would always be the first to try every new function.
?? What is a kill switch?
A flag that stays for ever and turns off something heavy when the system is in trouble.
?? Why delete old flags?
Each one doubles the possible ways through the program, and an old one can be switched on by mistake.
