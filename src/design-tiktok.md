title: Design a short video app (like TikTok)
sum: One swipe, and the next film runs at once. How the app is always two films ahead, how ten are chosen out of 100 million, and how a film by an unknown person gets its chance.
words: design tiktok instagram reels youtube shorts short video for you feed recommendation candidate generation ranking two tower embedding cold start prefetch swipe watch time bloom filter
---
How a film is uploaded, converted into several sizes and sent through a [CDN](cdn.html) is in the [YouTube lesson](design-youtube.html). All that stays the same here. But two things are new:

::stack Not the same problem
cols: | YouTube | Short films
{plain} Who chooses? | You, from a list | The app. You only swipe
{plain} Next film | every 10 minutes | every 30 seconds
{plain} When must it start? | in a second or two | at once
{hot} So the hard part is | many large files | guessing right, and being ready
::

> ex: A waiter without a menu|There is no menu. The waiter puts a small plate in front of you. You eat it, or you push it away. After ten plates the waiter knows your taste better than you do.

## Rough numbers
::steps Mostly watching
Watching | 300 million people × 100 films a day | 350,000 per second
Data | 5 MB per film, 150 PB per day | 14 Tbps, all from the CDN
Uploading | 4 million films a day | 46 per second
Space | 25 MB for all sizes of one film | 100 TB per day
::

## At once means: already there
The app does not wait for the swipe. While Anna watches film 1, it loads the **beginning** of the next two.

::lanes The app is always two films ahead
x: 0 s, 5 s, 10 s, 15 s, 20 s, 25 s
lane Anna sees :: 0-2.4 film 1:ok; 2.4-3 2; 3-5 film 3:ok
lane It loads :: 0-0.5 1; 0.5-0.9 2:cool; 0.9-1.3 3:cool; 2.4-2.8 4:cool; 3-3.4 5:cool
mark 2.4: swipe
mark 3: swipe
::

Only the first two seconds are loaded, about 300 KB. If Anna closes the app, not much was wasted.

And another trick: the first two seconds of the 10 million most wanted films are only 3 TB. That fits into **every** CDN city. The rest of the film can come from further away, there is time now.

::seq The list is always full
App | Feed service | CDN city
0>1: give me ten films
1+>0: ten numbers with addresses
0>2: start of film 1, 2 and 3
2+>0: here
0: only three left in the list
0>1: ten more. She saw 1 to 7, for so many seconds
::

## Ten out of 100 million
No computer can look closely at 100 million films for each person. So it happens in steps: first quick and rough, then slow and exact.

::bars Each step throws most of them away
scale: log
All films | 100 million | 100000000
Rough choice | 2,000 | 2000 | warm
Close look | 100 | 100 | hot
Shown | 10 | 10 | good
::

::flow From many sources into one list
Liked by similar people:db@0,0 | Like the last ones:db@0,1 | Popular today:db@0,2
Rough choice:s@1,1 | Close look:hl@2,1
Mixer:s@2,2 | Ten films:ok@1,2
Liked by similar people > Rough choice
Like the last ones > Rough choice
Popular today > Rough choice
Rough choice > Close look: 2,000
Close look > Mixer: 100
Mixer > Ten films
::

### Rough choice: a map of tastes
Every film and every person gets a place on a map. Things that fit together lie close together. Finding the nearest points is quick, even among 100 million. How that works is in the lesson about [vector databases](vector-databases.html).

::map Anna stands between cooking and cats
size: 100, 52
px: 560
circle 46 27 15 [ok]: 
dot 46 27 [hot] b: Anna
dot 36 18 [ok]: 
dot 38 9: 
dot 32 22 [ok]: 
dot 28 12: 
dot 22 18: 
text 27 7 c: cooking
dot 58 32 [ok]: 
dot 56 38 [ok]: 
dot 66 38: 
dot 70 33: 
dot 64 44: 
text 76 41 l: cats
dot 82 10: 
dot 88 14: 
dot 78 16: 
dot 90 8: 
text 84 21 c: football
dot 14 40: 
dot 20 44: 
dot 10 46: 
text 24 47 l: cars
::

Two learning programs draw this map: one places people (by what they watched), the other places films (by picture, sound, words and who liked them). That is why it is called **two towers**. The films get their place in advance, once. Only Anna's place is calculated fresh.

### Close look: what will she do?
A bigger model guesses for each of the 2,000 films, **how likely** each reaction is. Each reaction has a weight.

::tables Which film first?
[guesses] film, to the end × 1, like × 5, share × 10, points
cooking tip, 0.60, 0.05, 0.01, 0.95
cat falls off, 0.30, 0.12, 0.04, 1.30 !ok
::

The first film: 0.6 + 0.25 + 0.1 = 0.95 points. The cat wins with 0.3 + 0.6 + 0.4 = 1.3.

