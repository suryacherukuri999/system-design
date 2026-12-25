title: What happens when you open a website
sum: You type an address and press Enter. In under a second your computer does eight things. Here is each one, in order.
words: url browser dns tcp tls http request response render page load google
---
This is the best first lesson, because it touches almost everything else in this guide. Do not try to learn every word now. Just see the whole trip once. Each step has its own lesson later.

It is like ordering food by phone. You look up the restaurant's number, you call, they pick up, you say what you want, the kitchen cooks, and the food arrives. A website works the same way.

## The address, piece by piece
You type `https://shop.example.com:443/shoes?color=red#reviews`. Each piece tells the browser one thing.

::stack Every part of a web address (a URL)
cols: Piece | Its name | What it tells the browser
{app} https:// | Scheme | How to talk: HTTP, but locked (encrypted)
{tcp} shop.example.com | Host name | Which website, by name
{ip} :443 | Port | Which door on that machine. 443 is the normal one for https, so you never have to type it
{eth} /shoes | Path | Which page or thing you want
{bits0} ?color=red | Query | Extra details, as name=value pairs
{plain} #reviews | Fragment | Where to jump on the page. It stays in the browser and is never sent
::

## The eight steps
::steps From pressing Enter to seeing the page
Read the address | The browser splits it into the pieces above, and checks if it already has a fresh copy saved | 0 ms
Find the number | Computers find each other by number, not by name. **DNS** turns shop.example.com into something like 93.184.216.34 | about 20 to 40 ms
Open a connection | **TCP**: both computers say hello in three short messages | 1 round trip
Lock it | **TLS**: they agree on a secret key, so nobody in between can read anything | 1 round trip
Ask | The browser sends an **HTTP request**: "GET /shoes, please" | half a trip
The server works | It checks who you are, reads the database, builds the answer | about 50 ms
Answer | The **HTTP response** comes back: a status (200 OK) and the page | half a trip
Draw | The browser turns the text into the page you see, and asks for pictures, styles and scripts | about 200 ms
::

## Who is involved
Behind one web address there is a small team of machines. A big site has all of these. A small site may have just one server.

::flow The machines behind one web page
Your browser:c@0,0 | DNS:x@1,0
CDN:cache@0,1 | Load balancer:lb@1,1
Web server:hl@1,2 | Cache:cache@0,2 | Database:db@2,2
Your browser <> DNS: name to number
Your browser > CDN: get pictures
Your browser => Load balancer: get the page
CDN ~> Load balancer: if no copy
Load balancer > Web server: pick one
Web server > Cache: try here first
Web server > Database: then here
::

- **DNS** turns names into numbers, like the contacts in your phone.
- A **CDN** keeps copies of pictures and files close to you.
- A **load balancer** shares the visitors between many servers.
- The **web server** runs the site's own code.
- A **cache** keeps recent answers in fast memory. The **database** keeps everything for good.

## The same trip as a conversation
::seq Every message, in order
Browser | DNS | Server
0: Is it in my own cache? No
0>1: Where is shop.example.com?
1>0: 93.184.216.34
--- Open and lock the connection
0>2: SYN || hello?
2>0: SYN-ACK || hello, I hear you
0>2: ACK, and "let us use a secret key"
2>0: my certificate and my half of the key || proof that I am really shop.example.com
---+ From here on everything is encrypted
0=>2: GET /shoes || please send me this page
2: read the database, build the page
2=>0: 200 OK + the HTML
0: draw the page
::

## Where the time goes
Say the server is far away, and a message there and back takes 80 ms.

::lanes A first visit, with 80 ms per round trip
x: 0, 80 ms, 160 ms, 240 ms, 320 ms, 400 ms, 480 ms, 560 ms
lane Finding :: 0-0.5 DNS:warm
lane Connecting :: 0.5-1.5 TCP:warm; 1.5-2.5 TLS:warm
lane Asking :: 2.5-3 ask:warm
lane Server work :: 3-3.6 work:cool
lane Answer :: 3.6-4.1 back:warm
lane Drawing :: 4.1-6.6 the browser draws:new
::

Everything in the "travelling" colour (finding, connecting, asking, answer) is a message on its way. Together that is about 280 of the 530 ms: more than half of the wait is just **messages travelling**, not work. That is why so much of system design is about fewer trips and shorter distances.

## One page is many requests
The first answer is only the HTML: the words and the structure. While reading it, the browser finds links to more files and asks for those too.

::lanes The browser fetches many things, some at the same time
x: 0, 100 ms, 200 ms, 300 ms, 400 ms, 500 ms
lane HTML :: 0-1 page:ok
lane Style (CSS) :: 1-2 styles:cool
lane Script (JS) :: 1-2.4 script:cool
lane Pictures :: 1.2-2.6 photo 1; 1.3-3 photo 2
lane API call :: 2.4-3.6 GET /api/reviews:warm
mark 3: page looks ready
::

An ordinary page makes 50 to 100 requests. The script often calls an **API** to get live data, such as the reviews, and fills it into the page.

## How the browser draws it
::flow From text to pixels
HTML text:s@0,0 | Tree of elements (DOM):s@1,0
CSS text:s@0,1 | Tree of styles (CSSOM):s@1,1
Render tree:hl@2,0 | Layout:s@2,1 | Paint:ok@2,2
HTML text > Tree of elements (DOM): parse
CSS text > Tree of styles (CSSOM): parse
Tree of elements (DOM) > Render tree: join
Tree of styles (CSSOM) > Render tree: join
Render tree > Layout: where does each box go?
Layout > Paint: colour the pixels
::

A plain script tag stops this work until the script has been fetched and run, because the script may change the page. Pages feel faster when scripts load at the end or are marked `defer`.

## The second visit is faster
::stack What can be skipped next time
cols: Step | First visit | Second visit
{plain} DNS | asked over the network | remembered for a few minutes
{plain} TCP and TLS | two round trips | connection may still be open
{plain} Pictures and styles | downloaded | read from the browser's cache
{good} Total | about 0.5 to 1 second | about 0.1 to 0.2 second
::

## It broke. Which step?
| What you see | Step that failed | Likely reason |
| Server not found | 2, DNS | Wrong name, or no internet |
| Connection timed out | 3, TCP | Machine down, or a firewall |
| Connection refused | 3, TCP | Machine is up, the program is not |
| Your connection is not private | 4, TLS | Certificate is wrong or too old |
| 404 Not Found | 6, server | That page does not exist |
| 500 or 503 | 6, server | The site's code or a machine behind it failed |

!! When a page is slow, I first ask which step is slow: DNS, connecting, server work or drawing. Each has a different fix.
!! Most of the wait on a first visit is round trips, so I use a CDN near the user, keep connections open and send fewer files.
!! The HTML comes first, then the browser discovers styles, scripts, pictures and API calls.

?? Why does the browser need DNS at all?
People remember names, but networks deliver to number addresses. DNS turns the name into the number.
?? Which part of the web address is never sent to the server?
The fragment, the part after the # sign. The browser keeps it and uses it to jump to a place on the page.
?? A page takes 2 seconds, but the server says it answers in 50 ms. Where would you look?
At everything around the server: DNS, connection round trips, many or large files, and slow scripts in the browser.
?? Why is the second visit faster?
The address, the connection and most files are already there, so the browser skips those steps.
