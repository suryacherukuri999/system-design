title: What they expect at your level
sum: The same question is asked to beginners and to very experienced people. What changes is how much you see by yourself.
words: levels entry level new grad mid level senior staff l3 l4 l5 l6 e3 e4 e5 sde expectations interview tickets how to prepare
---
"Design a ticket shop" can be asked to somebody in their first job and to somebody with fifteen years of work behind them. The question is the same. A good answer is not.

> ex: Cooking for friends, cooking for a wedding|A beginner should know how the oven works. A cook makes a full meal. A chef sees before the evening that the oven is too small for 200 guests. And who runs the whole kitchen also asks: do we even need this dish?

::stack The names (they do not fit exactly between companies)
cols: Level | Google | Meta | Amazon | The work
{plain} **Beginner** | L3 | E3 | SDE 1 | Clear tasks, with help
{tcp} **Middle** | L4 | E4 | SDE 2 | Whole features, alone
{good} **Senior** | L5 | E5 | Senior SDE | Larger projects, guides a team
{hot} **Staff** | L6 | E6 | Principal | Problems across many teams
::

::cells Each level adds something
row What you show: Parts, Whole design, Hard places, Running it
row Beginner: yes:ok, simple:warm, :dim, :dim
row Middle: yes:ok, yes:ok, with hints:warm, :dim
row Senior: yes:ok, yes:ok, alone:ok, a little:warm
row Staff: yes:ok, yes:ok, alone:ok, yes:ok
::

## Beginner: do you know the parts?
Many companies do not ask new graduates for a full design at all, or only for something small: a simple service, a file that is too large for the memory, or: "What happens between the click and the answer?"

::flow Tell this trip in your own words
Browser:c@0,0 | Load balancer:lb@1,0 | Server:s@2,0
Cache:cache@1,1 | Database:db@2,1
Browser > Load balancer: 1
Load balancer > Server: 2
Server > Cache: 3. already there?
Server > Database: 4. if not
::

They want to hear: *why* is there a load balancer, *what* does a cache make better, *when* do I take a normal database. Nobody expects [Raft](raft.html) or three continents. If you do not know something, think aloud. That counts.

## Middle: a whole design that works
You ask what is needed, choose the parts, and can explain **every box** you draw. "A cache" is not enough: what is in it, who puts it there, and when does it go out?

::seq Ticket shop, middle level: the whole way
Ben | Shop | Database
0>1: show me the free seats
1>0: seats 11, 12, 14
0>1: seat 12, please
1>2: hold 12 for Ben, 5 minutes, if it is free
2+>1: done
1>0: please pay
0>1: paid
1>2: 12 is sold
1+>0: your ticket
::

Hints are normal here: "And if 10,000 people come at the same minute?" You need not have seen it yourself, but you should find a good answer then.

## Senior: you find the hard places yourself
Nobody has to push you. When the simple design stands, you ask the best question of all: **"What breaks first when this grows?"** And you answer it.

::seq Ticket shop, senior level: what about this gap?
Ben | Shop | Bank | Database
0>1: pay for seat 12
1>2: take 80 dollars
2+>1: taken
1!: server dies here
3: 5 minutes over, seat 12 is free again
--- so what now?
1: a second server finds the open payment
1+>3: 12 is sold to Ben (same payment number)
::

You also talk about the price of each choice. Not "a cache makes it faster", but "the list of seats may be ten seconds old. That is fine for looking, but not for booking, so the booking asks the real database."

Typical senior topics: which database and why, how to [split the data](sharding.html), what if a server dies, how two people never get one seat.

## Staff: is it the right thing, and can we run it?
Now it is also about the product, the team and the next years.

::lanes Ticket shop, staff level: a plan over time
x: now, 3 months, 6 months, 9 months, 1 year
lane Version 1 :: 0-1.5 one city, one database:ok; 1.5-4 keeps running
lane Large concerts :: 1-2.6 waiting room:warm; 2.6-4 in use:ok
lane Other countries :: 2.6-4 only if version 1 earns money:cool
::

- What do we build **first**, and what not yet?
- **When** do we need the more complicated design, and how do we move there while people are buying tickets?
- How do we bring out a new version on the day of a big concert? (We do not.)
- Which [number](metrics.html) tells us at night that something is wrong?

## One question, four answers
::stack "Design a ticket shop"
cols: Level | A good answer contains
{plain} **Beginner** | The way of one request, a table for seats, why a cache helps the list
{tcp} **Middle** | Everything above, plus: hold a seat for 5 minutes, pay, sell. All functions work
{good} **Senior** | Plus, without being asked: two people and one seat, paid but the server died, 100,000 people at 10 o'clock
{hot} **Staff** | Plus: what to build first, how to run it on a big day, how to grow into other countries, what it costs
::

## How to practise
::stack For each level something else
cols: Level | Do this
{plain} **Beginner** | Explain each [building block](building-blocks.html) in two sentences, without notes
{tcp} **Middle** | A complete simple design in 20 minutes. Go through one request aloud, box by box
{good} **Senior** | After each design write down three things that break first, and what you do about each
{hot} **Staff** | For each design: version 1, version 2, the way between them, the alarms, the cost
::

You can practise with every design in this course: read the question, close the page, take 45 minutes and a sheet of paper. Then compare.

!! (Middle) Every box on the board has a reason. I can say what is inside it and what happens without it.
!! (Senior) The simple version works now. The first thing that breaks when it grows is this one, so let us go there.
!! (Staff) I would not build this in version one. I would build it when we see this number go above that line.

?? What do they want from a beginner?
That you know the parts and can explain clearly how a request travels.
?? What makes a middle level answer complete?
All agreed functions work from start to end, and you can explain each box.
?? What is the senior habit?
Asking yourself "what breaks first?" before the interviewer does.
?? What does staff level add?
Order and time: what first, what later, how to move, how to run it, what it costs.
?? They give you a hint. Is that bad?
At middle level it is normal. What counts is what you make of it.
