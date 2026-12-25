title: TCP: opening and closing a connection
sum: Before any data moves, two computers shake hands in three steps. When they are done, they say goodbye in four.
words: 3-way handshake syn ack fin four way close time_wait states header
---
TCP is the program inside your computer (it is part of the operating system) that carries data between two machines **without losing anything and in the right order**. Web pages, APIs, databases and email all ride on it.

It works like a phone call. You dial, the other person says hello, you say hello back, and only then do you talk. That opening is the **3-way handshake**.

## What TCP promises
::stack Five promises, and what the network underneath does on its own
cols: Promise | What TCP gives you | What raw packets do without it
{good} Nothing is lost | Missing pieces are sent again | Packets can vanish silently
{good} Right order | Pieces are put back in order by number | Packets can arrive in any order
{good} No doubles | A repeated piece is thrown away | The same packet can arrive twice
{good} Not too fast for the other side | The receiver says how much room it has | A fast sender can drown a slow receiver
{good} Fair to the network | It slows down when the network is crowded | Everyone sends at full speed and the network clogs
::

To keep these promises both sides must remember things about each other: which number they are at, how much room is left, what is still unconfirmed. That shared memory is what the word **connection** means. There is no wire reserved for you; there are just two computers that each keep a small record about the other.

## The 3-way handshake, step by step
Each side picks a starting number and tells the other. Every byte sent later is counted from that number.

::seq The 3-way handshake: SYN, SYN-ACK, ACK
Client^(your browser) | Server^(port 443)
[0] CLOSED ; [1] LISTEN
0=>1: SYN, seq = 100 || Can we talk? My numbers start at 100.
[0] SYN-SENT ; [1] SYN-RECEIVED
1=>0: SYN + ACK, seq = 300, ack = 101 || Yes. Mine start at 300. I am waiting for your 101.
[0] ESTABLISHED
0=>1: ACK, ack = 301 || Got it. I am waiting for your 301.
[1] ESTABLISHED
---+ Both sides are ready: data can flow both ways
0>1: data, seq = 101 || the first real byte: an HTTP or TLS message
::

1. **SYN** ("synchronize"). The client sends a small packet with no data. It has the SYN flag on and a starting number, here 100.
2. **SYN-ACK.** The server answers with two things in one packet: ACK 101 ("I received 100, send 101 next") and its own SYN with its own starting number, 300.
3. **ACK** ("acknowledge"). The client confirms the server's number with ACK 301. Now both know that both can send and receive.

> note: How to read an ACK number|An ACK always names the **next** byte the receiver wants. ACK 101 means "I have everything up to 100". The SYN itself uses up one number, which is why the answer to 100 is 101.

The starting numbers are picked at random, not from 0. That way old packets from an earlier connection cannot be mistaken for new ones, and an attacker cannot easily guess them and slip in fake data.

## Why three steps and not two?
With two steps the server would never learn whether its own answer arrived. The third step is the proof.

::stack What each side knows after each step
cols: After | The client knows | The server knows
{plain} Step 1: SYN | nothing yet | the client can send
{plain} Step 2: SYN-ACK | the server can receive and send | nothing new: did my answer arrive?
{good} Step 3: ACK | both directions work | both directions work
::

There is a second reason. Imagine an old SYN that was stuck in the network for a while and arrives late. With only two steps the server would open a connection and wait for data that never comes. With three steps the client answers "I did not ask for this" and the server drops it.

::seq A late, old SYN is caught by the third step
Client | Server
---! An old SYN from an earlier try finally arrives
0~>1: SYN, seq = 40 || a leftover: the client has moved on
1>0: SYN + ACK, ack = 41
0!: I never asked for 41
0=>1: RST || reset: forget this connection
[1] CLOSED
::

## When the handshake goes wrong
::seq The first SYN gets lost: the client waits, then tries again
Client | Server
0x>1: SYN
wait 0: about 1 second, no answer
0>1: SYN again
1>0: SYN + ACK
0>1: ACK
::

The wait doubles each time (about 1 s, 2 s, 4 s and so on) until the client gives up. That is why a dead server feels like "it just hangs".

Two different errors tell you two different stories:

| What you see | What happened | Likely cause |
| Connection refused | The machine answered at once with RST | It is up, but no program listens on that port |
| Connection timed out | Nobody answered at all | The machine is down, or a firewall silently drops the packets |

> warn: SYN flood|An attacker can send thousands of SYNs and never do step 3. The server keeps a half-open record for each and fills its memory. The fix is **SYN cookies**: the server stores nothing at step 2 and hides the details inside its sequence number, then rebuilds them when a real step 3 arrives.

## Inside the TCP header
Every TCP packet (its proper name is a **segment**) starts with a header of at least 20 bytes. These are the fields you just saw in action.

::bits The TCP header, 32 bits per row
width: 32
Source port:16 | Destination port:16
!Sequence number:32
!Acknowledgment number:32
Header length:4 | Reserved:4 | !Flags:8 | Window size:16
Checksum:16 | Urgent pointer:16
::

