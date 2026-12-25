title: Geohash: a place becomes a short word
sum: Cut the world in half again and again, and write down each cut. How the word is made, why near places share its beginning, and the trap at the border.
words: geohash base32 interleave bits latitude longitude prefix precision neighbours neighbor cells boundary problem haversine redis geoadd elasticsearch geohash grid nearby search location index sharding heat map date line poles
---
A shop has two numbers: 48.8584 north, 2.2945 east. A normal [index](indexes.html) can sort by **one** thing only. So "all shops near me" is hard ([why](locations.html)). Geohash makes **one word** out of the two numbers: `u09tunq`. And words can be sorted.

> ex: A postal address read from the left|Earth, Europe, France, Paris, Eiffel Tower. Each further word makes the place smaller. Two addresses that begin the same way lie in the same area.

## How the word is made
### Halve, and halve again
Cut the world in the middle. Is the place in the right half? Write 1. In the left half? Write 0. Then cut the piece that is left, the other way: upper half 1, lower half 0. And so on, in turns.

::map The first five cuts for Paris
size: 360, 180
px: 640
area 0 0 360 180 [dim]: the world
area 180 0 180 180
area 180 0 180 90
area 180 0 90 90 [cool]
area 180 0 90 45 [warm]
area 180 0 45 45 [hot]
text 90 100: thrown away by cut 1
text 270 135: thrown away by cut 2
text 315 45: thrown away^by cut 3
text 225 68: by cut 4
text 248 22: by cut 5
text 203 14: left over
dot 182.3 41.1 l: Paris
::

| Cut | Between | Question | Paris is at | Write |
| 1 | West and east | East of 0? | 2.29 | 1 |
| 2 | South and north | North of 0? | 48.86 | 1 |
| 3 | West and east | East of 90? | 2.29 | 0 |
| 4 | South and north | North of 45? | 48.86 | 1 |
| 5 | West and east | East of 45? | 2.29 | 0 |

### Five bits make one letter
`11010` is the number 26. Geohash has an alphabet of 32 signs (the ten digits, and the letters without a, i, l and o, because they are easily mixed up). Number 26 is **u**.

::cells From cuts to a letter
row Cut: 1, 2, 3, 4, 5
row Bit: 1:ok, 1:ok, 0:warm, 1:ok, 0:warm
brace 0-4: 11010 = 26 = "u"
::

So the first letter is one of 32 boxes that cover the whole world:

::map The first letter: 32 boxes. Paris lies in "u", Dallas in "9"
size: 360, 180
px: 640
area 0 0 45 45 c: b
area 45 0 45 45 c: c
area 90 0 45 45 c: f
area 135 0 45 45 c: g
area 180 0 45 45 [hot] c: u
area 225 0 45 45 c: v
area 270 0 45 45 c: y
area 315 0 45 45 c: z
area 0 45 45 45 c: 8
area 45 45 45 45 [cool] c: 9
area 90 45 45 45 c: d
area 135 45 45 45 c: e
area 180 45 45 45 c: s
area 225 45 45 45 c: t
area 270 45 45 45 c: w
area 315 45 45 45 c: x
area 0 90 45 45 c: 2
area 45 90 45 45 c: 3
area 90 90 45 45 c: 6
area 135 90 45 45 c: 7
area 180 90 45 45 c: k
area 225 90 45 45 c: m
area 270 90 45 45 c: q
area 315 90 45 45 c: r
area 0 135 45 45 c: 0
area 45 135 45 45 c: 1
area 90 135 45 45 c: 4
area 135 135 45 45 c: 5
area 180 135 45 45 c: h
area 225 135 45 45 c: j
area 270 135 45 45 c: n
area 315 135 45 45 c: p
::

Then the box "u" is cut into 32 again, and the next letter is `0`. And so on: `u`, `u0`, `u09`, `u09t` ...

## Longer word, smaller box
::stack How large is a box?
cols: Letters | Box | Good for | The Eiffel Tower
{plain} 3 | 156 × 156 km | A whole region | u09
{plain} 4 | 39 × 20 km | A city | u09t
{good} 5 | 4.9 × 4.9 km | "In my part of the city" | u09tu
{good} 6 | 1.2 × 0.6 km | "A short walk away" | u09tun
{plain} 7 | 153 × 153 m | One block | u09tunq
{plain} 9 | 5 × 5 m | One door | u09tunquc
::

(Sizes at the equator.) A short word is not "wrong", it only says less: a larger box.

### Places with the same beginning are near each other
::tables Three places in Paris
[places] name, geohash
Eiffel Tower, **u09t**unq !ok
Louvre, **u09t**vny !ok
Notre-Dame, **u09t**vmr !ok
Greenwich (London), **gcpu**zgr !dim
::

So a normal index on the text finds a whole box in one go:

::note One box, one range in the index
CREATE INDEX ON places (geohash); || a normal, sorted index
SELECT * FROM places || give me all places
WHERE geohash LIKE 'u09t%'; || that begin with u09t: they stand side by side in the index
::

## The trap: the border
Sacré-Coeur is only 3 km from the Louvre. But its word is `u09wj7d`. The fourth letter is already different, because a border of the boxes runs right through Paris.

::map Near each other, and still in two boxes
size: 100, 56
px: 600
area 0 0 100 28 [cool]: u09w
area 0 28 100 28: u09t
dot 58 20 [hot] r: Sacré-Coeur
dot 56 37 [ok] r: Louvre
dot 38 38 [ok] l: Eiffel Tower
dot 62 42 [ok] r: Notre-Dame
::

