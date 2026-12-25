title: Design a link shortener like TinyURL
sum: A long web address goes in, seven letters come out. How to make short codes that never collide, and how to answer 30,000 clicks per second.
words: design url shortener tinyurl bitly short link base62 counter hash collision redirect 301 302 custom alias expiry shorten link service
---
You have a very long web address and want to put it into a message or on a poster. A **link shortener** gives you a short one, like `sho.rt/kLPmUJb`. Whoever opens the short one lands on the long one.

> ex: The cloakroom ticket|You hand in a large coat and get a small ticket with a number. The number says nothing about the coat. But whoever shows the ticket gets exactly that coat back.

It is the most common first question in interviews, because it is small and still touches everything: numbers, [unique ids](unique-ids.html), [caches](caching.html) and databases.

## What should it do?

::stack Agree on this first
cols: What it does | How well
{plain} Make a short link from a long one | Two links never get the same code
{plain} Open the short one and land on the long one | In under 100 ms, for people everywhere
{plain} If wanted: your own word, like `sho.rt/party` | Taken words are refused politely
{plain} If wanted: an end date | After that date the link is dead
{good} Codes cannot be guessed | Nobody should walk through all links, one after another
::

We leave out accounts and click statistics, and say so. The most important sentence: **opening must always work**, even if making new links is broken for ten minutes. Millions of old links are printed on posters.

## Rough numbers

::steps Much more reading than writing
New links | 5 million per day | 60 per second, 300 at the peak
Clicks | 500 million per day | 6,000 per second, 30,000 at the peak
Kept for 10 years | 5 million × 3,650 days | 18 billion links
Room | 18 billion × 200 bytes | 3.7 TB
::

100 clicks for each new link. So this is a **reading** system: a [cache](caching.html) will do most of the work.

## Two calls are enough

::note The whole API
POST /links { "url": "https://...", "alias": "party", "ends": "2027-06-30" } || make a short link; alias and ends may be missing
201 Created { "short": "https://sho.rt/kLPmUJb" } || done
409 Conflict || this alias already belongs to somebody
GET /kLPmUJb || a person opens the short link
302 Found, Location: https://... || go there
404 Not Found, 410 Gone || never existed, or its time is over
::

::seq What happens on a click
Browser | sho.rt | example.com
0>1: GET /kLPmUJb
1: looks up the long address
1>0: 302, Location: example.com/a-very-long-page || Please go there
0>2: GET /a-very-long-page
2>0: the page || you hardly notice the detour
::

### 301 or 302?

Both send the browser on. The difference is what the browser remembers.

::stack Which answer do we send?
cols: Question | 301 Moved Permanently | 302 Found
{plain} The browser remembers it | yes, maybe for months | no
{plain} Work for our servers | less | every click comes to us
{hot} Link is changed, blocked or over | the browser still goes to the old place | works at once
{good} Our choice | only if a link can never change | yes
::

## How do we make the code?

We use 62 signs: 0 to 9, a to z, A to Z. That is called **Base62**. How long must a code be for 18 billion links?

::bars How many different codes are there?
scale: log
5 signs | 916 million, too few | 916 | hot
6 signs | 57 billion, a third would be used up | 56800 | warm
7 signs | 3.5 trillion, only 0.5% used | 3521614 | good
::

With 6 signs every third guess would hit a real link. With 7 it is one in 200. We take **7**.

### Way 1: squeeze the address (hash)

Run the long address through a hash function and take the first 7 signs. No counter is needed, but two different addresses can get the same 7 signs. Then you must look, notice it, change something and try again.

::seq A collision
Server | Database
0>1: save kLPmUJb for page A
1+>0: saved
0>1: save kLPmUJb for page B || a different page, the same code by chance
1=>0: refused, this code exists
0: adds a sign to the address, hashes again
0>1: save p3Xa90T for page B
1+>0: saved
::

### Way 2: count (our choice)

Give every link the next number, and write the number with 62 signs instead of 10. Numbers never repeat, so codes never collide.

::steps Link number 2,000,000 becomes "8oi4"
2,000,000 ÷ 62 | 32,258, rest 4 | last sign 4
32,258 ÷ 62 | 520, rest 18 | sign number 18 is i
520 ÷ 62 | 8, rest 24 | sign number 24 is o
8 ÷ 62 | 0, rest 8 | first sign 8
::

But who counts? If every server asks one counter for every link, that counter is a bottleneck. So each server takes a whole **block of numbers** at once.

::seq Each server has its own block
Server 1 | Counter (Redis) | Server 2
0>1: give me 1,000 numbers || INCRBY 1000
1>0: 2,000,000 to 2,000,999
2>1: me too
1>2: 2,001,000 to 2,001,999
0: hands out 1,000 codes without asking anybody
2: does the same
::

If a server dies, the rest of its block is lost. That does not matter: we have 3.5 trillion numbers. The counter itself has a [copy](replication.html). After a crash it starts a little higher, never lower.

### Neighbours must not look alike

Plain counting has one weakness: 8oi4, 8oi5, 8oi6. Whoever knows one link can open the next ones and read other people's documents. So we **mix** the number first: multiply it by a large secret number and keep the rest after dividing by 62^7. Each number still gets exactly one partner, so nothing collides.

