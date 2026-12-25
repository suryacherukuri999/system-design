title: TCP: how nothing gets lost
sum: Every byte has a number, every number is confirmed, and anything not confirmed is sent again.
words: sequence number acknowledgement ack timeout retransmission fast retransmit duplicate ack sack reorder checksum head of line blocking
---
The network underneath is careless. It may lose a packet, deliver two in the wrong order, or deliver one twice. TCP fixes all of that with three simple ideas: **number every byte, confirm what arrived, send again what was not confirmed**.

> ex: Sending a book page by page|You post a book to a friend, one numbered page per envelope. Your friend writes back "I have everything up to page 7, send 8". If nothing comes back for a while, you post page 8 again.

## Every byte has a number
Your program hands TCP a long line of bytes. TCP cuts it into pieces (**segments**) of up to about 1,460 bytes. The **sequence number** on a segment is the number of its first byte.

::cells 4,380 bytes cut into three segments
row Data: 0 to 1459:cool, 1460 to 2919:warm, 2920 to 4379:ok
row Label: seq = 0, seq = 1460, seq = 2920
brace 0: segment 1
brace 1: segment 2
brace 2: segment 3
::

(Real connections start from a random number, see [the handshake](tcp-connection.html). Here we start from 0 to keep the sums easy.)

## Every byte is confirmed
The receiver answers with an **ACK**. The number in it means: *I have everything before this number, send me this one next.*

::seq A normal delivery
Sender | Receiver
0>1: seq 0, 1460 bytes
1+>0: ACK 1460 || I have 0 to 1459, next please 1460
0>1: seq 1460, 1460 bytes
0>1: seq 2920, 1460 bytes
1+>0: ACK 4380 || one ACK can confirm several segments at once
::

ACKs add up. ACK 4380 confirms everything before it. So if an earlier ACK gets lost, it does not matter: the next one covers it.

## A segment gets lost: the timer
The sender starts a timer whenever it sends. If no ACK comes in time, it sends the segment again. This is the **retransmission timeout**.

::seq Lost, noticed by the timer, sent again
Sender | Receiver
0x>1: seq 0, 1460 bytes
wait 0: no ACK. The timer runs out
0=>1: seq 0, 1460 bytes again
1+>0: ACK 1460
::

How long should it wait? TCP measures how long answers normally take and waits a bit more than that, at least about 200 ms. If the second try fails too, the wait **doubles** each time, so that a broken network is not flooded.

::lanes Waiting twice as long after every failure
x: 0 s, 1 s, 2 s, 3 s, 4 s, 5 s, 6 s, 7 s
lane Sender :: 0-1 wait 1 s:warm; 1-3 wait 2 s:warm; 3-7 wait 4 s:warm
mark 0: try 1
mark 1: try 2
mark 3: try 3
mark 7: try 4
::

## The quicker way: three equal ACKs
Waiting for a timer is slow. There is a hint that comes sooner. When a segment is missing but later ones arrive, the receiver keeps repeating the same ACK: "I still want 1460". After **three repeats** the sender does not wait for the timer. It sends the missing piece at once. This is **fast retransmit**.

::seq Fast retransmit: the receiver keeps asking for the same byte
Sender | Receiver
0>1: seq 0
1>0: ACK 1460
0x>1: seq 1460
0>1: seq 2920
1=>0: ACK 1460 || repeat 1: I still want 1460
0>1: seq 4380
1=>0: ACK 1460 || repeat 2
0>1: seq 5840
1=>0: ACK 1460 || repeat 3
0: three repeats: it is lost, do not wait
0+>1: seq 1460 again
1+>0: ACK 7300 || now I have everything up to 7299
::

Look at the last line. The receiver had **kept** the later segments, so one resend was enough and the ACK jumped far ahead.

> note: SACK: saying exactly what is missing|A plain ACK can only say "everything before X". With the **SACK** option the receiver adds "...and I also have 2920 to 7299". The sender then knows precisely which holes to fill. Almost all computers use it today.

## Wrong order and doubles
Packets may take different ways and arrive mixed up. The receiver sorts them by number before giving anything to your program.

::cells What the receiver does with a mixed-up delivery
row Arrives: seq 0:ok, seq 2920:warm, seq 1460:cool, seq 1460:dim
brace 1: too early, keep it aside
brace 3: a double, throw it away
row Your program gets: seq 0:ok, seq 1460:ok, seq 2920:ok
::

## Damaged data
Every segment carries a **checksum**, a small number worked out from its content. The receiver does the same sum again. If the results differ, a bit was flipped on the way, and the segment is thrown away without a word. For the sender it then looks lost, and gets sent again.

## The price: one missing piece holds up the rest
Because your program must get the bytes in order, a missing segment makes all later ones wait, even if they are already there. This is **head-of-line blocking**.

::cells One hole, and everything behind it waits
row Receive buffer: seq 0:ok, missing:hot, seq 2920:warm, seq 4380:warm, seq 5840:warm
brace 0: given to the program
brace 2-4: arrived, but must wait
ptr 1: lost
::

For a web page that is fine. For a live video call it is bad, because by the time the old piece arrives nobody wants it any more. That is why calls use [UDP](udp.html), and why HTTP/3 left TCP.

## What an ACK does not promise
::flow Where the ACK really comes from
Sender's program:c@0,0 | Sender's TCP:s@1,0
Receiver's TCP:hl@1,1 | Receiver's program:c@0,1
Sender's program > Sender's TCP: write
Sender's TCP > Receiver's TCP: segment
Receiver's TCP +> Sender's TCP: ACK
Receiver's TCP ~> Receiver's program: read, later
::

The ACK is sent by the operating system of the other machine. It means "the bytes are in my memory". It does **not** mean the program read them, saved them or understood them. If you need that promise, your program must send its own answer, such as `200 OK`.

## Two small habits that can slow you down
- **Delayed ACK**: the receiver waits up to about 40 ms before it confirms, hoping to attach the ACK to some data going back.
- **Nagle's rule**: the sender holds back a tiny piece while an earlier piece is unconfirmed, hoping to send them together.

Together they can make each side wait for the other. Programs that send many small messages turn Nagle off with a setting called `TCP_NODELAY`.

## The official words
| They say | It means |
| **Acknowledgement (ACK)** | "I have everything up to this byte" |
| **Reordering** | Packets arrive in another order, and TCP sorts them |
| **Byte stream** | TCP knows no messages, only one long row of bytes |
| **Selective ACK (SACK)** | The receiver also says which later pieces it already has |

!! TCP numbers every byte, confirms with ACKs, and resends after a timeout or after three duplicate ACKs.
!! A TCP ACK only means the other machine's system has the bytes. For real safety I want an answer from the application, and requests that are safe to repeat.
!! One lost packet blocks everything behind it on that connection. That is why HTTP/3 uses QUIC over UDP.

?? The receiver has bytes 0 to 1459 and 2920 to 4379. Which ACK does it send?
ACK 1460. It always names the first missing byte.
?? Why are three repeated ACKs taken as a loss, and not just one?
One or two can simply mean that packets arrived in a slightly different order. Three make a real loss likely.
?? What is the wait after each failed try, and why?
It doubles. If the network is overloaded, sending more and more would make it worse.
?? Your program wrote 100 bytes and TCP confirmed them. Is the data saved on the other side?
Not necessarily. It is in the other machine's memory. Only an answer from the program tells you that it was handled.
