title: Design video calls (like Zoom)
sum: Five faces on a screen, and it feels like one room. Why the pictures take another road than everything else, how 100 people fit on a home line, and why the sound is the last thing to go.
words: design zoom google meet microsoft teams video conference call meeting webrtc sfu simulcast jitter buffer fec forward error correction signaling media server recording waiting room end to end encryption e2ee
---
How two devices find each other and why a group needs a server in the middle is in the lesson about [WebRTC](webrtc.html). Here we build the whole service around it.

::stack Agree on this first
cols: | Our choice
{plain} What | Calls with sound and pictures, shared screen, chat, recording
{plain} How many people | Mostly 2 to 10, sometimes 1,000 who can speak
{hot} How fast | The voice must arrive in less than 0.2 seconds
{plain} Bad lines | The call goes on, just less beautiful
::

> ex: A dinner table|If your friend answers after half a second, you both start talking at the same time. A blurry face is fine. A late voice is not.

## Rough numbers
::steps The pictures are the big thing
People | 2 million calls at the same time, 5 people each | 10 million
Each one receives | 4 pictures × 1 Mbps |  4 Mbps
All together | 10 million × 4 Mbps | 40 Tbps
Media servers | One passes on 2 Gbps, so 500 people | 20,000
Signal servers | Small messages, 100,000 open lines each | 100
::

20,000 machines for sound and pictures, 100 for everything else. So we keep the two apart.

## Two roads
::flow Small messages above, heavy pictures below
App:c@0,1
Signal server:s@1,0 | Media server:hl@1,2
Other apps:c@2,1
App <> Signal server: who, when, mute
Signal server <> Other apps
App <> Media server: sound, pictures
Media server <> Other apps
::

The upper road is a [websocket](websockets.html): nothing may get lost. The lower road is [UDP](udp.html): better lost than late.

::seq Anna joins the call
Anna | Signal server | Media server | Ben
0>1: call 812, password
1: is the password right? Which media server has room?
1+>0: go to "fra-7", here is your ticket
0>2: my ticket, these formats I can do
2+>0: take H.264, send it here
0>2: sound and pictures
2>3: sound and pictures of Anna
1>3: "Anna is here"
::

All people of a small call go to the **same** media server, one that is near most of them.

## Where do 0.2 seconds go?
::lanes A word travels from Anna to Ben
x: 0 ms, 50 ms, 100 ms, 150 ms, 200 ms
lane Microphone :: 0-0.4 20
lane To the server :: 0.4-1 30
lane Server :: 1-1.2 10
lane To Ben :: 1.2-1.8 30
lane A small wait :: 1.8-2.6 40:warm
lane Unpack, play :: 2.6-3 20
mark 3: 150 ms
::

Only the two roads depend on the distance. So we need media servers in many cities.

### Why wait on purpose?
Packets leave every 20 ms, but they do not arrive so evenly. If Ben's app played each one at once, the voice would stutter. So it holds them back a little (**jitter buffer**).

::lanes Number 3 comes late, and nobody notices
x: 0, 20, 40, 60, 80, 100, 120, 140, 160, 180 ms
lane Sent :: 0-1 1; 1-2 2; 2-3 3; 3-4 4; 4-5 5
lane Arrives :: 2-2.5 1:ok; 3-3.5 2:ok; 5-5.5 3:hot; 5.5-6 4:ok; 6.2-6.7 5:ok
lane Played :: 4-5 1:ok; 5-6 2:ok; 6-7 3:ok; 7-8 4:ok; 8-9 5:ok
::

On a quiet line the wait gets shorter, on a nervous one longer.

### And if a packet never comes?
::cells The fourth packet is the sum of the first three
row Sent: 1, 2, 3, 1+2+3:cool
row Arrives: 1, lost:hot, 3, 1+2+3:cool
row Ben has: 1, 2:ok, 3
note: 2 = the sum without 1 and 3. Nobody has to ask again
::

This costs a third more data. On a short road it is cheaper to ask again, because the answer comes in 30 ms. If both fail, the app repeats the last bit of sound, and you hear a tiny crackle.

## One picture, three sizes
Ben sees Anna large. Cara sees her as a small tile. Dev sits on a train. The server cannot make pictures smaller, that is far too much work. So Anna's laptop sends **three sizes** at once (**simulcast**), and the server only chooses.

::bars The same picture, three times
1280 × 720 | 1.5 Mbps | 1.5
640 × 360 | 0.5 Mbps | 0.5
320 × 180 | 0.15 Mbps | 0.15
::

::flow The server never opens a picture, it only passes on
Anna:c@0,1 | Media server:hl@1,1
Ben, large:c@2,0 | Cara, small tile:c@2,1 | Dev, on a train:c@2,2
Anna > Media server: 3 sizes
Media server > Ben, large: 1.5
Media server > Cara, small tile: 0.15
Media server > Dev, on a train: 0.15
::

## 100 people in one call
Nobody can look at 100 faces. The app tells the server what is on the screen, and only that is sent.

::bars What Ben's line must carry
99 large pictures | 149 Mbps | 148.5 | hot
1 large, 24 small | 5.1 Mbps | 5.1 | good
::

And the sound? The server sends only the three loudest voices. Who speaks becomes large.

