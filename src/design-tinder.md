title: Design a dating app like Tinder
sum: Show people nearby, swipe left or right, and tell both when they like each other. The hard part: two likes in the very same moment.
words: design tinder bumble dating app swipe match matching nearby geohash redis geo recommendations race condition mutual like bloom filter location privacy websocket
---
The app shows you one person after the other, like cards on a pile. You swipe **left** (no) or **right** (yes). If the other person has also said yes to you, it is a **match**, and only then may you write to each other.

> ex: The friend who keeps two secrets|Anna tells a friend: "I like Ben." Ben tells the same friend: "I like Anna." The friend says nothing until both have spoken. Nobody is embarrassed, and nobody is told twice.

## What should it do?

::stack Agree on this first
cols: What people can do | How well
{plain} Make a profile with photos | Photos open fast everywhere
{plain} See cards of people nearby who fit | The next card is always there already
{plain} Swipe left or right | Answer in under 100 ms
{hot} Match, when both like each other | Exactly once: never missed, never double
{plain} Write to each other after a match | At once
::

## Rough numbers

::steps Swipes are the big number
Swipes | 10 million people × 80 | 800 million per day
Per second | 9,000 on average | 36,000 in the evening
Matches | 1 out of 40 swipes | 20 million per day
Room for swipes | 800 million × 50 bytes | 40 GB per day
::

::plot Nobody dates in the morning
x: hour of the day
y: swipes per second
xt: 0, 6, 12, 18, 24
yt: 0, 10000, 20000, 30000, 40000
line swipes: 0 8000, 3 2000, 6 1500, 9 4000, 12 6000, 15 5000, 18 11000, 20 25000, 21 36000, 22 30000, 24 8000
mark 21 36000 al: 9 in the evening
::

So the servers must grow in the afternoon and shrink at night ([scaling](scaling.html)). The peak comes every day at the same time, so we do not wait for it: we add servers at 6 pm.

## Who is near?

::map Anna looks 20 km around her
size: 100, 60
px: 560
grid: 5, 3
circle 50 30 20 [ok] b: 20 km
dot 50 30 [hot] b: Anna
dot 58 22 [ok] r: Ben
dot 40 36 [ok] a: Cara
dot 60 38 [ok] r: Dev
dot 86 10 [dim] l: Eve
dot 10 50 [dim] r: Finn
dot 90 50 [dim] l: Gil
::

Asking "how far away is each of our 50 million people?" would take far too long. So the map is cut into squares, and only the squares around Anna are looked at. How that works is in [locations](locations.html) and [geohash](geohash.html). Redis can do it ready-made:

```
GEOADD    people:rome 12.49 41.89 anna
GEOSEARCH people:rome FROMMEMBER anna BYRADIUS 20 km ASC COUNT 10000
```

Two details that matter:

- One list per **region**, not one for the world. Otherwise everything lies on one machine.
- Only people who were here in the last 30 days are on it. A card of somebody who never comes back helps nobody.

## From 50 million to 20

::bars One sieve after the other
scale: log
Everybody | 50 million | 50000000 | hot
Within 20 km | 9,000 | 9000
Age and wish fit Anna | 3,000 | 3000
Anna fits their wish too | 1,400 | 1400
Not seen yet | 1,100 | 1100
The 20 best | 20 | 20 | good
::

The strongest sieve comes first. After the map only 9,000 are left, and the rest is easy.

What makes somebody "best"? Was here today, has a complete profile, lives close, and above all: **has already said yes to Anna**. Such a card goes near the top, because the next swipe may be a match.

### Never show the same person twice

Anna has seen 5,000 cards so far. We must remember all of them, for everybody.

::bars Memory for 10 million people who have each seen 5,000 cards
As a list of numbers | 400 GB | 400 | hot
As a Bloom filter | 60 GB | 60 | good
::

A [Bloom filter](bloom-filter.html) is a small memory that answers "surely not seen" or "probably seen". With one in a hundred it is wrong: it says "seen" about a new person. Then Anna misses one card. The other mistake, the same face twice, never happens.

### The pile never runs out

::seq New cards come while Anna is still swiping
Phone | Card service | Ready piles (Redis)
0>1: I am in Rome, cards please
1>2: is there a pile for Anna?
2+>1: 20 people
1>0: 20 cards with photo addresses
0: shows one, loads the next photos
0>1: only 5 left, more please
1+>0: 20 more
::

Piles are made in advance and thrown away after 10 minutes, or when Anna is suddenly in another city.

## Two likes in the same moment

Now the heart of the app. It looks easy: save my yes, and look if the other one has said yes too. But the order matters.

::seq The wrong way: look first, then save
Anna | Swipe service | Ben
0>1: yes to Ben
2>1: yes to Anna || in the very same moment
1: has Ben said yes? Not yet.
1: has Anna said yes? Not yet.
1: saves both
1=>0: no match
1=>2: no match || both said yes, and nobody will ever know
::

This is a [race](double-booking.html). The cure has two parts. First: both answers go into **one box**, named after the pair, always with the smaller number first. Anna is number 12, Ben number 57.

::cells One box for each pair
row Box "12 and 57": 12 -:dim, 57 -:dim
row Anna swipes: 12 yes:ok, 57 -:dim
row Ben swipes: 12 yes:ok, 57 yes:ok
note: Both always look into the same box
::

Second: putting in and looking is **one single step**. Redis handles one request after the other, so one of the two is always second. And the second one sees both answers.

