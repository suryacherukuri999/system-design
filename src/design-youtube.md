title: Design YouTube or Netflix
sum: How a huge video file gets in, is cut into small pieces and made in many sizes, and why the film never stops although your connection gets worse.
words: design youtube netflix video streaming transcoding hls dash adaptive bitrate chunk segment cdn upload resumable codec h264 av1 manifest thumbnail view count recommendation
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} Upload a video | Large files, also over a bad line
{plain} Watch it, on any device | Starts in under 2 seconds and does not stop
{plain} Search, see the number of views | 1 billion people per day
::

## Rough numbers
::steps The space for all videos
Uploaded | 500 hours of video per minute | known value for YouTube
Per day | 500 × 60 × 24 | 720,000 hours
One hour in all sizes | about 5 GB on average (few are in 4K) | a guess
Per day | 720,000 × 5 GB | 3.6 PB
::

::steps The traffic
Watched per day | 1 billion hours | 
At any moment | 1 billion / 24 hours | 42 million people
At 5 Mbit per second | 42 million × 5 Mbit | 210 Tbit per second
::

No single data centre can send 210 Tbit per second. So the [CDN](cdn.html) is not an extra here, it is the heart.

## The two halves
::flow Coming in (top) and going out (bottom)
Creator:c@0,0 | Raw videos:st@1,0 | Queue:q@2,0 | Converters:s@3,0
Viewer:c@0,1 | CDN:cache@1,1 | Finished pieces:st@3,1
Creator > Raw videos
Raw videos > Queue
Queue > Converters
Converters > Finished pieces
Finished pieces > CDN
CDN +> Viewer
::

## Coming in
### Uploading
A 5 GB file over a home connection takes half an hour. If it breaks at 90%, nobody wants to begin again. So it is cut into pieces of 8 MB, and they go **directly** into the [object storage](file-storage.html), not through our servers.

::seq Upload in pieces, with permission from the server
Creator's phone | Upload service | Storage
0>1: I want to send 5 GB
1>0: here are 640 signed links
0>2: piece 1
0>2: piece 2
0x>2: piece 3 || connection lost
0>2: piece 3 || only this one again
0>1: all there
1>2: put them together
::

### Converting
The creator sends one file. But a phone on a train needs something else than a television. So each video is made in many sizes:

::bars One hour of video in different sizes
240p, bad line | 0.15 GB | 0.15 | good
480p, phone | 0.5 GB | 0.5 | good
720p | 1.2 GB | 1.2
1080p, computer | 2.2 GB | 2.2
4K, television | 7 GB | 7 | hot
::

Converting an hour of film in one go can take hours. So first cut, then do all pieces **at the same time**:

::flow Cut, convert side by side, put together
Raw video:st@0,1 | Cut into 5 s pieces:s@1,1 | Piece 1, all sizes:s@2,0 | List of pieces:ok@3,1
Piece 2, all sizes:s@2,1
Piece 3, all sizes:s@2,2
Raw video > Cut into 5 s pieces
Cut into 5 s pieces > Piece 1, all sizes
Cut into 5 s pieces > Piece 2, all sizes
Cut into 5 s pieces > Piece 3, all sizes
Piece 1, all sizes > List of pieces
Piece 2, all sizes > List of pieces
Piece 3, all sizes > List of pieces
::

Side by side other workers make the preview pictures, the subtitles, and check whether the content is allowed. Each step is a task in a [queue](queues.html): if a machine dies, another one does the piece again.

## Going out: why it does not stop
A video is **not** one long file. It is a list of small pieces of some seconds each, and each piece exists in every size.

::cells The player chooses for every piece again
row 1080p: ., ., 3:ok, 4:ok, ., ., ., 8:ok
row 720p: ., 2:cool, ., ., ., 6:cool, 7:cool, .
row 240p: 1:warm, ., ., ., 5:hot, ., ., .
brace 0: start small, so it begins at once
brace 4: tunnel
::

