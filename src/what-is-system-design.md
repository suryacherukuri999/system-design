title: What is system design?
sum: The plan behind an app: which parts it has, what each part does, and how they work together when millions of people come.
words: system design introduction beginner requirements functional non functional building blocks trade off scalability availability high level design architecture first lesson
---
System design is the plan of an app before and behind the code. **Which parts does it need? What does each part do? How do they talk? What happens when one of them breaks?**

> ex: A tea stall and a restaurant|At a tea stall one person boils the water, takes the money and washes the cups. For 10 guests this is perfect. For 1,000 guests it is chaos. Now you need a plan: who cooks, who serves, where the food is kept, and what happens when the stove breaks. The tea is the same. The **plan** is new.

## One app, one computer
In this lesson we follow a small app where people share recipes with photos. On the first day everything runs on one computer:

::flow Day one: the program, the data and the photos on one machine
Phone:c@0,0 | One server:s@1,0
Program:hl@2,0 | Recipes:db@3,0 | Photos:st@3,1
Phone > One server
One server > Program
Program > Recipes
Program > Photos
::

This is a good start. It is cheap, quick to build, and enough for some hundred users.

## Then ten million people come
The code of the app did not change. But new questions appear, and no line of code answers them:

::stack What happens now?
cols: Question | What goes wrong on one machine
{hot} Too many visitors | The machine is busy, and everybody waits
{hot} Too many photos | The disk is full after some weeks
{hot} The machine breaks | The whole app is gone, for everybody
{hot} Users in Japan | Each press of a button travels around half the world
{hot} A star posts a recipe | A million people open the same page in one minute
::

**Answering these questions is system design.**

## Writing code, or designing a system?
::stack Two different heights to look from
cols: | Writing code | Designing a system
{plain} You think about | One function, one class | Servers, databases, caches, queues
{plain} You ask | Is this correct and quick? | Can these parts carry the load?
{plain} When it breaks | An error message | One part is dead. Does the rest go on?
{plain} You draw | Rarely | Always: boxes and arrows
::

## First: what must it do, and how well?
You cannot say whether a plan is good before you know what it is for. So every design starts with two lists.

::stack Two kinds of wishes
cols: What it must do | How well it must do it
{tcp} Write a recipe with a photo | A page opens in less than 200 ms
{tcp} Follow other cooks | It works even when one server is dead
{tcp} See the newest recipes | A saved recipe is never lost
{tcp} Like a recipe | It carries 10 million visitors a day
::

The left list has the name **functional requirements**, the right one **non-functional requirements**. The left list tells you which parts you need. The right list tells you how strong they must be.

## The parts that almost every system has
There are not many. The same ten or so come back in every design. Your work is to choose which ones you need, and where.

::flow The usual parts, and how they stand together
Phone, browser:c@0,1 | DNS:s@1,0 | Load balancer:lb@1,1 | CDN:cache@1,2
App servers:hl@2,1 | Cache:cache@2,0 | Queue:q@2,2
Database:db@3,0 | File storage:st@3,1 | Workers:s@3,2
Phone, browser > DNS
Phone, browser > Load balancer
Phone, browser > CDN
Load balancer > App servers
App servers > Cache
App servers > Database
App servers > File storage
App servers > Queue
Queue > Workers
href DNS=dns.html | Load balancer=load-balancers.html | CDN=cdn.html | Cache=caching.html | Queue=queues.html | Database=tables.html | File storage=file-storage.html
::

| Part | Its work | In the restaurant |
| [DNS](dns.html) | Turns the name of the app into an address | The phone book |
| [Load balancer](load-balancers.html) | Sends each visitor to a free server | The person at the door |
| App servers | Do the thinking: the rules of the app | The cooks |
| [Cache](caching.html) | Keeps what is asked for most, close at hand | The plate with ready cut onions |
| [Database](tables.html) | Keeps the facts: users, recipes, likes | The cold room with labels |
| [File storage](file-storage.html) | Keeps large files: photos and films | The big store behind the house |
| [CDN](cdn.html) | Copies of the files near the users | Small shops in every town |
| [Queue](queues.html) and workers | Work that can wait for a moment | The slips on the kitchen board |

## Two journeys through the system
**Somebody posts a recipe.** The user should not wait for the slow part, so it goes on a list:

