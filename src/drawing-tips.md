title: Drawing so that others understand you
sum: Where to put what, how to name boxes, which arrows to use, and how the drawing grows with the talk.
words: diagram drawing tips whiteboard excalidraw miro boxes arrows labels solid dashed sync async read path write path layout left to right deep dive interview
---
Your drawing does two jobs. While you talk, it shows where you are. And later, when you have left the room, it is what they still have in front of them.

> ex: A map for a guest|If you draw the way to your house for a friend, you do not draw every tree. You draw the station, the church, the corner, and arrows. And you write names on it.

## Before the interview: know the tool
Ask which tool they use (Excalidraw, Miro, their own). Spend ten minutes: draw a box, write in it, connect two, move a group, change a colour. On a real board: start small, and leave room to the right and below.

## From left to right
A request travels from the user to the disk. Let it travel from left to right on the board too.

::flow Four places, always the same
User:c@0,0 | Gateway:lb@1,0 | Album service:s@2,0 | Albums:db@3,0
Photo service:s@2,1 | Photos:st@3,1
User > Gateway
Gateway > Album service
Gateway > Photo service
Album service > Albums
Photo service > Photos
zone users@0,0,0,1
zone entrance@1,0,1,1
zone services@2,0,2,1
zone data@3,0,3,1
::

Leave space between them. In twenty minutes you will want to put a [queue](queues.html) or a [cache](caching.html) there.

## One corner for notes
Write what you agreed on, very short. You will need it three times: when you choose, when they ask "why", and at the end when you check that nothing is missing.

::note The corner at the top
Upload, albums, share || the three functions
10 M people a day, 50 × more looking || the size
new photo may be a few seconds late || what is allowed
POST /photos, GET /albums/7 || the calls
::

## Names, not "server"
::stack A name says what is inside
cols: Not so good | Better
{warm} Server | **Album service**
{warm} Database | **Albums (PostgreSQL)**
{warm} Cache | **Finished albums (Redis)**
{warm} Queue | **"Photo uploaded" (Kafka)**
::

For the important stores add one small line: which key, which fields. For example `album:7 → list of 200 photo numbers`. The whole table is not needed.

## Few shapes, always the same
::flow Shapes that everybody knows
Service:s@0,0 | Data:db@1,0 | Queue:q@2,0
Waits for the answer:s@0,1 | Answers:s@1,1
Does not wait:s@0,2 | Later:s@1,2
Waits for the answer > Answers: full line
Does not wait ~> Later: dashed line
::

The difference between full and dashed is worth a lot: it shows at one look what the user has to **wait** for, and what happens afterwards.

## Arrows
- **One arrow for one call.** From the one who asks to the one who answers. The way back is clear, do not draw it.
- **Write on it** what happens: "save photo", "read album".
- Try not to cross lines. If you must, move a box.

## Let it grow, one request after the other
Do not draw ten boxes and then explain. Take the first call, and draw only what it needs. Talk while you draw.

::flow First call: upload a photo
User:c@0,0 | Gateway:lb@1,0 | Photo service:s@2,0
Bucket:st@2,1
User > Gateway: 1. POST /photos
Gateway > Photo service: 2. who is it?
Photo service > Bucket: 3. save
::

::flow Then the next step grows out of it
User:c@0,0 | Gateway:lb@1,0 | Photo service:s@2,0
"Uploaded":q@3,0 | Bucket:st@2,1 | Small pictures:s@3,1 | Finished albums:cache@3,2
User > Gateway: 1
Gateway > Photo service: 2
Photo service > Bucket: 3
Photo service ~> "Uploaded": 4
"Uploaded" ~> Small pictures: 5
Small pictures > Finished albums: 6
::

Numbers on the arrows help: "At step 4 the user already has the answer. Steps 5 and 6 happen afterwards."

## Writing above, reading below
Often the two ways are very different. Then draw them apart. It also shows where they meet.

::flow Two ways, one meeting point
Uploader:c@0,0 | Photo service:s@1,0 | Queue:q@2,0 | Workers:s@3,0
Viewer:c@0,1 | Album service:s@1,1 | Albums:db@2,1 | Finished albums:cache@3,1
Uploader > Photo service: write
Photo service ~> Queue
Queue ~> Workers
Workers > Finished albums
Viewer > Album service: read
Album service > Albums: if missing
Album service > Finished albums: first
::

One look tells the story: we work more when somebody uploads, so that looking is quick.

## The drawing changes with the talk
They ask: "What about an album with 5 million viewers at once?" You answer: "The finished album also goes to the CDN." Then **draw it**. Otherwise the board shows a design that you no longer mean.

::flow New parts in another colour
Viewer:c@0,0 | CDN (new):hl@1,0 | Album service:s@2,0 | Finished albums:cache@3,0
Viewer > CDN (new)
CDN (new) > Album service: only if missing
Album service > Finished albums
::

Something is no longer true? Cross it out. Two arrows that contradict each other are worse than an empty place.

## What to leave out
::stack Draw it only if it changes how the system behaves
cols: Thing | In the drawing?
{good} CDN for photos | Yes, it explains why it is quick
{good} Queue between upload and small pictures | Yes, it explains who waits
{warm} Load balancer before every service | No. One sentence: "all services run in several copies behind load balancers"
{warm} Logs, monitoring, secrets | No, only when they ask
::

For each box you should be able to answer: *what goes wrong without it?* If you cannot, leave it out.

## Two typical mistakes
1. **The knot.** Crossing lines, boxes on top of each other, tiny words. Take ten seconds and move things apart. They will thank you.
2. **The painting.** Ten minutes for colours and straight lines. Nobody asked for that. Clear is enough.

::steps Practise this once
Take any design from this course | For example [the link shortener](interview-framework.html)
Close the page, open the drawing tool | 15 minutes on the clock
Draw one call, talk aloud | Then the second call
Show it to somebody who does not know it | They should be able to tell you what happens
::

!! I start with the upload, step by step, and put numbers on the arrows.
!! Full lines are calls where somebody waits. Dashed lines happen afterwards.
!! I add the CDN here in red, because it changes how looking works.

?? In which direction do you draw?
From left to right, like the request: users, entrance, services, data.
?? What do full and dashed arrows mean?
Full: the caller waits for an answer. Dashed: the message is worked on later.
?? Why keep the requirements in a corner?
So that you can explain your choices with them, and check at the end that nothing is missing.
?? You changed your mind about a part. What do you do with the drawing?
Change it at once: add the new part, cross out the old one.
?? When does a box belong in the drawing?
When it changes how the system behaves, or when it stands for a decision you want to explain.
