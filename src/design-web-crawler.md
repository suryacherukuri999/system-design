title: Design a web crawler
sum: A program that visits billions of web pages, never the same one twice, and stays polite. The heart of every search engine, and of the data for AI models.
words: design web crawler googlebot frontier politeness robots.txt bloom filter dedup simhash dns queue url normalization trap bfs scraping
---
## What should it do?
::stack Agree on this first
cols: What it does | How well
{plain} Start with some known pages, follow all links | 1 billion pages per month
{plain} Save the content of each page | Never disturb a website
{plain} Come back later: has it changed? | A crash must not lose anything
::

## Rough numbers
::steps Four sums
Pages per second | 1 billion / 30 days / 100,000 | about 400
At the peak | times 2 (to catch up after a bad day) | 800
Space | 1 billion × 100 KB, packed | 100 TB per month
Links found | 1 billion × 50 | 50 billion
::

400 pages per second is not so much. One page takes about 1 second (mostly waiting), so we need about 400 to 1,000 connections **at the same time**. That can be done with 10 machines that [never wait](computer-basics.html).

## The circle
::flow Round and round
List of addresses:q@0,0 | Loader:s@1,0 | Website:x@2,0
Known already?:hl@0,1 | Reader, finds links:s@1,1 | Pages:st@2,1
List of addresses > Loader
Loader <> Website
Loader > Reader, finds links
Reader, finds links > Pages
Reader, finds links > Known already?: links
Known already? +> List of addresses: only new ones
::

That is all. The interesting part is in the details.

## 1. Being polite
If 400 connections hit one small website at the same time, it breaks down. That would be an attack. So:

- Read `robots.txt` first. There the owner says what may not be visited.
- For each website only **one** request at a time, then a pause of a second or more.
- Say who you are, with an address for complaints.

How do you make sure of that, with 10 machines? Each website gets its **own small queue**, and each queue belongs to exactly one worker.

::flow One queue per website
New addresses:s@0,1 | Sorter by website:hl@1,1 | shop.com:q@2,0 | Worker 1:s@3,0
news.com:q@2,1 | Worker 2:s@3,1
blog.org:q@2,2
New addresses > Sorter by website
Sorter by website > shop.com
Sorter by website > news.com
Sorter by website > blog.org
shop.com > Worker 1
news.com > Worker 2
blog.org > Worker 2
::

::lanes Worker 2 uses the pause of one website for the other one
x: 0, 1 s, 2 s, 3 s, 4 s, 5 s
lane news.com :: 0-0.5 load:ok; 0.5-2 pause:dim; 2-2.5 load:ok; 2.5-4 pause:dim; 4-4.5 load:ok
lane blog.org :: 0.8-1.4 load:cool; 1.4-3 pause:dim; 3-3.6 load:cool; 3.6-5 pause:dim
::

## 2. What first?
The web is endless, our time is not. So in front of the queues there is a second sorting, by importance:

::stack Which page first?
cols: Sign | Example
{good} Many links lead to it | The start page of a newspaper
{tcp} It changes often | News: every 10 minutes
{eth} Near the start page | Three clicks deep is less important
{plain} Old and never changed | Once in three months is enough
::

## 3. Never the same page twice
50 billion links, most of them known already. A list of all addresses would need terabytes. A [Bloom filter](clever-structures.html) answers "surely new" or "probably known" with about 10 bits per address.

::bars Remembering 10 billion addresses
Complete list | 1,000 GB | 1000 | hot
Bloom filter | 12 GB | 12 | good
::

If it is wrong now and then, we miss a page. That does not matter here.

### Same page, different address
::note All of these are the same page
HTTPS://Shop.com/lamp || large letters in the name
https://shop.com/lamp/ || a slash at the end
https://shop.com/lamp?utm_source=mail || advertising marks
https://shop.com/lamp#reviews || a place inside the page
::

So first bring every address into **one** form: the name of the website in small letters, no advertising marks, nothing after `#`. (Only the name. In the part after it, `/Lamp` and `/lamp` may really be two pages.)

### Different address, same content
The same news text appears on 300 websites. A hash of the content finds exact copies. For "nearly the same" (only the date is different) there is a special hash in which similar texts get similar numbers (**SimHash**).

## 4. Traps
Some websites produce endless pages: a calendar with "next month" up to the year 9999.

- At most so many pages per website.
- At most 15 steps deep, and no endless long addresses.
- If the last 100 pages all looked the same, stop.

## 5. The small brakes
- **DNS:** each new website needs a [name lookup](dns.html). Keep the answers yourself.
- **Time limits:** after 10 seconds or 5 MB, give up.
- **Pages that are built by JavaScript:** they need a real browser, which is about 10 times slower. Only for the pages where it is worth it.

## If a machine dies
The queues are on disk ([Kafka](kafka.html) or a database), not only in memory. An address is taken off the list only when the page is **saved**. So after a crash some pages are loaded twice, but none is lost.

::seq First save, then tick off
Queue | Worker | Storage
0>1: shop.com/lamp
1: loads the page
1>2: save
2+>1: saved
1+>0: done, you may delete it
::

## Coming back
How often should we visit a page again? Look whether it had changed the last time:

::steps The rhythm finds itself
Changed since last time? | Come back in half the time
Not changed? | Come back in twice the time
Ask cheaply | `If-Modified-Since`: "304, nothing new" costs almost nothing
::

## The official words
| They say | It means |
| **URL frontier** | The queue of pages still to visit |
| **Politeness (robots.txt)** | Not too often to one site, and only where it is allowed |
| **URL normalization** | Many ways to write one address become one |
| **Content deduplication (SimHash)** | The same text at two addresses counts once |
| **BFS (breadth first search)** | First all near pages, then the farther ones |

!! The heart is a list of addresses with one queue per website, so I am polite and quick at the same time.
!! A Bloom filter tells me with little memory whether I know an address already.
!! An address is ticked off only when the page is saved. So a crash loses nothing.

?? Why does each website get its own queue?
So that only one worker visits it at a time and can keep a pause.
?? Why is a Bloom filter all right here?
Its only mistake is to call a new page "known". Then we miss one page, that does no harm.
?? What is a crawler trap?
A website that produces endless new addresses, for example a calendar without an end.
?? How do you find out that two pages have nearly the same text?
With a hash that gives similar numbers for similar texts, such as SimHash.
?? One page takes a second, you need 400 per second. How many at the same time?
About 400, with some reserve up to 1,000. They mostly wait, so a few machines are enough.
