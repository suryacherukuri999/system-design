title: "What is near me?" Finding places on a map
sum: Why a normal index does not help on a map, and four ways to cut the world into boxes: grid, geohash, quadtree and hexagons.
words: geospatial geohash quadtree s2 h3 r-tree postgis redis geo nearby proximity latitude longitude location index map grid cell neighbours haversine
---
Each place has two numbers: how far north (**latitude**) and how far east (**longitude**). Dallas is 32.78 and -96.80. The question "all restaurants within 2 km" sounds easy.

## Why a normal index is not enough
An [index](indexes.html) sorts by **one** number. With an index on the latitude you get a stripe all around the Earth:

::cells An index on north and south finds the whole stripe
row North: Seattle:dim, Chicago:dim, Paris:dim, Berlin:dim, Beijing:dim
row My height: San Diego:hot, Dallas:ok, Casablanca:hot, Baghdad:hot, Shanghai:hot
row South: Lima:dim, Rio:dim, Lagos:dim, Mumbai:dim, Perth:dim
::

Millions of places, and nearly all of them are on the other side of the world. We need something that knows **both** directions at once.

## The idea: boxes with names
Cut the map into boxes and give each box a name. Then "near me" means: "in my box, and in the ones around it".

### Geohash: cut, and cut again
(How the word is calculated, step by step: [Geohash](geohash.html).)

Cut the world into 32 boxes, each one gets a letter or digit. Cut each of them into 32 again, and so on. Each cut adds one sign.

::steps The name gets longer, the box gets smaller
9 | About 5,000 km wide | a large part of North America
9v | About 1,250 km | Texas and around
9vg | About 150 km | north Texas
9vg4 | About 39 km | Dallas and its suburbs
9vg4m | About 5 km | a part of the city
9vg4mq | About 1.2 km | a few streets
9vg4mqf | About 150 m | one block
::

The beautiful thing: places with the **same beginning** lie in the same box. So a completely normal index on a text is enough:

::note A normal index can do this
SELECT * FROM places || all restaurants
WHERE geohash LIKE '9vg4m%' || that begin with 9vg4m: my box of about 5 km
::

### The trap at the border
You stand at the edge of your box. The best restaurant is 50 metres away, but in the box next door, and its name can look completely different.

::cells Always ask the 8 neighbours too
row: NW:warm, N:warm, NE:warm
row: W:warm, me:ok, E:warm
row: SW:warm, S:warm, SE:warm
::

So: 9 boxes, and then calculate the real distance and throw away what is too far.

::steps The whole search
Which size of box? | For 2 km take boxes that are about 2 km or larger
My box + 8 neighbours | 9 quick looks into the index | 300 places
Real distance for each | On a ball, not on a flat map | 120 are within 2 km
Sort | Nearest first, or the best rated | show 20
::

## Quadtree: small boxes only where much is going on
In the desert one box of 100 km is enough. In New York you need boxes of 100 m. A **quadtree** cuts a box into 4 only when there are too many places in it (for example more than 100).

::tree Cut only where it is crowded
[Map]
  [NW]
    [few]
  [NE: the city]*
    [NW]
    [NE]
    [SW]*
    [SE]
  [SW]
    [few]
  [SE]
    [few]
::

How it grows, searches and shrinks: [Quadtree](quad-tree.html). It lives in memory: 100 million places need only a few GB. If something moves, the tree must be changed, so it suits things that stand still (shops, restaurants) better than cars.

## Hexagons and others
::stack The usual tools
cols: Tool | Shape | Good to know
{good} **Geohash** | Rectangles | Very simple, works with any database
{tcp} **Quadtree** | Squares of different sizes | Fits crowded and empty areas
{eth} **H3** (Uber) | Hexagons | All 6 neighbours are equally far away
{ip} **S2** (Google) | Squares on a ball | Exact also near the poles
{app} **R-tree** (PostGIS) | Boxes around the things themselves | Also for areas: "is this point inside the delivery zone?"
::

More about the last three: [S2 and H3](s2-h3.html), [R-tree](r-tree.html).

If you have PostgreSQL, take the **PostGIS** extension and you are done for a long time. It answers "within 2 km, nearest first" directly.

## When things move: cars, couriers, friends
A million drivers send their place every 4 seconds: 250,000 changes per second. That is too much for a disk database, and nobody needs the old places. So: keep it in **memory**.

::note Redis can do it by itself
GEOADD drivers -96.80 32.78 driver42 || driver 42 is here now
GEOSEARCH drivers FROMLONLAT -96.79 32.77 BYRADIUS 2 km ASC COUNT 10 || the 10 nearest within 2 km
::

::flow The way of one position
Driver's phone:c@0,0 | Location service:s@1,0 | Redis, only the newest:cache@2,0
Kafka:q@1,1 | History for later:x@2,1
Driver's phone > Location service: every 4 s
Location service > Redis, only the newest
Location service > Kafka
Kafka > History for later
::

- One Redis for each city or region: natural [shards](sharding.html).
- A driver who has not sent anything for 30 seconds is taken out.
- If Redis dies, no harm: after 4 seconds all drivers have reported again.

More: [design Uber](design-uber.html).

## Do you need a real road?
"2 km as the crow flies" can be 9 km by car if a river lies between. So first find 20 candidates by distance, and only for these ask the map service for the real travel time.

## The official words
| They say | It means |
| **Geospatial index (spatial index)** | An index for places on a map |
| **Proximity search** | What is near me |
| **Haversine formula** | The distance along the round earth |
| **Bounding box** | A simple frame around the circle, checked first |

!! A normal index knows only one direction. So I cut the map into boxes with names, and nearby places share the beginning of the name.
!! I always look into the neighbouring boxes too, and calculate the real distance at the end.
!! Moving things I keep in memory, one group per city. Old places are not important.

?? Why is an index on latitude and one on longitude not enough?
Each one alone finds a stripe around the whole Earth. The database would have to compare two huge lists.
?? What do two places with the same long geohash beginning have in common?
They lie in the same small box, so they are near each other.
?? Two places are 20 metres apart but have different geohashes. How?
The border of a box runs between them. That is why you also ask the neighbours.
?? When is a quadtree better than a grid with equal boxes?
When things are spread very unevenly: many in the city, hardly any in the desert.
?? Where do you store the places of a million moving cars?
In memory, for example Redis, one part per city. The history goes separately to cheap storage.