::cells The same three links, before and after mixing
row Number: 2000000, 2000001, 2000002
row Plain code: 8oi4:hot, 8oi5:hot, 8oi6:hot
row Mixed code: kLPmUJb:ok, kNyiyKO:ok, kPhecMr:ok
note: The mixed ones say nothing about the next link
::

> warn: Mixing is not a lock|It stops people who simply count upwards. A link to something really private still needs a login behind it.

### Your own word

For `sho.rt/party` there is nothing to count. We only check: allowed signs, not one of our own words (`help`, `login`), and still free. The check and the saving must be **one step**, otherwise two people get the same word.

::seq Anna and Ben want the same word at the same moment
Anna | Database | Ben
0>1: save "party" only if it is free
2>1: save "party" only if it is free
1+>0: saved || 201 Created
1=>2: refused || 409, please take another word
::

## Where do the links live?

One table, and always the same question: "Which address belongs to this code?" No joins, no searching. That is the perfect case for a [key-value store](key-value-stores.html) such as [DynamoDB](dynamodb.html). For a small company, PostgreSQL is just as good.

::tables One row for each link
[links] code (key), long_url, made_at, ends_at
kLPmUJb, example.com/a-very-long-page, 2026-12-24, 2036-12-24 !ok
party, example.org/anna-turns-30, 2026-12-20, 2027-06-30
::

Dead links are deleted by the database itself some time after `ends_at`. It may take a day or two, so the server also looks at the date before it answers.

## Clicks: three nets before the database

30,000 clicks per second at the peak. But a few links get most of the clicks. So we put quick memories in front.

::flow The way of a click
Person:c@0,0 | CDN:cache@1,0 | Click servers:s@2,0
Redis:cache@2,1 | Database:db@1,1
Person > CDN: 1. click
CDN > Click servers: 2. not here
Click servers > Redis: 3. have it?
Redis ~> Database: 4. only if not
::

::bars Who answers 30,000 clicks per second?
CDN, near the person | 18,000 | 18000 | good
Redis | 11,400 | 11400 | good
Database | 600 | 600 | warm
::

How long may a copy stay? In Redis one day, in the [CDN](cdn.html) one minute. But never longer than the link itself lives:

::lanes This link ends at 15:00
x: 14:00, 14:30, 15:00, 15:30
lane Link :: 0-2 alive:ok; 2-3 over:hot
lane Copy, one day :: 0-2 answers:ok; 2-3 wrong:hot
lane Copy, right :: 0-2 kept only for the rest of its life:ok
mark 2: the end
::

If a link is found to be dangerous and gets blocked, we delete the copy in Redis and tell the CDN to forget it (**purge**). That is also why we said 302 and not 301.

**One link goes round the world?** One Redis machine would get all the questions for it. The CDN takes most of them, and every click server also keeps the hottest links for a few seconds in its own memory. More about this: [hot keys](hot-keys.html).

## The whole picture

::flow Making and opening are two separate services
Makes a link:c@0,0 | Load balancer:lb@1,0 | Make service:s@2,0 | Counter:cache@3,0
Database:db@2,1
Clicks a link:c@0,2 | CDN:cache@1,2 | Click service:hl@2,2 | Redis:cache@3,2
Makes a link > Load balancer
Load balancer > Make service
Make service > Counter: 1,000 numbers
Make service > Database: save
Clicks a link > CDN
CDN > Click service
Click service > Redis: 1. look
Click service ~> Database: 2. if missing
::

Two services, because they have different needs: the click service gets 100 times more work and must never stand still. It keeps nothing itself, so you can simply add servers.

**Against misuse:** limit how many links one person may make per minute ([rate limiting](rate-limiting.html)), and compare each address with a list of known bad pages, when it is made and again later.

## When something fails

| What happens? | What do we do? |
| The counter is down | Servers still have numbers for a while. Its copy takes over |
| Redis is down | Click servers ask the database directly, and let only a limited number through |
| One building is down | Servers, Redis and database stand in three buildings |
| The make service is down | No new links for a moment. All old links still work |

## The official words
| They say | It means |
| **Read heavy** | About a hundred clicks for one new link |
| **301, 302 redirect** | "It moved for ever" (the browser remembers), or "for now" (each click comes to us) |
| **Custom alias** | A short name that the user chooses |
| **Expiry (TTL)** | The day after which the link is dead |
| **Key generation** | How the short name is made without two being the same |

!! It is a reading system, 100 clicks for each new link. So a CDN and Redis answer 98% before the database is asked.
!! I count instead of hashing: servers take blocks of numbers from Redis, write them in Base62 with 7 signs, and mix them so that nobody can guess the next one.
!! I answer with 302, because then a blocked or changed link works correctly at once.

?? Why 7 signs and not 6?
With 18 billion links a third of all 6-sign codes would be used, so guessing would be easy. With 7 signs it is only 0.5%.
?? What is the weak point of taking the first 7 signs of a hash?
Two different addresses can get the same code. You must check for it and try again.
?? Why does each server take a block of 1,000 numbers?
So that it does not need to ask the counter for every single link. The counter is then no bottleneck.
?? What is lost if a server crashes in the middle of its block?
Only some unused numbers. No link is lost, and there are more than enough numbers.
?? How long may a copy of a link stay in the cache?
At most until the link's end date, and never longer than the normal time.
