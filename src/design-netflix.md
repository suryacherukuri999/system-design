title: Design Netflix
sum: Few films, but millions watch at the same time. How films are carried into your provider's building at night, how the start page knows you, and how it remembers where you stopped.
words: design netflix film streaming open connect cdn isp appliance recommendations continue watching progress drm license concurrent streams limit home page rows adaptive bitrate per title encoding
---
YouTube and Netflix both show videos, but the task is different. On YouTube anybody uploads anything, at any time. Netflix has only **some thousand films**, and knows them weeks before the first day. That changes a lot.

How a film is cut into small pieces and why the player changes the quality is explained in [Video and music that never stops](media-streaming.html) and [Design YouTube](design-youtube.html). Here we look at what is different.

> ex: The bakery and the shops|A bakery does not send every customer to the oven. At night, while the streets are empty, vans bring fresh bread to all the shops. In the morning everybody buys it round the corner.

## What should it do?

::stack Agree on this first
cols: What people can do | How well
{plain} Press play | The film starts within 2 seconds
{plain} Keep watching | Never a spinning circle, rather a slightly worse picture
{plain} Find something on the start page | A page made for this person, in under 200 ms
{plain} Go on later, also on another screen | At the right second
{plain} Watch on 2 screens at once, not on 5 | Depends on what was paid
{good} Always there, also on Sunday evening | 99.99% of the time
::

Films come from studios, not from users. Live television is left out.

## Rough numbers

::steps A small library and an enormous stream
On Sunday evening | 15 million people × 5 Mbit per second | 75 Tbit per second
The whole library | 10,000 hours × 40 GB in all versions | 400 TB
"Where was I?" | 15 million players, every 30 seconds | 500,000 writes per second
::

Look at the second line. 400 TB is not much: it fits into **a few large machines**. So we can put a copy of nearly everything close to every viewer. With YouTube that would be impossible.

## Two worlds

::flow Before you press play, and after
TV:c@0,0 | Gateway:lb@1,0 | Our services:s@2,0
Box at your provider:ok@0,1 | Film storage:db@2,1
TV <> Gateway: small answers
Gateway > Our services
Box at your provider +> TV: the film
Film storage ~> Box at your provider: at night
::

Everything **before** you press play (start page, search, paying) comes from our servers in the cloud. Everything **after** it, the film itself, comes from a box a few streets away. The film never passes through our services.

## From the studio to the library

::steps Weeks before the first day
The studio sends the film | one huge file, 100 GB and more | in pieces
Cut it into scenes | each scene is easy or hard to squeeze | some seconds long
Make all versions | 6 sizes, 3 methods, side by side on many machines | [queue](queues.html)
Compare with the original | a program gives points from 0 to 100 | too low: again
Add voices and subtitles | are they in time with the lips? | 30 languages
Bring it to the boxes | before anybody can press play | at night
::

One detail that saves a lot: not every film needs the same amount of data. A cartoon with plain colours looks perfect with little, rain at night needs much more.

::bars Data needed for the same good picture (1080p)
Cartoon | 1.5 Mbit/s | 1.5 | good
Two people talking | 2.8 Mbit/s | 2.8
Car chase in the rain | 5.8 Mbit/s | 5.8 | hot
::

So each film, even each scene, gets **its own setting**. That is only worth it because we do the work once and millions watch the result.

## The boxes at the provider

A normal [CDN](cdn.html) would work, and for a young company it is the right answer. At this size it is too expensive. So Netflix gives internet providers its own machines for free, packed with disks. They stand **inside the provider's building**.

::flow The film stays inside the provider's network
Homes:c@0,0 | Box:ok@1,0 | Second box:ok@2,0
Our storage:db@2,1
Box > Homes: 95% of all films
Second box ~> Box: rare films
Our storage ~> Second box: new films
::

Both sides win. The provider does not have to carry the same film through its long lines a million times. We save the money for the traffic, and the film has a very short way.

