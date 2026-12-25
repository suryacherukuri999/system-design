title: Design live video (like Twitch)
sum: A film that is being made while people watch it. How a moment travels from the camera to half a million screens in seven seconds, and why the recording is ready the second the show ends.
words: design twitch youtube live streaming live video broadcast rtmp ingest transcoding gpu hls ll-hls segments manifest origin shield request coalescing vod recording viewers count chat
---
How a film is cut into pieces and how a player chooses the size is in [media streaming](media-streaming.html). The chat next to the picture is built in [live comments](design-live-comments.html). Here we follow the picture itself.

::stack Nothing is ready before
cols: | A finished film | Live
{plain} Converting | once, at night, as long as it takes | now, as fast as the film runs
{plain} Putting it into the CDN | before the premiere | piece by piece, every 2 seconds
{plain} When do people watch? | whenever they like | all in the same second
{plain} A mistake | make it again | gone
::

> ex: Soup from a long kitchen|The cook fills one bowl every two seconds. Waiters carry the bowls to all tables at once. No table may wait longer than the others, and nobody can cook the soup of tomorrow today.

## Rough numbers
::steps One comes in, many go out
Coming in | 80,000 shows at the same time × 6 Mbps | 480 Gbps
Going out | 4 million people × 3 Mbps | 12 Tbps
So for each bit that comes in | 25 go out | only a CDN can do that
Recording | all shows in all sizes | about 5 PB per day
::

## Eve goes live
::seq A secret key opens the door
Eve's program | Entrance near Eve | Show service | Followers
0>1: here is my key and my picture
1>2: whose key is it?
2+>1: Eve's. Show 4711 is live
1+>0: go on
2>3: "Eve is live!"
0>1: picture and sound, all the time
::

The entrance stands in many cities. Eve's line at home is the weakest part of the whole way, so it should be short. From the entrance on, the film travels in our own fast network. Most programs use a language called **RTMP** for this first step.

## One moment on its way
::lanes Eve laughs at second 0. When does Ben see it?
x: 0 s, 2 s, 4 s, 6 s, 8 s, 10 s
lane Filming :: 0-1 one piece
lane Four sizes :: 1-1.5 1 s:hot
lane To the CDN :: 1.5-1.75 :cool
lane Ben's reserve :: 1.75-3.75 two pieces, 4 s:warm
mark 3.75: Ben laughs
::

The longest part is the **reserve**. Two pieces lie ready in Ben's player, so a short hole in his line does no harm. To get faster, make the pieces smaller: with parts of 0.3 seconds, the whole way takes about 3 seconds (**low latency HLS**). Even less only works like a [video call](design-zoom.html), without a CDN, and that is too expensive for 500,000 people.

## Four sizes, but not for everybody
Converting live needs strong machines with a graphics chip. One of them can do about 8 shows. For all shows that would be 10,000 machines. But look who is watching:

::bars Most shows have a tiny audience
Up to 10 viewers | 76,000 shows | 76000
11 to 1,000 | 3,900 shows | 3900
More than 1,000 | 100 shows | 100
::

::flow The work goes where the people are
New show:c@0,0 | More than 20 viewers?:p@1,0
Only the original size:s@2,0 | Four sizes:hl@1,1
New show > More than 20 viewers?
More than 20 viewers? > Only the original size: no
More than 20 viewers? > Four sizes: yes
::

The number is checked again and again. When a show gets popular, the other sizes appear a few seconds later. This way 1,000 machines are enough.

## Half a million people, one show
Every two seconds each player wants the next piece. That makes 250,000 questions per second for the same file.

::flow Each stage asks the next one only once
500,000 players:c@0,1
City 1:cache@1,0 | City 2:cache@1,1 | City 100:cache@1,2
Collector:hl@2,1 | Store:st@3,1
500,000 players > City 1
500,000 players > City 2
500,000 players > City 100
City 1 > Collector
City 2 > Collector
City 100 > Collector
Collector > Store: once
::

