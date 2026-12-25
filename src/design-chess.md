title: Design online chess
sum: Two people, one board, two clocks. Every move must be checked, seen by both at once, and never be lost, 600,000 games at the same time. The same ideas run most online games.
words: design chess online game server lichess chess.com multiplayer matchmaking elo glicko rating websocket authoritative server clock lag compensation spectator reconnect move log cheating fen
---
> ex: The referee with the only real board|Anna and Ben sit in two rooms. A referee in the middle has the real board and both clocks. Anna calls "knight to f3". The referee checks it, moves the piece, writes it down, presses the clock and tells both. What the players have in front of them is only a copy. Our **game server** is this referee.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Find somebody of the same strength | Within about 20 seconds
{hot} Play: both see each move | Within 0.1 seconds
{hot} Only legal moves, one truth | Also if a phone was changed to cheat
{plain} Clocks from 1 minute to 30 minutes | Fair with a slow line, too
{plain} Watch the best players | 100,000 viewers must not disturb them
::

## Rough numbers

::steps Many small games
Games at the same time | 600,000, with two players each | 1.2 million open lines
Moves | about 70 in 10 minutes | 70,000 per second
New games | 600,000 every 10 minutes | 1,000 per second
All boards in memory | 600,000 × 4 KB | 2.4 GB
Finished games | 43 million a day × 1 KB | 43 GB a day
::

All running games would fit into **one** machine. We take 100. Then each has only 700 moves per second, and if one dies, only 1 game out of 100 notices.

## 1. One game lives in one place

::flow All moves of game 812 go to server 7
Anna:c@0,0 | Gateway A:lb@1,0 | Game server 7:hl@2,0
Ben:c@0,1 | Gateway B:lb@1,1 | Directory:cache@2,1
Anna <> Gateway A
Gateway A <> Game server 7
Ben <> Gateway B
Gateway B <> Game server 7
Gateway B ~> Directory: who has 812?
::

This is the most important decision. Because one server owns the game, all moves have **one order**. No locks, no votes. The gateways only hold the open lines ([WebSocket](realtime.html)) and look up in the directory where a game lives.

## 2. The way of one move

::seq First written down, then told to both
Anna | Game server 7 | Log | Ben
0: her phone already shows it
0>1: g1 to f3, number 5
1: legal? press the clock
1>2: 5, g1 to f3, clocks
2+>1: written on two disks
1+>0: right, clocks
1>3: g1 to f3, clocks
::

Anna's phone does not wait, it shows the move at once. If the server says no, the phone takes it back. **The server is always right.**

## 3. Is the move legal?
The phone checks it, too, but only to be helpful. A changed app could send anything. So the server checks everything itself.

::flow Four questions, in this order
Is it her turn?:p@0,0 | Is it her piece?:p@1,0
May this piece go there?:p@1,1 | Is her king safe after it?:p@0,1
Accepted:ok@0,2 | Refused:bad@1,2
Is it her turn? > Is it her piece?
Is it her piece? > May this piece go there?
May this piece go there? > Is her king safe after it?
Is her king safe after it? +> Accepted: yes
May this piece go there? => Refused: no
::

One single "no", and the move is refused.

::map Green: the bishop may go there. It can take the knight, but not jump over it
size: 80, 80
px: 360
grid: 8, 8
area 30 40 10 10 [cool] c:
area 40 30 10 10 [ok] c:
area 50 20 10 10 [ok] c:
area 20 30 10 10 [ok] c:
area 10 20 10 10 [ok] c:
area 0 10 10 10 [ok] c:
area 40 50 10 10 [ok] c:
area 50 60 10 10 [hot] c:
area 20 50 10 10 [ok] c:
area 10 60 10 10 [ok] c:
area 0 70 10 10 [ok] c:
text 35 45 [big] c: ♗
text 55 25 [big] c: ♞
text 55 65 [big] c: ♙
::

Down on the right her own pawn is in the way (red).

