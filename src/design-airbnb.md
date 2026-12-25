title: Design Airbnb
sum: Find a home that is free for exactly these nights, and make sure that nobody else gets the same nights. Search may be a little old, booking may not.
words: design airbnb hotel booking reservation vacation rental search map geo availability calendar nights double booking hold payment host guest elasticsearch bounding box reviews
---
People rent out their homes for some nights. Guests look for a place, choose their days and book. Two very different tasks hide in this: **searching** (very much, very fast) and **booking** (rare, but never wrong).

> ex: The book at the hotel desk|In the old days a hotel had one large book, with one line for every room and one column for every night. Whoever wrote a name into a box first had the room. We build that book again, for 8 million homes.

## What should it do?

::stack Agree on this first
cols: What people can do | How well
{plain} Guests: search by place, dates, price | Answer in under 500 ms, may be some seconds old
{hot} Guests: book certain nights and pay | Never two guests for the same night
{plain} Hosts: offer a home, with photos | Can be found after a minute
{plain} Hosts: block nights, change prices | Valid at once for new bookings
{plain} Both: write a review after the stay | Only people who were really there
::

## Rough numbers

::steps 120 searches for one booking
Searches | 60 million per day | 3,500 per second at the peak
Bookings | 500,000 per day | 30 per second at the peak
The calendar | 8 million homes × 365 nights | 2.9 billion rows, 150 GB
Photos | 8 million × 12 × 500 KB | 48 TB
::

30 bookings per second is nothing for one good database. So we can afford to be **very strict** there. All the speed is needed for the search.

::flow Two ways through the system
Guest:c@0,0 | Search service:s@1,0 | Search index:hl@2,0
Booking service:s@1,1 | PostgreSQL:db@2,1
Guest > Search service: 3,500 per second
Search service > Search index
Guest > Booking service: 30 per second
Booking service > PostgreSQL: exact
PostgreSQL ~> Search index: news
::

## The data

::tables Three tables carry everything
[homes] id, host, city, guests, price
7, 31, Rome, 4, 90
[nights] home, night, state, price
7, 10 July, booked, 90 !hot
7, 11 July, free, 90
7, 12 July, free, 120
[bookings] id, home, guest, from, to, state
501, 7, 12, 10 July, 11 July, paid
::

The most important decision is the table `nights`: **one row for each home and each night**. It sounds wasteful, but 150 GB is little today, and everything becomes easy: a different price on Saturday, blocking one night, and above all the check "is it free?".

> note: The day of leaving is not a night|From 10 to 13 July means three nights: 10, 11 and 12. On the 13th somebody else may already move in. This is the most common mistake in such programs.

## Searching

People search on a map. So we do not ask for a circle, but for the **window** that is on the screen right now.

::map Anna moves the map, and the window asks again
size: 100, 56
px: 560
area 26 10 50 34 [ok] c:
dot 36 20 [ok] r: 90
dot 52 16 [ok] r: 120
dot 64 26 [ok] r: 75
dot 44 34 [ok] r: 60
dot 60 38 [ok] r: 150
dot 12 20 [dim] r: 80
dot 88 18 [dim] r: 95
dot 84 48 [dim] l: 70
dot 16 46 [dim] r: 110
::

A search index such as [Elasticsearch](elasticsearch.html) can cut out such a window quickly, and in the same step look at price, number of guests and "has a kitchen". How places are found quickly: [locations](locations.html).

::bars From all homes to one page
scale: log
All homes | 8 million | 8000000 | hot
Inside the window | 4,200 | 4200
Price, guests, kitchen | 900 | 900
Free in all wanted nights | 260 | 260
The first page | 20 | 20 | good
::

### Free in every night

The nights are the difficult part, because a home is only useful if **all** wanted nights are free.

::cells Anna wants the nights 10, 11 and 12
row Night: 9:dim, 10:warm, 11:warm, 12:warm, 13:dim
row Home 7: free, free:ok, free:ok, free:ok, taken
row Home 8: free, free:ok, taken:hot, free:ok, free
row Home 9: taken, free:ok, free:ok, free:ok, free
note: Home 8 falls out because of one single night
::

Reading three rows for each of 900 homes from the database, 3,500 times per second? Far too much. So we keep a small copy of the calendar in memory: **one bit for each night**. 1 means free.

::cells The computer compares all nights at once
row Home 7 is free: 1, 1, 1, 1, 0
row Anna wants: 0, 1:warm, 1:warm, 1:warm, 0
row Both: 0, 1:ok, 1:ok, 1:ok, 0
note: The last line is the same as Anna's line, so home 7 fits
::

A whole year is 365 bits, only 46 bytes. All 8 million homes need less than 400 MB. That fits into the memory of every search server.

### The order

::stack Points for home 7
cols: What | Why | Points
{plain} Close to the middle of the window | short ways | 25 of 30
{plain} 4.9 stars from 210 guests | many opinions are worth more than one | 28 of 30
{plain} Price fits what Anna usually books | not too cheap, not too expensive | 15 of 20
{plain} The host answers quickly and seldom cancels | fewer bad surprises | 18 of 20
{good} Together | highest points first | 86 of 100
::

Later a model learns from millions of past searches which homes were really booked.

## The search index is a copy

The truth is in PostgreSQL. Every change travels to the index and to the bits in memory a moment later.

::flow How the copies learn the news
PostgreSQL:db@0,0 | Kafka:q@1,0 | Index worker:s@2,0
Bits in memory:cache@1,1 | Search index:hl@2,1
PostgreSQL > Kafka: each change
Kafka > Index worker
Kafka > Bits in memory
Index worker > Search index
::

