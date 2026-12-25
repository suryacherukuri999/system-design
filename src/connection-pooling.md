title: Connection pooling: keep the line open
sum: Opening a connection to the database costs more than the question. So a few open ones are shared. How many you need, and what happens when they run out.
words: connection pool database connection hikaricp pgbouncer proxysql idle active max pool size exhaustion timeout leak session transaction pooling serverless little's law
---
Your program asks: "What is Anna's name?" The answer takes 1 ms. But before that, the program had to open a connection to the database, and this took 20 ms. If it opens and closes one for every question, it spends nearly all of its time saying hello and goodbye.

::seq Opening a connection, just to ask one question
Program | Database
0>1: open a TCP connection
1>0: connected
0>1: agree on encryption (TLS)
1>0: agreed
0>1: name and password
1>0: welcome || a process and memory are set aside for you
--- only now the real work
0+>1: name of customer 7?
1+>0: Anna
0>1: goodbye
::

> ex: Shopping carts|A supermarket does not build a cart for each customer and scrap it afterwards. Fifty carts stand at the door. You take one, you use it, you put it back. If all are gone, you wait until somebody returns one.

A **connection pool** is this row of carts: some connections are opened once and then lent out.

::flow Borrow, use, give back
Request 1:c@0,0 | Request 2:c@0,1 | Request 3:c@0,2
Pool, 3 open lines:hl@1,1 | Database:db@2,1
Request 1 > Pool, 3 open lines: borrow
Request 2 > Pool, 3 open lines
Request 3 > Pool, 3 open lines
Pool, 3 open lines <> Database: stays open
::

::lanes Ten questions with and without a pool
x: 0, 50 ms, 100 ms, 150 ms, 200 ms
lane Without :: 0-4 open and ask, ten times:hot
lane With a pool :: 0-0.4 open:hot; 0.4-0.9 ask 10:ok
::

There is a second gain: the pool is also a **gate**. If 5,000 requests come at once, the database still sees only 20 connections. The others wait outside.

## The settings
::stack What you can set
cols: Setting | Meaning | A sensible start
{tcp} Minimum | So many stay open, also at night | 5
{hot} **Maximum** | Never more than this | 10 to 20
{eth} Waiting time | How long may a request wait for a free line? | 1 to 3 seconds
{ip} Lifetime | Then it is closed and replaced by a new one | 30 minutes
{plain} Check | Is the line still alive? | Before use, or in the background
::

The lifetime should be a bit shorter than the time after which a [load balancer](load-balancers.html) or firewall cuts quiet lines. Otherwise you borrow a dead one and get an error.

## How many do I need?
A simple rule: **questions per second × seconds per question**.

::bars Lines in use at 500 questions per second
Each takes 10 ms | 5 | 5 | good
Each takes 50 ms | 25 | 25
Each takes 200 ms | 100 | 100 | hot
::

You see what really happens when everything gets slow: not more visitors came. **One slow question** keeps its line 20 times longer, and suddenly all lines are taken.

## Why not simply 2,000?
The database has perhaps 16 processor cores and some disks. So only about 16 to 40 questions can really work at the same time. The others only get in each other's way and eat memory (in PostgreSQL several megabytes each).

::plot More lines help only up to a point
x: open and busy connections
y: questions per second
xt: 0, 50, 100, 200, 400
yt: 0, 4000, 8000, 12000
line Database with 16 cores: 0 0, 10 5000, 25 9800, 40 11200, 60 11000, 100 9500, 200 6500, 400 3800
mark 40 11200 a: best here
::

## Count all servers together
The pool lives **in each copy** of your program. So the numbers multiply:

::flow Quiet growth
Server 1^pool of 20:s@0,0 | Server 2^pool of 20:s@0,1 | 20 servers in all^20 each:s@0,2
Database^limit 200:bad@2,1
Server 1^pool of 20 > Database^limit 200
Server 2^pool of 20 > Database^limit 200
20 servers in all^20 each => Database^limit 200: 400 lines
::

20 servers × 20 lines = 400, but the database allows 200. It goes well for months, until the day when the system adds more servers, exactly when there is most to do.

### A pool in front of the database
The cure is one more pool in the middle, for example **PgBouncer** for PostgreSQL or ProxySQL for MySQL:

::flow Many lines in, few lines out
20 servers:s@0,0 | 1,000 small functions:s@0,1
PgBouncer:lb@1,0 | Database:db@2,0
20 servers > PgBouncer: 400 lines
1,000 small functions > PgBouncer: 1,000 lines
PgBouncer > Database: 50 lines
::

This is a must for [serverless](serverless.html) functions: each one is so short-lived that it cannot keep a pool of its own.

::stack When does the proxy give your line to somebody else?
cols: Way | You keep the line | Good | Careful
{tcp} **Session** | Until you hang up | Everything works as always | Saves little
{good} **Transaction** | Until your transaction ends | Saves very much | Things that live longer than one transaction get lost: temporary tables, session settings
::

## Three classic troubles
### Forgotten to give back
The program borrows a line, an error happens, and the line to "give back" is never reached. Each time one is lost.

::cells A leak: after some hours the pool is empty
row 9 am: free:ok, free:ok, free:ok, free:ok, busy, busy
row Noon: lost:hot, lost:hot, free:ok, free:ok, busy, busy
row 3 pm: lost:hot, lost:hot, lost:hot, lost:hot, lost:hot, lost:hot
note: from now on every request waits and then fails
::

Always give back in a place that runs **in any case** (`finally`, `with`, `try-with-resources`). Good pools warn you when a line is out for too long.

### Holding the line while waiting for others
The program begins a [transaction](transactions.html), then calls the payment service for 2 seconds, then goes on. For 2 seconds a line does nothing. So first call the others, then borrow.

### Traces of the last user
The next one gets the same line. If you leave a transaction open or changed a setting, the next one works with it. A good pool cleans up when a line comes back.

## What to watch
| Number | Trouble when |
| Busy lines | Always at the maximum |
| Requests waiting for a line | More than 0 for a longer time |
| Waiting time | Rises |
| Time a line is out | Rises: look for a slow question |

And if the pool is full: do not simply make it larger. Look first **why** the lines are out for so long.

## The official words
| They say | It means |
| **Idle, active** | Free in the box, or in use right now |
| **Pool exhaustion** | All are in use, and the next one has to wait |
| **Connection timeout** | How long somebody waits before giving up |
| **Connection leak** | Taken and never given back |
| **Little's law** | In use = questions a second × seconds for each |
| **HikariCP, PgBouncer** | A pool inside a Java app, and one in front of PostgreSQL |

!! Opening a connection costs several round trips, so I keep a small pool open and lend them out.
!! Needed lines = questions per second × seconds per question. More lines do not help a busy database.
!! I count over all servers: instances × pool size must stay under the limit. If not, a proxy like PgBouncer sits in the middle.
?? Why is a new connection for each question so slow?
TCP, encryption and login need several trips before the first question, and the database sets up memory for it.
?? 400 questions per second, 25 ms each. How many lines are busy?
400 × 0.025 = 10.
?? Suddenly all lines are taken, but there are not more visitors. What do you look for?
A question that got slow, a leak, or a line that is held while waiting for another service.
?? 30 servers with a pool of 15, and the database allows 300. Is that fine?
No. That is 450 lines. Make the pools smaller or put a proxy between.
?? What must you avoid with transaction pooling?
Everything that lives longer than one transaction, such as temporary tables or session settings.
