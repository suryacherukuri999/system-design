title: CDN: a copy in a city near you
sum: Light needs time to cross the ocean. A CDN keeps copies in hundreds of cities, and it also protects your server.
words: cdn content delivery network edge pop origin anycast geo dns cache control max-age s-maxage immutable etag 304 purge versioned file name push pull origin shield signed url video streaming hls dash cloudflare akamai cloudfront
---
Your server stands in Dallas. A user in Delhi opens your page. Each question travels about 230 ms there and back, and a page needs many of them. You cannot make light quicker, but you can put a **copy near the user**. A **CDN** (content delivery network) is a company with servers in hundreds of cities that does this for you.

::flow Far away, or around the corner
User in Delhi#1:c@0,0 | Your server in Dallas#1:s@2,0
User in Delhi#2:c@0,1 | CDN server in Delhi:cache@1,1 | Your server in Dallas#2:s@2,1
User in Delhi#1 => Your server in Dallas#1: 230 ms, every time
User in Delhi#2 +> CDN server in Delhi: 10 ms
CDN server in Delhi ~> Your server in Dallas#2: rarely
::

Words: the CDN server is the **edge** (or point of presence, PoP). Your own server is the **origin**.

## The first one waits, the others do not
::seq A miss, then many hits
User 1 | CDN in Delhi | Origin in Dallas | User 2
0>1: photo.jpg?
1=>2: photo.jpg? || miss, 230 ms
2>1: here, keep it for a day
1>0: here it is
3>1: photo.jpg?
1+>3: here it is || hit, 10 ms
::

This way of filling is called **pull**: the CDN fetches a file when somebody wants it for the first time. With **push** you upload the files beforehand, for example a new game of 80 GB before the day it comes out.

## How do you get to the nearest one?
Two ways, and many CDNs mix them.

::flow Way 1: DNS gives a different address to everyone
User in Delhi:c@0,0 | DNS of the CDN:hl@1,0 | Address in Delhi:ok@2,0
User in Paris:c@0,1 | Address in Paris:ok@2,1
User in Delhi > DNS of the CDN: cdn.shop.com?
User in Paris > DNS of the CDN: cdn.shop.com?
DNS of the CDN > Address in Delhi
DNS of the CDN > Address in Paris
::

::flow Way 2: anycast. All cities have the same address, the network takes the shortest road
User in Delhi:c@0,0 | Delhi, 1.2.3.4:ok@1,0
User in Paris:c@0,1 | Paris, 1.2.3.4:ok@1,1
User in Delhi +> Delhi, 1.2.3.4: shortest road
User in Paris +> Paris, 1.2.3.4: shortest road
::

Anycast has a nice side effect: if one city dies, the roads change by themselves and lead to the next city.

## What goes onto a CDN?
::stack Three kinds of content
cols: Kind | Example | How long
{good} **Same for everybody, rarely changes** | Photos, videos, style, scripts | Days to a year
{tcp} **Same for everybody, changes** | News page, product list | Seconds to minutes
{hot} **Different for each person** | Your cart, your balance | Not stored. But the way to the origin is still quicker
::

You tell the CDN with a header what it may do:

::note The answer of your server
HTTP/1.1 200 OK ||
Cache-Control: public, max-age=60, s-maxage=600 || browser: 60 s, CDN: 600 s
ETag: "v7" || a fingerprint of this version
::

| Header | Means |
| `max-age=60` | May be kept for 60 seconds |
| `s-maxage=600` | The same, but only for shared caches such as a CDN |
| `private` | Only the browser may keep it, no CDN |
| `no-store` | Nobody may keep it |
| `immutable` | Will never change, do not ask again |

### Is my copy still good?
When the time is over, the file is often still the same. So the CDN only asks for the fingerprint, not for the file.

::seq 304: nothing new
CDN | Origin
0>1: photo.jpg, I have "v7"
1+>0: 304 Not Modified || a few bytes instead of 2 MB
0: good for another day
::

## How do you change a file?
Your new script is ready, but the CDN and a million browsers still hold the old one for a year.

::stack Two ways
cols: Way | How | Note
{good} **New name for each version** | app.3f9a.js becomes app.81bc.js | The best way. The page itself (short lifetime) names the new file
{eth} **Purge** | Tell the CDN to throw the file away | Takes seconds. Does not reach the browsers
::

::flow The page is young, the files are old
index.html, 1 minute:hl@0,0 | app.81bc.js, 1 year:ok@1,0
app.3f9a.js, 1 year:x@1,1
index.html, 1 minute +> app.81bc.js, 1 year: names the new one
index.html, 1 minute ~> app.3f9a.js, 1 year: before
::

