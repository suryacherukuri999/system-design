title: R-tree: finding areas, not only points
sum: Delivery zones, streets and parks have a shape. How boxes around boxes make them quick to find, and why PostGIS and SQLite use exactly this.
words: r-tree rtree spatial index bounding rectangle mbr minimum bounding box filter and refine overlap split r* tree bulk loading str gist postgis mysql sqlite intersection contains nearest neighbor polygon delivery zone
---
Until now everything was a **point**. But a delivery zone, a street, a lake or a park has a **shape**. The question is now: "In which delivery zones does this house lie?" [Geohash](geohash.html) and [quadtrees](quad-tree.html) are made for points. A lake would lie in 300 boxes at once. The **R-tree** is made for shapes.

> ex: Moving house|You do not carry 400 single things. You put them into boxes, and the boxes into larger boxes. To find a spoon you read the labels: "Kitchen", then "Cutlery". You never open "Bedroom".

## The idea: put a rectangle around it
A lake has a thousand corners. To compare it with something takes long. But the smallest **rectangle** around it is only four numbers: left, top, right, bottom.

::map A lake, and the smallest rectangle around it
size: 100, 50
px: 520
area 22 8 50 34 [line]
shape [cool]: 30 14, 44 8, 58 12, 72 20, 66 32, 52 42, 36 38, 22 28 | lake
text 50 47: left, top, right, bottom
::

If two rectangles do not touch, the things inside surely do not touch either. That takes four quick comparisons.

## Rectangles around rectangles
Now group things that lie near each other, and put a rectangle around each **group**. Then group the groups.

::map Nine parks, three groups
size: 100, 60
px: 640
area 5 5 26 28 [cool]: R1
area 58 5 34 25 [cool] r: R2
area 32 35 36 22 [cool] r: R3
area 11 9 10 7 [ok] c: a
area 22 13 7 10 [ok] c: b
area 9 23 12 7 [ok] c: c
area 61 8 12 7 [ok] c: d
area 77 13 11 8 [ok] c: e
area 63 20 10 7 [ok] c: f
area 35 38 12 7 [ok] c: g
area 51 41 11 10 [ok] c: h
area 37 48 10 6 [ok] c: i
::

::tree The same as a tree
[R1, R2, R3]*
  [a, b, c]
  [d, e, f]*
  [g, h, i]
::

It is built like a [B-tree](indexes.html): all leaves are equally deep, and each node holds many entries (50 to 200), so that it just fills one page of the disk. With 100 entries per node, 3 levels are enough for a million things.

## Searching
"What lies on my screen?" Compare the screen with the rectangles, from the top.

::map The red screen touches only R2. So d, e and f are looked at, the rest never
size: 100, 60
px: 640
area 5 5 26 28 [dim]: R1
area 58 5 34 25 [cool] r: R2
area 32 35 36 22 [dim] r: R3
area 11 9 10 7 [dim] c: a
area 22 13 7 10 [dim] c: b
area 9 23 12 7 [dim] c: c
area 61 8 12 7 c: d
area 77 13 11 8 c: e
area 63 20 10 7 [ok] c: f
area 35 38 12 7 [dim] c: g
area 51 41 11 10 [dim] c: h
area 37 48 10 6 [dim] c: i
area 56 18 19 13 [redline]
::

### Two steps: rough, then exact
The rectangle is only rough. A house can lie in the rectangle of the lake and still be dry.

::steps "In which delivery zone is this house?"
Rough | which rectangles contain the point? | 3 of 80,000, from the index
Exact | is the point really inside the shape? | 1 of 3, calculated
Answer | zone "Dallas North" | a few ms
::

Databases call it **filter and refine**. In PostGIS both happen by themselves.

## The weak point: overlap
Rectangles may overlap. If the point lies in two of them, you must go down **both** ways.

::map The point lies in R1 and in R2: two ways to follow
size: 100, 46
px: 520
area 8 6 50 30 [cool]: R1
area 40 14 50 28 [warm] r: R2
area 40 14 18 22 [hot]
dot 49 23 [hot] b: me
::

So everything depends on **good groups**: small rectangles with little empty space and little overlap.

