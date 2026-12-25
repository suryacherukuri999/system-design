title: Design a music service (like Spotify)
sum: Press play, and it plays, even in a tunnel. How the next song starts without a gap, how a playlist with 5,000 songs stays in order, and how a song on your phone can be locked and still be played.
words: design spotify apple music streaming audio song playlist offline download drm license royalty 30 seconds plays collaborative playlist fractional index ordering cdn prefetch gapless discover weekly recommendations
---
Songs are sent like [films](media-streaming.html): cut into pieces, in several sizes, through a [CDN](cdn.html). But music is used in another way.

::stack What is different from films
cols: | Films | Songs
{plain} Size | 2 GB for one evening | 4 MB for one song
{plain} How often? | mostly once | the same song 100 times
{plain} What comes next? | nobody knows | the next song of the list
{plain} Where? | on the sofa | in the tunnel, in the plane
{plain} Who gets the money? | agreed before | counted by each play
::

> ex: A record player that never lifts its needle|While one record plays, somebody already lays the next one under the needle. You never hear the hands.

## Rough numbers
::steps Many small songs
Plays | 150 million people × 20 songs a day | 35,000 per second
Data | × 4.2 MB per song, 13 PB per day | 1.2 Tbps
All songs | 100 million × 16 MB (all qualities) | 1.6 PB
::

Look at the last two lines. Each day we send eight times as much as we own. So the same files are sent again and again, and that is perfect for a cache.

## Anna presses play
::seq We decide, the CDN delivers
App | Play service | CDN city
0>1: song 77
1: has she paid? Allowed in her country?
1+>0: a link, valid for one hour
0>2: first piece, please
2+>0: 10 seconds of music
0: plays, and loads the rest
::

It should start in 0.2 seconds. So the app asks for the links **before** Anna presses: for the songs that are on the screen, and for the next ones in the list.

::lanes Song 2 is there before song 1 ends
x: 0:00, 1:00, 2:00, 3:00, 4:00, 5:00
lane Anna hears :: 0-3.5 song 1:ok; 3.5-5 song 2:ok
lane App loads :: 0-0.6 song 1; 2.8-3.4 song 2:cool
mark 3.5: no gap
::

And the phone can sleep in between: load, then switch the radio off for two minutes. That saves the battery.

## Which songs lie where?
A few songs are heard all the time, most of them hardly ever.

::bars Space for one quality
The hits (1%), 9 of 10 plays | 4 TB | 4 | good
All songs | 420 TB | 420
::

4 TB fit into **every** CDN city. The rest comes from the main store when somebody wants it, and then it stays for a while. A new album of a star is put into all cities the evening before.

And one more cache is the best of all: the **phone**. It keeps the songs Anna heard last. Her favourite song is loaded only once.

## A playlist stays in order
A list is not a big thing. But what happens if Anna puts a song between number 1 and 2 of 5,000?

::cells With 1, 2, 3 everything behind it must be renumbered
row before: 1, 2, 3, 4, 5
row after: 1, 2 new:cool, 3:hot, 4:hot, 5:hot, 6:hot
note: 4,999 songs get a new number because of one new song
::

::cells With gaps, only one row is written
row before: 1000, 2000, 3000, 4000
row after: 1000, 1500:cool, 2000, 3000, 4000
note: The next one in between gets 1250. If a gap is full, the list gets new numbers once
::

::tables The place is part of the key, so the list comes out sorted
[playlist songs] list, place, song, added by
soup & jazz, 1000, 77, Ben
soup & jazz, 1500, 912, Anna !ok
soup & jazz, 2000, 31, Cara
::

### Two people, one list
Anna is offline in the plane and adds a song. Ben deletes another one at home. If Anna's phone later sent its **whole list**, Ben's change would be gone. So phones send only **what changed**.

::seq Small changes fit together, whole lists do not
Anna's phone | List service | Ben's phone
0: offline: + song 912 at place 1500
2>1: - song 31
1: version 8
wait 1: Anna lands
0>1: + song 912 at 1500 (I know version 7)
1: version 9
1+>0: you missed: - song 31
1+>2: + song 912
::

## Music in the plane
Anna may keep songs on her phone, as long as she pays. So the files are **locked**, and the key has a date.

::seq The file alone is worth nothing
Phone | Licence service | CDN city
0>2: the songs of this list
2+>0: locked files
0>1: keys for this phone, please
1: has she paid? Fewer than 5 phones?
1+>0: keys, good for 30 days
--- in the plane
0+: key fits, music plays
--- 31 days without a connection
0!: key too old. Go online once
::

