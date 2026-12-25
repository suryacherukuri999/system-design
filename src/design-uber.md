title: Design Uber
sum: Finding the nearest free driver out of a million moving cars, giving one ride to exactly one driver, and showing the little car on the map.
words: design uber lyft ride sharing food delivery doordash dispatch matching nearby drivers geohash h3 location updates eta surge pricing trip state machine websocket
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} Ask for a ride from A to B | A driver is found within 30 seconds
{plain} See the car coming | Position at most 5 seconds old
{plain} Driver: take a ride, start, finish | **Never** two drivers for one ride, never two rides for one driver
::

## Rough numbers
::steps The positions are the large part
Drivers online | 1 million | given
Each sends its position | every 4 seconds | 250,000 per second
Rides | 20 million per day | 200 per second, 600 at the peak
::

250,000 small writes per second that nobody needs after 4 seconds, and only 600 rides per second that must be exactly right. Two very different kinds of data, so **two different stores**.

## The parts
::flow Positions on top, rides below
Driver's phone:c@0,0 | Location service:s@1,0 | Places in memory (Redis):cache@2,0
Matching:hl@2,1
Rider's phone:c@0,2 | Ride service:s@1,2 | Rides (SQL):db@2,2
Driver's phone > Location service: every 4 s
Location service > Places in memory (Redis)
Rider's phone > Ride service: ride, please
Ride service > Rides (SQL)
Ride service > Matching
Matching > Places in memory (Redis): who is near?
::

## Who is near?
The map is cut into boxes, and each box has a list of the free drivers in it. How this works: [places on a map](locations.html). (Uber itself takes hexagons: one in the middle and 6 around it. The idea is the same.)

::cells Box of the rider, and the ones around it
row: 0 cars:dim, 2 cars:ok, 1 car:ok
row: 1 car:ok, rider:hot, 3 cars:ok
row: 0 cars:dim, 4 cars:ok, 0 cars:dim
note: 11 candidates in the 9 boxes
::

::steps From 11 candidates to one
Free drivers in the 9 boxes | from memory, 1 ms | 11 drivers
Real travel time for each | the map service knows roads and traffic | 2 to 9 minutes
Choose | short way, good rating, direction fits | the best one
Offer it | 15 seconds to answer
::

As the crow flies is not enough: a driver 300 m away on the other side of the river needs 10 minutes.

## One ride, one driver
Two riders ask at the same time, and for both of them driver 42 is the best one.

::seq First reserve, then offer
Matching for Anna | Database | Matching for Ben
0>1: driver 42: free, now offered
1+>0: 1 row changed
2=>1: driver 42: free, now offered
1=>2: 0 rows: not free any more
2: takes the next best one
::

The same trick as for the [last seat](design-tickets.html): change it only if it is still free. The offer has an end (15 seconds). If the driver says no or nothing, the next one is asked.

::flow The life of a ride
asked:s@0,0 | offered:cache@1,0 | accepted:s@2,0 | driving:hl@3,0
cancelled:x@1,1 | paid:ok@3,1
asked > offered
offered > accepted
offered ~> asked: no answer
accepted > driving
driving > paid
offered => cancelled
accepted => cancelled
::

Each change is written into the SQL database. Whoever restarts, driver's phone or server, reads the state there and goes on.

> tip: Better in small groups|Do not match each request at once. Collect for 2 seconds: 10 riders and 15 drivers. Then find the best **overall** solution. Sometimes Anna waits one minute longer, and in return three others wait much less.

## The car on the map
::seq From car to rider
Driver | Location service | Server with the open line | Rider
0>1: I am here (every 4 s)
1: this driver has a ride with Anna
1>2: news for Anna
2>3: new position
3: moves the car smoothly between two points
::

The rider's phone keeps an [open line](realtime.html). The smooth movement is a trick of the phone: it draws the way between two points itself.

Many drivers have a bad line. So the phone collects positions and sends them together when it is back.

## Cities are natural shards
Somebody in London never needs a driver in Paris. So each city (or region) has its own Redis, its own matching, its own part of the database.

::flow Each region works for itself
Cars in London:cache@0,0 | Servers London:s@1,0 | Rides in London:db@2,0
Cars in Paris:cache@0,1 | Servers Paris:s@1,1 | Rides in Paris:db@2,1
Servers London > Cars in London
Servers London > Rides in London
Servers Paris > Cars in Paris
Servers Paris > Rides in Paris
::

If Paris is down, London does not notice. A very large city such as New York can be cut again.

## When it costs more
When many people want to ride and few drivers are there, the price goes up. That brings more drivers and makes some people wait. A small [stream job](batch-stream.html) counts, for each box and each minute: requests divided by free drivers.

::bars Price factor by how scarce drivers are
Enough drivers | 1.0 | 1 | good
2 requests per driver | 1.4 | 1.4
4 requests per driver | 2.0 | 2 | hot
::

The price is fixed when the rider agrees, so it does not jump during the ride.

## Where do the positions go?
The newest ones only into memory. Everything also goes through [Kafka](kafka.html) into cheap storage: for the bill ("how many km really?"), for quarrels, and to learn better travel times.

## When something fails
| What happens? | What do we do? |
| Redis of a city is gone | After 4 seconds all drivers have reported again |
| Driver's phone is off during the ride | The ride stays in the database. After 5 minutes ask the rider |
| Nobody accepts | Larger circle, after 2 minutes tell the rider honestly |
| The map service is slow | Take the straight distance as a stopgap |
| The payment fails | The ride is over anyway. Collect the money later |

The same design carries a food delivery service: there the "ride" has one more stop, the restaurant, and the clever part is to send the courier so that they arrive just when the food is ready.

## The official words
| They say | It means |
| **Dispatch (matching)** | Which driver gets which rider |
| **Geohash, H3** | The map in small squares or hexagons |
| **Trip state machine** | Asked, accepted, on the way, driving, done |
| **ETA** | When the car will be there |
| **Surge pricing** | Dearer where many want a car and few are there |
| **Lease (driver lock)** | A driver is asked by one trip only, for some seconds |

!! Positions and rides are different: positions live in memory and may get lost, rides are in SQL and must be right.
!! I find candidates by map boxes, and only for these I ask for the real travel time.
!! A driver is reserved with a conditional update, and an offer ends after 15 seconds.

?? Why do you not write the positions into the SQL database?
250,000 writes per second for data that nobody needs after 4 seconds.
?? How do you prevent two rides for one driver?
Change the state only if it is still "free". Only one request can win.
?? Why do you also look into the neighbouring boxes?
The nearest car can be just behind the border of the box.
?? What happens if a driver does not answer the offer?
After 15 seconds the driver is free again and the next best one gets it.
?? How do you cut the data?
By city or region, because rides hardly ever cross them.
