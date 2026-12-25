title: Video and music that never stops
sum: Several sizes, small pieces, and a player that chooses for itself. Why jumping is fast, what the CDN does, where the delay of a live stream comes from, and how films are locked.
words: media streaming adaptive bitrate abr transcoding bitrate ladder codec h.264 h.265 hevc av1 keyframe i-frame p-frame b-frame segment chunk manifest playlist hls dash cmaf m3u8 mpd player buffer seeking thumbnails sprite cdn origin shield long tail tiered storage live ingest rtmp srt low latency webrtc signed url drm license server widevine fairplay playready quality of experience rebuffering startup time resume position
---
Ben sits on the train and watches a film. The network is good, then weak, then gone in the tunnel, then good again. **The film goes on.** How?

First think of the simple way: one large file, and the phone loads it.

::stack One large file: four problems
cols: What happens | Why it is bad
{hot} There is only one quality | It stops all the time on the phone, or it looks poor on the big screen
{hot} The network changes | A file cannot become smaller on the way
{hot} Ben stops after 3 minutes | The rest was loaded for nothing
{hot} Ben jumps to minute 35 | Everything before it would have to come first
::

Loading a file must be finished **some time**. A film is stricter: each picture must be there **before it is its turn**. And sound is stricter still. You do not see one missing picture, but you hear a gap of a twentieth of a second.

> ex: A buffet, not a parcel|You do not get the whole dinner in one box. You take a small plate, eat, and take the next one. Each time you decide again how much you want.

Three ideas make it work: **several sizes**, **small pieces**, and a **player that chooses**.

## Idea 1: several sizes
Right after the upload, the film is converted several times. This is called *transcoding*, and the set of sizes is the *bitrate ladder*.

::bars What the line must carry
1080p, big screen | 6 Mbit/s | 6 |
720p, laptop | 3 Mbit/s | 3 |
480p, phone | 1.5 Mbit/s | 1.5 |
360p, weak network | 0.7 Mbit/s | 0.7 | good
240p, very weak | 0.3 Mbit/s | 0.3 | good
::

One hour in the best size: 6 × 3,600 / 8 = 2,700 MB, so **2.7 GB**. In the smallest: 135 MB. The sound is stored for itself, in one or two qualities. A music app does exactly the same, only without pictures.

### How can a film be so small?
A film has 25 or more pictures per second, and most of the next picture is the same as the last one. So a whole picture is stored only now and then. In between stands only **what has changed**.

::cells Nine pictures of a film
row Stored: whole:hot, change, change, change, whole:hot, change, change, change, whole:hot
row Size in KB: 90:hot, 6, 5, 7, 90:hot, 6, 6, 5, 90:hot
note: The whole ones are called keyframes. A player can only begin at a keyframe.
::

- **More keyframes:** you can start and switch at more places, but the file grows.
- Some changes also look at the **next** whole picture. That saves the most, but you must wait for it. For live streams it is often switched off.

::stack The method of squeezing: the codec
cols: Name | File | Work to convert | Who can play it
{good} H.264 | Normal | Little | Nearly every device
{plain} H.265 | Smaller | More | Many, not all
{ip} AV1 | Often the smallest | Most | More every year
::

A film that many people watch is stored in two or three of them, and each device gets the best that it understands. A quiet cartoon also needs fewer bits than a football match, so large services set the sizes **for each film**.

## Idea 2: small pieces and a list
Each size is cut into pieces of a few seconds, often 6. In addition there is a *manifest*: a small text file that says which sizes exist, and where their pieces are.

::tree The list of lists
Main list
  List 1080p
    piece 0
    piece 1
  List 480p
    piece 0
    piece 1
  List 240p
    piece 0
    piece 1
::

```
#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080
1080p/list.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=854x480
480p/list.m3u8
```

There are two forms of such lists: **HLS** (from Apple, file `.m3u8`) and **DASH** (open standard, file `.mpd`). With a common form for the pieces (CMAF), you store the pieces only once for both.

> tip: The clever part|Pieces and lists are **completely normal files** over normal HTTP. So every [CDN](cdn.html) can keep them, just like pictures. No special server is needed.

