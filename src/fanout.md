title: Fan-out: one post, a million readers
sum: Do the work when somebody writes, or when somebody reads? Why both alone are wrong, what famous people change, and how it runs in the background.
words: fan-out fan out on write push model fan out on read pull model news feed timeline write amplification celebrity problem hybrid threshold inactive users feed cache post ids redis sorted set zadd idempotent kafka batches delete edit tombstone new follower backfill notifications pacing group chat inbox live comments two step pub/sub consumer group event
---
Anna posts a photo. She has 300 followers. Each of them has a start page on which the photo should appear. **One action, 300 places.** That is called *fan-out*, like the ribs of a fan.

The question is not **if** the work has to be done, but **when**.

> ex: The school newspaper|Either you put a copy on every pupil's desk in the morning (work for you, easy for them). Or you hang one copy in the hall, and everybody who wants to read walks there (easy for you, work for them).

## Way 1: work when somebody reads (pull)
::seq Ben opens the app
Ben | Feed service | Posts
0>1: my start page, please
1: Ben follows 400 people
1>2: newest posts of all 400
2+>1: 2,000 posts
1: sort by time, take 20
1+>0: here they are
::

Writing is as cheap as possible: the photo is stored once. But each look costs 400 questions and a lot of sorting, and people look **very often**.

## Way 2: work when somebody writes (push)
Every person has a finished list. A new post is put into the lists of all followers.

::flow Anna posts, the lists are filled
Anna posts:p@0,1 | Workers:hl@1,1 | List of Ben:cache@2,0 | List of Cara:cache@2,1 | List of Dev:cache@2,2 | Ben looks:c@3,0
Anna posts > Workers: post 987
Workers > List of Ben
Workers > List of Cara
Workers > List of Dev
Ben looks +> List of Ben
::

Now a look is **one** quick read. But one post means 300 writes, and it also goes to people who have not opened the app for a year.

::stack The two ways side by side
cols: Point | Work when reading | Work when writing
{good} A new post costs | 1 write | One write per follower
{hot} One look costs | Ask 400 people, sort | 1 read
{plain} Memory | Each post once | Its number in many lists
{plain} How fresh? | Always the newest | After some seconds
{plain} Work for nothing | None | For people who never look
::

Most apps are read 100 times more often than written. So way 2 is the normal choice. Until somebody famous comes.

## The famous person
A singer has **40 million** followers. One post = 40 million writes. With 500,000 writes per second that takes **80 seconds**, and all other people's posts stand behind it.

::bars Writes for one post
Anna, 300 followers | 300 | 300 | good
A shop, 50,000 followers | 50,000 | 50000 |
The singer | 40,000,000 | 40000000 | hot
scale: log
::

Some fans see it at once, others more than a minute later, and answers may appear before the post itself.

## The solution: both
::flow Normal people push, famous people pull
New post:p@0,0 | Many followers?:p@1,0 | Into all lists:s@2,0 | Store it once:db@1,1 | Ben opens the app:c@0,2 | Put together:hl@1,2 | Start page:ok@2,2
New post > Many followers?
Many followers? > Into all lists: no
Many followers? > Store it once: yes
Ben opens the app > Put together
Put together > Store it once: his 5 stars
Put together > Start page
::

When Ben opens the app: take his finished list (one read) and add the newest posts of the few famous people he follows (perhaps five reads). Mix by time. Done.

- **Where is the border?** Perhaps at 500,000 followers. It is a setting that you can move, and each account has a small note "push" or "pull".
- **People who are away:** nobody has to fill the list of somebody who was last here two months ago. If they come back, build it once with way 1, then go on pushing.

## In the background, please
Anna must not wait for 300 writes. Her photo is saved, she sees "posted", and the rest happens behind the scenes:

::seq Anna waits only for the first two steps
Anna | Post service | Kafka | Workers
0>1: new photo
1+>0: saved
1>2: Anna posted 987
3>2: next work
3: packages of 1,000
3: put 987 into each list
::

