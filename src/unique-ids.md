title: Unique numbers for everything
sum: Every order, photo and message needs a number that nobody else has. Easy with one database, tricky with a hundred servers. Five ways, drawn bit by bit.
words: unique id uuid v4 v7 ulid snowflake auto increment ticket server clock skew sequence primary key sortable distributed id generator base62 short id
---
With one database it is simple: it counts 1, 2, 3. But if 100 servers create orders at the same time, who counts?

::seq Two servers, the same number
Server 1 | Server 2 | Database
0: last number was 7, so mine is 8
1: last number was 7, so mine is 8
0>2: save order 8
1=>2: save order 8 || refused, or worse: written over
::

## What do we want from a number?
::stack Four wishes, not always all of them
cols: Wish | Why
{good} **Really unique** | Two orders with one number is a disaster
{tcp} **Sorted by time** | New rows land at the end of the [index](indexes.html), and "newest first" is free
{eth} **Short** | It stands in every row and every index. 8 bytes are nicer than 16
{app} **Hard to guess** | From `/orders/1001` anybody can guess `/orders/1002`
::

## Way 1: the database counts
**Auto increment:** 1, 2, 3, 4. Short, sorted, simple. The right choice as long as there is one database for writing.

Weak points: it is a single point, and people can read your business from it ("yesterday I got order 5,000, today 5,300, so they sell 300 a day").

### With two databases: odd and even
::cells Each one takes steps of 2
row Database A: 1:ok, 3:ok, 5:ok, 7:ok, 9:ok
row Database B: 2:warm, 4:warm, 6:warm, 8:warm, 10:warm
::
It works, but if you add a third database, all steps must change. And the numbers are no longer sorted by time.

## Way 2: UUID, just roll the dice
A **UUID** (version 4) has 128 bits, and 122 of them are pure chance. Every server makes them alone, without asking anybody.

::cells This is what it looks like: 32 signs, 0 to 9 and a to f
row UUID: 550e8400-e29b-, 4:hot, 1d4-a716-446655440000
brace 0: chance
brace 1: means "version 4, random"
brace 2: more chance
::

Can two be the same by accident? In theory yes. But you would have to make about **a billion per second for 86 years** until the chance of one single double is 50%. Nobody worries about it.

::stack Good and bad
cols: Good | Bad
{plain} No central counter, never waits | 16 bytes, twice as long as a normal number
{plain} Cannot be guessed | Not sorted: new rows land anywhere in the index
{plain} Can be made in the phone, even offline | Ugly to read aloud
::

Why is "anywhere in the index" bad? The database must change pages all over the disk:

::cells Where do 6 new rows land?
row Sorted numbers: full:dim, full:dim, full:dim, full:dim, full:dim, 6 new:ok
row Random numbers: new:hot, new:hot, new:hot, new:hot, new:hot, new:hot
brace 0-5: six pages to load and write instead of one
::

## Way 3: UUID version 7, time first
The newer kind puts the time at the front and the dice behind it. So it is sorted **and** needs no counter. (ULID is the same idea.)

::bits UUID version 7, 128 bits (each row 32 bits)
width: 32
Time in milliseconds (first 32 bits):32
Time (16 more):16 | Version:4 | Chance:12
2 fixed bits, then chance:32
Chance:32
::

Today this is a very good normal choice for a new system: simple, no extra service, friendly to the index. Only 16 bytes long, and it shows when it was made.

## Way 4: a ticket office
One small service hands out numbers. To be quick, it does not give single ones but whole **blocks**.

::seq Blocks of 1,000
Server 1 | Ticket office | Server 2
0>1: a block, please
1>0: 1 to 1000
2>1: a block, please
1>2: 1001 to 2000
0: 1, 2, 3 ... without asking again
2: 1001, 1002, 1003 ...
::

If server 1 dies, the rest of its block is lost. That does not matter: numbers must be unique, not complete. The office itself should exist twice (one gives odd blocks, the other even ones).

## Way 5: Snowflake, a number with a plan
Invented at Twitter for tweets. One number of 64 bits, put together from three parts:

