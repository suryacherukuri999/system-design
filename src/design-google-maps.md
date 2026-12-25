title: Design Google Maps
sum: The map is a puzzle of small squares, the roads are a net of lines with minutes on them. How the best way is found among a billion roads, and how your phone knows about the traffic jam.
words: design google maps tiles zoom level vector raster routing dijkstra a star contraction hierarchies shortest path traffic eta navigation reroute geocoding places search gps map matching
---
Three quite different things hide behind one app: **showing** a map, **finding** a place, and **leading** you there. Each one needs its own solution. That is the first thing to say in an interview.

> ex: The road atlas|An atlas is not one huge sheet of paper. It is many pages, and for the big cities there are extra pages with more detail. You only open the page you need.

## What should it do?

::stack Agree on this first
cols: What people can do | How well
{plain} Move and zoom the map | New parts appear in under 200 ms
{plain} Search for "pizza" or an address | Under 300 ms, also with spelling mistakes
{plain} Get the best way by car | In about a second, with traffic
{plain} Be led along the way | Also when the network is gone for a while
{plain} See when they arrive (ETA) | Wrong by 10% at most
::

Walking and bicycles use the same idea with other roads and speeds.

## Rough numbers

::steps Showing the map is by far the most frequent
People | 800 million per day | 
Squares of the map | 40 for each person, 32 billion per day | 1 million per second at the peak
Ways to calculate | 80 million per day | 3,000 per second at the peak
All roads of the world | about 1 billion pieces × 50 bytes | 50 GB
::

The last line is good news: the whole road net fits into the memory of **one large machine**. The hard part is not storing it, but walking through it quickly.

## 1. Showing the map: squares

The world is cut into small square pictures, the **tiles**. For every zoom level there is a full set. One step closer, and each square is split into four.

::map The marked square is always Rome
size: 128, 44
px: 660
area 4 4 32 32 [ok] c:
area 48 4 16 16 c:
area 64 4 16 16 [ok] c:
area 48 20 16 16 c:
area 64 20 16 16 c:
area 92 4 8 8 c:
area 100 4 8 8 c:
area 108 4 8 8 c:
area 116 4 8 8 c:
area 92 12 8 8 c:
area 100 12 8 8 c:
area 108 12 8 8 [ok] c:
area 116 12 8 8 c:
area 92 20 8 8 c:
area 100 20 8 8 c:
area 108 20 8 8 c:
area 116 20 8 8 c:
area 92 28 8 8 c:
area 100 28 8 8 c:
area 108 28 8 8 c:
area 116 28 8 8 c:
text 20 41 c: level 0
text 64 41 c: level 1
text 108 41 c: level 2
::

::bars How many squares has each level?
scale: log
Level 0, the world | 1 | 1 | good
Level 5, a country | 1,024 | 1024 | good
Level 10, a city | 1 million | 1048576
Level 15, a few streets | 1 billion | 1073741824 | warm
Level 18, single houses | 69 billion | 68719476736 | hot
::

69 billion sounds impossible. But most of the earth is water, desert and forest. There we do not store fine squares at all.

### Every square has a number

The phone works out the numbers of the squares by itself. It does not have to ask anybody: "Which picture is Rome?"

```python
import math

def tile(lat, lon, level):
    n = 2 ** level
    r = math.radians(lat)
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n)
    return level, x, y

print(tile(41.89, 12.49, 15))      # Rome: (15, 17520, 12177)
```

So the address is simply `/tiles/15/17520/12177`. The same address always gives the same square. That is perfect for a [CDN](cdn.html):

::flow Three nets, and the storage is hardly ever asked
Phone:c@0,0 | Memory of the phone:ok@1,0 | CDN:cache@1,1
Tile storage:st@2,1
Phone > Memory of the phone: 1. seen before?
Phone > CDN: 2. if not
CDN ~> Tile storage: 3. rarely
::

When a road changes, the map gets a new version number in the address. The old squares may stay in every cache for ever, nobody asks for them any more.

### Pictures or drawing instructions?

::stack Two kinds of squares
cols: Question | Finished picture (raster) | Lines and names (vector)
{plain} What is sent | coloured dots, like a photo | "a road from here to there, name: Via Roma"
{plain} Size | about 20 KB | often much smaller
{plain} Turning, night colours, large letters | needs new pictures | the phone just draws it differently
{plain} Work for the phone | almost none | its graphics chip draws
{good} Used for | photos from satellites | streets, all modern maps
::

## 2. Finding a place

"piza near termini" has to become a point on the map. A [search index](search.html) finds names even with mistakes, and the place decides the order.