So the search can be **two seconds behind** and show a home that has just been taken. That is allowed, because the booking checks again. How changes get out of a database without losing one: [change data capture](change-data-capture.html).

## Booking: never twice

Anna wants 10 to 13 July. Ben wants 12 to 15 July. Both press the button at the same moment. They fight for one night only, the 12th.

::cells One night is wanted by both
row Night: 10, 11, 12, 13, 14
row Anna wants: Anna:ok, Anna:ok, Anna:hot, ·:gap, ·:gap
row Ben wants: ·:gap, ·:gap, Ben:hot, Ben:cool, Ben:cool
::

We take all nights with one command, and only those that are still free:

```sql
UPDATE nights
SET    state = 'held', guest = 12, held_until = now() + interval '10 minutes'
WHERE  home = 7
AND    night >= '2027-07-10' AND night < '2027-07-13'
AND   (state = 'free' OR (state = 'held' AND held_until < now()));
```

The database tells us **how many rows** it changed. Anna needs three.

::seq All nights or none
Anna | PostgreSQL | Ben
0>1: take nights 10, 11, 12
2>1: take nights 12, 13, 14
1: locks the rows for Anna, Ben waits a moment
1+>0: 3 of 3, they are yours for 10 minutes
1=>2: only 2 of 3, so everything is undone || please choose other days
::

More ways to do this, and why "look first, then write" is wrong: [Two people, one seat](double-booking.html).

### Why hold them for 10 minutes?

Because paying takes time, and it can go wrong. We must not keep the database locked while Anna looks for her credit card. So the nights are only **held**, with an end.

::flow The life of one night
free:ok@0,0 | held:w@1,0 | booked:hl@2,0
free > held: button pressed
held > booked: paid
held ~> free: 10 minutes over
booked ~> free: cancelled
::

The line `held_until < now()` in the command above is clever: a hold that is over counts as free. So nothing bad happens, even if no program cleans up.

### When the host wants to say yes first

Some hosts want to see who is coming. Then the nights wait for the host, and the money is only **reserved** on the card, not taken.

::seq Ask first
Anna | Booking service | Bank | Host
0>1: I would like 10 to 13 July
1>2: reserve 300
2+>1: reserved
1>3: Anna asks for 3 nights || the host has 24 hours
3+>1: yes, welcome
1>2: now take the 300
1+>0: it is booked
::

If the host says no, or nothing for a day, the reservation is dropped and Anna has paid nothing.

## The money waits

::lanes Who has the money?
x: booking, arrival, 1 day later
lane Guest :: 0-0.4 pays:warm
lane We :: 0.4-1.9 keep it safe:cool
lane Host :: 1.9-2.6 gets it:ok
::

The host is paid **one day after** the guests have arrived. If the home does not exist or looks completely different, we can still give the money back. How to take money exactly once: [Design a payment system](design-payment.html).

## Reviews that are honest

- Only somebody with a finished booking can write one. The table allows one review per booking and side.
- Host and guest write **without seeing** the other text. Both appear at the same moment, or after 14 days. Otherwise people would be afraid of revenge.
- The average is stored with the home and changed with every new review. Nobody adds up 210 reviews for each search.

## The whole picture

::flow Search reads a copy, booking asks the truth
Guest:c@0,1 | Gateway:lb@1,1
Homes:s@2,0 | Photos:st@3,0
Search:s@2,1 | Search index:cache@3,1
Booking:hl@2,2 | PostgreSQL:db@3,2
Payment:s@2,3 | Bank:c@3,3
Guest > Gateway
Gateway > Search
Gateway > Booking
Gateway > Homes
Search > Search index
Booking > PostgreSQL
PostgreSQL ~> Search index: news
Homes > Photos
Booking > Payment: take 300
Payment > Bank
::

## When something fails

| What happens? | What do we do? |
| The search index is down | Show the last results and let people open saved homes. Booking still works |
| The index is minutes behind | More people hit "already taken". Annoying, but nobody is booked twice |
| The bank does not answer | Keep the nights held, ask again with the same number ([idempotency](idempotency.html)) |
| The paid message comes after 11 minutes | If the nights are still free, book them. If not, give the money back |
| A home is in the newspaper | 100,000 people look at it. A [cache](caching.html) answers them, only bookings reach the database |

## The official words
| They say | It means |
| **Geospatial search** | Finding homes inside a piece of the map |
| **Bounding box** | The frame of the map you see |
| **Availability calendar** | Which nights are still free |
| **Pessimistic, optimistic locking** | Lock first, or check at the end |

!! I separate searching and booking. Search runs on a copy that may be two seconds old, and the booking checks again in the real database.
!! There is one row per home and night. I take all nights in one UPDATE that only touches free rows, and if fewer rows change than I need, I undo it.
!! Nights are held for 10 minutes while the guest pays. An old hold counts as free, so nothing depends on a cleaning job.

?? How many nights are "10 to 13 July"?
Three: 10, 11 and 12. The day of leaving is not a night.
?? Why may the search show a home that is already taken?
The index is a copy and some seconds behind. The booking checks the truth, so nothing bad happens.
?? Anna gets 3 of 3 rows, Ben only 2 of 3. What happens to Ben's 2?
They are given back, because a booking needs all nights or none.
?? Why one bit per night in memory?
A year fits into 46 bytes, and the computer compares all wanted nights in one step.
?? Why does the host get the money one day after the arrival?
So that the guest can still get it back if something is badly wrong with the home.
