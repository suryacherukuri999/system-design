title: TCP: how fast may I send?
sum: Two brakes decide the speed: how much the receiver can take, and how much the road in between can take.
words: flow control receive window sliding window zero window congestion control slow start cwnd bandwidth delay product cubic bbr
---
If the sender waited for an ACK after every single segment, it would be very slow. So it sends many at once. But how many? Too few wastes time, too many floods somebody. TCP answers with two limits:

::flow Two brakes on the sender
Sender:c@0,0 | The network between:x@1,0 | Receiver:s@2,0
Congestion window: how much the road can take:hl@1,1 | Receive window: how much room the receiver has:hl@2,1
Sender > The network between: data
The network between > Receiver: data
The network between -- Congestion window: how much the road can take
Receiver -- Receive window: how much room the receiver has
::

The sender always uses **the smaller of the two**.

## Why sending one at a time is slow
Say one round trip is 100 ms and one segment is 1,460 bytes.

::bars How much arrives in one second, with a 100 ms round trip
1 segment per trip | 15 KB per second | 15 | hot
10 segments per trip | 146 KB per second | 146
100 segments per trip | 1.46 MB per second | 1460 | good
::

Same cable, same distance, 100 times faster. The difference is only how many segments are **on the road at the same time**.

## Brake 1: the receive window
Data that arrives waits in a **receive buffer** until the program reads it. In every ACK the receiver writes how much room is left. That number is the **window**.

::seq The receiver's buffer fills up, and the sender must stop
Sender | Receiver^(buffer 4,000 bytes)
0>1: 2,000 bytes
1>0: ACK, window = 2,000 || room for 2,000 more
0>1: 2,000 bytes
1=>0: ACK, window = 0 || full. Please stop
1: the program finally reads 3,000 bytes
1+>0: window = 3,000 || you may go on
0>1: 2,000 bytes
::

What if that last "you may go on" gets lost? Then both would wait for ever. So the sender asks a tiny question every now and then (a **window probe**): "still full?"

## The sliding window
Think of the bytes as a long row, with a frame on top. Only bytes inside the frame may be on the road. When the oldest one is confirmed, the frame slides to the right.

::cells The window, before and after an ACK
row Before: 1:dim, 2:dim, 3:warm, 4:warm, 5:warm, 6:ok, 7:ok, 8, 9, 10
brace 0-1: confirmed
brace 2-4: sent, not yet confirmed
brace 5-6: may be sent now
brace 7-9: must wait
row After ACK 5: 1:dim, 2:dim, 3:dim, 4:dim, 5:warm, 6:ok, 7:ok, 8:ok, 9:ok, 10
note: ACK 5 confirms 3 and 4, so the frame slides two steps to the right.
::

## Brake 2: the congestion window
The receiver may have plenty of room, while some router in the middle is overloaded. Nobody tells the sender about that. It has to **feel its way**: send a bit more each time until something gets lost, then back off. The limit it finds is the **congestion window**.

::plot The famous saw-tooth: up, loss, down, up again
x: round trips
y: segments on the road at once
xt: 0, 3, 6, 9, 12, 15, 18
yt: 0, 20, 40, 60, 80
line : 0 10, 1 20, 2 40, 3 80, 4 40, 5 43, 6 46, 7 49, 8 52, 9 55, 10 58, 11 61, 12 64, 13 32, 14 35, 15 38, 16 41, 17 44, 18 47
mark 1 20 r: slow start: doubles
mark 3 80 r: loss: cut in half
mark 8 52 a: then careful: a little more each trip
mark 12 64 r: loss again
::

1. **Slow start.** Begin with 10 segments (about 14 KB). Every round trip without loss **doubles** it: 10, 20, 40, 80.
2. **Loss.** Something is full. Cut the window, roughly in half.
3. **Careful growth.** Now add only a little per round trip. (Classic TCP adds one segment. The picture is drawn steeper, so that you can see it.)

If the loss was noticed by a timeout, things look really bad and it starts again from almost nothing.

## Why the first moments are slow
Slow start is not slow because it is badly made. It is slow because it starts small. For a small web page this is most of the time.

::tables How much can arrive after each round trip
[Slow start] Round trip, New data, Total so far
1, 14 KB, 14 KB !ok
2, 28 KB, 42 KB
3, 56 KB, 98 KB
4, 112 KB, 210 KB
5, 224 KB, 434 KB
::

> tip: The 14 KB rule|If the important part of your page fits in the first 14 KB, it arrives in the first round trip.

This is also why a **reused** connection is faster: its window has already grown.

## Long, fat pipes
How much data fits on the road? Speed times round trip. This is the **bandwidth-delay product**.

::cells 100 Mbit/s with a 100 ms round trip: 1.25 MB fit on the road
row Sender to receiver: 250 KB:ok, 250 KB:ok, 250 KB:ok, 250 KB:ok, 250 KB:ok
brace 0-4: on the road at the same moment: 5 × 250 KB = 1.25 MB
note: 100 Mbit/s = 12.5 MB per second. 12.5 MB × 0.1 second = 1.25 MB.
::

If the window is smaller than this, the pipe is never full. With an old 64 KB window on that same road you get only 64 KB per 100 ms, which is about 5 Mbit/s out of 100. That is why computers today let the window grow to many megabytes, and why copying a big file far away goes faster with **several connections at once**.

## Different styles of feeling the way
| Name | Idea | Where |
| Reno | Classic: half on loss, then +1 each trip | Old systems, school books |
| CUBIC | Cuts to about 70%, comes back quickly to the old level, then careful | Default on Linux, Windows and Mac |
| BBR | Measures the real speed and delay, does not wait for losses | Google, YouTube, many CDNs |

> note: Buffers that are too big|Routers with very large queues do not drop packets, they make them wait. Then loss comes late, and everything feels slow although nothing is lost. This is called **bufferbloat**.

## The official words
| They say | It means |
| **Receive window (rwnd)** | The free room that the receiver reports |
| **Zero window** | "I am full, please wait" |
| **Congestion window (cwnd)** | The sender's own limit |

!! The sender is limited by the smaller of two windows: the receiver's free space and what the network can carry.
!! New connections start slow, about 14 KB in the first round trip, so I keep connections open and make the first answer small.
!! For big transfers over long distance I use several connections in parallel, and large windows.

?? What is the difference between flow control and congestion control?
Flow control is there for the receiver. Congestion control is there for the lines and routers on the way.
?? The receiver says window = 0. What does the sender do?
It stops sending data and asks now and then, with a tiny probe, if there is room again.
?? You have a 1 Gbit/s line and a 200 ms round trip, but one download reaches only 20 Mbit/s. Why might that be?
The window is too small for such a long road. The full pipe would need about 25 MB in flight. Use a larger window or several connections.
?? How many round trips does it take to receive 100 KB on a new connection?
About four: 14, 42 and 98 KB after three trips, so the last bit needs a fourth.
