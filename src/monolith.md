title: The monolith: one program for everything
sum: One code base, one program, one database. Why it is the right start for most products, what begins to hurt when it grows, and the tidy version in between.
words: monolith monolithic architecture modular monolith layers presentation business data access coupling deploy scaling in process call microservices comparison technology lock in
---
A new shop needs a catalogue, a cart, payment and emails. Two people build it. They put everything into **one program** with one database, and start it. This is a **monolith**. The word sounds old, but nearly every great product began this way.

> ex: The small family shop|One room, everything in it: shelves, till, storage, office. If the seller needs something from storage, it is three steps. Nobody writes letters from the till to the storage. Only when 200 people work there, they stand in each other's way.

::flow Everything in one box
Browser:c@0,1
Catalogue:s@1,0 | Cart:s@1,1 | Payment:s@1,2
One database:db@2,1
Browser > Cart
Catalogue > One database
Cart > One database
Payment > One database
zone One program@1,0,1,2
::

## One order, inside one program
The parts call each other like normal functions. No network, nothing to go wrong between them.

::seq A click on "Buy"
Browser | Orders | Stock | Payment | Database
0>1: buy cart 7
1>2: one lamp left?
2>1: yes
1>3: take 30 euros
3>1: paid
1>4: save order and stock together
4+>1: saved
1+>0: thank you
::

And because there is one database, order and stock are changed in **one [transaction](transactions.html)**: both or none. In a system of many services this simple thing becomes a chapter of its own.

::bars One call between two parts
scale: log
Inside the program | 0.0001 ms | 0.0001 | good
Over the network | about 1 ms | 1 | hot
::

## Tidy inside: layers
::stack Each layer only talks to the one below
cols: Layer | Its job | Example
{app} Web | Take the request, give the answer | "POST /orders", 201 Created
{tcp} Rules | What is allowed? What happens? | Not more than in stock
{ip} Data | Read and write | INSERT INTO orders
::

## Why it is so good at the beginning
- **One place.** Open one project and find everything.
- **One command** to start it, one thing to put online.
- **One test** can go through the whole order.
- **One log** to look at when something is wrong.

And it can grow far: put [ten copies behind a load balancer](load-balancers.html), a [cache](caching.html) in front and [read copies](replication.html) of the database. Stack Overflow served more than a billion pages per month from one program on a handful of servers.

::flow Growing means: more copies of the whole
Load balancer:lb@0,1
Copy 1, all of it:s@1,0 | Copy 2, all of it:s@1,1 | Copy 3, all of it:s@1,2
Database:db@2,1
Load balancer > Copy 1, all of it
Load balancer > Copy 2, all of it
Load balancer > Copy 3, all of it
Copy 1, all of it > Database
Copy 2, all of it > Database
Copy 3, all of it > Database
::

## What begins to hurt
::steps When 100 people work on it
Everything takes long | Building and testing needs 50 minutes. Everybody waits
Everybody touches everything | A change in payment breaks the search, because they share some code
One release for all | Twenty teams must be ready on the same day. One mistake sends all of them back
Grow all or nothing | Only the picture part needs power, but you must copy the whole
One fault, all gone | A memory leak in the report kills the shop
One language for ever | The team for AI would like Python, but everything is Java
::

::lanes One team is late, and all wait
x: Mon, Tue, Wed, Thu, Fri
lane Search :: 0-1 done:ok; 1-4 waits for the release:dim
lane Payment :: 0-3 still a bug:hot; 3-4 fixed:ok
lane Emails :: 0-2 done:ok; 2-4 waits for the release:dim
::

## The good middle way: a modular monolith
Still one program, but with walls inside. Each part has its own folder, its own tables, and one official door. Nobody climbs through the window.

::flow Walls inside, one program outside
Orders:s@0,0 | door:t@1,0 | Stock:s@2,0
Orders tables:db@0,1 | Stock tables:db@2,1
Orders +> door: ask
door +> Stock
Orders > Orders tables
Stock > Stock tables
Orders => Stock tables: forbidden
::

You keep the simple start, the simple release and the quick calls. And if one part really must live alone one day, it can be cut out along the wall.

## Compared
::stack Three shapes
cols: | Monolith | Modular monolith | Microservices
{plain} Goes online | As one | As one | Each part alone
{plain} Calls between parts | Function | Function, through a door | Network
{plain} Data | One database, all mixed | One database, tables have owners | Each its own database
{plain} Grows | As a whole | As a whole | Part by part
{plain} Good for | Start, small team | 5 to 50 people | Many teams
::

## Moving away, if you must
Never rewrite everything at once. Take **one** part that hurts, put it into its own service, and lead its requests there. Then the next one. This is the [strangler fig](strangler-fig.html). More about the other side: [microservices](microservices.html).

## The official words
| They say | It means |
| **Monolithic architecture** | One program that holds everything |
| **Tight coupling** | One change makes you change other places too |
| **Technology lock in** | Everything must be in the same language |
| **Single deployment** | Everything goes out together, even for one small change |

!! I start with a monolith: one program, quick calls, simple transactions, one release.
!! It hurts when many teams share it: long builds, risky releases, growing only as a whole.
!! The modular monolith keeps walls between the parts, so that I can cut one out later.
?? Can a monolith serve millions of users?
Yes. Put several copies behind a load balancer, with a cache and read copies of the database.
?? Why is saving an order and changing the stock so easy here?
Both are in one database, so one transaction does it.
?? What is a modular monolith?
One program, but each part has its own code and tables, and the others may only use its official door.
?? Name two signs that the monolith gets too large.
Releases wait for each other, and a small change breaks something far away.
?? What is the first step away from it?
Cut out one part that really hurts, and lead only its requests to the new service.