## Putting something in
::steps A new park
Start at the top | which rectangle must grow the least to take it? | choose this one
Go down | ask the same question again | until a leaf
Room in the leaf? | put it in | make the rectangles above a bit larger
Leaf full? | split it into two leaves | see below
::

### A good split and a bad one
::map A bad split: two long boxes that overlap
size: 100, 40
px: 460
area 6 5 86 20 [warm]: A
area 8 14 84 20 [warm] b: B
dot 24 9
dot 88 9
dot 14 22
dot 70 28
dot 86 30
dot 26 30
::

::map A good split: two small boxes, with nothing in between
size: 100, 40
px: 460
area 11 5 18 29 [ok]
area 66 5 26 29 [ok]
dot 24 9
dot 88 9
dot 14 22
dot 70 28
dot 86 30
dot 26 30
::

The **R\*-tree** (R-star) takes more care: it looks at overlap and shape, and when a leaf is full it first takes some entries out and puts them in again, perhaps better elsewhere. Inserting costs more, searching gets quicker.

### Deleting, moving, loading all at once
- **Delete:** take it out and make the rectangles smaller. If a leaf gets too empty, dissolve it and put its entries in again.
- **Move:** delete and insert. That is a lot of work, so an R-tree is not made for cars that move every second.
- **Load a million things at once:** do not insert them one by one. Sort them by position first, fill the leaves completely, then build the levels above. That is many times quicker, and the tree is better.

::cells Load all at once: sort, then pack
row Sorted by place: a, b, c, d, e, f, g, h, i
row Leaves: leaf 1:ok, leaf 1:ok, leaf 1:ok, leaf 2:cool, leaf 2:cool, leaf 2:cool, leaf 3:warm, leaf 3:warm, leaf 3:warm
::

## Other questions it can answer
| Question | How |
| What lies in this rectangle? | Go down where rectangles touch it |
| Which zones contain this point? | Go down where rectangles contain it |
| Which streets cross this river? | First compare rectangles, then the real lines |
| Which 5 hospitals are nearest? | Always open the nearest rectangle first, like in the [quadtree](quad-tree.html) |

## Where you meet it
::stack Used by
cols: Product | In a sentence
{good} **PostGIS** (PostgreSQL) | The usual choice for maps. The index is called GiST and works as an R-tree
{tcp} **MySQL** | `SPATIAL INDEX`
{eth} **SQLite** | A small R-tree is included, so it also works in a phone app
{app} **Map programs, games** | "What did the user click on?", "what touches what?"
::

::note A delivery zone in PostGIS
CREATE INDEX ON zones USING GIST (area); || the R-tree
SELECT name FROM zones || which zones
WHERE ST_Contains(area, ST_Point(-96.79, 32.77)); || contain this house? Rough and exact in one line
::

::stack Which one for what?
cols: You have | Take
{good} Areas, streets, zones | R-tree, so mostly PostGIS
{tcp} Points that stay, very uneven | [Quadtree](quad-tree.html)
{eth} Points, simple database | [Geohash](geohash.html)
{ip} The whole Earth, areas as sets of cells | [S2 or H3](s2-h3.html)
{hot} A million moving cars | Grid or geohash in memory
::

## The official words
| They say | It means |
| **MBR (minimum bounding rectangle)** | The smallest box around some things |
| **Node split** | A full box becomes two |
| **R* tree** | A version that puts things in again, for less overlap |
| **Bulk loading (STR)** | Building it at once from sorted data |
| **Nearest neighbour search** | The closest ones first |

!! An R-tree puts a rectangle around each shape, and rectangles around groups of rectangles.
!! The search is rough first, with rectangles, and exact only for the few that are left.
!! For delivery zones I take PostGIS. It has this index built in.

?? Why a rectangle around a lake and not the lake itself?
A rectangle is four numbers and is compared in no time. The real shape has a thousand corners.
?? What does "filter and refine" mean?
First the index finds candidates with rough rectangles, then the exact shape is checked for these few.
?? Why is overlap bad?
If rectangles overlap, the search must follow several ways down, so it gets slower.
?? How do you load a million shapes quickly?
Sort them by position, fill the leaves, and build the tree from below instead of inserting one by one.
?? Why not an R-tree for moving cars?
Each move means deleting and inserting, and the rectangles above must change too.