- **Ports** say which program on each machine is talking.
- **Sequence number**: the number of the first byte in this segment.
- **Acknowledgment number**: the next byte I expect from you.
- **Window size**: how many more bytes I have room for.
- **Checksum**: a small sum that shows if the segment was damaged on the way.
- **Flags** are single on/off bits:

| Flag | Meaning | When you see it |
| SYN | Let us start, here is my first number | Steps 1 and 2 of the handshake |
| ACK | The acknowledgment number is valid | Every segment after the first one |
| FIN | I have nothing more to send | Closing politely |
| RST | Stop now, this connection is not valid | Refused or broken connections |
| PSH | Hand this to the program right away | Often on the last piece of a message |

## Saying goodbye: the 4-way close
Each direction is closed on its own, because one side may be finished while the other still has data to send. So there are two FINs and two ACKs.

::seq Closing a connection takes four messages
Client | Server
[0] ESTABLISHED ; [1] ESTABLISHED
0=>1: FIN || I have nothing more to send.
[0] FIN-WAIT ; [1] CLOSE-WAIT
1>0: ACK || Understood.
1~>0: the rest of the data || the server may still finish its answer
1=>0: FIN || Now I am finished too.
[1] LAST-ACK
0>1: ACK || Understood. Goodbye.
[0] TIME-WAIT ; [1] CLOSED
wait 0: waits a little (about 1 to 4 minutes)
[0] CLOSED
::

If the server has nothing left to send, its ACK and FIN travel in one packet, so you will often see only three messages.

## Why TIME-WAIT exists
The side that closes first stays in **TIME-WAIT** for a short while. Two reasons:

- Its last ACK may get lost. Then the other side repeats its FIN, and somebody must still be there to answer.
- Late packets of this connection must die out before the same pair of ports is used again.

> warn: TIME-WAIT can use up all your ports|A busy server that opens a new connection for every small call collects thousands of sockets in TIME-WAIT and can run out of ports (there are only about 65,000). The fix is to **reuse** connections: keep-alive for HTTP, a connection pool for databases.

## What a new connection costs
One trip to the server and back is called a **round trip**. The handshake uses one full round trip before the first useful byte. A secure connection (TLS 1.3) adds one more.

::lanes A server 100 ms away: a new connection against a reused one
x: 0 ms, 100 ms, 200 ms, 300 ms
lane New connection :: 0-1 TCP handshake:warm; 1-2 TLS handshake:warm; 2-3 request and answer:ok
lane Reused connection :: 0-1 request and answer:ok
::

This is why browsers keep connections open, why apps use connection pools, and why a CDN with a server near you feels fast: a short distance makes every round trip short.

## All the states in one picture
::flow The life of a TCP connection
CLOSED:p@0,0 | LISTEN:p@2,0
SYN-SENT:p@0,1 | SYN-RECEIVED:p@2,1
ESTABLISHED:ok@1,2
FIN-WAIT:p@0,3 | CLOSE-WAIT:p@2,3
TIME-WAIT:p@0,4 | LAST-ACK:p@2,4
CLOSED again:p@1,5
CLOSED > SYN-SENT: send SYN
LISTEN > SYN-RECEIVED: get SYN, answer SYN-ACK
SYN-SENT > ESTABLISHED: get SYN-ACK
SYN-RECEIVED > ESTABLISHED: get ACK
ESTABLISHED > FIN-WAIT: I close first
ESTABLISHED > CLOSE-WAIT: they close first
FIN-WAIT > TIME-WAIT: get their FIN
CLOSE-WAIT > LAST-ACK: send my FIN
TIME-WAIT > CLOSED again: after the wait
LAST-ACK > CLOSED again: get ACK
::

The left side is the client, which opens and closes first. The right side is the server. If you ever run `netstat` or `ss` on a machine, these are the words you will see.

## The official words
| They say | It means |
| **Three-way handshake** | The three messages before the first byte: SYN, SYN-ACK, ACK |
| **Connection-oriented** | First connect, then send. TCP is, UDP is not |
| **TIME_WAIT** | After closing, the port is kept for a while, because late packets may still arrive |

!! TCP needs one round trip to open and TLS 1.3 adds another, so I would keep connections open and use a connection pool.
!! If calls hang and then time out, I would suspect a firewall or a dead machine. If they are refused at once, the service is not listening.
!! A service that opens a new connection per request can run out of ports because of TIME-WAIT, so I would reuse connections.

?? Why does the server answer 100 with ACK 101?
An ACK names the next byte the receiver wants. The SYN used up number 100, so the next one is 101.

?? Your app says "connection timed out" and not "connection refused". What does that tell you?
Refused means the machine is up and answered at once, but nothing listens on that port. Timed out means no answer came at all: the machine is down, unreachable, or a firewall drops the packets.

?? A server is 80 ms away (round trip). How long before the first byte of an HTTPS answer on a new connection?
One round trip for TCP, one for TLS 1.3, one for the request and answer: about 240 ms, plus the server's own work. On a reused connection it is about 80 ms.

?? Why does closing take four messages when opening takes three?
Each direction closes separately. In the opening, the server's ACK and SYN fit in one packet. In the closing, the server may still have data to send, so its ACK and its FIN are often apart.
