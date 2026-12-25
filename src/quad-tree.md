title: Quadtree: small boxes only where it is crowded
sum: A map that cuts itself into four when a box gets too full. Growing, searching, deleting, moving points, and how to run it for millions of places.
words: quadtree quad tree leaf capacity split four children region search radius search nearest neighbor priority queue spatial index in memory moving objects loose quadtree pr quadtree octree clustered points max depth sharding replicas
---
A grid with equal boxes has a problem. In the middle of Tokyo one box holds 50,000 shops. In the desert a million boxes hold nothing. A **quadtree** adapts: it cuts a box into four only when too many things are in it.

> ex: The town map|A tourist map shows the whole region on one page. But for the old town there is an extra page with larger drawings, because there is so much to see. For the forest nobody prints an extra page.

## How it grows
There is one number to choose: how many points may be in one box? Here: **3**. In real systems 50 to 500.

::map Three points: one box is enough
size: 100, 60
px: 420
area 0 0 100 60
dot 16 14
dot 70 12
dot 62 44
::

The fourth point comes. Too many. So the box is cut into four, and each point moves to the quarter where it lies:

::map The fourth point: cut into four
size: 100, 60
px: 420
area 0 0 50 30: 1
area 50 0 50 30: 2
area 0 30 50 30: 0
area 50 30 50 30: 1
dot 16 14
dot 70 12
dot 62 44
dot 88 20 [hot] b: new
::

More shops open in one corner. Only there the cutting goes on:

::map Many shops in one corner: small boxes only there
size: 100, 100
px: 440
area 0 0 50 50
area 0 50 50 50
area 50 50 50 50
area 50 0 25 25
area 75 0 25 25
area 75 25 25 25
area 50 25 12.5 12.5 [warm]
area 62.5 25 12.5 12.5 [warm]
area 50 37.5 12.5 12.5 [warm]
area 62.5 37.5 12.5 12.5 [warm]
dot 14 20
dot 30 80
dot 82 72
dot 60 11
dot 90 13
dot 54 30
dot 58 34
dot 71 29
dot 67 34
dot 54 43
dot 59 46
dot 67 41
dot 71 46
::

## The same thing as a tree
Every box is a node. A box that was cut has exactly **four children**. A box that was not cut is a **leaf**, and only leaves hold points.

::tree The tree for the map above (the number is how many points)
[whole map]*
  [NW: 1]
  [NE]*
    [NW: 1]
    [NE: 1]
    [SW]*
      [2]
      [2]
      [2]
      [2]
    [SE: 0]
  [SW: 1]
  [SE: 1]
::

## Finding things
### In which leaf is this place?
At each node only two questions: left or right of the middle? Above or below it? So you go down one way.

::steps Where is the point (67, 34)?
Whole map | right half, upper half | go to NE
NE | left half, lower half | go to its SW
Its SW | right half, upper half | leaf found
Look at its 2 points | done | 3 steps
::

With 100 million places and 100 per leaf, about 10 to 15 steps are enough.

### All places in a rectangle (what your screen shows)
Start at the top. Does this box touch the rectangle? If not, throw away the whole branch, with everything below it.

::map The screen touches only a few boxes. All grey ones are never opened
size: 100, 100
px: 440
area 0 0 50 50 [dim]
area 0 50 50 50 [dim]
area 50 50 50 50 [dim]
area 50 0 25 25 [dim]
area 75 0 25 25 [dim]
area 75 25 25 25 [ok]
area 50 25 12.5 12.5 [dim]
area 62.5 25 12.5 12.5 [ok]
area 50 37.5 12.5 12.5 [dim]
area 62.5 37.5 12.5 12.5 [ok]
area 65 27 20 20 [redline]
dot 71 29
dot 67 34
dot 67 41
dot 71 46
dot 54 30 [dim]
dot 58 34 [dim]
dot 54 43 [dim]
dot 59 46 [dim]
dot 90 13 [dim]
dot 60 11 [dim]
dot 14 20 [dim]
dot 30 80 [dim]
dot 82 72 [dim]
::

### Everything within 2 km
Take the square around the circle, search it like above, then calculate the real distance for each point and throw away the corners.

### The 5 nearest
You do not know how far you must look. So work with a list that is always sorted by distance ([heap](which-structure.html)):

