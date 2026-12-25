title: UDP: quick and careless
sum: No hello, no confirmation, no order. Just send it. For calls, games and DNS that is exactly right.
words: udp datagram tcp vs udp video call games live streaming quic loss jitter
---
UDP is the other way to send data between programs. It is TCP without all the care. You put data in a packet (a **datagram**), write the address and port on it, and throw it out. Nobody says hello first. Nobody tells you if it arrived.

> ex: Postcard and phone call|TCP is a phone call: you connect, you talk, you notice at once when the other person is gone. UDP is a postcard: you write it, post it, and hope.

## No handshake
::seq TCP: three messages before the question
Client | Server
0>1: SYN
1>0: SYN-ACK
0>1: ACK
0=>1: the question
1=>0: the answer
::

::seq UDP: the question is the first message
Client | Server
0=>1: the question
1=>0: the answer
::

For one small question and one small answer, as in DNS, UDP needs one round trip and TCP needs two.

## The whole header is 8 bytes
::bits The UDP header. Compare it with the 20 bytes of TCP
width: 32
Source port:16 | Destination port:16
Length:16 | Checksum:16
::

Ports so it reaches the right program, a length, and a checksum to notice damage. That is everything. No sequence number, no ACK, no window.

## Side by side
::stack TCP and UDP
cols: | TCP | UDP
{plain} Start | Handshake first | Just send
{plain} Lost data | Sent again | Gone, and nobody tells you
{plain} Order | Always right | As it arrives
{plain} Doubles | Removed | Possible
{plain} Speed control | Slows down when it is crowded | None. Your program must be polite
{plain} One to many | No, exactly two sides | Yes, one packet can go to many (inside a network)
{plain} Data looks like | One endless line of bytes | Separate messages, each arrives whole or not at all
{plain} Header | 20 bytes or more | 8 bytes
::

## Why losing data can be the better choice
In a video call a picture or a bit of sound is only useful **now**. Watch what happens when packet 3 is lost.

::lanes TCP waits for the lost piece, so the call freezes
x: 0, 20 ms, 40 ms, 60 ms, 80 ms, 100 ms, 120 ms, 140 ms, 160 ms
lane TCP :: 0-1 1:ok; 1-2 2:ok; 2-6 frozen, waiting for 3:hot; 6-7 3 (old):dim; 7-8 4 (old):dim
lane UDP :: 0-1 1:ok; 1-2 2:ok; 2-3 skip:warm; 3-4 4:ok; 4-5 5:ok; 5-6 6:ok; 6-7 7:ok; 7-8 8:ok
::

With TCP the call stops, and then plays old sound. With UDP there is a tiny crackle and it goes on. Calling programs even hide the gap by repeating or guessing the missing 20 ms.

## Who uses UDP, and why
| Use | Why UDP fits |
| DNS | One tiny question, one tiny answer. If it is lost, ask again |
| Voice and video calls | Late data is useless |
| Fast online games | Only the newest position matters |
| Live metrics and logs | Losing 1 in 1,000 is fine |
| DHCP | The device has no address yet, so it must shout to everybody |
| HTTP/3 (QUIC) | Builds its own, better care on top |

And who does **not**: web pages over HTTP/1.1 and HTTP/2, files, email, databases, payments. There, every byte counts.

## If you need some care, you add it yourself
UDP gives you an empty floor to build on. A game might add only what it needs:

::flow A little care on top of UDP
Game sends its state 30 times a second:c@0,0
Add a counter to each message:s@0,1
UDP:x@0,2
Receiver: is the counter newer than my last one?:hl@1,2
Use it:ok@1,1 | Throw it away:bad@1,3
Game sends its state 30 times a second > Add a counter to each message
Add a counter to each message > UDP
UDP > Receiver: is the counter newer than my last one?
Receiver: is the counter newer than my last one? +> Use it: yes
Receiver: is the counter newer than my last one? => Throw it away: no, it is old
::

## QUIC: the modern mix
**QUIC** is what HTTP/3 runs on. It sends over UDP but has its own numbers, ACKs, resending and encryption. So why not just TCP? Because QUIC keeps several **streams** apart, and a lost packet only stops the stream it belongs to.

::stack Who does what
cols: Job | HTTP/2 | HTTP/3
{app} The messages | HTTP/2 | HTTP/3
{tcp} Encryption | TLS on top | inside QUIC
{ip} Nothing lost, right order | TCP, for everything together | QUIC, for each stream alone
{eth} Carrying it | IP | UDP, then IP
::

It also joins the connection hello and the encryption hello into one round trip, and it survives when your phone goes from Wi-Fi to mobile.

## Things to watch out for
> warn: UDP can be misused for attacks|There is no handshake, so a sender can lie about its address. An attacker sends small questions "from" the victim to thousands of servers, and all the big answers hit the victim. This is an **amplification attack**. Protect services with rate limits, and never answer strangers with much more data than they sent.

- Some company firewalls block UDP, so apps need TCP as a second plan.
- Keep a message under about 1,200 bytes. If it does not fit in one packet it is cut up, and losing one part loses all of it.
- Home routers forget UDP conversations after about 30 seconds of silence, so long ones send a small sign of life.

## The official words
| They say | It means |
| **Connectionless** | No greeting before, no goodbye after |
| **Best effort** | It tries, but it promises nothing |
| **Jitter** | The packets arrive at uneven times |

!! I use UDP when fresh data is worth more than complete data: calls, live games, metrics.
!! For money, files and messages I use TCP, because every byte must arrive.
!! HTTP/3 runs on QUIC over UDP: it builds reliability per stream, so one loss does not stop the others.

?? Why does DNS mostly use UDP?
Question and answer are tiny, so a handshake would double the time. If one gets lost, the client simply asks again.
?? Does UDP notice damaged data?
Yes, it has a checksum. A damaged datagram is thrown away. But nobody asks for it again.
?? Would you use UDP for a chat app's messages?
Not for the messages: they must arrive and in order, so TCP (usually a WebSocket). For the voice call inside the app, yes.
?? How can HTTP/3 be reliable on top of UDP?
QUIC adds numbers, ACKs and resending itself, separately for each stream.