There are more rules: castling, taking "in passing", a pawn that becomes a queen, three times the same position. In real life you take a finished **library** for that. Say so in the interview, and go on to the system.

## 4. A whole board in one line
Everybody uses the same short text for a position. It is called **FEN**. Here it is, cut into its rows:

::note Capital letters are White, numbers are empty squares
rnbqkb1r || Black's row. The 1: a knight has left
pppppppp || eight black pawns
5n2 || 5 empty, the knight, 2 empty
8 || a row with nothing
3P4 || 3 empty, a white pawn, 4 empty
8 || nothing
PPP1PPPP || white pawns, one has gone forward
RNBQKBNR || White's row
w KQkq - 1 2 || White moves, all may castle, move 2
::

These 60 letters are all that somebody needs who comes back into the game or begins to watch.

## 5. The clock
"5+3" means: 5 minutes for each, and 3 seconds more after every move. But whose time runs while the message is on its way?

::lanes Anna thinks 4 seconds, but the server sees 4.4
x: 0 s, 1, 2, 3, 4, 5
lane To Anna :: 0-0.2 :warm
lane She thinks :: 0.2-4.2 4.0 s:ok
lane To the server :: 4.2-4.4 :warm
lane Server counts :: 0-4.4 4.4 s:hot
::

- The server measures all the time how long a message takes to Anna and back: 0.4 seconds.
- It gives this time back: 4.4 - 0.4 = **4.0 seconds**.
- But never more than, for example, 1 second. Otherwise a player could pretend to have a slow line.

Both phones count down by themselves, so that it looks smooth. Every move brings the correct numbers from the server.

And if somebody does not move at all? With each move the server sets an **alarm** for the moment when the other one's time ends. If a move comes first, the alarm is cancelled.

## 6. Who plays against whom?

::cells After 5 seconds Anna can get everybody from 1425 to 1575
row Points: 1210, 1395, 1440:ok, 1500:cool, 1512:ok, 1580, 1720
ptr 3: Anna
brace 2-4: near enough
::

These are all who wait for a "5+3" game, sorted by their points. There is one such list for each kind of game, a [sorted set](redis.html) in Redis. Anna gets 1512, the closest one. If nobody is near, we look further away each second:

::plot Better a slightly unequal game than none
x: seconds Anna waits
y: points above or below her
xt: 0, 15, 30, 45, 60
yt: 0, 100, 200, 300, 400
line Limit: 0 50, 50 300, 60 300
::

::seq Two matchers want Ben. He is taken only once
Matcher 1 | Redis | Matcher 2
0>1: take Anna and Ben
1+>0: done, both
2>1: take Ben and Cara
1=>2: no, Ben is gone
2: another one for Cara
::

"Take both or none" is one small script inside Redis, and nothing can come in between.

## 7. The points
Before the game we can say how much Anna should score, only from the difference. This system is called **Elo**.

::bars Anna has 1600. How much is expected of her?
against 1600 | 50% | 50
against 1500 | 64% | 64
against 1400 | 76% | 76
against 1200 | 91% | 91
::

::tables Anna (1600) plays Ben (1400). A surprise moves more points
[after the game] result, Anna, Ben
Anna wins, +8, -8
nobody wins, -8, +8
Ben wins, -24, +24 !hot
::

The sum behind it: new = old + 32 × (result - expected), so 1600 + 32 × (1 - 0.76) = 1608. Newer systems (**Glicko-2**) also remember **how sure** they are. A new player jumps far, an old one moves little.

## 8. Anna's line is cut

::flow The game does not end at once
Both play:s@0,0 | 10 s no sign of life:bad@1,0
Ben waits, 60 s at most:w@1,1
She gets the whole position:ok@0,1 | Ben wins:hl@1,2
Both play > 10 s no sign of life
10 s no sign of life > Ben waits, 60 s at most
Ben waits, 60 s at most +> She gets the whole position: back
Ben waits, 60 s at most > Ben wins: not back
She gets the whole position +> Both play
::

Her clock goes on running. Otherwise people would pull out the cable to think longer. If it happens before the second move, the game simply does not count.

