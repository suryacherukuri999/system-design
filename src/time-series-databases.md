title: Time-series databases: numbers with a clock
sum: A hundred thousand measurements per second, for years. How they are cut by time, squeezed to a tenth, thinned out, and why one wrong label can kill the system.
words: time series database prometheus influxdb timescaledb metric tag label series chunk block delta of delta xor gorilla compression retention downsampling rollup push pull late data cardinality rate counter
---
10,000 servers each report 100 numbers every 10 seconds: temperature, memory, requests. That makes **100,000 points per second** and 8.6 billion per day. In a normal table the index grows without end, and deleting old rows takes longer than the day has hours. So there are databases made only for this.

> ex: The log book of a ship|Every hour one line: time, speed, wind. Nobody ever changes an old line. Nobody asks for "line 48,211". People ask: "How was the wind last week?" And the books of ten years ago lie in the cellar, or only a short summary of them.

## What is special about such data
::stack Four habits that help
cols: Habit | What the database makes of it
{tcp} New points are always added at the end | Writing is only adding
{ip} Old points never change | They can be packed very tightly
{app} You ask for a stretch of time | Everything is cut by time
{eth} New is important, old is not | Old data is thinned out and thrown away
::

## One point
::note What is written
cpu_temperature || the **name** of what is measured
server="web-12", city="Austin" || **labels** (tags): who and where
10:00:20 || the time
61.5 || the value
::

All points with the same name and the same labels form one **series**. The temperature of `web-12` is one series, the temperature of `web-13` is another one.

## Cut by time
The data is put into boxes, for example one box for two hours:

::cells Only the last box is written to
row Boxes: 06 to 08:dim, 08 to 10:dim, 10 to 12:dim, 12 to 14:ok
ptr 3: new points
brace 1-2: "from 9 to 11": only two boxes are opened
::

- New points go to the newest box, which is in memory. Quick.
- A question about one hour does not open the boxes of last year.
- Throwing away old data means deleting **a whole box**, one file. No searching for rows.

## Packed to less than a tenth
One point is 8 bytes for the time and 8 bytes for the value: 16 bytes. But neighbours are nearly the same, and that can be used.

**The times:** they come every 10 seconds. So do not write the time, and not even the difference. Write how much the **difference changes**. That is nearly always 0, and a 0 costs one single bit.

::cells Times: from big numbers to nearly nothing
row Time: 1000, 1010, 1020, 1030, 1041, 1051
row Difference: -:dim, 10, 10, 10, 11, 10
row Change of it: -:dim, -:dim, 0:ok, 0:ok, 1:warm, -1:warm
::

**The values:** the temperature was 24.0, then again 24.0, then 24.5. Compare the bits of the two numbers. If they are the same, write one 0. If not, write only the few bits in the middle that are different.

::cells Two values, bit by bit
row 24.0 and 24.0: no difference:ok
row 24.0 and 24.5: 16 same bits:dim, 1 different:warm, 47 same bits:dim
::

::bars One day of our 10,000 servers
Not packed, 16 bytes per point | 138 GB | 138 | hot
Packed, about 1.4 bytes per point | 12 GB | 12 | good
::

## Old data gets thinner
Who needs the temperature of one server from last March, to the second? So the database makes averages (**downsampling**) and deletes the details:

::stack How long is what kept?
cols: Kept for | One point per | Points per day and series
{hot} 15 days | 10 seconds | 8,640
{eth} 3 months | 1 minute | 1,440
{good} 5 years | 1 hour | 24
::

::plot One afternoon with every point
x: minutes
y: degrees
xt: 0, 60, 120, 180, 240
yt: 0, 25, 50, 75, 100
line Every point: 0 42, 15 47, 30 40, 45 51, 60 46, 75 58, 90 95, 105 52, 120 50, 140 55, 160 49, 180 53, 200 47, 220 51, 240 44
mark 90 95 r: a short peak of 95 degrees
::

::plot The same afternoon, one average per hour: the peak is gone
x: minutes
y: degrees
xt: 0, 60, 120, 180, 240
yt: 0, 25, 50, 75, 100
line Average [good]: 30 45, 90 63, 150 51, 210 50
mark 90 63 a: only 63 is left
::

> tip: Keep the highest value too|An average hides peaks. So store for each hour not only the average but also the largest and the smallest value, and how many there were.

## Typical questions
- "Average temperature per 5 minutes, for each city, today."
- "How many requests **per second**?" The servers send a counter that only goes up. The database calculates how quickly it rises.

::cells A counter that starts at 0 after a restart
row Counter: 100, 160, 220, 10:hot, 70
row Per step: -:dim, +60, +60, +10:ok, +60
note: a smaller number means "it was restarted", not "minus 210"
::

Every database has its own language for this: PromQL in Prometheus, normal SQL in TimescaleDB.

## How do the points arrive?
::flow They bring it, or you fetch it
Server 1:s@0,0 | Server 2:s@0,1 | Database A:db@1,0 | Database B:db@1,1
Server 1 > Database A: push, "here, take"
Database B > Server 2: pull, "show me your numbers"
::

- **Push:** good for short jobs and for devices behind a firewall. Danger: too many at once.
- **Pull** (Prometheus): the database sets the pace, and it notices at once when a server does not answer.
- Always send in bundles, for example 5,000 points in one request.
- Some points come **late**, because a phone was offline. The box must stay open for a while, or a late point is refused.

## The one mistake that kills it
Every new combination of labels is a **new series**. Each needs its own place in memory.

::bars Number of series for one measurement
10,000 servers | 10,000 | 10000 | good
× 50 pages | 500,000 | 500000
× 5 answer codes | 2.5 million | 2500000
× 1,000 users | 2.5 billion | 2500000000 | hot
scale: log
::

So **never** use something as a label that has endless values: user number, email, order number, full address. For such details you have [logs](logging.html).

## Normal table or special database?
| | PostgreSQL | Time-series database |
| Up to some million points a day | Fine | Not needed |
| Billions a day | The index does not fit into memory | Made for it |
| Bytes per point | 40 and more | 1 to 2 |
| Delete old data | Slow, row by row (or partitions) | Throw away a box |
| Change old values | Easy | Hard |

Take one for: [monitoring](metrics.html), sensors, prices, energy meters. Not for orders or users.

## The official words
| They say | It means |
| **Chunk (block)** | The numbers of some hours together in one piece |
| **Delta of delta** | Only the change of the change is stored |
| **XOR compression (Gorilla)** | Only the bits that differ from the last number are stored |
| **Rollup (downsampling)** | Old numbers become one number an hour or a day |
| **Retention** | How long numbers are kept |
| **Cardinality** | How many different rows of numbers there are |
| **InfluxDB, Prometheus, TimescaleDB** | Three well known ones |

!! Time-series data is only added, asked by time, and loses its value with age. The database uses all three.
!! It cuts by time, packs neighbours tightly, thins out old data and drops whole boxes.
!! The number of series is the danger. I never put user ids into labels.
?? What is a series?
All points with the same name and exactly the same labels.
?? Why can the times be stored in about one bit each?
They come at a steady pace, so the change of the difference is nearly always zero.
?? Why is it quick to throw away old data?
It lies in boxes by time. A whole box is one file that is deleted.
?? What do you lose when you keep only averages per hour?
Short peaks. So keep the maximum and minimum as well.
?? Why is "user number" a terrible label?
Every user makes new series, and millions of series do not fit into memory.