::seq Posting: save, answer, and do the slow work later
Phone | App server | Storage | Queue | Worker
0>1: recipe and photo
1>2: keep the photo
1: save the recipe in the database
1>3: "make small photos"
1+>0: saved! || quick answer
3~>4: next job
4>2: three smaller sizes || some seconds later
::

**Somebody opens the newest recipes.** This happens a hundred times more often, so it takes the short way:

::seq Reading: first look into the cache
Phone | App server | Cache | Database
0>1: newest recipes, please
1>2: do you have them?
2+>1: yes || the usual case, 1 ms
1+>0: here they are
--- once a minute the list is too old
1>2: do you have them?
2=>1: no
1>3: then I ask the database || 20 ms
3+>1: 20 recipes
1~>2: keep them for a minute
::

## What does "good" mean?
| Word | The question behind it | Lesson |
| **Scalability** | Does it still work with 100 times more people? | [Scaling](scaling.html) |
| **Availability** | Is it there whenever I need it? | [Staying up](availability.html) |
| **Reliability** | Does it do the right thing, every time? | [Reliability](reliability.html) |
| **Performance** | How long do I wait? | [Latency](latency.html) |
| **Consistency** | Do all people see the same? | [CAP](cap.html) |
| **Security** | Can only the right people see and change things? | [Security](security.html) |
| **Cost** | Can we pay for it, and can our team run it? | in every lesson |

## Every choice costs something
There is no plan that is best at everything. You win on one side and pay on the other. This is called a **trade-off**, and it is the heart of the subject.

::stack You win, and you pay
cols: You add | You win | You pay
{tcp} A cache | Much quicker reading | People may see old data for a moment
{tcp} Copies of the database | One may die | Money, and copies that lag behind
{tcp} A queue | The user does not wait | The work is finished later, not now
{tcp} Many small services | Teams work alone | Many more things can fail
::

## Plans grow step by step
Nobody builds the big picture on the first day. You wait until something hurts, find out what it is, and add the one part that helps.

::steps What hurts, and what helps
The same questions reach the database again and again | Add a cache
Many people read, few write | Add copies for reading
The app server is at its limit | Add more servers and a load balancer
Users wait for slow work | Add a queue and workers
The disk of one machine is too small | Cut the data into pieces
::

> warn: Too much, too early|Each part must be paid for, watched and repaired. An app with 100 users does not need five of them. "What do we need **today**, and what would we do when it grows ten times?" is a better question than "What does Google do?"

## Why do they ask this in interviews?
Because it is what engineers do every week, and because one can hear how somebody thinks. The question is open on purpose: "Design an app like Instagram." There is no single right answer. They watch how you get there:

::steps The usual way through 45 minutes
Ask what is needed | Which functions? How many users? | 5 min
Estimate | Requests per second, storage | 5 min
Draw the simple picture | Boxes and arrows for the main journeys | 15 min
Go deeper | Two or three hard places | 15 min
Name the weak spots | What breaks first, and what you would do | 5 min
::

More about this in [the interview lesson](interview-framework.html).

## The official words
| They say | It means |
| **High-level design (HLD)** | The large parts and the arrows between them. This is what the interview is about |
| **Low-level design (LLD)** | The inside of one part: classes, methods, data structures |
| **Architecture** | The way the parts are put together |
| **Component** | One part of the system, for example a cache or a database |

!! System design means choosing the parts, saying what each one does, and explaining how they work together under load and when something breaks.
!! I start with what the system must do and how well it must do it, because without that no design is right or wrong.
!! Every part I add solves one problem and brings a new one, so I say both.
?? What is the difference between functional and non-functional requirements?
Functional says what the system does ("send a message"). Non-functional says how well ("in under 200 ms, for 10 million people a day").
?? Why does a queue stand between the app server and the worker?
So that the user gets the answer at once, and slow work such as shrinking photos is done a moment later.
?? Name three parts that help when very many people read the same thing.
A cache, copies of the database for reading, and a CDN for files.
?? What is a trade-off? Give one example.
You win something and pay with something else. A cache makes reading quick, but people may see old data for a moment.
?? Why is it wrong to build the big picture on the first day?
Each part costs money and care. You add a part when something hurts, not before.