## 9. A game server dies
Its memory is gone. But each move was in the **log** before anybody heard of it.

::cells The new server plays game 812 again, in a millisecond
row Number: 1, 2, 3, 4, 5, 6
row Move: d4, Nf6, c4, e6, Nf3, d5
row Clock left: 301 s, 302 s, 300 s, 299 s, 297 s, 296 s
::

- The directory now says "812 is on server 12". The phones connect again and get the position.
- The time without a server is given back to the player.
- If the old server was only asleep and wakes up, the log refuses it, because its [ticket number](design-locking-service.html) is too old.

The numbers help with double messages, too. If "number 5" comes a second time, nothing happens, only the "right" is sent again. If 7 comes after 5, something is missing, and the phone loads the whole position.

## 10. 100,000 people watch

::flow The game server speaks only once
Game server 7:hl@0,1 | Pub/sub:q@1,1
Viewer server 1:s@2,0 | Viewer server 2:s@2,1 | Viewer server 20:s@2,2
Game server 7 > Pub/sub: 1 message
Pub/sub > Viewer server 1
Pub/sub > Viewer server 2
Pub/sub > Viewer server 20
::

Each viewer server passes it on to 5,000 people. So players never notice how many are watching. The viewers see everything some seconds later, on purpose: nobody shall whisper a good move to a player.

## 11. Help from a computer
A free chess program plays better than every human. So after the game, in the background, we look for signs:

::stack No sign alone is a proof
cols: Sign | Why it is strange
{plain} Nearly always the move a computer would play | Even champions do not manage that
{plain} 5 seconds for easy moves and for hard ones | People need different times
{plain} From 1,300 to 2,200 points in a week | Nobody learns so fast
::

Several signs together go to a person, who decides. Then the points are given back to those who lost against the cheater.

## The whole picture

::flow Play above, all the rest behind it
Players:c@0,0 | Gateways:lb@1,0 | Game servers:hl@2,0 | Pub/sub:q@3,0
Matcher:s@0,1 | Directory:cache@1,1 | Log:db@2,1 | Viewer servers:s@3,1
After the game:w@2,2 | Viewers:c@3,2
Players <> Gateways
Gateways <> Game servers
Players > Matcher: play
Matcher > Directory
Gateways > Directory
Game servers > Log
Game servers > Pub/sub
Pub/sub > Viewer servers
Viewer servers > Viewers
Log > After the game
::

"After the game" means: points, history, fair play check. The players do not wait for it.

## When something fails
| What breaks | What happens |
|---|---|
| A game server | Others take its games from the log. A break of a few seconds |
| A gateway | The phone connects to another one and gets the position |
| The matcher | The waiting lists are in Redis. A second matcher goes on |
| The directory | Its copy takes over. If all is gone, each game server reports its games again |

## The official words
| They say | It means |
| **Authoritative server** | Only the server decides whether a move is allowed |
| **Matchmaking** | Finding somebody of the same strength |
| **Elo rating** | Points that say how strong you are |
| **Lag compensation** | The time on the way is not taken from your clock |
| **Spectator fan out** | Each move goes to all who watch |
| **Reconnect** | Come back and get the whole game again |

!! "One server owns each game and keeps it in memory. So all moves have one order, and I need no locks."
!! "Every move gets a number and is written to a log before it is sent out. So crashes and repeated messages do no harm."
!! "The server keeps the clock. It gives back the measured network delay, but only up to a limit."

?? Why does every game have only one server?
All moves pass one place, so there is one order, and both players see the same board.
?? The phone shows a move at once, but the server refuses it. What now?
The phone takes it back. The server is always right.
?? Why is the travel time of a message given back only up to a limit?
Otherwise a player could answer slowly on purpose and win time.
?? 100,000 people watch. How many messages does the game server send for one move?
Three: to Anna, to Ben and to pub/sub. The viewer servers do the rest.
?? How does a new server get a game after a crash?
It reads the numbered moves from the log and plays them again.