And because we **know** what people will watch tomorrow, the boxes are filled at night, when the lines are empty:

::plot One day
x: hour of the day
y: share of the line in use, in %
xt: 0, 6, 12, 18, 24
yt: 0, 50, 100
line watching: 0 55, 2 20, 5 8, 9 15, 13 28, 18 60, 21 95, 24 55
line filling [good]: 0 0, 2 5, 3 60, 5 60, 6.5 5, 8 0, 24 0
mark 4 60 ar: new films arrive
mark 21 95 al: everybody watches
::

> tip: Two words to remember|A normal CDN *pulls*: it fetches a file when the first person asks. Here we *push*: the file is already there before anybody asks.

## You press play

::seq Three questions, then the film
TV | Play service | Key service | Boxes
0>1: play film 88
1: paid? allowed in this country? too many screens?
1+>0: 3 boxes, best first, start at 41:10
0>2: the key for film 88, please
2+>0: a key for this device, for some hours
0>3: piece 618, medium quality || 41:10 is second 2,470, and each piece lasts 4 seconds
3+>0: here it is
0>3: piece 619, a bit better
::

The pieces on the boxes are **locked** (encrypted). That is why it does not matter if somebody copies them. Only the key service, which is ours, hands out keys. This is called DRM.

How does the play service choose the boxes?

::stack Which box is best for Anna?
cols: Box | Has the film | Busy | Way | Place
{good} At her provider, box 2 | yes | 60% | 3 ms | 1
{plain} In the next city | yes | 40% | 12 ms | 2
{plain} At a large exchange point | yes | 50% | 30 ms | 3
{hot} At her provider, box 1 | yes | 97% | 3 ms | not now
::

The player gets **three** addresses, not one. So it can help itself:

::lanes The box dies in the middle of the film
x: 0 s, 10 s, 20 s, 30 s, 40 s
lane Box 1 :: 0-1.5 pieces:ok; 1.5-4 dead:hot
lane Box 2 :: 1.7-4 pieces:ok
lane Picture :: 0-4 runs on without a stop:ok
::

There are always about 30 seconds of film in reserve. In that time the player simply asks the second address. Nobody notices anything, not even our servers.

## The start page

::cells Anna's start page is a grid, made only for her
row Go on watching: Ice:ok, Harbour:ok
row You liked "Ice": Snow, Fjord, Polar night
row New: Desert, Tide, Kite
row Loved near you: Tide, Bread, Ice
note: Which rows, in which order, and what comes first in each row
::

The best film must be on the first screen. If people do not find something within a minute or two, they close the app.

### How does it know what Anna likes?

**First idea: people with the same taste.** Ben has seen the same films as Anna, and one more.

::cells What will Anna like?
row Anna: Ice:ok, Snow:ok, Fjord:ok, Tide ?:new
row Ben: Ice:ok, Snow:ok, Fjord:ok, Tide:ok
row Cara: Kite, Bread, Desert, ...
note: Ben is similar to Anna, so we suggest Tide
::

**Second idea: films that are alike.** Same mood, same actors. This also works for a new film that nobody has seen yet.

**Today both are combined.** Every film and every person becomes a long row of numbers, a point on a map. What lies close together fits together ([vector databases](vector-databases.html)).

::map Close together means: fits together
size: 100, 56
px: 560
circle 70 26 22 [line] b: suggestions for Anna
dot 20 14 [dim] r: Kite
dot 28 26 [dim] r: Bread
dot 14 34 [dim] r: Desert
dot 62 14 [ok] r: Snow
dot 78 32 [ok] r: Fjord
dot 58 34 [ok] r: Ice
dot 68 41 [ok] r: Tide
dot 70 26 [hot] a: Anna
::

The hard calculation is done at night for everybody and saved as a ready list. When Anna opens the app, only the order is touched up quickly: it is 9 pm, she sits in front of the television, so short cartoons for the train go down.