::bars Questions per second at each stage
scale: log
The players | 250,000 | 250000 | hot
100 cities | 50 | 50 | warm
The collector | 0.5 | 1 | good
::

The trick is in the city: 2,500 players ask in the same second for piece 812, which is not there yet. The first question goes on to the collector, the others **wait** for the same answer. This is called **request coalescing**. It is the same idea as in [cache problems](cache-problems.html).

### Two kinds of files
::cells The list changes, the pieces never do
row The list now: 810, 811, 812
row 2 seconds later: 811, 812, 813:cool
row 4 seconds later: 812, 813, 814:cool
note: The list may stay in the cache for 1 second, a piece for a whole day
::

## The recording is already there
All pieces lie in the store anyway. So when the show ends, nothing must be copied. We only write a new list with **all** pieces.

::flow A new list, the same pieces
Live list, the last three:s@0,0 | Pieces 1 to 5,400:st@1,0
Recording, all of them:ok@2,0
Live list, the last three > Pieces 1 to 5,400
Recording, all of them > Pieces 1 to 5,400
::

But 5 PB a day is a lot, and hardly anybody watches a show from last year.

::steps Older shows shrink
The first week | All four sizes, quick disks
Up to two months | Two sizes, cheap disks
Later | One size in the archive, or deleted, if Eve agrees
::

The chat is stored with the **second of the show**. Who watches the recording at 1:02:30 gets the messages of 1:02:30 next to it.

## How many are watching?
Each player sends a small sign every 30 seconds. Counting them one by one would be 130,000 changes per second. So each server counts for itself and reports a sum every 10 seconds. "12,400 viewers" may be a little wrong, nobody minds. More about this in [counting](counting.html).

## The whole picture
::flow The picture above, the talk below
Eve:c@0,0 | Entrance:s@1,0 | Converters:w@2,0 | Store:st@3,0
Show service:s@1,1 | Shows, people:db@2,1 | CDN:cache@3,1
Chat:s@1,2 | Viewers:c@2,2
Eve > Entrance: key, film
Entrance > Converters
Converters > Store: pieces, lists
Store > CDN
Entrance > Show service
Show service > Shows, people
CDN > Viewers
Viewers <> Chat
::

## When something fails
| What breaks | What happens |
|---|---|
| Eve's line | Her program connects again by itself. We show "one moment please" and keep the show open for a minute |
| The entrance | The program takes the next city. Very large shows send to two entrances at the same time |
| A converter | Another one goes on from the last piece. For a few seconds only the original size is there |
| A CDN | The player gets a second address from the start and changes over by itself |
| The chat | The film goes on. Watching is the last thing that may fail |

## The official words
| They say | It means |
| **Ingest** | The place that takes the picture from the streamer |
| **Transcoding** | Making all the sizes, while it is live |
| **LL HLS (low latency HLS)** | Very small pieces, so that it is only seconds behind |
| **Glass to glass latency** | From the camera to your eye |
| **VOD, clip** | The whole show later, and a short piece of it |
| **IRC** | The old chat language the chat is built on |

!! "Delay is mostly the player's buffer. Two second segments give about seven seconds, partial segments about three."
!! "A hot stream is one file wanted by everybody at once. Edges and an origin shield collapse the requests, so the origin sees one."
!! "I transcode by demand: small channels get only the source, popular ones get the full ladder."

?? Where do the seven seconds between Eve and Ben come from?
2 seconds to film a piece, about 1.5 to convert and deliver it, and 4 seconds of reserve in Ben's player.
?? 500,000 people want the next piece at the same moment. How often is the store asked?
Once. The cities and the collector let all other questions wait for the first answer.
?? Why may a piece stay in the cache for a day, but the list only for one second?
A piece never changes. The list gets a new entry every two seconds.
?? Why is the recording ready at once?
All pieces were stored during the show. Only a new list with all of them is written.
?? Why do we not convert every show into four sizes?
Most shows have fewer than ten viewers. That would need 10,000 strong machines instead of about 1,000.