If Anna copies the file to a friend, it stays locked: the key only works on her phone. This is called **DRM**.

## Every play is money
The people who made the song are paid by the number of plays. So this counting must be right, not just nearly.

::flow From a tap to the money
App:c@0,0 | Events (Kafka):q@1,0 | Raw events:st@2,0
Checker:hl@1,1 | Plays per day:db@2,1
Money, once a month:w@2,2
App > Events (Kafka): start, stop
Events (Kafka) > Raw events
Events (Kafka) > Checker
Checker > Plays per day
Plays per day > Money, once a month
::

::tables What counts as a play?
[events] number, who, song, heard, counts?
a1, Anna, 77, 211 s, yes !ok
a2, Ben, 77, 12 s, no. Less than 30 s
a2, Ben, 77, 12 s, no. Seen before
a3, robot, 31, 31 s, no. 900 times today !hot
::

Each event has its own number, because a phone may send it twice, for example after the flight. And the raw events are kept. If the rules change or a mistake is found, everything can be counted again.

::bars The pot of one month: 100 million plays share 300,000 euros
Band A, 5 million plays | 15,000 € | 15000 | good
Band B, 200,000 plays | 600 € | 600
You, 1,000 plays | 3 € | 3
::

## "Made for you", every Monday
The [short video app](design-tiktok.html) must react within seconds. Here there is time: a list per week.

::flow Calculated at night, only read in the morning
All plays:st@0,0 | Who likes the same?:w@1,0 | 30 songs per person:db@2,0
Anna, Monday:c@0,1 | Home service:s@1,1
All plays > Who likes the same?
Who likes the same? > 30 songs per person
Anna, Monday > Home service
Home service > 30 songs per person: only read
::

"You both love these 50 songs. Ben also loves number 912, and you have never heard it." That is the whole idea (**collaborative filtering**). The lists of 500 million people are only 120 GB.

Finding a song by typing "bohemain rapsody" is the job of [search](search.html): it forgives wrong letters and puts famous songs first.

## The whole picture
::flow The music itself never goes through our services
App:c@0,1
CDN:cache@1,0 | Song store:st@2,0
Door:lb@1,1 | Play, licence service:s@2,1 | Songs, people:db@3,1
List service:s@1,2 | Playlists:db@2,2
Events (Kafka):q@1,3 | Checker:w@2,3 | Plays:db@3,3
CDN > App: music
Song store > CDN
App > Door
Door > Play, licence service
Play, licence service > Songs, people
Door > List service
List service > Playlists
App > Events (Kafka): heard
Events (Kafka) > Checker
Checker > Plays
::

## When something fails
The rule is: **the music must go on**.

| What breaks | What Anna notices |
|---|---|
| The recommendations | She sees last week's list, or the hits of her country |
| The search | "Try again soon". Her lists and songs work |
| The play service | Songs with a link that is still valid play on, and all downloaded songs |
| A CDN city | The app takes the next city |
| The counting | Events wait on the phone and in Kafka. Not one play is lost |

## The official words
| They say | It means |
| **Prefetch, gapless playback** | The next song is loaded early, so there is no pause |
| **Fractional index** | A song between 1 and 2 gets 1.5, so nothing else moves |
| **Royalty** | Money for each play, so the count must be right |
| **DRM licence** | The key for a locked song |
| **Offline cache** | Songs that are kept on the phone |

!! "The control path checks rights and returns a signed URL, the data path is the CDN. The hits are one percent of the songs and fit into every edge location."
!! "Playlist items have positions with gaps, so an insert writes one row. Clients send changes, not whole lists, so offline edits merge."
!! "Plays are money, so events carry an id, are kept raw, and count only after 30 seconds."

?? Why does the next song start without a gap?
The app knows the next song and loads it while the first one is still playing.
?? Anna puts a song between two others in a list of 5,000. How many rows are written?
One. The places have gaps, so the new song gets a number in between.
?? Why does the phone send changes instead of the whole list?
The whole list would delete what other people changed in the meantime. Small changes can be put together.
?? What stops Anna from giving a downloaded song to a friend?
The file is locked, and the key only works on her phone, for 30 days.
?? Why are the raw events kept after counting?
So everything can be counted again if a rule changes or a mistake was made.