It can be much worse. In Greenwich two benches stand 80 metres apart, on both sides of the zero line. One is `gcpuzgr`, the other one `u10hb52`. Not even the first letter is the same.

> warn: The rule works only one way|Same beginning: surely near each other. Different beginning: they may still be neighbours.

### The cure: ask the 8 boxes around you too
::map My box and its 8 neighbours cover the whole circle
size: 90, 66
px: 560
area 0 0 30 22 [cool]
area 30 0 30 22 [cool]
area 60 0 30 22 [cool]
area 0 22 30 22 [cool]
area 30 22 30 22 [warm]
area 60 22 30 22 [cool]
area 0 44 30 22 [cool]
area 30 44 30 22 [cool]
area 60 44 30 22 [cool]
circle 54 28 18: 1 km around me
dot 54 28 [hot] b: me
dot 67 33 [ok]
dot 47 17 [ok]
dot 61 39 [ok]
dot 12 9 [dim]
dot 80 58 [dim]
dot 38 56 [dim]
::

The names of the 8 neighbours can be calculated in a moment. Every library has a function for it.

## Which length do I take?
Take boxes that are **at least as large as your radius**. Then 9 boxes are always enough.

::stack "Everything within 1 km"
cols: Letters | Box | What happens
{hot} 7 | 153 m | The circle needs well over 100 boxes: too many questions
{good} 6 | 1.2 × 0.6 km | A few boxes, little waste (up and down take one more row)
{good} 5 | 4.9 × 4.9 km | 9 boxes, some extra places to throw away
{hot} 3 | 156 km | 9 boxes, but millions of places come back
::

Many systems store the long word (9 letters) and search with the beginning only.

## The last step: the real distance
Boxes have corners, a circle has none. So the boxes give **candidates**, and then you calculate exactly.

::steps The whole search for "within 1 km"
Word of my place | 6 letters: u09tun | a calculation
9 boxes | mine and its neighbours | 9 short looks into the index
Candidates | everything in the 9 boxes | 140 places
Real distance | on a ball, not on a flat map (the "haversine" formula) | 52 are left
Sort | nearest first | show 20
::

::flow The way of one search
Phone:c@0,0 | Search service:hl@1,0 | Index on geohash:db@2,0
Calculate and sort:s@1,1
Phone > Search service: I am here, 1 km
Search service > Index on geohash: 9 beginnings
Index on geohash > Calculate and sort: 140 places
Calculate and sort > Phone: 20 nearest
::

## Where it is weak
- **The boxes are not equally large everywhere.** The Earth is a ball, so towards the poles the boxes get narrower.

::bars How wide is a box with 5 letters?
At the equator | 4.9 km | 4.9
Paris | 3.2 km | 3.2
Northern Norway | 1.7 km | 1.7 | hot
::

- **The grid is fixed.** In a desert a box is empty, in the middle of Tokyo the same box holds 50,000 places. A [quadtree](quad-tree.html) cuts smaller only where it is crowded.
- **The date line:** in the Pacific, 180 degrees east and 180 degrees west are the same line, but the words on both sides are completely different.

## What else it is good for
### Counting by area
Cut the word after 5 letters and count: that is a heat map.

::note How many orders in each box?
SELECT left(geohash, 5) AS box, count(*) || the first 5 letters are the box
FROM orders || all orders
GROUP BY box; || u09tv: 812, u09tu: 340 ...
::

### Spreading data over machines
The first letters can decide which machine a place lives on. Then a search needs only one or two machines. But watch out: the box with Paris gets much more to do than the box with the North Sea ([hot shard](sharding.html)).

## Who uses it?
- **Redis:** `GEOADD` turns the place into a geohash number and keeps it in a [sorted set](redis.html). `GEOSEARCH` asks the 9 boxes and calculates the distance for you.
- **Elasticsearch:** counts things per geohash box for maps.
- **Any database:** a text column and an index. Nothing to install.

::stack Take it or leave it
cols: Situation | Geohash?
{good} "Shops near me", points that hardly move | Yes, simple and quick
{good} My database knows nothing about maps | Yes
{hot} Areas and streets, not points | No: [R-tree](r-tree.html), for example PostGIS
{hot} Extremely uneven data | Better a [quadtree](quad-tree.html)
{tcp} The whole Earth, exact areas | [S2 or H3](s2-h3.html)
::

## The official words
| They say | It means |
| **Base32** | The 32 signs a geohash is written with |
| **Interleaving** | The bits of both directions, taken in turn |
| **Prefix** | The first signs. Same beginning, same area |
| **Precision** | How many signs, so how small the square |
| **Neighbour cells** | The 8 squares around |
| **Boundary problem** | Two houses side by side with quite different names |

!! Geohash turns two numbers into one word. The same beginning means the same box, so a normal index can find it.
!! Near places can have different words when a border runs between them, so I always ask the 8 neighbours too.
!! Boxes only give candidates. At the end I calculate the real distance.

?? How do two numbers become one word?
Halve the world in turns, west and east, then south and north. Each cut gives a 0 or a 1, and five of them make one letter.
?? What does a longer geohash mean?
A smaller box. 5 letters are about 5 km, 7 letters about 150 metres.
?? Two shops are 50 metres apart but their words are completely different. How?
The border of a box runs between them.
?? Why must you calculate the distance at the end?
The boxes are square and larger than the circle, so they also contain places that are too far away.
?? When would you not use geohash?
For areas and streets, or when the data is spread extremely unevenly.