::flow From three words to a point
Question:c@0,0 | Word index:hl@1,0 | Order by points:s@2,0
Place data:db@1,1 | Answer:ok@2,1
Question > Word index: piza, termini
Word index > Order by points: 300 places
Order by points > Answer
Place data > Answer: opening times
::

Points come from: how well do the words fit, how close is it, how well known is it, is it open now?

Two words you should know: **geocoding** turns an address into coordinates. **Reverse geocoding** turns coordinates into an address, for example when you put your finger on the map. How "near" is found quickly: [locations](locations.html).

## 3. Finding the way

For the computer the road net is a **graph**: crossings are dots, roads are lines, and on each line stands how many minutes it takes. One-way streets are lines that go only one way.

::flow The quickest way is not the one with the fewest turns: 3 + 2 + 5 = 10 minutes
Home:c@0,1 | A:s@1,0 | B:s@1,1 | C:s@1,2 | Airport:ok@2,1
Home > A: 4
Home > B: 6
Home +> C: 3
C +> B: 2
A > Airport: 9
B +> Airport: 5
C > Airport: 10
::

### Dijkstra: always go on from the nearest dot

::stack Best time known so far, round after round
cols: Take the nearest | A | B | C | Airport
{plain} Home, 0 min | 4 | 6 | 3 | ?
{plain} C, 3 min | 4 | 5 | done | 13
{plain} A, 4 min | done | 5 | done | 13
{plain} B, 5 min | done | done | done | 10
{good} Airport, 10 min | done | done | done | done
::

Look at B: at first we knew 6 minutes, over C it is only 5. The method is always right. But it spreads out in all directions, like water on a table, also away from the goal.

::map Left: Dijkstra looks everywhere. Right: A star looks towards the goal
size: 144, 60
px: 660
circle 34 30 26 [line] b:
dot 34 30 [dim] l: start
dot 60 30 [hot] r: goal
shape [ok]: 134 30, 131.2 34.5, 123.5 37.8, 113 39, 102.5 37.8, 94.8 34.5, 92 30, 94.8 25.5, 102.5 22.2, 113 21, 123.5 22.2, 131.2 25.5 |
dot 92 30 [dim] l: start
dot 134 30 [hot] r: goal
::

**A\*** (say "A star") adds a guess: "how far is it from here to the goal, in a straight line, at the highest speed?" Dots that lead away look bad and are tried later. For a trip through the city this is enough.

### Shortcuts for long trips

From Rome to Berlin there are still far too many crossings. But think how you really drive:

::lanes A long trip is mostly motorway
x: start, 1 h, 2 h, 3 h, goal
lane Small streets :: 0-0.35 5 km:cool; 3.65-4 5 km:cool
lane Main roads :: 0.35-1 40 km:warm; 3-3.65 40 km:warm
lane Motorway :: 1-3 250 km:ok
::

So we prepare the net once, for hours: crossings that hardly matter are taken out, and a **shortcut** line is put over them.

::flow On the way through, nobody turns off at the two villages
Exit 1:s@0,0 | Village:c@1,0 | Mill:c@2,0 | Exit 2:s@3,0
Exit 1#2:s@0,1 | Exit 2#2:s@3,1
Exit 1 > Village: 5
Village > Mill: 4
Mill > Exit 2: 6
Exit 1#2 +> Exit 2#2: 15, one single step
::

Then we search from both ends, only upwards to more important roads. The two searches meet on the motorway. This is called **contraction hierarchies**.

::bars Crossings looked at for one long trip (roughly)
scale: log
Dijkstra | 9 million | 9000000 | hot
A star | 2 million | 2000000 | warm
With shortcuts | 500 | 500 | good
::

So: A star for the first and last kilometres and for small detours, shortcuts for long trips. They answer in about a millisecond.

## 4. The traffic

Where does the app know from that there is a jam? **From all the other phones.** Each one that is being led sends, without a name, where it is and how fast.

::flow From many phones to one speed for each road
Phones:c@0,0 | Kafka:q@1,0 | Counter per road:s@2,0
Your phone:c@0,1 | Way service:hl@1,1 | Speeds now:cache@2,1
Old speeds:db@2,2
Phones > Kafka: place, speed
Kafka > Counter per road
Counter per road > Speeds now: each minute
Speeds now > Way service
Speeds now ~> Old speeds
Way service > Your phone
::

::cells Cars on road 88 in the last minute, in km/h
row Speed: 52, 48, 50, 14:hot, 11:hot, 13:hot
note: The last three say that a jam has just begun
::

One slow car means nothing, perhaps somebody is looking for a parking space. Ten slow cars are a jam.

