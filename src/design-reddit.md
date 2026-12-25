title: Design a forum with votes (like Reddit)
sum: People write, others vote up or down, and the best things rise. How a small formula sorts new against popular, how a tree of answers fits into a table, and why one honest vote is worth more than 100 percent.
words: design reddit hacker news forum votes upvote downvote hot ranking wilson score best top new comment tree materialized path nested comments subreddit adjacency list home feed
---
In a [news feed](design-news-feed.html) you follow people. In a forum you join **groups** about a topic, and the crowd decides what is on top.

::stack Agree on this first
cols: | Our choice
{plain} Groups | Join, read, write posts
{plain} Answers | Answers to answers to answers, as deep as people like
{plain} Votes | Up or down, one per person, can be changed
{plain} Lists | **Hot**, **new**, **top of the week**, and for answers **best**
{plain} How exact? | A vote may show up a few seconds later
::

> ex: A notice board|People pin notes on it. Others put green or red dots on the notes. Every hour somebody hangs the notes with many green dots higher up, but a fresh note also gets a good place, because nobody had time to put dots on it yet.

## Rough numbers
::steps Reading, then voting, then writing
Pages opened | 40 million people × 60 a day | 28,000 per second
Votes | 10 each, 400 million a day | 4,600 per second
Answers | 8 million a day | 93 per second
Posts | 800,000 a day | 9 per second
Space for votes | 400 million × 30 bytes | 4.4 TB per year
::

## One vote per person
A counter alone is not enough. We must know **who** voted, so nobody votes twice and everybody can change their mind.

::tables Anna presses "down" after "up". The score falls by 2, not by 1
[votes] post, person, vote
8123, Anna, up !hot
8123, Ben, up
8123, Cara, up
op score 3
[votes afterwards] post, person, vote
8123, Anna, down !hot
8123, Ben, up
8123, Cara, up
op score 1
::

Post and person together are the key. If the phone sends the same vote twice, the same row is written again, and nothing changes.

::flow First the row, then the numbers around it
App:c@0,0 | Vote service:hl@1,0 | Votes (Cassandra):db@2,0
Score (Redis):cache@1,1 | Events (Kafka):q@2,1
Sorter:w@2,2 | Hot lists:cache@1,2
App > Vote service: down
Vote service > Votes (Cassandra): 1. row
Vote service > Score (Redis): 2. minus 2
Votes (Cassandra) > Events (Kafka): 3. news
Events (Kafka) > Sorter
Sorter > Hot lists
::

The arrow on Anna's screen turns red at once, without waiting for us.

## Hot: new against popular
"Most votes" would show the same old post for weeks. "Newest" shows a lot of rubbish. **Hot** mixes both with a small sum:

```text
points = log10(votes) + age bonus
         10 votes   -> 1        every 12.5 hours later -> 1 more
         100 votes  -> 2
         1000 votes -> 3
```

::tables Three posts, equally hot
[posts] post, votes, for votes, written, for time, points
C, 1000, 3, yesterday 19:30, 0, 3
B, 100, 2, today 08:00, 1, 3
A, 10, 1, today 20:30, 2, 3
::

Look at two things:

- The first 10 votes count as much as the next 90. So early votes decide a lot.
- The points of an old post **never have to be calculated again** as time goes by. New posts simply start higher. We only calculate when somebody votes.

::plot A new post needs fewer votes to win
x: written, hours after the first post
y: points
xt: 0=0, 12.5=12.5, 25=25
yt: 0=0, 2=2, 4=4, 6=6
line 1000 votes: 0 3, 25 5
line 10 votes [good]: 0 1, 25 3
mark 0 3 ar: C
mark 25 3 a: A
::

Each group has its list in [Redis](redis.html), always sorted.

::cells hot:cooking. The first page is the first 25
row post: 8123, 8140, 8097, 8155, 8011
row points: 9.41, 9.38, 9.12, 8.80, 8.75
brace 0-2: on the screen
note: One vote moves one entry. Reading the page costs nothing but a look
::

## Best: be careful with few votes
Which answer is better: one with 1 vote up and none down, or one with 100 up and 10 down? 100% against 91%. But one vote says almost nothing.

So we ask: "How good is it **at least**, if I am careful?" (**Wilson score**, 95% sure)

::bars Votes up, and what they are surely worth
1 of 1 (100%) | at least 21% | 21 | hot
9 of 10 (90%) | at least 60% | 60 | warm
40 of 50 (80%) | at least 67% | 67
100 of 110 (91%) | at least 84% | 84 | good
::

The more votes, the closer the careful number comes to the real one.

## A tree in a table
::tree Answers under one post
Anna: Which bread for soup?
  Ben: Rye
    Cara: Too heavy
      Dev: Not with butter
  Eve: White bread
