title: What is a system design interview?
sum: A talk, not an exam with one right answer. What happens in it, what they write down about you, and how a good start sounds.
words: system design interview what is format 45 minutes whiteboard excalidraw signals breadth depth clarify scope conversation tradeoffs communication
---
Somebody says: "Design a website for sharing photos." Nothing more. You have 45 to 60 minutes, a board to draw on, and one person who listens and asks.

> ex: The architect and the family|A family says: "We want a house." A good architect does not start to draw. They ask: how many people, how much money, a garden? Then they draw something simple, the family says "and where does grandma sleep?", and the drawing gets better.

## It is a talk
You are not meant to think in silence for half an hour and then show a perfect plan. You say something, they poke at it, you improve it. Many times.

::flow The round that repeats
Ask what is needed:hl@0,0 | Propose something:s@1,0 | They poke at it:c@2,0
Improve and explain:ok@2,1 | A plan you can defend:db@1,1
Ask what is needed > Propose something
Propose something > They poke at it
They poke at it > Improve and explain
Improve and explain > A plan you can defend: in the end
Improve and explain > Propose something: again
::

"What happens if this database dies?" is not an attack. Each such question shows you the next place to make better.

::stack Two very different interviews
cols: | Coding interview | Design interview
{plain} The question | Exact | Vague, on purpose
{plain} The answer | One, and it runs or not | Many good ones
{plain} Who leads? | The task | **You**
{plain} You show | That you can build a part | That you can decide which parts, and why
::

## Why companies do it
Real work starts just as vague. "People should be able to share files." "The search is too slow." Somebody has to turn that into a plan.

::steps From a wish to a plan
The wish | "People should be able to share files"
Questions | How large? With whom? For how long?
Parts | Upload, storage, links, rights
Decisions | Files in a bucket, not in the database. Why? Price and size
Risks | What if a link leaks? What if 1,000 people open it at once?
::

The higher the job, the more of the day is exactly this. So this interview counts more for experienced people. More on that: [what they expect at your level](levels.html).

## What they write down about you
::stack The six lines on their sheet
cols: They look for | They see it when you...
{app} **Dealing with the vague** | ask good questions before you draw
{tcp} **Order in the head** | cut the big thing into clear parts
{ip} **Wide knowledge** | know which [building block](building-blocks.html) fits: cache, queue, database, CDN
{eth} **Deep knowledge** | can explain what happens inside one of them, and how it breaks
{good} **Weighing up** | say what you win **and** what you give up
{plain} **Speaking clearly** | keep them with you the whole time
::

### Wide and deep, both
::cells Like the letter T
row Everything, a little: App, Gateway, Service, Cache, Database, Queue
row Two parts, deep: :gap, :gap, :gap, filling:ok, splitting:ok, :gap
row Even deeper: :gap, :gap, :gap, too full?:ok, hot part?:ok, :gap
::

- Ten parts named, none explained: that looks thin.
- Twenty minutes about one index, and nobody has seen the whole picture: that looks narrow.
- First the whole picture, simple. Then down into the places with the real risk.

## How it runs
One interviewer, 45 to 60 minutes. At home you draw in a tool in the browser (Excalidraw, Miro, FigJam), in the office on a board. Nobody gives points for beauty. It must be **readable**: [how to draw it](drawing-tips.html).

::bars About how long for each part (of 45 minutes)
Questions and rough numbers | 8 min | 8
API and data | 4 min | 4
The simple drawing | 13 min | 13
Going deep | 17 min | 17 | hot
The end, your questions | 3 min | 3
::

> warn: The most common mistake|Too long at the beginning. If half of the time is over and there is no box on the board, no time is left for the part that counts most: going deep.

The full plan, minute by minute, with one example from start to end: [the interview, step by step](interview-framework.html).

## How a good start sounds
::seq "Design a website for sharing photos"
You | Interviewer
0>1: Only sharing, or also editing and printing?
1>0: Upload, albums, share with friends. No editing
0>1: How many people? Do they look more or upload more?
1>0: 10 million a day. They look about 50 times more
0>1: May a new photo appear a few seconds late?
1>0: Yes, that is fine
0+>1: Good. Then I leave out editing, and I make looking very quick
::

One minute, and the design has already changed:

::stack What each answer decides
cols: They said | So you decide
{tcp} No editing | Fewer parts, enough time for the rest
{good} 50 times more looking than uploading | A [CDN](cdn.html) and a [cache](caching.html) are the heart of it
{ip} A few seconds late is fine | Copies of the database may lag behind. The rest can go through a [queue](queues.html)
::

Without these questions you might have built an editor for photos that nobody wanted.

## You do not have to learn finished designs by heart
You need one way that always works: **ask, count, draw, go deep, weigh up.** Together with the building blocks from this course it carries you through questions you have never heard before.

## The official words
| They say | It means |
| **Open ended question** | There is no single right answer |
| **Clarifying question** | Asked at the start, to know what is really wanted |
| **Scope** | What you build today, and what you leave out |
| **Trade off** | What you win and what you pay for it |
| **Signal** | What the interviewer writes down about you |

!! Before I draw, may I check what is in and what is out? (This is always a good first sentence.)
!! I start with something simple that works, and then I go to the places where it breaks first.
!! I chose A and not B, because here X matters more. The price is Y, and that is all right for this product.

?? Who leads this interview?
You. The interviewer gives hints and asks, but you decide what comes next and say so aloud.
?? Why is the question so vague?
Because real work is vague too. They want to see how you make it clear.
?? What counts more, wide or deep?
Both: first the whole picture, then two or three places in depth.
?? What is the most common mistake with time?
Too many minutes on questions and numbers, so that nothing is left for the hard places.
?? They ask "what if this part dies?". Is that bad for you?
No. It is the normal way of the talk: they show you where to make it better.