### The dots lie next to the road

GPS is wrong by 5 to 10 metres. Some dots even lie closer to the small street next door. So we ask: which **chain** of roads explains all dots together?

::map Nobody jumps between two streets every second
size: 100, 44
px: 560
path [good]: 6 30, 30 28, 60 24, 94 22
path [dim]: 6 14, 40 12, 70 10, 94 10
dot 14 27 [hot] a: 1
dot 30 24 [hot] a: 2
dot 46 19 [hot] a: 3
dot 62 27 [hot] b: 4
dot 80 20 [hot] a: 5
text 24 38 c: main road
text 80 6 c: small street
::

Dot 3 lies in the middle. But 1, 2, 4 and 5 are clearly on the main road, so 3 is too. This is called **map matching**.

## 5. When will I arrive?

::stack Not the speed now, but the speed when you get there
cols: Piece of the way | Length | Speed at that moment | Time
{plain} Small streets | 1 km | 30 km/h | 2 min
{hot} Ring road, jam | 6 km | 20 km/h | 18 min
{plain} Motorway | 40 km | 100 km/h | 24 min
{plain} Main road | 4 km | 40 km/h | 6 min
{good} Together | 51 km | 61 km/h on average | 50 min
::

For the next 15 minutes we trust the live speeds. For later pieces we use what is **normal** for this road at this hour:

::plot One road has many faces
x: hour of the day
y: km/h
xt: 0, 6, 12, 18, 24
yt: 0, 50, 100
line Friday [hot]: 0 82, 6 80, 8 35, 10 66, 15 58, 17 25, 19 50, 22 72, 24 72
line Sunday [good]: 0 92, 10 90, 16 78, 18 64, 20 86, 24 95
::

No live data and no old data? Then the speed limit.

## 6. On the way

::seq The phone does most of it alone
Phone | Way service
0>1: from here to the airport
1+>0: 3 ways, the best takes 50 minutes
0: loads the map along the way
wait 0: drives and speaks, needs no network
0>1: I am here || every few seconds, if there is a network
1=>0: jam ahead, 9 minutes more. Another way: 3 more
0: "Turn right in 500 metres"
::

The phone holds the way and the map around it. So the tunnel is no problem. If you turn wrong, it calculates a small new way by itself, or asks the service when it can.

> note: Not everybody onto the same small road|If all cars get the same detour, the jam is there a minute later. So the service spreads them, and changes the way only if it really saves a few minutes.

## The whole picture

::flow Three jobs, three separate lines
Phone:c@0,1 | CDN:cache@1,0 | Tile storage:st@2,0
Gateway:lb@1,1 | Place search:s@2,1 | Word index:db@3,1
Way service:hl@2,2 | Road net:cache@3,2
Kafka:q@1,3 | Counter:s@2,3 | Speeds:cache@3,3
Phone > CDN: squares
CDN ~> Tile storage
Phone > Gateway
Gateway > Place search
Place search > Word index
Gateway > Way service
Way service > Road net
Phone ~> Kafka: positions
Kafka > Counter
Counter > Speeds
Speeds > Road net: new minutes
::

The way service holds the road net in memory. Each part of the world has its own machines, because hardly anybody drives from Rome to Tokyo.

## When something fails

| What happens? | What do we do? |
| No network on the phone | Stored squares and the stored way are used. Maps of a region can be loaded beforehand |
| The live speeds are missing | Use the normal speeds for this hour, and say "without traffic" |
| A way service machine dies | Others hold the same net. The phone asks again |
| A road was closed today | People report it, and cars that turn round there confirm it |
| A wrong new map | Keep the last version, and send the squares with the old number again |

!! I split it into three systems: tiles are static files on a CDN, place search is a text index with distance, and routing is a graph in memory.
!! For long routes I prepare shortcuts once (contraction hierarchies), so a query looks at some hundred crossings instead of millions.
!! Live traffic comes from the phones themselves: positions go through a stream, become one speed per road each minute, and change the minutes on the lines.

?? Why is the map cut into squares?
Only the visible part is loaded, and the same square can be copied to caches everywhere.
?? How does the phone know which square it needs?
It calculates level, column and row from the coordinates. Nobody has to be asked.
?? What does A star do better than Dijkstra?
It guesses the distance to the goal and tries promising roads first, instead of spreading in all directions.
?? What is a shortcut in the road net?
A ready-made line that jumps over crossings which do not matter when you only drive through.
?? Why does arrival time not simply use the speeds of this moment?
You reach the later roads only in an hour. By then the traffic is different, so the normal speeds for that hour are used.