## When the line gets weak
::stack The sound is the last thing to go
cols: The line | What Ben still gets
{good} 6 Mbps | Speaker large, 24 small faces, sound
{plain} 2 Mbps | Speaker middle, 8 small faces, sound
{warm} 0.5 Mbps | Speaker small, sound
{hot} 0.1 Mbps | Only sound. It needs just 0.05 Mbps
::

The app counts lost packets and measures the way there and back. More than 5% lost: one step down at once. All good for 10 seconds: one step up. Down is quick, up is careful, so the picture does not jump all the time.

## Far apart, and very many
::map Each picture crosses the ocean only once
size: 100, 44
px: 640
area 2 2 28 40 [plain]
area 36 2 28 40 [plain]
area 70 2 28 40 [plain]
text 16 6 c: America
text 50 6 c: Europe
text 84 6 c: Asia
text 16 32 c: media server
path [hot]: 8 14, 16 24, 50 24, 84 24
path: 50 24, 42 14
path: 50 24, 58 14
path: 50 24, 42 35
path: 50 24, 58 35
path: 84 24, 76 14
path: 84 24, 92 14
path: 84 24, 76 35
path: 84 24, 92 35
circle 16 24 3.4: 
circle 50 24 3.4: 
circle 84 24 3.4: 
dot 8 14 [hot] a: Anna
dot 42 14: 
dot 58 14: 
dot 42 35: 
dot 58 35: 
dot 76 14: 
dot 92 14: 
dot 76 35: 
dot 92 35: 
::

Everybody connects to the nearest media server. The servers send each picture to each other once, and only if somebody there has it on the screen. So 300 people in Tokyo cost one picture over the ocean, not 300.

A talk with 10,000 listeners works the same way, as a tree: one server gets the speakers, 20 others copy it for 500 people each. For even more, or if a few seconds do not matter, take a [live stream](media-streaming.html).

## Recording
::flow A silent guest writes everything down
Media server:s@0,0 | Recorder:hl@1,0 | Raw parts:st@2,0
Mail to Anna:c@0,1 | Finished film:st@1,1 | Worker:w@2,1
Media server > Recorder: like a guest
Recorder > Raw parts
Raw parts > Worker: later
Worker > Finished film: one film
Finished film > Mail to Anna
::

For the media server the recorder is just one more person. Putting the faces together into one film takes a lot of work, so it is done after the call, by [workers](queues.html).

## Who may come in, who may listen
::steps Three doors
Password in the link | Call numbers can be guessed by machines, so the number alone is not enough
Waiting room | The host lets people in one by one | if the link was passed on
Lock | All are here, nobody else comes in
::

::stack Two kinds of locked packets
cols: | Up to the server | End to end
{plain} Who has the key? | the people and the media server | only the people
{plain} Recording by us | works | not possible
{plain} Somebody comes or leaves | nothing to do | a new key for all
{plain} Good for | normal calls | a doctor, a lawyer
::

## The whole picture
::flow Only the media servers must stand near the people
App:c@0,1
Door:lb@1,0 | Meeting service:s@2,0 | Meetings:db@3,0
Signal servers:s@1,1 | News (Redis):cache@2,1
Media servers:hl@1,2 | Recorder:w@2,2 | Films:st@3,2
App > Door: plan a call
Door > Meeting service
Meeting service > Meetings
App <> Signal servers
Signal servers <> News (Redis)
App <> Media servers: UDP
Media servers > Recorder
Recorder > Films
::

People of one call may sit on different signal servers. "Ben is muted" goes through [pub/sub](pub-sub.html) to all of them. The chat uses the same road.

## When something fails
| What breaks | What happens |
|---|---|
| A signal server | Sound and pictures go on. Only joining and muting wait until the app has a new line |
| A media server | After 3 silent seconds the apps ask for another one. The talk stops for about 5 seconds |
| The meeting database | Running calls do not notice. Its copy takes over |
| The company network forbids UDP | The app goes through a [TURN server](webrtc.html), a bit slower |

## The official words
| They say | It means |
| **SFU (selective forwarding unit)** | A server that passes each picture on |
| **MCU** | A server that makes one picture out of all. Dear |
| **FEC (forward error correction)** | Extra pieces, so that a lost one can be worked out |
| **STUN, TURN** | Find my address outside, or go through a server in between |
| **Active speaker detection** | Who is speaking now gets the large picture |

!! "I separate signaling and media. Control messages use websockets, media goes over UDP to a forwarding server near the people."
!! "Each client uploads three sizes once. The server forwards only what is on the screen and fits the line, it never re-encodes."
!! "Audio has priority. When the line gets weak I reduce video step by step, down fast and up slowly."

?? Why does the call go on when a signal server dies?
Sound and pictures take another road, directly to the media server.
?? 100 people are in the call. Why does Ben's app not receive 99 pictures?
It gets only what is on the screen: one large picture and 24 small ones. That is 5 Mbps instead of 149.
?? What is the small wait good for, and what does it cost?
It smooths packets that arrive unevenly. It costs about 40 ms of delay.
?? How does Anna's picture reach 300 people in Tokyo?
Once over the ocean to the media server in Tokyo, which copies it for its 300 people.
?? What is lost with end to end encryption?
The server cannot open the packets, so it cannot record. And each time somebody comes or leaves, all need a new key.