::

If each answer only knows its parent, we need one question per level: first all children, then their children. Better: each row stores its **whole path**.

::tables Sorted by path, the tree is already in the right order
[answers] path, who, text
1, Anna, Which bread for soup?
1.2, Ben, Rye !ok
1.2.5, Cara, Too heavy !ok
1.2.5.6, Dev, Not with butter !ok
1.3, Eve, White bread
::

- The number of dots says how far to the right it stands.
- "Everything under Ben" = all paths that start with `1.2`. With an [index](indexes.html) that is one quick look.
- A new answer only adds one row. Nobody has to move.

::stack Three ways to store a tree
cols: Way | Read a whole branch | Add an answer
{plain} Only the parent | one question per level | 1 row
{good} The path | 1 question | 1 row
{hot} Numbers left and right (nested sets) | 1 question | thousands of rows must be renumbered
::

### 10,000 answers
Nobody reads them all. The first answer has the 200 best, at most a few levels deep. The rest is behind a link.

::tree What the app gets first
Post 8123
  Ben: Rye (412)
    Cara: Too heavy (98)
      37 more answers ~
  Eve: White bread (250)
  1,547 more answers ~
::

This ready tree is kept in the cache for one minute. When a post is on the front page, thousands of people open it at the same time, and all get the same copy.

## The home page
Anna is in 50 groups. In a news feed each new post is put into the boxes of the followers. Is that good here too?

::bars One new post in a group with 5 million members
Into every box | 5,000,000 writes | 5000000 | hot
Into the group's list | 1 write | 1 | good
::

No. All members see the **same** list of the group, so we mix only when somebody asks.

::flow 50 sorted lists become one
Anna:c@0,1 | Home service:hl@1,1 | Her groups:db@1,0
hot:cooking:cache@2,0 | hot:cats:cache@2,1 | 48 more:cache@2,2
Mixed list, 60 s:cache@1,2
Anna > Home service
Home service > Her groups
Home service > hot:cooking: first 25
Home service > hot:cats: first 25
Home service > 48 more: first 25
Home service > Mixed list, 60 s
::

All 50 lists lie in memory, and all are asked at the same time. The mixed list is kept for one minute, so scrolling is quick.

## Votes that are not honest
::steps What the checker looks at
Speed | 500 votes in one minute for a post nobody has seen
Who | Accounts made yesterday, all from the same address
Pattern | The same 40 accounts always vote for the same person
What we do | The vote is accepted, but it does not count. We do not tell them, or they would try something else
::

## The whole picture
::flow Writing goes through the queue, reading comes from memory
App:c@0,1 | Door:lb@1,1
Post and answer service:s@2,0 | Posts, answers:db@3,0
Vote service:s@2,1 | Votes:db@3,1
Home service:s@1,2 | Hot lists, trees:cache@2,2 | Sorter:w@3,2
App > Door
Door > Post and answer service
Door > Vote service
Door > Home service
Post and answer service > Posts, answers
Vote service > Votes
Votes > Sorter
Home service > Hot lists, trees
Sorter > Hot lists, trees
::

## When something fails
| What breaks | What happens |
|---|---|
| Redis with the hot lists | The lists are made again from posts and votes. Until then "new" still works, it comes from the database |
| The sorter | Votes are stored, the lists stand still for a while |
| A counter is wrong | Every night the votes are counted again from the rows |
| One post is opened by everybody | The ready tree is copied into the memory of each server, see [hot keys](hot-keys.html) |

## The official words
| They say | It means |
| **Adjacency list, materialized path** | Each comment knows its parent, or its whole way down |
| **Hot ranking** | Many votes and young stands high. It sinks with age |
| **Denormalized counter** | The sum of votes, ready in the post |
| **Vote fraud** | Many accounts that belong to one person |
| **Subreddit** | One group with its own page |

!! "Votes are rows with the key post plus person. That makes them idempotent and lets people change their mind. The score is a cached counter."
!! "Hot is the logarithm of the votes plus a time bonus. It only changes on a vote, so I keep a sorted set per community."
!! "Comments store a materialized path. One range query returns a whole branch in display order."

?? Anna changes from "up" to "down". How does the score change?
By minus 2: her plus one disappears, and a minus one is added.
?? Why must "hot" not be calculated again every minute?
The time bonus depends on when the post was written, not on how late it is now. Newer posts simply start higher.
?? An answer has one vote, and it is positive. Why is it not on top with 100 percent?
One vote proves almost nothing. Careful counting says "at least 21%".
?? How do you get everything under one answer with one question?
Each row stores its path. All rows whose path starts with the path of this answer belong to it.
?? Why is a new post not copied into the box of every member?
All members see the same list of the group. One entry there is enough, and the lists are mixed when somebody opens the home page.