## Idea 3: the player chooses
Not the server decides, but the app on Ben's phone. For **every piece again**.

::flow The circle in the player
Load a piece:s@0,1 | Measure the speed:hl@1,1 | The reserve is...:p@2,1 | One size up, slowly:ok@2,0 | One size down, at once:bad@2,2
Load a piece > Measure the speed
Measure the speed > The reserve is...
The reserve is... > One size up, slowly: growing
The reserve is... > One size down, at once: shrinking
One size up, slowly > Load a piece
One size down, at once > Load a piece
::

The *reserve* (buffer) is what is loaded but not yet shown, for example 30 seconds.

::cells Ben's train journey, piece by piece
row Piece: 1, 2, 3, 4, 5, 6, 7, 8
row Network: good, good, good, weak:warm, tunnel:hot, weak:warm, good, good
row Size: 480, 720:ok, 1080:ok, 1080:ok, 240:hot, 360:warm, 720:ok, 1080:ok
row Reserve in s: 4, 10, 18, 14, 5:hot, 8, 15, 24:ok
note: For some seconds it looks poor. But it never stops.
::

- **Up slowly, down quickly.** Otherwise the picture jumps between good and bad all the time.
- The change happens only between two pieces, and all sizes are **cut at the same seconds**, each piece beginning with a keyframe. So you see no jerk.

## Starting fast, and jumping
::seq Ben presses play
Phone | CDN
0>1: main list
1+>0: 5 sizes
0>1: list 480p
1+>0: 600 pieces
0>1: piece 0 in 480p || small, so it comes quickly
1+>0: piece 0
0+: the film begins
0>1: piece 1 in 720p
::

Jumping is easy too. Minute 35 is second 2,100. With 6 seconds per piece: 2,100 / 6 = **piece 350**.

::cells Only this piece is loaded
row Pieces: 0:dim, 1:dim, ..., 349:dim, 350:hot, 351:ok, 352:ok
ptr 4: minute 35 begins here
::

- The tiny pictures above the bar when you drag? They come from **one** image with a hundred small ones on it.
- Apps with short videos load the first seconds of the **next** two or three while you still watch this one.

## The CDN carries it
2 million people watch at 4 Mbit/s each: that is **8 Tbit/s**. No single building can send that. So the pieces lie in hundreds of places near the viewers.

::flow Three layers
Rome:c@0,0 | Paris:c@0,1 | Oslo:c@0,2 | CDN Rome:cache@1,0 | CDN Paris:cache@1,1 | CDN Oslo:cache@1,2 | Middle store:hl@2,1 | Own storage:db@3,1
Rome > CDN Rome
Paris > CDN Paris
Oslo > CDN Oslo
CDN Rome > Middle store
CDN Paris > Middle store
CDN Oslo > Middle store
Middle store > Own storage: once
::

The *middle store* (origin shield) is for films that hardly anyone watches. If all three cities ask for the same rare film, your storage is asked only **once**.

- **Pieces never change:** keep them for a year.
- **The list of a live stream** changes every few seconds: keep it for a second or two.
- The largest services put their own boxes **into the buildings of the internet providers**, and fill them at night with what will be watched in the evening. Others use two or three CDNs, and change if one is slow.

## Spend money where people watch
Five sizes, two codecs, billions of videos: the storage grows and grows.

::stack Not every video gets the same
cols: Video | Sizes | Where
{good} Very popular | All, in several codecs, also 4K | Fast storage, in every CDN place
{plain} Normal | All, only H.264 | Normal storage
{ip} Hardly watched | Two or three. More, if it suddenly becomes popular | [Cheap, slow storage](file-storage.html)
::

## Live: the same, but in a hurry
::flow From the camera to the viewers
Camera:c@0,0 | Receiver:s@1,0 | Make all sizes:hl@2,0 | Storage:db@2,1 | CDN:cache@1,1 | Viewers:c@0,1
Camera > Receiver: RTMP, SRT
Receiver > Make all sizes
Make all sizes > Storage: piece, list
Storage > CDN
CDN > Viewers
::

