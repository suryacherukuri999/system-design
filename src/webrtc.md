title: WebRTC: two devices talk directly
sum: Video calls without a server in the middle. How two phones find each other behind their routers, and what changes when twenty people join.
words: webrtc peer to peer video call signaling sdp offer answer nat stun turn ice candidate hole punching dtls srtp data channel mesh sfu mcu simulcast jitter udp latency
---
In a video call every tenth of a second counts, and video is heavy. If every picture first travels to a server and then to your friend, it takes longer and somebody pays for all that traffic. **WebRTC** lets two browsers send sound and video **directly** to each other.

::flow The long way and the short way
Anna in Paris:c@0,0 | Server in New York:bad@1,1 | Ben in Paris:c@2,0
Anna in Paris => Server in New York: 40 ms
Server in New York => Ben in Paris: 40 ms
Anna in Paris +> Ben in Paris: 5 ms, direct
::

> ex: A common friend|You want to meet somebody whose number you do not have. A common friend passes on two notes: "Here is where I am, these languages I speak." After that you talk directly, and the friend is no longer needed. In WebRTC the friend is called the **signaling server**.

## Why UDP?
Sound from half a second ago is worthless. If a packet is lost, it is better to play a tiny crackle and go on than to stop and wait. So WebRTC uses [UDP](udp.html), not [TCP](tcp-reliable.html).

::lanes One packet is lost
x: 0, 20 ms, 40 ms, 60 ms, 80 ms, 100 ms, 120 ms, 140 ms
lane TCP :: 0-1 1:ok; 1-2 2:ok; 2-5 everybody waits for 3:hot; 5-6 3:warm; 6-7 4:warm
lane UDP :: 0-1 1:ok; 1-2 2:ok; 2-3 lost:hot; 3-4 4:ok; 4-5 5:ok; 5-6 6:ok; 6-7 7:ok
::

## Step 1: exchange notes (signaling)
Each side writes down what it can do: which video formats, which sizes, and the fingerprint of its key. The first note is the **offer**, the reply is the **answer**. How the notes travel is up to you. Most apps use a [WebSocket](websockets.html).

::seq Offer and answer
Anna | Signaling server | Ben
0>1: offer: VP8 or H.264, key print 5A... || "these formats I can do, and this is my key"
1>2: offer from Anna
2>1: answer: H.264, key print C3... || "let us take this one"
1>0: answer from Ben
0+>2: my sound and video, directly
2+>0: my sound and video, directly
::

## Step 2: where are you?
Here is the hard part. At home your laptop has an address like 192.168.1.7. That one only counts inside your home ([NAT](ip-addresses.html)). The router has the public address, and it lets nobody in who was not asked first.

::stack Three possible addresses of the same laptop
cols: Address | How I learn it | Works when
{tcp} 192.168.1.7 | I look at myself | Ben sits in the same Wi-Fi
{ip} 81.2.69.9, port 50312 | I ask a **STUN** server: "how do you see me?" | Most homes
{hot} An address at a **TURN** server | I rent a place there | Always, but everything goes through that server
::

### STUN: a mirror
::seq "How do I look from outside?"
Anna's laptop | Her router | STUN server
0>1: a small question
1>2: comes from 81.2.69.9:50312
2+>1: "I see you as 81.2.69.9:50312"
1+>0: now I know it
::

### Knocking holes
Both send a packet to the other's public address at the same time. Each router thinks: "My own device wrote there first, so the reply may come in." The way is open on both sides.

::seq Both routers open because both sent first
Anna | Router A | Router B | Ben
0>1: to Ben's address
1: remembers: replies from Ben may come in
3>2: to Anna's address
2: remembers: replies from Anna may come in
1+>2: passes
2+>1: passes
::

### TURN: if nothing else works
Some company networks do not allow this. Then a **TURN** server passes everything on. This costs real money, because all video goes through it. Expect roughly one or two of ten calls to need it.

### ICE: try all, take the best
Each side collects all its addresses (**candidates**), sends them over, and both test every pair. The best pair that works is used: direct before public, public before TURN. The addresses are sent one by one as soon as they are found, so the call starts quicker.

## Step 3: talk, encrypted
Everything is encrypted, you cannot turn it off. The two compare the key prints from the notes. During the call both watch the line. If packets get lost, the video gets smaller, and the sound stays. A few hundredths of a second are kept in a small buffer, so that uneven packets still sound smooth.

Next to sound and video there is a **data channel** for anything else: files, game moves, chat.

## Twenty people in one call
Direct lines to everybody do not work any more:

::stack Three ways to connect a group of N people
cols: Way | Each one sends | Each one gets | The server
{hot} **Mesh**: everybody to everybody | N - 1 times | N - 1 videos | None. Good for up to about 4
{ip} **SFU**: a server passes on | Once | N - 1 videos | Only forwards, does not open the video
{eth} **MCU**: a server mixes | Once | 1 mixed video | Works very hard, expensive
::

::flow The SFU: send once, the server copies
Anna:c@0,0 | Ben:c@0,2
SFU:hl@1,1
Cara:c@2,0 | Dev:c@2,2
Anna <> SFU
Ben <> SFU
SFU <> Cara
SFU <> Dev
::

::bars Videos each laptop must send in a call with 10 people
Mesh | 9 | 9 | hot
SFU | 1 | 1 | good
::

Nearly all video services use the **SFU**. One more trick: each laptop sends its picture in three sizes at once (**simulcast**). The server then gives the large one to people with a good line and the small one to a phone on the train.

## When to take it
| Good for | Not for |
| Video and voice calls | One speaker for 100,000 viewers: take [video streaming](media-streaming.html) with a CDN |
| Screen sharing, remote control | Chat and notifications: [WebSocket](websockets.html) |
| Sending a file directly between two devices | Anything that must be stored anyway |

The whole service is built in [the video call design](design-zoom.html).

## The official words
| They say | It means |
| **Peer-to-peer (P2P)** | Straight from one browser to the other |
| **Signalling** | Exchanging the first facts through a normal server |
| **SDP offer, answer** | The two letters with "this is what I can do" |
| **NAT hole punching** | Both send at the same time, so both routers open the door |
| **DTLS, SRTP** | The locks for the keys and for sound and picture |

!! WebRTC sends sound and video directly between devices over UDP, because old packets are worthless in a call.
!! A signaling server passes the notes, STUN tells me my public address, and TURN carries the traffic when no direct way works.
!! For groups I use an SFU: everybody sends once, and the server forwards.
?? What does the signaling server do, and what does it not do?
It passes the offer, the answer and the addresses. The video itself does not go through it.
?? What is the difference between STUN and TURN?
STUN only tells you your public address. TURN carries the whole call when a direct line is impossible.
?? Why is UDP better than TCP here?
A lost packet should be skipped. TCP would stop everything until it is sent again.
?? Why does a mesh break with ten people?
Each laptop would have to send its video nine times.
?? What is simulcast?
Sending the same picture in several sizes, so the server can give each viewer the one that fits.