::seq The right way: save and look in one step
Anna | Redis | Ben
0>1: put in my yes, what does Ben say?
2>1: put in my yes, what does Anna say?
1>0: nothing yet
1+>2: Anna said yes || a match, found exactly once
::

```
-- runs inside Redis, nobody can come in between
redis.call('HSET', KEYS[1], ARGV[1], 'yes')
return redis.call('HGET', KEYS[1], ARGV[2])
```

**And if it is found twice?** That can happen when a phone sends the swipe again after a bad connection. The table of matches allows each pair only once, so the second entry is refused ([idempotency](idempotency.html)).

**And if Redis crashes?** Every swipe also goes into [Kafka](kafka.html) and from there into Cassandra. From there the boxes can be filled again. Only a yes without an answer needs a box at all, a no does not.

## It's a match!

::flow Both hear about it
Swipe service:hl@0,0 | Queue:q@1,0 | Notifier:s@2,0 | App is open:ok@3,0
Matches:db@0,1 | App is closed:c@3,1
Swipe service > Matches: save once
Swipe service > Queue: 12 and 57
Queue > Notifier
Notifier > App is open: live
Notifier ~> App is closed: push
::

Who has the app open is connected by a [WebSocket](websockets.html) and sees it within a second. Everybody else gets a [push message](design-notifications.html).

From now on they may write. The chat service checks that for every message:

::seq No match, no message
Anna | Chat service | Matches | Ben
0>1: "Hi Ben!"
1>2: are 12 and 57 a match?
2+>1: yes
1: saves the message
1>3: "Hi Ben!"
::

The rest is a normal [chat for two](design-chat.html).

## Where does everything live?

::stack Five kinds of data, three kinds of stores
cols: What | Where | Why there
{plain} Profiles, wishes, matches | PostgreSQL | clear tables, safe changes
{plain} Places, piles, open likes | Redis | changes all the time, must be quick
{plain} All swipes | Cassandra | 36,000 new rows per second
{plain} Messages | Cassandra | sorted by match and time
{plain} Photos | Object storage and CDN | large files, read very often
::

::tables The two tables that matter most
[swipes] who, whom, answer, at
12, 57, yes, 21:03:11
57, 12, yes, 21:03:11
12, 80, no, 21:03:15
[matches] low, high, since, state
12, 57, 21:03:11, active !ok
::

Old swipes with "no" can go after 90 days. Then somebody may appear on the pile again, and perhaps the answer is different this time.

## Do not give the place away

This went wrong in real life. In 2013 an early version sent the exact distance to the phone. Whoever pretended to be at three places got three distances. And three circles meet in one point.

::map Three exact distances, and everybody knows where Anna is
size: 120, 80
px: 560
circle 35 28 27.7 [line]
circle 86 30 27.9 [line]
circle 62 58 18.1 [line]
dot 35 28 [dim] l: place 1
dot 86 30 [dim] r: place 2
dot 62 58 [dim] b: place 3
dot 60 40 [hot] a: Anna
::

So the server never sends coordinates, and it rounds: "about 3 km away". It also moves the place a little before it calculates, otherwise somebody could walk around until the number jumps from 3 to 4.

## The whole picture

::flow Four services, each with its own job
Phone:c@0,1 | Gateway:lb@1,1
CDN:cache@0,2 | Photos:st@0,3
Profiles:s@2,0 | Cards:s@2,1 | Swipes:hl@2,2 | Chat:s@2,3
PostgreSQL:db@3,0 | Redis:cache@3,1 | Cassandra:db@3,3
Phone > Gateway
Gateway > Profiles
Gateway > Cards
Gateway > Swipes
Gateway > Chat
Profiles > PostgreSQL
Cards > Redis
Swipes > Redis
Swipes ~> Cassandra
Chat > Cassandra
Photos > CDN
CDN > Phone
::

## When something fails

| What happens? | What do we do? |
| Too many people in the evening | Show piles made earlier instead of fresh ones. Swiping must go on |
| Redis with the boxes is down | A copy takes over. A nightly job looks through the swipes for forgotten matches |
| Ben blocks Anna | Take him out of her pile, hide the match, refuse messages, all at once |
| A robot says yes to everybody | Free users get 100 yes per day, and swiping too evenly looks suspicious |
| Stolen photos | Compare with known pictures, ask for a live photo of the face |

## The official words
| They say | It means |
| **Geospatial index** | An index for places on a map |
| **Race condition** | Both swipe at the same moment, and the match may be missed |
| **Atomic operation** | Save and check in one step |
| **Location privacy** | Show "about 3 km", never the exact place |
| **Candidate generation** | Choosing the people who may be shown at all |

!! The main point is the race: both answers of a pair go into one box in Redis, and saving and looking is one atomic step, so exactly one of the two finds the match.
!! I find people with a geo index first, because that cuts 50 million down to a few thousand. Age, wishes and "already seen" come after that.
!! I never send the exact distance, because with three of them anyone could work out where a person is.

?? Why is "look first, then save" wrong?
If both do it at the same moment, both see nothing, and the match is never found.
?? Why does the smaller number come first in the name of the box?
So that Anna and Ben look into the same box, no matter who swipes.
?? What mistake can the Bloom filter make, and why is it harmless?
It sometimes says "seen" about a new person. Then one card is missed. It never shows somebody twice.
?? Why is the distance rounded?
Three exact distances from three places give the exact spot where a person is.
?? How do we make sure a match is saved only once?
The pair is unique in the table of matches. A second entry is refused.
