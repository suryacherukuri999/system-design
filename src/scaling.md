title: Growing: from one server to millions of users
sum: The same app, drawn seven times, each time for more users. What breaks first, and what you add.
words: scaling vertical horizontal scale up scale out stateless session load balancer read replica cache cdn queue shard multi region auto scaling bottleneck sticky session
---
Nobody builds a system for a million users on the first day. You begin small, look what breaks first, and fix exactly that. Here is the whole way.

## Two directions
::stack Bigger, or more?
cols: | Bigger machine (vertical) | More machines (horizontal)
{plain} Idea | More cores and memory in the same box | Several normal boxes side by side
{plain} Work for you | None | A load balancer, and no data kept in the servers
{plain} Limit | The largest machine you can buy | Hardly any
{plain} If one dies | Everything stands still | The others go on
{good} Good for | Databases, at the beginning | Web servers
::

::plot A machine twice as big costs more than twice as much
x: how much it can do
y: price
xt: 1, 2, 4, 8, 16
yt: 1, 20, 40
line one bigger machine [hot]: 1 1, 2 2.2, 4 5, 8 14, 12 27, 16 45
line many normal ones [good]: 1 1, 2 2.1, 4 4.2, 8 8.5, 16 17
::

## Step 1: everything on one machine
::flow Up to some hundred users
Users:c@0,0 | One machine, with program and database:hl@1,0
Users > One machine, with program and database
::
Cheap, simple, good for the start. Weak point: if it dies, everything is gone.

## Step 2: the database moves out
::flow Two machines, each good at one thing
Users:c@0,0 | Server:s@1,0 | Database:db@2,0
Users > Server
Server > Database
::
Program and database no longer take memory away from each other, and each can grow alone.

## Step 3: several servers
::flow A load balancer shares the work
Users:c@0,1 | Load balancer:lb@1,1
Server 1:s@2,0
Server 2:s@2,1
Server 3:s@2,2
Database:db@3,1
Users > Load balancer
Load balancer > Server 1
Load balancer > Server 2
Load balancer > Server 3
Server 1 > Database
Server 2 > Database
Server 3 > Database
::

For this to work, a server must not remember anything about the user. This is called **stateless**.

::seq The trap: the login was kept in the memory of server 1
Anna | Load balancer | Server 1 | Server 2
0>1: login
1>2: login
2: remembers Anna
0>1: show my cart
1=>3: show my cart || this time another server
3=>0: who are you? || Anna must log in again
::

::flow The cure: the servers share one memory
Server 1:s@0,0 | Sessions in Redis:cache@1,1
Server 2:s@0,1
Server 3:s@0,2
Server 1 > Sessions in Redis: who is this?
Server 2 > Sessions in Redis
Server 3 > Sessions in Redis: who is this?
::

Or the user carries the facts in a signed token ([login](login-auth.html)). Either way, any server can answer any request, and a dead server is no drama. Uploaded files also do not belong on a server's own disk, but into [object storage](file-storage.html).

## Step 4: a cache and a CDN
Now the database is the slowest part. Most questions are the same again and again.

::flow Most requests no longer reach the database
Users:c@0,0 | CDN, photos and scripts:cache@1,0
Load balancer:lb@0,1 | Servers:s@1,1 | Cache:cache@2,1
Database:db@2,2
Users +> CDN, photos and scripts
Users > Load balancer
Load balancer > Servers
Servers +> Cache: 95%
Servers > Database: 5%
::
More about it: [caching](caching.html), [CDN](cdn.html).

## Step 5: copies of the database for reading
::flow One machine for writing, several for reading
Servers:s@0,1 | Leader:hl@1,0
Copy 1:db@1,1 | Copy 2:db@1,2
Servers => Leader: writes
Servers > Copy 1: reads
Servers > Copy 2: reads
::
Most apps read 10 to 100 times more than they write, so this helps a lot. It also protects you when the leader dies ([replication](replication.html)).

## Step 6: a queue for work that can wait
::flow Quick answer now, heavy work later
Servers:s@0,0 | Queue:q@1,0 | Workers:s@2,0
Emails:x@3,0 | Smaller photos:x@3,1
Servers > Queue
Queue > Workers
Workers > Emails
Workers > Smaller photos
::
See [queues](queues.html).

## Step 7: cut the data, and go around the world
When the **writes** are too many for one leader, the data is cut into [shards](sharding.html). And users on other continents get their own region.

::flow Two regions
Users in America:c@0,0 | DNS, who is near?:hl@0,1 | Users in India:c@0,2
Region USA, all parts:s@1,0 | Shards USA:db@2,0
Region India, all parts:s@1,2 | Shards India:db@2,2
Users in America > DNS, who is near?
Users in India > DNS, who is near?
DNS, who is near? > Region USA, all parts
DNS, who is near? > Region India, all parts
Region USA, all parts > Shards USA
Region India, all parts > Shards India
Shards USA <> Shards India: copies
::

## The whole way on one page
| Users | What usually breaks first | What you add |
| 100 | Nothing | One machine |
| 10,000 | The machine is one single point | Own database, two servers, load balancer |
| 100,000 | The database is busy with reading | Cache, CDN, read copies |
| 1 million | Slow work blocks the servers | Queue and workers, auto scaling |
| 10 million and more | Too many writes, users far away | Shards, several regions, separate services |

These numbers are only a feeling. A small chat may need shards earlier, a news page much later.

## Growing and shrinking by itself
By day many people come, at night few. **Auto scaling** starts and stops servers by a rule, for example "keep the processors at 60%".

::plot The number of servers follows the users
x: hour of the day
y: servers
xt: 0, 6, 12, 18, 24
yt: 0, 5, 10, 15, 20
line needed: 0 3, 4 2, 7 6, 10 10, 13 11, 17 13, 20 17, 22 10, 24 4
line running [good]: 0 5, 4 4, 7 8, 10 12, 13 13, 17 15, 20 19, 22 14, 24 6
::

- A new server needs a minute or more to be ready. So keep some air, and start early for known peaks.
- Shrink slowly, otherwise it swings up and down.

## Find the bottleneck first
> ex: The narrow bridge|A road with four lanes leads over a bridge with one lane. A fifth lane does not help anybody. First find the bridge.

::steps Where is it stuck?
Measure | Which part takes the time? Look at a [trace](monitoring.html)
Processor at 100%? | Better code, or more machines
Memory full? | Smaller data, larger cache machine
Disk or database busy? | Indexes, cache, read copies
Waiting for locks? | Shorter transactions
Waiting for another service? | Ask in parallel, cache its answers, use a queue
::

## The official words
| They say | It means |
| **Scalability** | The ability to serve more people by adding machines |
| **Sticky session** | The load balancer always sends one user to the same server |
| **Read replica** | A copy of the database that only answers questions |
| **Multi-region** | The system stands in several parts of the world |

!! I start simple and add a part only when I can say which problem it solves.
!! Servers keep nothing about the user, so I can add, remove or lose them at any time.
!! The order is usually: load balancer, cache and CDN, read copies, queue, shards, regions.

?? What does stateless mean?
The server keeps nothing about earlier requests. Everything it needs comes with the request or from a shared store.
?? Your site is slow and the web servers are at 20% processor. Do more servers help?
No. The bottleneck is somewhere else, probably in the database.
?? Which problem do read copies not solve?
Too many writes. Every copy must take every write.
?? Why not begin with shards and five regions?
It costs a lot of time and money, and makes every change harder, for a problem you do not have yet.
?? Where do you keep uploaded photos when you have several servers?
In object storage, not on the disk of one server.