The receiver stands near the person who streams, and first checks the secret *stream key*. The viewers' players load the list again and again to find the newest pieces.

### Where does the delay come from?
::lanes Three pieces of 6 seconds must be there first
x: 0 s, 6 s, 12 s, 18 s, 24 s
lane Camera :: 0-1 piece 1; 1-2 piece 2; 2-3 piece 3; 3-4 piece 4
lane Viewer :: 0-3 waits until three are ready:warm; 3-4 sees piece 1:ok
::

So everybody is about **18 to 20 seconds behind**. The neighbours cheer before you see the goal.

::stack How late may it be?
cols: Way | Delay | How many viewers | For
{good} Normal pieces | 15 to 30 s | As many as you like | Films, big shows
{ip} Pieces cut into small parts | 2 to 5 s | Very many | Sport, streams with chat
{warm} [WebRTC](webrtc.html) | Under 1 s | Fewer. No CDN files, own media servers | Video calls, auctions
::

## Who may watch?
**Step 1: links that expire.** Each address is [signed](object-storage.html) and valid for perhaps an hour. If somebody copies it, it is soon worthless.

**Step 2, for films: DRM.** The pieces are locked, and the key is given out separately.

::seq The key comes from another place
Phone | CDN | Key server
0>1: piece 0
1+>0: piece 0, locked
0>2: a key for this film, please
2: has Ben paid?
2+>0: key, only for this device
0+: unlock and show
::

The CDN never sees the key, and it can keep the locked pieces for everyone. Each world has its own lock system (Widevine, FairPlay, PlayReady), but one locked copy can serve all of them.

## What the phone tells you
- **Where is Ben?** Every 10 seconds the app sends his position. Only the last one counts, so simply overwrite it. Then the television goes on where the phone stopped.
- **How good was it?** Only the player knows. Your servers can look healthy while a whole city is waiting.

::stack Four numbers that count
cols: Number | Question
{good} Time to start | How long from "play" to the first picture?
{hot} Stops | How often, and how long, did it stand still?
{plain} Quality | Which size did people really see? How often did it change?
{warm} Errors | Which pieces did not come, or could not be played?
::

## The official words
| They say | It means |
| **ABR (adaptive bitrate streaming)** | The player changes the quality to fit your network |
| **Manifest (playlist)** | The list of all small pieces and qualities |
| **Codec (H.264, HEVC, AV1)** | How the picture is packed. Newer is smaller, but costs more work |
| **I frame, P frame, B frame** | A whole picture, and those that only hold the changes |
| **Origin shield (tiered cache)** | One more level in front of your own servers |
| **Rebuffering, startup time** | How often it stops, and how long until it begins |

## In the interview
::steps Say it in this order
Ask | Stored films or live? How many at once? Which devices? Must it be protected?
Coming in | Convert into several sizes, cut into pieces, write the list
Playing | The player chooses each piece by speed and reserve
Going out | CDN, middle store, rare films
Live | Piece length decides the delay
The rest | Expiring links, DRM, position, the four numbers
::

!! The video is transcoded into a bitrate ladder and cut into segments of a few seconds, and a manifest lists them. The client picks the quality for each segment.
!! Segments are immutable files over HTTP, so the CDN serves nearly everything. An origin shield protects the storage from the long tail.
!! For live, latency is roughly segment length times the player buffer. For less than a second I would use WebRTC, which gives up CDN caching.

?? Who decides about the quality, the server or the player?
The player. It measures how fast the last pieces came and how many seconds it has in reserve.
?? Why must every piece begin with a keyframe?
A player can only begin at a whole picture. Then it can switch to another size at the beginning of any piece.
?? Ben jumps to minute 20, a piece has 6 seconds. Which one is loaded?
Second 1,200 / 6 = piece 200. Nothing before it is needed.
?? Why is a live stream 20 seconds late?
The player waits until about three pieces of 6 seconds are ready, so that it does not have to stop.
?? The pieces lie in the CDN for everybody. How is a paid film protected?
The pieces are locked. The key comes from a key server, which first checks if the person has paid.