::bits 64 bits in two rows of 32
width: 32
0:1 | Milliseconds since a start day (first 31 of 41):31
time (10 more):10 | Machine:10 | Counter:12
::

| Part | Bits | Gives |
| Always 0 | 1 | So the number is never negative |
| Time | 41 | 69 years of milliseconds |
| Machine | 10 | 1,024 machines |
| Counter | 12 | 4,096 numbers per millisecond and machine |

So each machine can make about **4 million numbers per second**, without asking anybody.

::steps Machine 7 makes a number
Look at the clock | 5,000,000 ms since the start day | time
Same millisecond as before? | Yes, so the counter goes from 0 to 1 | counter
Put it together | time, then machine 7, then counter 1 | number
Next millisecond | Counter begins at 0 again
Counter is full (4,096)? | Wait for the next millisecond
::

::cells Later numbers are larger, because the time stands in front
row Number: 5000|7|0:cool, 5000|7|1:cool, 5000|9|0:warm, 5001|2|0:ok, 5002|7|0:ok
brace 0-2: same millisecond
brace 3-4: later
::

### The trap: clocks
Snowflake trusts the clock. Computer clocks are corrected from time to time, and then they may jump **back**. Then the same number could come a second time.

::lanes The clock jumps back by 2 ms
x: 100, 101, 102, 103, 104, 105
lane Real time :: 0-5 goes on evenly:ok
lane Machine clock :: 0-3 100 to 102:ok; 3-5 again 101, 102:hot
mark 3: corrected
::

The cure: remember the last time you used. If the clock shows an earlier one, wait until it has caught up, or stop and raise the alarm.

And who gives each machine its number? A small shared list (ZooKeeper, etcd) or the manager that starts the machines.

## All five side by side
::stack Which one?
cols: Way | Size | Sorted by time | Asks somebody? | Use it
{good} **Auto increment** | 8 bytes | Yes | The one database | One database
{ip} **UUID v4** | 16 bytes | No | Nobody | Secret links, made offline
{tcp} **UUID v7** | 16 bytes | Yes | Nobody | Good normal choice
{eth} **Ticket office** | 8 bytes | Roughly | Once per block | Short numbers, link shortener
{app} **Snowflake** | 8 bytes | Roughly | Nobody (only once for the machine number) | Very many per second
::

> note: "Roughly" sorted|Two machines never have exactly the same time. So of two numbers made within a few milliseconds, the later one can be smaller. For a list of messages this is fine. For "who was first?" it is not.

## Short ones for people
A link shortener wants `sho.rt/aZ4k9p`. Take a number and write it with 62 signs (0 to 9, a to z, A to Z): **base 62**.

::bars How many different ones?
scale: log
5 signs | 916 million | 916
6 signs | 57 billion | 56800
7 signs | 3.5 trillion | 3520000 | good
::

> warn: A number is not a lock|Even if nobody can guess `/orders/8f3a...`, always check on the server whether this user may see the order. See [security](security.html).

## The official words
| They say | It means |
| **Snowflake ID** | Time, machine and counter in 64 bits |
| **Sortable by time** | The newer one has the bigger number |
| **Clock skew** | The clock of a machine goes back, and numbers could come twice |
| **Ticket server (range allocation)** | Hands out numbers in blocks |
| **Base62** | Digits, small and large letters, for short names |
| **Index locality** | New rows lie together, so the index stays quick |

!! With one database I simply let it count. With many servers I take UUID v7 or a Snowflake number.
!! Numbers sorted by time are friendly to the index, because new rows land at the end.
!! Snowflake depends on the clock. If it jumps back, the machine must wait.

?? Why are random UUIDs slow as a primary key?
Each new row lands at another place of the index, so many different pages must be loaded and written.
?? Out of which parts is a Snowflake number made?
Time (41 bits), machine (10 bits) and a counter within the millisecond (12 bits).
?? What happens if two Snowflake machines have the same machine number?
They can produce the same number in the same millisecond. So it must be given out carefully.
?? Numbers 1 to 1000 were handed to a server that dies at 200. What about the rest?
They are lost, and that is fine. Unique is needed, complete is not.
?? Is a number that cannot be guessed enough protection?
No. The server must still check whether the user may see the thing.
