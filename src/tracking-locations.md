title: What is near me, and where is it now?
sum: Bus stops stand still, buses move. Two very different tasks, one common trick: cut the map into boxes with names. Plus live tracking, zones, and what to do in a full city centre.
words: location data proximity nearby search latitude longitude geohash neighbouring cells edge problem haversine distance quadtree postgis s2 h3 hexagon redis geoadd geosearch moving objects position updates in memory ttl stale regional sharding history cassandra kafka eta routing service live tracking pub/sub channel smoothing interpolation geofence geofencing polygon point in polygon hot spot dense area
---
A bus app has to answer two questions: "Where is the next stop?" and "Where is my bus?" They sound alike. But behind them are two very different tasks:

::stack First ask: does it stand still or does it move?
cols: Point | Bus stops | Buses
{plain} Other examples | Shops, hotels, restaurants | Taxis, couriers, scooters
{plain} How many | Many millions in the world | Some hundred thousand on the road
{warm} New position | Nearly never | Every 5 seconds
{good} So you need | Quick **reading** | Quick **writing** and reading
::

Many systems have both: a food app has restaurants that stand still, and couriers who never do.

## Why a normal table is slow
A place is two numbers, north-south and west-east: Rome is 41.90 and 12.50. So why not simply:

```
WHERE lat BETWEEN 41.89 AND 41.91
AND   lon BETWEEN 12.49 AND 12.51
```

An index helps with **one** of the two numbers. So it finds all stops that lie as far north as Rome, all around the earth:

::map You want the red box, you get the yellow strip
size: 360, 180
px: 640
area 0 0 360 180 [dim]
area 0 43 360 12 [warm]
area 187 43 12 12 [hot]
text 70 30: also as far north as Rome
text 250 72: only these are near you
::

Millions of rows are read, a few are kept. An index over both columns does not help either: it is sorted by the first number, and only then by the second.

## The trick: boxes with names
Cut the world into 32 boxes and give each a letter or digit. Cut each box into 32 again: second letter. And so on. The name is called a [geohash](geohash.html).

::stack The longer the name, the smaller the box
cols: Name | Size | About as large as
{plain} sr | 1,250 × 625 km | A few countries
{plain} sr2 | 156 × 156 km | A region
{plain} sr2y | 39 × 20 km | A large city
{good} sr2yk | 5 × 5 km | A part of the city
{ip} sr2yk3 | 1.2 × 0.6 km | Some streets
::

Things that are close together nearly always have the **same beginning**. And "all names that begin with `sr2yk`" is something that every normal index can do quickly.

### Look over the fence
But you may stand at the edge of your box, and the nearest stop is ten steps away, in the box next door:

::map Your box and its eight neighbours
size: 30, 30
px: 380
area 0 0 10 10
area 10 0 10 10
area 20 0 10 10
area 0 10 10 10
area 10 10 10 10 [cool]
area 20 10 10 10
area 0 20 10 10
area 10 20 10 10
area 20 20 10 10
circle 18.6 13 7 [line]
dot 18.6 13 [ok] l: you
dot 21.6 14.5 [hot] r: stop
dot 13.4 17.8
dot 24 26.5
dot 4 5
::

::steps The whole search
Find the box | Choose the length so that a box is at least as wide as your search circle
Take nine | Your box and the eight around it
Measure | Calculate the real distance to each stop found, and throw out what lies outside the circle
Sort | The nearest first
::

The exact distance on a round earth needs a longer formula (*Haversine*). No problem: it runs only for the few hundred that are left.

### Boxes that grow and shrink
In the city centre there are 200 stops in one box, in the desert none. A [quadtree](quad-tree.html) cuts a box into four **only when it is too full**:

::map Small boxes only where there is much
size: 100, 60
px: 560
area 0 0 50 30 [dim] c: desert, 3 stops
area 0 30 50 30 c: villages, 60
area 50 30 50 30 c: suburb, 90
area 50 0 25 15 c: 70
area 75 0 25 15 c: 40
area 50 15 25 15 c: 80
area 75 15 12.5 7.5 [hot] c: 95
area 87.5 15 12.5 7.5 [hot] c: 88
area 75 22.5 12.5 7.5 [hot] c: 97
area 87.5 22.5 12.5 7.5 [hot] c: 76
::

::stack Which one?
cols: Point | Geohash | Quadtree
{plain} Boxes | All the same size | Small where it is full
{plain} Where | In any database, or in Redis | Mostly in the memory of a server
{good} Something moves | Cheap: another short text | Expensive: boxes split and join
{ip} Good for | Buses, and simple solutions | Stops, shops
::

::stack Ready-made tools
cols: Tool | What it is
{good} PostGIS | Makes PostgreSQL understand places. For most apps this is enough
{warm} [Redis](redis.html) | `GEOADD` and `GEOSEARCH`: does the neighbours and the distance by itself, very fast
{plain} S2 | Boxes on the ball, from Google. MongoDB uses it too
{ip} [H3](s2-h3.html) | Six-sided cells, from Uber. All six neighbours are equally far. Good for "how much is going on here?"
::

## Things that move
300,000 buses, each reports every 5 seconds: **60,000 positions per second**. Writing each one into a normal database would be slow, and useless too: in 5 seconds it is old.

::flow Now in memory, the past in peace
Buses:c@0,1 | Receiver:hl@1,1 | Memory Rome:cache@2,0 | Memory Oslo:cache@2,1 | Kafka:q@2,2 | History:db@3,2
Buses > Receiver: 60,000/s
Receiver > Memory Rome
Receiver > Memory Oslo
Receiver > Kafka
Kafka > History: in packages
::

- **Only the last position counts**, so it is simply written over the old one, in memory.
- **One memory per city.** Somebody in Rome never looks for a bus in Oslo.
- What was before (for bills, statistics, quarrels) goes into a [queue](kafka.html) and in packages into a large database.

::cells Most of the time nothing has to be moved
row Box: sr2yk3, sr2yk3, sr2yk3, sr2yk3, sr2yk6:hot, sr2yk6
row To do: number, number, number, number, move:hot, number
note: In 5 seconds a bus drives 60 metres. So it nearly always stays in its box, and only the two numbers change.
::

### The bus that is silent
A tunnel, an empty battery. Nobody signs off. So a position is valid only for a while:

::lanes After 30 seconds it disappears from the map
x: 0 s, 5 s, 10 s, 40 s, 45 s
lane Bus 12 :: 0-1 here; 1-2 here; 2-4 silence:hot
lane Map :: 0-3 is shown:ok; 3-4 is hidden:warm
::

## The nearest is not always the quickest
Looking for a taxi, 500 metres away. But there is a river:

::map Straight line or road?
size: 100, 56
px: 600
path: 52 0, 48 14, 54 28, 49 42, 53 56
path [hot]: 30 20, 70 24
path [good]: 30 20, 30 48, 72 48, 70 24
dot 30 20 [ok] l: you
dot 70 24 [hot] r: taxi
text 63 15: 500 m, but water
text 72 53: 12 minutes over the bridge
::

So in two steps, as so often: find the ten nearest **by straight line** (cheap), and ask for the real driving time only for these ten (expensive). Too few found? Make the circle larger and ask again.

## Watching live
Anna waits at the stop and sees her bus coming on the map.

::flow From the bus to the one who is waiting
Bus 12:c@0,0 | Receiver:s@1,0 | Channel bus 12:q@2,0 | Connection server:hl@2,1 | Anna:c@1,1
Bus 12 > Receiver: every 5 s
Receiver > Channel bus 12
Channel bus 12 > Connection server
Connection server +> Anna
::