::seq What the player does
Player | CDN
0>1: the list, please (manifest)
1>0: pieces 1 to 720, sizes 240p to 4K
0>1: piece 1 in 240p
1>0: arrived very quickly
0: line is good, take more
0>1: piece 2 in 720p
0>1: piece 3 in 1080p
::

This is called **adaptive streaming** (names: HLS, DASH). The server does nothing clever here. The **player** measures and decides. And all of it is normal [HTTP](http.html), so every CDN can keep the pieces.

### The buffer
The player always loads about 30 seconds ahead. If the line gets bad for 10 seconds, you do not notice anything.

::plot Seconds of video in reserve
x: seconds
y: reserve in seconds
xt: 0, 10, 20, 30, 40, 50, 60
yt: 0, 10, 20, 30
line [good]: 0 0, 8 24, 14 30, 24 30, 36 18, 42 24, 48 30, 60 30
mark 36 18 b: the line was bad for 12 seconds, nobody noticed
::

## The CDN: what lies where?
A few new and popular videos make up most of the traffic, millions of others are watched once a month.

::stack Three layers
cols: Layer | What lies there | Answers
{good} **Edge**, in your city | The popular ones | about 95%
{tcp} **Region** | More, larger disks | about 4%
{plain} **Origin**, our storage | Everything | about 1%
::

- When a series starts on Friday at 8 PM, Netflix puts it on the edge machines **the night before**.
- Large companies place their own boxes directly at the internet provider.
- Pieces never change, so they may stay in the cache for ever.

## The facts about a video
::tables Small data, normal database
[videos] id, owner, title, state, manifest
v7, 1, My lamp, ready, link !ok
v8, 2, Cat, converting, not yet !warm
::

Title and description also go into the [search index](search.html). All this is tiny compared with the videos. 1 KB × 10 billion videos = 10 TB: some shards, plus a cache.

## Counting views
A hit gets 100,000 views per second. Not one UPDATE per view:

::flow Collect, add up, write seldom
Players:c@0,0 | Kafka:q@1,0 | Counter (Flink):s@2,0 | Views per video:db@3,0
Players > Kafka: seen
Kafka > Counter (Flink)
Counter (Flink) > Views per video
::

The public number may be some minutes old. But creators earn money by it, so at night a [batch job](batch-stream.html) counts everything again exactly and takes out robots.

## When something fails
| What happens? | What do we do? |
| A converter dies in the middle | The piece goes back into the queue |
| An edge location is down | The player gets addresses from the next one |
| The line gets worse | A smaller size for the next piece |
| Upload breaks | Go on with the missing piece |
| The database is down | Running videos go on, because they come from the CDN |

## The official words
| They say | It means |
| **Resumable upload** | Goes on after a break instead of starting again |
| **Transcoding** | Making all the sizes and qualities |
| **Adaptive bitrate** | The player changes the quality to fit your network |
| **Segment** | A piece of a few seconds |
| **Codec (H.264, VP9, AV1)** | How the picture is packed |
| **Metadata** | Title, length, owner: everything but the film |

!! I cut the video into pieces of a few seconds and make each one in several sizes. The player chooses the next size by the speed of the line.
!! Upload goes directly into the object storage in pieces, and converting runs side by side through a queue.
!! Nearly all traffic is served by the CDN. Our own servers only handle small data.

?? Why does the video begin blurred and then get sharp?
The player starts with a small size to begin at once, measures the speed, and then takes larger pieces.
?? Who decides about the quality, the server or the player?
The player, for each piece again.
?? Why cut the video before converting?
So that hundreds of machines can work at the same time, and after a failure only a small piece must be done again.
?? Why can the pieces stay in the CDN for ever?
They never change. A new version of the video gets new names.
?? How do you count 100,000 views per second?
Send events into a queue, add them up in a stream, and write only the sums.
