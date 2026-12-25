title: Design a news feed like Instagram or X
sum: Why your start page is ready before you ask, what is different for stars with 100 million followers, and how the order is made.
words: design instagram twitter x facebook news feed timeline fan out on write read push pull hybrid celebrity problem ranking follow graph cursor pagination
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} Post a text or a photo | The start page opens in under 200 ms
{plain} Follow people | A new post may appear some seconds later
{plain} See the newest posts of the people they follow | Never down (old is better than nothing)
{plain} Like a post | 300 million people per day
::

## Rough numbers
::steps Reading wins by far
Opening the start page | 300 million × 10 per day | 3 billion
Per second | 3 billion / 100,000 | 30,000
At the peak | times 3 | 90,000
New posts | 50 million per day | 500 per second
::

60 times more reading than writing. So it is worth doing some work at the time of **writing**, so that reading is quick.

## The data
::tables Three small tables
[posts] id, author, text, photo
901, 2, Good morning, link
902, 5, Lunch, link
op +
[follows] who, follows
1, 2
1, 5
op +
[users] id, name
1, Anna
2, Ben
::

The photo itself lies in [object storage](file-storage.html) with a [CDN](cdn.html) in front.

## Way 1: put it together when somebody asks (pull)
::seq Anna opens the app
Anna | Feed service | Database
0>1: my start page
1>2: whom does she follow?
2>1: 400 people
1>2: the newest 20 posts of each of these 400
2>1: 8,000 posts
1: sort, keep 20
1>0: here it is, after 1.5 seconds
::

Simple, always fresh, but slow. And 90,000 times per second it would kill the database.

## Way 2: put it into the boxes at once (push)
Everybody gets a **ready-made list** in memory. When Ben posts, his post number goes into the lists of all his followers.

::flow Ben posts, and three boxes get the number
Ben:c@0,0 | Post service:s@1,0 | Queue:q@2,0
Posts:db@1,1 | Workers:s@2,1
Anna's list:cache@3,0
Cara's list:cache@3,1
Dev's list:cache@3,2
Ben > Post service
Post service > Posts
Post service > Queue
Queue > Workers
Workers > Anna's list
Workers > Cara's list
Workers > Dev's list
::

::cells Anna's list: only numbers, the newest first, at most 800
row Anna: 907:new, 902:ok, 901:ok, 899:ok, 893, 890, ...
::

Now opening is only: read 20 numbers from Redis, fetch the 20 posts (mostly from the cache). Under 50 ms.

How much memory? 300 million lists × 800 numbers × 8 bytes = **2 TB**. That fits into some dozens of Redis machines. For people who have not been here for a month we delete the list and build it again when they come.

### The problem: stars
Ben has 300 followers: 300 small writes. A star has 100 million:

::bars Writes for one single post
scale: log
Normal person | 300 | 300 | good
Shop | 50,000 | 50000
Star | 100,000,000 | 100000000 | hot
::

Even with 1 million writes per second it would take almost 2 minutes, and all other posts would have to wait in the queue behind it.

## The solution: both
::stack Mixed: each in its own way
cols: | Normal people | Stars (more than 500,000 followers)
{plain} When they post | Put it into all lists | Only save it
{plain} When you open | It is already in your list | Fetch the newest posts of the few stars you follow
{good} Why | Few followers | You follow perhaps 5 stars, that is quick
::

::seq Anna opens the app, in the mixed way
Anna | Feed service | Lists in Redis | Posts of stars (cache)
0>1: my start page
1>2: my ready list
2+>1: 907, 902, 901 ...
1>3: newest posts of my 5 stars
3+>1: 905, 880
1: merge: 907, 905, 902 ...
1+>0: 20 posts, after 60 ms
::

The posts of a star are in the cache anyway, because millions want to see them ([hot keys](cache-problems.html)).

## The order: not only the newest
Today nearly every feed is sorted by "what will probably interest you".

::flow From 1,000 to 20
Collect 1,000 posts:s@0,0 | Rough filter: 200:s@1,0 | Exact points by a model:hl@2,0 | 20, well mixed:ok@3,0
Collect 1,000 posts > Rough filter: 200
Rough filter: 200 > Exact points by a model
Exact points by a model > 20, well mixed
::

The points come from questions such as: How often do you look at this person? How new is it? Do others like it? The last step mixes: not five posts of the same person in a row.

## Scrolling on
"Page 2" is dangerous: while you read, new posts come in on top, everything moves down, and you see some posts twice.

::cells You have seen three. With "skip 3" you now see 899 again
row When you started: 902:ok, 901:ok, 899:ok, 893, 890
row A minute later: 907:new, 902:dim, 901:dim, 899:hot, 893
brace 0-2: skipped
::

Better a **bookmark** (cursor): "give me 20 that are older than 899". New ones on top do not matter then.

## Likes
A post of a star gets 50,000 likes per second. Not one UPDATE each: collect them in Redis or Kafka and write the sum every second. The number on the screen may be a bit old. But "have **I** liked this?" must be right at once, so it is stored separately.

## When something fails
| What happens? | What do we do? |
| Redis with lists is gone | Build the list in way 1, slower, but it works |
| The model for the order is down | Show simply the newest first |
| The queue is long | Posts appear a minute later. Nobody dies |
| Ben deletes a post | Do not search all lists. When showing, check: does it still exist? |
| Anna stops following Ben | Filter when showing, clean the list later |

## The official words
| They say | It means |
| **Fan out on write (push), on read (pull)** | Put it into every list, or collect it when somebody looks |
| **Hybrid fan out** | Push for most, pull for the famous |
| **Celebrity problem** | One person with millions of followers |
| **Social graph** | Who follows whom |
| **Ranking** | Which post stands on top |
| **Cursor pagination** | Go on after the last post you saw |

!! People read far more than they write, so I prepare a list for every user and only put post numbers in it.
!! For stars I turn it round: their posts are fetched when somebody opens the page. That is the mixed way.
!! For scrolling I use a cursor, not page numbers, because new posts push everything down.

?? What is "fan out on write"?
A new post is written at once into the prepared lists of all followers.
?? Why does this not work for stars?
One post would cause 100 million writes and hold up all others.
?? What is stored in the prepared list?
Only post numbers, not the texts. The texts come from the cache.
?? Why a cursor and not "page 2"?
New posts on top would shift everything, and you would see some posts twice.
?? The list store has failed. What does the user see?
A feed that is put together on the spot, slower. Or the last saved one.
