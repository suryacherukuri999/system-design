title: Backend for frontend: one helper per app
sum: A watch, a phone and a large screen need different answers. Instead of one API that fits nobody, each app gets its own small backend.
words: backend for frontend bff over fetching under fetching mobile web tv aggregation partial failure team ownership api gateway graphql payload shaping
---
On the website a film shows a large picture, a long text, all actors and 50 reviews. On the phone: a small picture and two lines. On the television: a huge picture and big letters. If all three get the same answer from the same API, it is too much for one and too little for the other.

> ex: The buffet and the waiter|At a buffet everybody walks around and collects. With a waiter who knows you, a child gets the small plate, already cut, and the sports team gets the large one. The kitchen cooks only once. The **waiter** is different for each table.

## Too much and too little
::bars The answer for one film
Everything the API knows | 60 KB | 60 | hot
What the website shows | 45 KB | 45
What the phone shows | 6 KB | 6 | good
::

- **Too much** (over-fetching): the phone loads 60 KB over a slow line and throws 54 away.
- **Too little** (under-fetching): for the start page it must ask five times, because each answer holds only a part.

And there is a third trouble, between people: every little wish of the phone team goes to the one API team, which already has wishes from the web team and the TV team.

## Each app gets its own backend
::flow Three apps, three helpers, the same services
Website:c@0,0 | Phone:c@0,1 | Television:c@0,2
Web helper:hl@1,0 | Phone helper:hl@1,1 | TV helper:hl@1,2
Services^films, users, prices:s@2,1
Website > Web helper
Phone > Phone helper
Television > TV helper
Web helper > Services^films, users, prices
Phone helper > Services^films, users, prices
TV helper > Services^films, users, prices
::

A **backend for frontend** (BFF) is small. It asks the services, takes what **its** app needs, and puts it into the form that fits the screen.

::seq The start page of the phone
Phone | Phone helper | Users | Films | Continue
0>1: GET /start
1>2: who is it?
1>3: ideas for user 7
1>4: what was not watched to the end?
2>1: Anna, picture ...
3>1: 40 films with all details
4>1: 2 films
1: take 10 films, only small pictures and titles
1+>0: one answer, 6 KB
::

## The same film, three answers
::note For the phone
"title": "The Lamp" || the name
"picture": "small.jpg" || 20 KB instead of 900
"length": "1 h 52 min" || ready to show, no calculating on the phone
::

::note For the television
"title": "The Lamp" || the same name
"picture": "huge.jpg" || for a screen of 65 inches
"seconds": 6720 || the TV app wants to show a bar
::

## One part is missing: show the rest
The helper asks five services. One is down. Should the whole page be white?

::stack What if this part does not answer?
cols: Part of the page | Needed? | Then
{hot} Who is it? | Yes | Show an error, ask to try again
{eth} Ideas for you | No | Show the popular films instead
{good} Not watched to the end | No | Leave the line away
::

This thinking belongs here, because only this app knows how its page looks.

## Who owns it?
The team that builds the app. The phone team writes the phone app **and** its helper. If they need one more field, they add it the same afternoon, without asking anybody. This is perhaps the largest gain.

## Not the same as a gateway
::stack Doorman and waiter
cols: | [API gateway](api-gateway.html) | Backend for frontend
{plain} Made for | All | One app
{plain} Its job | Check, count, lead the way | Collect and shape the answer
{plain} Belongs to | A central team | The team of the app
{plain} Knows what the screen looks like? | No | **Yes**
::

They work well together:

::flow First the doorman, then the waiter
Phone:c@0,0 | Gateway^who are you?:lb@1,0 | Phone helper^what do you need?:hl@2,0
Services:s@2,1
Phone > Gateway^who are you?
Gateway^who are you? > Phone helper^what do you need?
Phone helper^what do you need? > Services
::

## How many?
One for each **kind** of app, not for each device. iPhone and Android show nearly the same: one helper. Phone and tablet: one. Television: its own.

::flow Do I need another helper?
Quite different screens?:hl@0,0 | Share one:ok@2,0
Another team?:s@0,1 | Probably share:ok@2,1
Its own helper:ok@0,2
Quite different screens? +> Share one: no
Quite different screens? > Another team?: yes
Another team? +> Probably share: no
Another team? > Its own helper: yes
::

## What must stay out
The helper may **choose, combine and shape**. It may not **decide**.
- Fine: "small pictures for the phone", "write 6,720 seconds as 1 h 52 min".
- Not fine: "this film is not allowed in this country". That is a rule. If it stands in three helpers, one day the three will disagree. It belongs into the service.

## The price
- More programs to run and watch.
- Similar code in several helpers. Share the boring parts (logging, the code for calling services), but do not press the answers into one form. Otherwise you are back at the start.
- One more stop on the way, a few milliseconds.

## And GraphQL?
With [GraphQL](graphql.html) the app itself says which fields it wants, so one API can serve many screens. It solves "too much" and "too little" in another way. Then the difficult part is on the side of the server. Some do both: a helper that speaks GraphQL to its app.

## When?
**Yes:** apps that are really different, several teams, many services behind.
**No:** only a website. Or all apps show about the same.

## The official words
| They say | It means |
| **Aggregation** | Several answers put together into one |
| **Partial failure** | One part does not answer, and the rest is still shown |
| **Payload** | The data in the answer. Small for the phone |
| **Ownership** | The team that builds the app also builds its server |

!! Each kind of app gets a small backend of its own, which collects and shapes exactly what its screen needs.
!! It belongs to the team of the app. Business rules stay in the services.
!! A gateway checks and leads the way for all. A BFF knows one screen.
?? What are over-fetching and under-fetching?
Getting more data than you show, and needing several calls because each answer holds too little.
?? One of five services does not answer. What does the helper do?
It returns the page without that part, or with something simple instead, unless the part is really needed.
?? Should there be one for iPhone and one for Android?
Usually not. Their screens are nearly the same.
?? Where does the rule "not allowed in this country" belong?
In the service. Otherwise every helper has its own version of it.
?? What does the app team gain?
It can change its own backend at once, without waiting for a central team.
