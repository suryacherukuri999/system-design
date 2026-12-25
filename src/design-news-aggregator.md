title: Design a news page (like Google News)
sum: 40,000 newspapers write about the same storm. The reader wants to see it once, at once, and next to it the things only they care about.
words: design news aggregator google news apple news feedly rss crawler deduplication clustering stories simhash embedding breaking news trending freshness ranking websub polling
---
We do not write news. We visit newspapers, sort what we find, and send the reader to them. That sounds like a small [web crawler](design-web-crawler.html) plus a [news feed](design-news-feed.html). The interesting part lies in between.

::stack Agree on this first
cols: | Our choice
{plain} Sources | 40,000 newspapers and blogs
{plain} What we keep | Title, first lines, small picture, link. The text stays with the newspaper
{hot} The same story | is shown **once**, with "12 more papers"
{plain} How fresh? | Normal news after 5 minutes, big news after 1 minute
{plain} For whom? | Everybody gets an own page
::

> ex: A helpful neighbour|Your neighbour reads all papers in the morning. At breakfast you hear: "Three things matter today, and by the way, there is something about your football club." You do not hear the same thing 40 times.

## Rough numbers
::steps Little comes in, a lot goes out
Articles | 40,000 papers × 25 a day | 12 per second
Pages opened | 80 million people × 8 a day | 7,400 per second
On a big day | 10 times more, within minutes | 74,000 per second
Space | 1 million × 1 KB | 1 GB per day
::

Only 12 articles per second! So we have plenty of time to look at each one very closely. All the hard thinking is done **when an article comes in**, not when a reader asks.

## How often do we look?
::bars Visits per day
Everybody each minute | 58 million | 58 | hot
Each at its own pace | 1.5 million | 1.5 | good
::

The pace finds itself: something new, so come back sooner. Nothing new, so wait longer.

::cells The pause gets shorter or longer after each visit
row Found: new:ok, new:ok, nothing, nothing, new:ok
row Next visit in: 30 min, 15 min, 23 min, 34 min, 17 min
note: Half the pause after something new, one and a half times the pause after nothing
::

A visit is cheap. Most papers offer a short list of their newest articles (**RSS**), and our question is: "Anything new since 10:15?" The usual answer is an empty "no" (304). Some papers even call **us** when they publish (**WebSub**).

## The way of an article
::flow All the thinking happens here
Newspapers:c@0,0 | Collector:s@1,0 | Line (Kafka):q@2,0
Cleaner:w@2,1 | Topics:w@1,1 | Same story?:hl@0,1
Stories:db@0,2 | Topic lists:cache@1,2 | Search index:db@2,2
Newspapers > Collector
Collector > Line (Kafka)
Line (Kafka) > Cleaner
Cleaner > Topics
Topics > Same story?
Same story? > Stories
Topics > Topic lists
Cleaner > Search index
::

- The **cleaner** throws away menus and adverts and keeps title, time, picture.
- **Topics**: a small learning program says "weather, Sweden, traffic".

## The same story, other words
::steps Three sieves, the cheapest first
The same address? | We know this article already | a look in Redis
Nearly the same text? | Copied from a news agency | [MinHash](minhash.html), a few ms
The same meaning? | Other words, same event | [vectors](vector-databases.html), 30 ms
::

::bars How near is it to "Bridge in Lund closed after storm"?
Storm: Lund loses its bridge | 0.91 | 91 | good
Lund, traffic stands still | 0.78 | 78 | warm
Heavy rain in Oslo | 0.41 | 41
Cat wins beauty prize | 0.08 | 8
::

Above 0.85 and less than two days apart: the same story. If nothing is near enough, a new story begins.

::tree One story, many papers
Story 88: Bridge in Lund closed
  Daily News, 10:02 (shown)
  City Paper, 10:05
  Radio South, 10:06
  9 more ~
::

Which article stands in front? One from a trustworthy paper, with a good picture, and if possible the one that was first.

## What comes first?
News gets old quickly, like bread.

::plot What a story is still worth
x: hours since it was written
y: percent
xt: 0=0, 6=6, 12=12, 18=18, 24=24
yt: 0=0, 50=50, 100=100
line freshness [good]: 0 100, 3 71, 6 50, 9 35, 12 25, 18 12.5, 24 6
::

But fresh is not everything. Four things are added up. "Fresh" and "fits her" count 30% each, "good paper" and "many write about it" 20% each:

::tables Points for Anna, who loves cooking
[stories] story, fresh, fits her, good paper, many write, points
Bridge in Lund, 0.8, 0.2, 0.9, 0.9, 0.66 !ok
A new cookbook, 0.5, 0.9, 0.7, 0.1, 0.58
Football of last night, 0.1, 0.6, 0.8, 0.2, 0.41
::

Then the list is mixed, so the same paper or topic does not stand there three times in a row. And one story from outside her world is always in it.

## Something big happens
How does a machine notice that? Not by the words "breaking news", some papers write them every day. But by the **speed**: suddenly everybody writes about the same thing.

::plot New articles about the bridge, every 5 minutes
x: time
y: papers
xt: 0=9:50, 1=9:55, 2=10:00, 3=10:05, 4=10:10
yt: 0=0, 20=20, 40=40
line papers [hot]: 0 0, 1 0, 2 1, 3 14, 4 38
mark 3 14 al: alarm
::

Rule: at least 10 **different** papers, and ten times more than normal for this topic.

Now 80 million own pages are old. Must we throw them all away? No, because each page has two parts:

::flow One box for all, one list for each
Anna's page:c@0,1
Important now:hl@1,0 | For you:s@1,2
One list for everybody:cache@2,0 | Anna's own list:cache@2,2
Anna's page > Important now
Anna's page > For you
Important now > One list for everybody: 10 s old
For you > Anna's own list: 5 min old
::

The box "important now" is the same for everybody. It is **one** entry in the cache. So big news needs one change, and the next second everybody sees it.

Anna's own list is made when she opens the page: her 20 topic lists are mixed, as in the [forum](design-reddit.html). For people who always come at 7 o'clock it is made at 6:30.

## When everybody comes at once
On such a day ten times as many people come. But on such a day they also all want to read the same. So we make it simpler, step by step.

::stack The more people, the simpler the page
cols: How full? | What we send
{good} Normal | Own list for everybody, 5 minutes old at most
{plain} Busy | Own list, but up to an hour old. "Important now" stays fresh
{warm} Very busy | One list per country and topic
{hot} Nearly too much | The same page for all, straight from the [CDN](cdn.html)
::

## The whole picture
::flow Left the thinking, right the reading
Newspapers:c@0,0 | Collector:s@0,1 | Line (Kafka):q@0,2
Workers:w@1,2 | Alarm, by speed:hl@1,0
Stories, topic lists:db@2,2 | Important now:cache@2,0
Page service:s@3,1 | Readers:c@3,0
Newspapers > Collector
Collector > Line (Kafka)
Line (Kafka) > Workers
Workers > Stories, topic lists
Workers > Alarm, by speed
Alarm, by speed > Important now
Page service > Important now
Page service > Stories, topic lists
Readers > Page service
::

## When something fails
| What breaks | What happens |
|---|---|
| A newspaper does not answer | We come back later, each time after a longer pause |
| A worker | The article waits in Kafka, another worker takes it |
| The vector search | Doubles are not found for a while. Two cards instead of one, nothing worse |
| The own lists | The page shows "important now" and the lists of the country |

## The official words
| They say | It means |
| **RSS feed** | A list of the newest texts that a site offers |
| **Polling, conditional GET** | Ask again and again, and "only if it changed" |
| **Near duplicate (SimHash)** | The same news with a few other words |
| **Trending** | Rising fast, not only much read |
| **Freshness decay** | Points shrink with age |

!! "Only 12 articles per second come in, so all heavy work, like topics, clustering and embeddings, happens at write time."
!! "I group articles into stories: exact match first, then near duplicate hashing, then embedding similarity within a time window."
!! "The page has a shared block for breaking news and a personal list. So breaking news is one cache update, not 80 million."

?? Why does each newspaper get its own pace?
A big paper writes every few minutes, a small blog once a week. Asking all of them each minute would be 58 million visits a day, nearly all for nothing.
?? How do we see that "Storm: Lund loses its bridge" is the same story?
The two titles have hardly the same words, but nearly the same meaning. Their vectors lie close together.
?? How does the machine notice big news?
Many different papers write about the same story within minutes, far more than normal for this topic.
?? How do 80 million pages show the news a few seconds later?
The box "important now" is one shared entry. Only this one is changed.
?? What do we do when ten times as many readers come?
The pages get simpler: older own lists, then lists per country, then one page for all from the CDN.