## A second row behind the first
300 cities could each ask the origin once: 300 questions for one file. So there is a large cache in the middle, the **origin shield**.

::flow Only one question reaches the origin
Delhi:s@0,0 | Shield in Mumbai:cache@1,1 | Origin:hl@2,1
Chennai:s@0,1
Pune:s@0,2
Delhi > Shield in Mumbai
Chennai > Shield in Mumbai
Pune > Shield in Mumbai
Shield in Mumbai > Origin: once
::

## More than copies
| What | Why it is good |
| **TLS near the user** | The handshake takes 10 ms trips instead of 230 ms trips, even for pages that are not stored |
| **Open lines to the origin** | The CDN keeps connections open, so no new handshake over the ocean |
| **Protection** | An attack with millions of requests is spread over hundreds of cities and stopped there |
| **Smaller files** | Compresses text, turns photos into the right size and format |
| **Small programs at the edge** | Check a login or choose a language without asking the origin |

::lanes A page that cannot be stored, still quicker
x: 0, 230 ms, 460 ms, 690 ms, 920 ms
lane Without CDN :: 0-1 TCP:hot; 1-2 TLS:hot; 2-3 question and answer
lane With CDN :: 0-0.3 hello:ok; 0.3-1.3 question and answer
::

## Video
A film is not one file. It is cut into pieces of a few seconds, and each piece exists in several qualities. The player chooses the next piece by itself, depending on how quick the line is.

::cells The player changes the quality while you watch
row Seconds: 0 to 4:dim, 4 to 8:dim, 8 to 12:dim, 12 to 16:dim, 16 to 20:dim
row Quality: 480p:warm, 1080p:ok, 1080p:ok, 480p:warm, 1080p:ok
ptr 3: the train enters a tunnel
::

This is **adaptive streaming** (HLS or DASH). All pieces are normal files, so a CDN is perfect for them.

## Files that not everybody may see
A paid video must be quick, too. The origin gives the user a **signed link** that works only for a short time.

::seq The CDN checks the signature by itself
User | Your server | CDN
0>1: I want to watch film 7
1: has the user paid?
1>0: film7?until=18:30&sign=a91f
0>2: film7?until=18:30&sign=a91f
2: signature right, not 18:30 yet
2+>0: the film
::

## Four more things that people ask
### What counts as "the same file"?
The CDN looks at the whole address. `lamp.jpg?from=mail` and `lamp.jpg?from=news` are two files for it, and both are misses. So tell it which parts to ignore, and which to respect (for example the language).

::cells One picture, stored three times for nothing
row Before: lamp.jpg?from=mail:hot, lamp.jpg?from=news:hot, lamp.jpg?from=ad:hot
row After: lamp.jpg:ok
::

### Can it keep answers of an API?
Yes, if everybody gets the same one. Even **5 seconds** help: with 10,000 questions per second your server sees one every 5 seconds from each city. Answers that belong to one person stay out (`private`).

### Large files
For a video of 2 GB the player asks for pieces: "bytes 0 to 999,999, please". The CDN stores and serves the pieces, so you can jump to minute 40 at once.

### When your own server is down
You can allow the CDN to show the **old** copy in that case (`stale-if-error`). The page is a bit old, but it is there. The CDN also swallows most attacks, because it has more capacity than any attacker.

And watch these numbers: hit rate, requests that still reach your server, and how long people wait in each country.

## A small calculation
1 million users look at 50 photos of 200 KB each day. That is 10 TB per day. With 95% hits, your origin only has to send 0.5 TB.

::bars What your own server must send per day
Without a CDN | 10 TB | 10 | hot
With a CDN, 95% hits | 0.5 TB | 0.5 | good
::

## The official words
| They say | It means |
| **Geo routing** | Sending each user to a place nearby |
| **Versioned URL** | The version is in the name, like app.v2.js, so the old copy disturbs nobody |
| **Cloudflare, Akamai, CloudFront, Fastly** | Names of well known CDNs |

!! A CDN keeps copies near the users, takes the load from my servers and stops attacks early.
!! Files get a new name for each version and may be kept for a year. The HTML page has a short lifetime.
!! For private files I use signed links with a time limit.

?? The CDN has not seen a file yet. What happens?
It fetches the file from the origin, keeps a copy, and gives it to the user. Only the first user waits.
?? How do you bring a new version of a script to all users at once?
Give it a new file name and let the page point to it.
?? What is the difference between max-age and s-maxage?
max-age is for the browser and all caches, s-maxage only for shared caches such as the CDN.
?? Does a CDN help for a page that is different for each user?
Yes, a little: the handshake happens near the user, and the line to the origin is already open.
?? What is anycast?
Many places in the world share the same IP address, and the network leads each user to the nearest one.
