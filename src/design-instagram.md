title: Design Instagram
sum: Photos go in, a start page comes out. How a photo travels without touching our servers, why four sizes of it are kept, and how search and likes work.
words: design instagram photo sharing upload presigned url thumbnail image sizes cdn feed hashtag search followers likes comments explore object storage people you may know
---
Instagram is a photo album that the whole world can leaf through. You post a photo, your followers find it on their start page, and they like it or write something below it.

How the start page is made has [its own lesson](design-news-feed.html). Here we look at what is special about **photos**: they are heavy, there are very many, and they should appear at once.

> ex: The newspaper and the printer|The editor does not carry the heavy photos around. The photographer sends them straight to the printer. The editor only gets a note: "photo 17, taken by Ben, goes on page 3".

## What should it do?

::stack Agree on this first
cols: What people can do | How well
{plain} Post photos and short videos, up to 10 at once | A posted photo is never lost
{plain} Follow people and see their posts on the start page | Opens in under 200 ms
{plain} Like and comment | Others may see it a few seconds later
{plain} Search for people and hashtags | A new post can be found within a minute
{good} The app is always there | An old start page is better than none
::

We leave out private messages, stories and advertising, and say so.

## Rough numbers

::steps The files are the heavy part
New posts | 80 million per day, 1,000 per second | 3,000 at the peak
Photos | 72 million × 1 MB | 72 TB per day
Videos | 8 million × 10 MB | 80 TB per day
Start pages | 400 million people × 10, 46,000 per second | 140,000 at the peak
::

That makes 55 PB of files per year. But what we know *about* a post (who, when, which text) is only about 500 bytes.

::bars One year of posts
scale: log
Photos and videos | 55 PB | 55000 | hot
Who, when, which text | 15 TB | 15 | good
::

The files are almost 4,000 times heavier than the data about them. So we build **two roads**.

::flow Heavy files go past our servers, not through them
Phone:c@0,0 | Post service:s@1,0 | Database:db@2,0
Object storage:hl@0,1 | CDN:cache@1,1 | Followers:c@2,1
Phone > Post service: text, date
Post service > Database: save
Phone +> Object storage: the photo
Object storage > CDN
CDN > Followers: the photo
::

## Posting a photo

The phone may not simply write into our [object storage](object-storage.html). It first asks for a **pre-signed address**: an address with a signature inside, good for exactly one file and only for a few minutes.

::seq Anna posts two photos
Anna's phone | Post service | Object storage
0>1: a new post with 2 photos
1: saves the post as "waiting"
1>0: post 901, and two addresses || good for 10 minutes
0>2: photo 1
0>2: photo 2 || both at the same time
2+>0: got them
0>1: post 901 is complete
1: looks if both files are really there
1+>0: thank you
::

Why this detour? At the peak 3,000 posts per second would push almost 6 GB per second through our servers, and these servers would do nothing with it but pass it on.

**The line breaks in the middle?** Videos are sent in pieces of a few megabytes. Only the missing piece is sent again. **Anna closes the app after the first photo?** Then the post stays "waiting" for ever, so a nightly job throws such leftovers away.

::flow The life of a post
Waiting:w@0,0 | Being prepared:w@1,0 | Visible:ok@2,0
Thrown away:bad@0,1
Waiting > Being prepared: files arrived
Being prepared > Visible: sizes ready
Waiting => Thrown away: after 1 day
::

## One photo becomes four

A small square on a profile page is 150 dots wide. Sending the full photo for it would be a waste of time and of the user's data plan. So workers prepare several sizes, once, right after the upload.

::flow The kitchen behind the restaurant
Queue:q@0,0 | Size worker:hl@1,0 | Post service:s@2,0
Object storage:st@1,1
Queue > Size worker: photo 901-1
Size worker > Post service: ready
Size worker <> Object storage: read 1, write 4
::

::bars The same photo in different sizes
scale: log
As it was sent | 1,000 KB | 1000 | hot
Full screen, 1080 wide | 250 KB | 250
Start page, 640 wide | 90 KB | 90
Small square, 150 wide | 8 KB | 8 | good
Blurred spot | 0.03 KB | 0.03 | good
::

The **blurred spot** is a nice trick: a description of the colours in 30 letters. It travels together with the text, so the place is never empty.

::lanes What Anna sees when a post scrolls into view
x: 0 ms, 100 ms, 200 ms, 300 ms
lane Text :: 0-3 there at once:ok
lane Picture :: 0-2 blurred spot:warm; 2-3 sharp photo:ok
::

> tip: Load before it is needed|While Anna looks at post 3, the app already fetches the photos of posts 4 and 5. That is why scrolling feels as if everything lived on the phone.

The same worker also asks a model whether the picture is forbidden. If it is not sure, a person looks at it.

## The data

::tables Files have their own table, because one post can have ten
[users] id, name
1, anna
2, ben
[posts] id, user, text, state
901, 2, Rain in Rome, visible
[files] post, nr, kind, place
901, 1, photo, 901-1
901, 2, photo, 901-2
[follows] who, whom, since
1, 2, 2026-05-01
::

In `files` we only write the **place**, not four addresses. The address is put together when needed: place + size, for example `901-1_640.webp`. If we want a fifth size one day, no row must be changed.

All this fits [PostgreSQL](postgres.html) well. 15 TB per year is too much for one machine, so we [divide it](sharding.html) **by user**: all posts of Ben live on the same machine. His profile page is then one question to one machine.

And how do we find post 901 without knowing whose it is? The post number tells us itself. Instagram really does it like this:

::cells The number of a post is made of three parts
row Post number: time:ok, machine:hot, counter:cool
row Bits: 41, 13, 10
note: Sorted by number means sorted by time
::

More about such numbers: [unique ids](unique-ids.html).

## The start page

In short: normal people's posts are put into the ready-made lists of their followers when they post. Posts of famous people are only fetched when somebody opens the app. Then both are merged.

::cells Anna opens the app
row Her ready list: 907:ok, 902:ok, 899:ok
row Famous people: 905:hot, 880:hot
row What she sees: 907:ok, 905:hot, 902:ok, 899:ok, 880:hot
note: The why and how is in the lesson about the news feed
::

These are only numbers. The texts come from a [cache](caching.html) with one single request for all 20 posts, the photos from the [CDN](cdn.html).

## Searching

People search for two things: names (`ann` should already find `anna`) and hashtags (`#rome`). Both are slow in a normal database, so a copy goes into a [search index](search.html).

::flow The index is filled from the side
Post service:s@0,0 | Kafka:q@1,0 | Index worker:s@2,0
Anna:c@0,1 | Search service:s@1,1 | Elasticsearch:hl@2,1
Post service > Kafka: new post
Kafka > Index worker
Index worker > Elasticsearch: write
Anna > Search service: #rome
Search service > Elasticsearch: look up
::

::cells What stands in the index
row #rome: 901:ok, 877, 850, 612, ...
row #rain: 901:ok, 640, 233, ...
row ann...: anna, annika, anne, ...
note: Hashtags point to posts, beginnings of names point to people
::

A hashtag like `#love` has billions of posts. Nobody scrolls that far. So for the big ones we keep only the newest 1,000 and the best 1,000. And the answer for a popular search stays in the cache for a minute.

## Likes: tapping twice counts once

::seq Anna taps the heart, and by mistake once more
Anna's phone | Like service | Database | Counter
0: the heart turns red at once
0>1: like 901
1>2: save "901, Anna", only if new
2+>1: it was new
1>3: 901: one more
0>1: like 901 || the second tap
1>2: save "901, Anna", only if new
2=>1: already there || the counter stays as it is
::

The heart turns red **before** the server has answered. If the server says no, the app takes the colour back. That is called an *optimistic* display.

The number below the photo may be some seconds old. But whether **you** have liked it must be right, so that is read from the table. A post of a star needs even more care: see [counting likes](design-likes.html).

Comments go into their own table, sorted by post and time. The first three stay in the cache together with the post, because everybody sees these three.

## People you may know

::flow Two friends of Anna follow Dev
Anna:hl@0,0 | Ben:c@1,0 | Dev:ok@2,0
Cara:c@1,1
Anna > Ben
Anna > Cara
Ben > Dev
Cara > Dev
::

"Whom do my friends follow, and I do not?" In a table that means joining `follows` with itself, millions of rows. A [graph database](graph-databases.html) walks along the lines instead. And it does not have to be fresh: we work it out once a day, at night, and store the answer.

## The whole picture

::flow One event, three listeners
Phone:c@0,0 | Gateway:lb@1,0 | Post service:s@2,0 | Posts:db@3,0
CDN:cache@0,1 | Feed service:s@1,1 | Kafka:q@2,1 | Size workers:s@3,1
Storage:st@0,2 | Lists:cache@1,2 | Index worker:s@2,2 | Search index:db@3,2
Phone > Gateway
Gateway > Post service
Post service > Posts: save
Post service > Kafka: new post
Gateway > Feed service
Kafka > Feed service
Kafka > Size workers
Kafka > Index worker
Feed service <> Lists
Index worker > Search index
CDN > Phone: photos
Storage > CDN
::

The post service only saves and says "there is a new post". Lists, sizes and search happen afterwards, each on its own. If one of them is slow, Anna does not notice.

## When something fails

| What happens? | What do we do? |
| The size workers are behind | Show the photo as it was sent for a while. It is heavier, but it is there |
| Search is down | Posting and the start page go on. Kafka keeps the news until search is back |
| A [CDN](cdn.html) place is down | The network sends people to the next one |
| Ben deletes a post | Mark it as deleted at once, tell the CDN to forget the photos, clean the lists later |
| A whole region is down | Files and database have a copy in a second region ([more](multi-region.html)) |

## The official words
| They say | It means |
| **Presigned URL** | A link that lets the phone upload the photo directly |
| **Fan out on write, on read** | Put it into every list, or collect it when somebody looks |
| **Thumbnail** | The small version of a photo |
| **Explore (recommendation)** | Photos from people you do not follow |

!! I separate two roads: the phone sends photos straight to object storage with a pre-signed address, and my servers only handle the small data about them.
!! After the upload one event goes to Kafka, and three independent workers make the sizes, fill the follower lists and update the search index.
!! I divide the data by user, and the post number contains the machine, so I find every post without a lookup table.

?? What is a pre-signed address?
An address with a signature in it. With it the phone may store exactly one file, and only for a few minutes.
?? Why are several sizes of each photo kept?
A small square needs 8 KB, the full photo 1,000 KB. The right size loads faster and saves data.
?? Why does the table of files hold only the place, not the full address?
Then a new size or another CDN does not force us to change any rows.
?? Anna taps the heart twice. Why does the counter go up only once?
"Post and person" is unique in the table. The second try is refused, and only a new entry changes the counter.
?? Why does search have its own index and not use the main database?
Searching beginnings of names and hashtags is slow there, and a search problem should never disturb posting.