::flow Slow work at night, quick work when you come
Watched films:q@0,0 | Nightly job:s@1,0 | Ready lists:cache@2,0
Anna's TV:c@0,1 | Start page service:hl@1,1
Watched films > Nightly job
Nightly job > Ready lists: 500 films each
Anna's TV > Start page service: good evening
Ready lists > Start page service
::

**A brand new person?** Ask for three films they like, and until then show what is popular in the country.

## Where did I stop?

Every player reports its position every 30 seconds. That is the largest number of writes in the whole system.

::tables One row for each profile and film
[progress] profile, film, second, at
Anna, 88, 2470, 21:14:30 !ok
Anna, 12, 5400, 18:02:00
Kids, 40, 610, 17:20:10
::

- A lost report does not matter. The next one comes in 30 seconds. So the player does not wait for an answer.
- The rows are divided by profile and lie in [Cassandra](cassandra-dynamo.html), which is good at very many small writes.
- Two screens at once? The row with the **later time** wins.
- When 95% have been seen, the film counts as finished and leaves the row "Go on watching".

## Not on five screens at once

::cells Account 7 may use two screens. It is 21:15:00
row Screens: TV 21:14:50:ok, Phone 21:14:41:ok, Laptop 21:03:02:dim
note: The laptop has been silent for 12 minutes, so it no longer counts
::

Every screen gives a sign of life every 30 seconds, kept in Redis. If you press play, the play service counts the screens that are still alive. A laptop with an empty battery cannot say goodbye. But it falls silent, and after some minutes its place is free by itself.

Counting and adding must be [one step](double-booking.html), otherwise two screens take the last place together.

## The whole picture

::flow The small data above, the heavy film below
TV:c@0,1 | Gateway:lb@1,1 | Start page:s@2,0 | Ready lists:cache@3,0
Play service:s@2,1 | Screens:cache@3,1
Boxes:ok@0,3 | Progress:s@2,2 | Cassandra:db@3,2
Film storage:db@1,3 | Converters:s@2,3 | Studios:c@3,3
TV > Gateway
Gateway > Start page
Gateway > Play service
Gateway > Progress
Start page > Ready lists
Play service > Screens
Progress > Cassandra
Studios > Converters
Converters > Film storage
Film storage ~> Boxes: at night
Boxes +> TV: film
::

## When something fails

| What happens? | What do we do? |
| A box dies | The player takes the next address on its list |
| The calculation for the start page is down | Show yesterday's list, or what is popular in the country |
| The progress service is down | Films go on. The device remembers the position and reports it later |
| Counting the screens is down | Let people watch. One screen too many is better than an angry customer |
| A whole region is down | Send all people to another region. This is practised again and again, on purpose |

## The official words
| They say | It means |
| **Open Connect (OCA)** | Boxes of Netflix that stand at your internet provider |
| **Control plane, data plane** | Choosing and paying, and sending the film |
| **Adaptive bitrate** | The player changes the quality to fit your network |
| **Per title encoding** | Each film gets its own best list of qualities |
| **DRM licence** | The key for a locked film |
| **Concurrent stream limit** | How many may watch at once |
| **Recommendation** | The rows that are made only for you |

!! The library is small and known in advance, so I push the films to boxes inside the internet providers at night, instead of pulling them when somebody asks.
!! The film never touches my services. They only check the right to watch, give out a key and a ranked list of three boxes.
!! If a part around the film fails, for example the suggestions, people see something simpler, but play always works.

?? Why can Netflix store nearly all films close to the viewer, and YouTube cannot?
Netflix has about 400 TB, YouTube many thousand times more.
?? What is the difference between push and pull in a CDN?
Pull fetches a file when the first person asks. Push brings it there beforehand.
?? Why does the player get three addresses?
If a box fails or gets slow, the player changes to the next one by itself, without asking our servers.
?? Why may a report "I am at second 2470" get lost?
The next one follows after 30 seconds and contains everything that matters.
?? How does the system notice that a laptop with an empty battery is no longer watching?
Its signs of life stop. After some minutes it no longer counts.