- **Split into packages.** 50,000 followers = 50 packages of 1,000. Many workers do them at the same time.
- **A worker dies in the middle?** The package is done again. So putting in the same number twice must change nothing. A sorted set in Redis does exactly that.
- **Order:** sort by the time of the post, not by the time when it arrived in the list.
- **The queue gets long?** Push less for a while, and let more people pull.

## Only the number, never the photo
In the lists stands only `987`. The post itself is stored **once**.

::tables A list and the posts
[list of ben] post, time
987, 18:04
950, 17:51 !hot
921, 17:20
[posts] post, author, state
987, Anna, ok
950, Dev, deleted !hot
921, Cara, changed
op look at each number, leave out deleted ones
::

That makes three things easy:
- **Changed?** Everybody sees the new version, because it is looked up each time.
- **Deleted, or author blocked?** Simply skip it when showing. You need not search through a million lists.
- **Memory:** keep only the newest 500 numbers per person. Nobody scrolls further, and if somebody does, use way 1.

**Ben follows somebody new today.** His list knows nothing of the old posts of this person. So copy the newest 20 into it.

## The same idea in other places
::stack Fan-out is everywhere
cols: Where | How | Watch out
{ip} [Notifications](design-notifications.html) to 10 million | Packages, look at each person's settings | Spread it over **some minutes**. Otherwise all open the app at once, and you made your own [rush](traffic-spikes.html)
{good} Chat with 20 people | A copy into everybody's box | Easy to see what is unread
{plain} Channel with 100,000 people | Store once, everybody reads there | A copy for each would be too much
{tcp} [Live comments](design-live-comments.html) | Two steps: to 50 servers, each tells its own viewers | Show only a part. Nobody can read 1,000 a second
{app} Between services | "Order placed" once into [Kafka](kafka.html). Payment, store and mail each read it for themselves | A new reader needs no change in the order service
::

::flow Two steps for 100,000 viewers
One comment:p@0,1 | Channel stream 88:q@1,1 | Server 1:s@2,0 | Server 2:s@2,1 | Server 50:s@2,2 | 2,000 viewers:c@3,1
One comment > Channel stream 88
Channel stream 88 > Server 1
Channel stream 88 > Server 2
Channel stream 88 > Server 50
Server 2 > 2,000 viewers: each
::

## The official words
| They say | It means |
| **Fan out on write (push model)** | Put it into every list at once |
| **Fan out on read (pull model)** | Collect it when somebody looks |
| **Hybrid model** | Push for most, pull for the famous |
| **Write amplification** | One post becomes millions of writes |
| **Celebrity problem** | One person with millions of followers |
| **Tombstone** | A note "deleted" instead of taking it out of every list |
| **Backfill** | Filling the list of somebody who was away or is new |

## In the interview
::steps Say it in this order
Ask | How many followers has a normal person, and the biggest? How often is it read, how often written?
Compare | Push and pull, and what fits for most
The extremes | Famous people, and people who are never there
How it runs | Queue, packages, no harm when repeated
What is stored | Numbers only. What about changed and deleted posts?
::

!! Feeds are read far more often than written, so I fan out on write for normal users, and fan out on read for accounts with more than half a million followers.
!! The feed holds only post IDs. Deleted or blocked posts are filtered when the feed is read.
!! Fan-out runs asynchronously in batches of 1,000 followers, and the workers are idempotent because a batch may run twice.

?? Why not simply do all the work when somebody reads?
People look at their feed very often. Asking 400 accounts and sorting each time is slow and expensive.
?? What is the problem with a singer who has 40 million followers?
One post becomes 40 million writes. That takes more than a minute and blocks the posts of the others.
?? How does the start page look in the mixed solution?
The finished list of the person, plus the newest posts of the few famous accounts, mixed by time.
?? Anna deletes her photo. Must you remove it from all lists?
No. The lists hold only the number. When showing, deleted posts are skipped. A tidy-up can come later.
?? Why should you spread 10 million notifications over some minutes?
If all arrive at once, very many people open the app in the same minute, and you overload yourself.