- Not to everybody, only to those who are watching **this** bus. That is what the [channel](realtime-updates.html) is for.
- If the bus is standing, it can report less often. That saves battery.
- The app lets the bus **glide** from one point to the next. Otherwise it would jump every 5 seconds.

## Is it inside the zone?
"Does the ticket for the city centre cover this place?" A zone is a shape with many corners, and testing a point against it takes some calculating. The trick, again, is boxes, prepared once:

::map Green: surely inside. Grey: surely outside. Yellow: calculate
size: 6, 5
px: 460
area 0 0 1 1 [dim]
area 1 0 1 1 [warm]
area 2 0 1 1 [warm]
area 3 0 1 1 [warm]
area 4 0 1 1 [warm]
area 5 0 1 1 [dim]
area 0 1 1 1 [warm]
area 1 1 1 1 [warm]
area 2 1 1 1 [ok]
area 3 1 1 1 [ok]
area 4 1 1 1 [warm]
area 5 1 1 1 [warm]
area 0 2 1 1 [warm]
area 1 2 1 1 [ok]
area 2 2 1 1 [ok]
area 3 2 1 1 [ok]
area 4 2 1 1 [ok]
area 5 2 1 1 [warm]
area 0 3 1 1 [warm]
area 1 3 1 1 [warm]
area 2 3 1 1 [ok]
area 3 3 1 1 [ok]
area 4 3 1 1 [warm]
area 5 3 1 1 [warm]
area 0 4 1 1 [dim]
area 1 4 1 1 [warm]
area 2 4 1 1 [warm]
area 3 4 1 1 [warm]
area 4 4 1 1 [warm]
area 5 4 1 1 [dim]
path [hot]: 1.3 0.5, 4.7 0.7, 5.6 2.4, 4.4 4.3, 1.7 4.6, 0.4 2.5, 1.3 0.5
::

Most points fall on green or grey, and the answer is there at once. Only on yellow does the exact calculation run. This is called *geofencing*.

## The full city centre
After the football match, 5,000 people and 300 taxis stand in one box, and the server for this box is groaning. All others are bored.

::stack What helps
cols: Idea | How
{good} Smaller boxes there | One more letter in the name makes 32 boxes out of one
{ip} Several servers for this part of the city | Nobody has the whole crowd alone
{plain} More copies | Good if there is more reading than writing, for example with restaurants
::

## The official words
| They say | It means |
| **Geospatial index** | An index for places on a map |
| **Proximity search** | What is near me |
| **Stale location (TTL)** | A dot that has not moved for long is taken off |
| **ETA** | When it will arrive |
| **Map matching** | Putting a jumping dot back onto the road |
| **Interpolation** | The picture moves smoothly between two real dots |
| **Geofence (polygon)** | An area on the map that rings a bell when you enter it |

## In the interview
::steps Say it in this order
Ask | Does it stand still, does it move, or both? How many, how often?
Boxes | Geohash or quadtree, and always the neighbours too
Measure | Exact distance only for the few that are left
Moving | In memory, per city, with an end time, history through a queue
Real roads | Only for the ten best
And also | Live on the map, zones, full places
::

!! First I would ask whether the objects move. Static places are a read problem, moving ones are a write problem.
!! A geohash turns two numbers into one string, so a prefix search on a normal index finds everything in a cell. I always check the eight neighbouring cells.
!! Current positions live in memory with an expiry, split by city. The history goes through Kafka into a write-heavy store.

?? Why is an index on north-south not enough?
It finds everything on the same height around the whole earth, millions of rows.
?? Why do you look into the eight neighbouring boxes?
You may stand near the edge. Then the nearest place lies in the box next door.
?? Why are bus positions not written into a normal database?
There are very many, and each one is worthless after five seconds. In memory you simply write over it.
?? A bus reports nothing for 40 seconds. What does the map do?
It hides the bus, because its position was valid for only 30 seconds.
?? Why do you ask for the driving time only for ten taxis?
Calculating real roads is expensive. The straight line quickly finds the few that are worth it.