> note: The strongest sign costs nothing|Few people press "like". But everybody watches or swipes. How long a film was watched says the most.

### Mixer: not five cats in a row
::cells The same films, better mixed
row Points say: cat, cat, cat, dance, cat, cook
row Anna sees: cat, dance, cat, new:cool, cook, cat
note: Never the same kind twice in a row, and one film nobody knows yet
::

The mixer also removes what she has already seen. Anna watches 36,500 films a year. As a list that is 292 KB per person, as a [Bloom filter](bloom-filter.html) only 46 KB. Once in a hundred times it is wrong and hides a film she has not seen. Nobody will ever notice.

## Learning within minutes
::flow The quick circle and the slow circle
App:c@0,0 | Events (Kafka):q@1,0 | All events:st@2,0
Feed service:hl@0,1 | Taste today:cache@1,1
Learning, every night:w@1,2
App > Events (Kafka): watched 28 s
Events (Kafka) > Taste today: seconds
Taste today > Feed service
Feed service > App: ten films
Events (Kafka) > All events
All events > Learning, every night
Learning, every night ~> Feed service: new model
::

The model itself is trained once a day. But Anna's last films are known to it after seconds. That is why the feed changes while she is still swiping.

### Somebody new
Nothing is known about Ben. So the first films are a test: one popular film from each big topic.

::cells After eight films we know a lot
row Film: cook, ball, cat, dance, joke, car, song, trip
row Watched: 3 s, 1 s, 28 s:ok, 2 s, 25 s:ok, 1 s, 9 s:warm, 2 s
note: Next come cats and jokes, and one more song to be sure
::

### A new film
And who watches a film by an unknown person? It gets a small audience first. If they like it, the circle grows.

::flow Every film gets its chance
New film:c@0,0 | Checked, 300 people:s@1,0
Did many watch to the end?:p@1,1 | Rarely shown:x@2,1
10,000 people:s@1,2 | Again so good?:p@1,3 | Stays there:x@2,3
Everybody:ok@1,4
New film > Checked, 300 people
Checked, 300 people > Did many watch to the end?
Did many watch to the end? > Rarely shown: no
Did many watch to the end? > 10,000 people: yes
10,000 people > Again so good?
Again so good? > Stays there: no
Again so good? > Everybody: yes
::

So the number of followers is not so important. "Checked" means: a program looks for forbidden things before anybody sees the film, and people decide the unclear cases.

## Counting views and hearts
350,000 views per second must not each change a row in the database. They are collected and added up, as in the lesson about [counting](counting.html).

## The whole picture
::flow Films come from the CDN, the choice comes from us
App:c@0,1
CDN:cache@1,0 | Film store:st@2,0 | Converters:w@3,0
Feed service:hl@1,1 | Rough choice:s@2,1 | Map of films:db@3,1
Events (Kafka):q@1,2 | Taste today:cache@2,2 | Learning:w@3,2
CDN > App: films
Film store > CDN
Converters > Film store
App <> Feed service: ten films
Feed service > Rough choice
Rough choice > Map of films
App > Events (Kafka): watched
Events (Kafka) > Taste today
Taste today > Feed service
Events (Kafka) > Learning
Learning > Map of films
::

## When something fails
| What breaks | What Anna notices |
|---|---|
| The close look is too slow | The rough order is taken. The feed is a bit less clever |
| The whole choice | Everybody gets the list "popular in your country", prepared every few minutes |
| Our door is unreachable | Three films are loaded, more are on the list. She can swipe on for a minute |
| A CDN city | The next city. The start takes a little longer |

## The official words
| They say | It means |
| **Candidate generation (retrieval)** | From millions of films to a few hundred |
| **Ranking** | A slower, better look at those few hundred |
| **Two tower model** | One list of numbers for you, one for the film. Near means good |
| **Exploration** | Now and then something new, to learn |

!! "The client prefetches the first seconds of the next two videos, so a swipe starts at once."
!! "Two stages: a cheap nearest neighbour search picks 2,000 candidates, then a heavy model ranks them by predicted watch time, likes and shares."
!! "New videos get a small test audience. That solves the cold start and gives unknown creators a chance."

?? Why does the next film start without any delay?
Its first two seconds were loaded while the film before was running.
?? Why are there two steps, rough and close?
A close look at 100 million films per person would take far too long. The rough step leaves 2,000 in a few milliseconds.
?? Which sign says most about Anna's taste?
How long she watches. Everybody gives this sign with every film, likes are rare.
?? How does the app avoid showing a film twice?
A Bloom filter per person remembers what was seen. It needs little space, and its rare mistakes only hide a film.
?? The model is trained at night. Why does the feed still react within seconds?
The model gets Anna's last films as fresh input each time. Only its inner weights are from last night.