::seq The nearest box first
Search | List, nearest first | Tree
0>1: the whole map, distance 0
1>0: the nearest entry: a box
0>2: open it
2>0: four smaller boxes
0>1: put them in, with their distances
1>0: the nearest entry: a point!
0+: nothing nearer is possible. That is number 1
::

When a **point** comes to the front of the list, nothing that is still in the list can be nearer. Repeat until you have five.

## How many points per leaf?
::stack Too small, too large
cols: Points per leaf | What happens
{hot} 1 | A deep tree with millions of tiny boxes, much memory
{good} 50 to 500 | Few steps down, and a short list to look through
{hot} 100,000 | Each search reads a huge list
::

And one trap: 500 shops in **one** high-rise have the same coordinates. Cutting never separates them, so the tree would cut for ever. Set a **maximum depth**: at level 20 a leaf may hold as many as it likes.

## Taking away and moving
- **Delete:** find the leaf, remove the point. If the four sisters together now fit into one box, put them together again.
- To avoid cutting and joining all the time, join only when they are, say, **half** full.
- **Move:** still in the same box? Just change the numbers. In a new box? Delete and insert.

::flow A car moves a little
New position:c@0,0 | Same leaf?:p@1,0 | Change the numbers:ok@2,0
Take it out, put it in again:s@1,1
New position > Same leaf?
Same leaf? +> Change the numbers: yes
Same leaf? > Take it out, put it in again: no
::

For a million cars that report every 4 seconds a simple grid in memory is often easier: [tracking locations](tracking-locations.html). The quadtree is at its best with things that **stay**: shops, houses, stations.

## With real numbers
100 million shops, 100 per leaf:

::bars What needs the memory?
The leaves: 100 million × 24 bytes | 2.4 GB | 2.4 | hot
The nodes above: 0.33 million × 64 bytes | 0.02 GB | 0.02 | good
::

So the whole tree fits into the memory of one machine. That machine is not the problem because of its size, but because of the many questions. So:

::flow Several equal copies answer, and one job builds a fresh tree
Phone:c@0,0 | Traffic splitter:lb@1,0 | Tree, copy 1:s@2,0
Tree, copy 2:s@2,1 | Shops:db@0,1 | Nightly build:w@1,1
Phone > Traffic splitter
Traffic splitter > Tree, copy 1
Traffic splitter > Tree, copy 2
Shops > Nightly build
Nightly build ~> Tree, copy 2: new tree
::

- The tree lives **in memory**, the truth is in the database. After a restart it is built again, which takes minutes. So never restart all copies at the same time.
- New shops: change the tree now and then, or build it fresh each night. A new shop that appears tomorrow is fine.

## Relatives
| Name | What is different |
| Quadtree for areas | The leaves hold pieces of a picture or a map |
| Loose quadtree | Boxes overlap a little, so a moving thing changes its box less often |
| Octree | The same in three dimensions: 8 children. Used in games |

::stack Quadtree or something else?
cols: | [Geohash](geohash.html) | Quadtree
{plain} Boxes | All equal | Small where it is crowded
{plain} Lives in | Any database, as text | Mostly your own program, in memory
{plain} Change one point | Change one text | May cut or join boxes
{good} Take it for | Simple, no new system | Very uneven data, zooming maps, "the nearest 5"
::

## The official words
| They say | It means |
| **Capacity** | How many places fit in a square before it is cut |
| **Split, merge** | One square becomes four, or four become one again |
| **Radius search** | All within so many metres |
| **k nearest neighbours** | The nearest few, found with a priority queue |
| **Adaptive** | Small squares only where much is going on |
| **Spatial index** | The family name for all of this |

!! A quadtree cuts a box into four only when it is too full. So the city gets small boxes and the desert one large one.
!! A search throws away whole branches that do not touch my area.
!! 100 million places fit into a few GB of memory. I run several copies and rebuild them from the database.

?? When is a box cut?
When it holds more points than allowed, for example more than 100. Then it becomes four boxes.
?? Why is a quadtree better than a fixed grid for cities and deserts?
Its boxes are small only where many points are. A grid has far too many points in some boxes and none in others.
?? How do you find the five nearest places?
With a list sorted by distance. Always open the nearest box, and when a point comes first, it is the next nearest.
?? Why do you need a maximum depth?
Many points with the same coordinates can never be separated, and the tree would be cut for ever.
?? What happens to the tree when the machine restarts?
It is only in memory, so it is built again from the database. That is why several copies run, and not all restart together.
