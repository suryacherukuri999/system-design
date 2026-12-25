title: Nginx: the doorman of your servers
sum: One small program in front of everything. It opens the encryption, sends each request to the right server, keeps copies, stops too fast callers, and reloads without a break.
words: nginx engine x reverse proxy load balancer web server static files event loop epoll kqueue worker processes master process worker connections location block upstream proxy_pass keepalive buffering proxy_cache micro caching cache lock stale tls termination session resumption ocsp stapling http2 http3 rate limiting leaky bucket burst nodelay limit_req limit_conn retry-after keepalived vrrp virtual ip active passive active active graceful reload apache haproxy envoy cloud load balancer x-forwarded-for
---
Nginx (say "engine x") is a program that stands between the internet and your servers. Every request meets it first.

> ex: The front desk of a hotel|Nobody walks straight into the kitchen. The front desk checks who you are, tells you which room, hands you the daily paper at once because it is lying there, and politely stops the person who asks fifty times a minute.

It can have five jobs, one or all of them:

::flow One door, five jobs
Phones and browsers:c@0,1 | Nginx:hl@1,1 | Order servers:s@2,0 | User servers:s@2,1 | Files on its disk:st@2,2
Phones and browsers > Nginx: https
Nginx > Order servers
Nginx > User servers
Nginx > Files on its disk
::

::stack The five jobs
cols: Job | What it does
{plain} File server | Hands out pictures, styles and scripts straight from the disk
{tcp} [Reverse proxy](proxies.html) | Takes the request and passes it on. The servers behind stay hidden
{ip} [Load balancer](load-balancers.html) | Shares the requests between several equal servers
{app} Gate | Opens the encryption, checks the entry, stops too fast callers
{good} [Cache](caching.html) | Keeps finished answers and gives them again
::

## Why it can serve so many at once
Old web servers gave every visitor an own helper (a process or thread). With 10,000 visitors that is 10,000 helpers, and most of them only wait for a slow phone.

Nginx has only **a few workers, one per processor core**. A worker never waits. It asks the operating system: "Which of my connections has something for me?", does that tiny piece of work, and takes the next one. This is called an *event loop*.

::lanes One worker, three visitors
x: 0 ms, 1 ms, 2 ms, 3 ms, 4 ms, 5 ms, 6 ms
lane Worker :: 0-1 Anna:ok; 1-2 Ben; 2-3 Cara:cool; 3-4 Anna:ok; 4-5 Cara:cool; 5-6 Ben
lane Anna :: 1-3 slow phone:dim
lane Ben :: 2-5 waits for server:dim
lane Cara :: 3-4 waits:dim
::

While Anna's phone is slow, the worker already helps Ben and Cara. So one machine holds many thousands of open connections with little memory.

> warn: Never let a worker wait|If one step takes long (a slow disk, a heavy script), **all** visitors of this worker wait. That is why Nginx passes real work on to other servers.

One **master** process reads the settings and starts the workers. This makes a nice trick possible:

::seq New settings without a break
Master | Old workers | New workers
0: check the new settings
0+>2: start with the new settings
2: take all new visitors
0>1: take nobody new
1: finish what you have begun
1+>0: done, we leave
::

Nobody is thrown out. Only very long connections (chat, large downloads) keep the old workers alive for a while.

## The way of one request
::steps From the door to the server
Which website? | By the name in the request (`Host`): shop.com or blog.com | `server`
Which rule? | By the path: `/api/`, `/images/`, everything else | `location`
May this one enter? | Address blocked? Too fast? Then the answer is 403 or 429 | `limit_req`
Do I have it already? | A file on the disk or a copy in the cache: answer at once | `root`, `proxy_cache`
Pass it on | Choose one of the servers, send, wait, give the answer back | `proxy_pass`
Write it down | Who, what, how long | `access_log`
::

A small settings file for a shop:

```
upstream orders {
    least_conn;
    server 10.0.0.1:8080;
    server 10.0.0.2:8080;
    keepalive 32;              # keep 32 connections open
}
server {
    listen 443 ssl;
    server_name shop.com;
    location /images/ { root /var/www; }
    location /api/    { proxy_pass http://orders; }
}
```

### What the server behind must be told
The server behind only sees Nginx, not Anna. So Nginx writes notes on the request:

::note Four notes for the server behind
Host || which website Anna wanted
X-Real-IP || Anna's address
X-Forwarded-For || the whole chain of addresses on the way
X-Forwarded-Proto || Anna came with https. Without it the server builds wrong links with http
::

### Three settings that everybody forgets
- **Keep connections open** (`keepalive`). A new connection to the server behind for each request costs time ([TCP](tcp-connection.html)).
- **Buffering.** The server gives its answer to Nginx in 100 ms and is free again. Nginx feeds the slow phone for the next 30 seconds. Switch this off for answers that arrive piece by piece ([server-sent events](server-sent-events.html)).
- **Time limits.** Connect: 2 to 5 seconds. Wait for an answer: 30 to 60 seconds. With [WebSockets](websockets.html), raise the limit, or a quiet chat is cut after 60 seconds.

> warn: Trying again is dangerous|If a server does not answer, Nginx can ask the next one. Good for reading. For "pay 50 dollars" it could pay twice, unless the request has a [key against repeats](idempotency.html).

## Who gets the next request?
::stack Choose by your traffic ([more](load-balancing-algorithms.html))
cols: Way | Good when
{plain} In turn (*round robin*), also with weights 5 : 3 : 2 | All requests are about equal
{good} Fewest open connections (`least_conn`) | Some requests take long, some are short
{tcp} By the visitor's address (`ip_hash`) | The same visitor must reach the same server. Bad when a whole office shares one address
{ip} By the page (`hash $uri consistent`) | Each server keeps its own copies. A new server moves only a part
::

If a server fails 3 times in 30 seconds (you set both numbers), the free version leaves it out for 30 seconds. It notices this only **from real requests**. Asking the servers regularly "are you well?" needs the paid version.

## Copies: even one second helps
::flow Answered from the copy, or fetched once
Visitors:c@0,0 | Nginx copy:cache@1,0 | Server:s@2,0
Visitors > Nginx copy
Nginx copy +> Visitors: HIT
Nginx copy ~> Server: only on a MISS
::

The start page of a shop is asked for 2,000 times per second. Keep it for **one second**:

::bars Requests that reach the server, per second
Without a copy | 2,000 | 2000 | hot
Copy for 1 second | 1 | 1 | good
::

Two switches make it safe:

::seq Lock and old copy
Anna | Nginx | Server | Ben
0>1: start page, the copy is just too old
1>2: one request only
3>1: start page
1+>3: here is the old copy, a new one is coming
2+>1: new page
1+>0: new page
::

- **Lock** (`proxy_cache_lock`): if there is no copy yet, only the first request goes to the server. The others wait for its answer.
- **Use old copies** (`proxy_cache_use_stale`): while the new one is fetched, and also when the server is down.

> warn: Never keep private pages|If Anna's order page is stored under `/orders`, Ben gets it too. So: requests with a login go past the cache. If a page exists in several languages, the language belongs to the name of the copy.

How to throw away a copy too early? The free version cannot delete a single one. So use short times, or a new address: `app.v2.js` instead of `app.v1.js` ([cache invalidation](cache-invalidation.html)).

## Open the encryption at the door
::flow The certificate lives in one place
Browser:c@0,0 | Nginx:hl@1,0 | Server 1:s@2,0 | Server 2:s@2,1
Browser +> Nginx: https
Nginx > Server 1: http
Nginx > Server 2: http
::

New certificate? Change it in one place. The heavy calculating happens here only ([HTTPS](https-tls.html)).

- Inside, the data is not encrypted. If you do not trust your own network, encrypt again on the way to the servers.
- **Known visitors get in faster:** Nginx remembers the agreed keys, so a visitor who comes back saves one round trip (about 50 ms).
- With one line you switch on [HTTP/2 and HTTP/3](http-versions.html): many files over one connection.
- Free certificates that renew themselves (Let's Encrypt) are enough for most.

## Stop those who are too fast
Nginx uses a bucket with a hole ([rate limiting](rate-limiting.html)). For example: 10 per second, and a bucket for 20 more.

::stack 31 requests arrive in one moment
cols: Setting | What happens
{hot} Only `rate=10r/s` | One goes through, 30 get "429 too many"
{plain} plus `burst=20` | One goes through, 20 wait in line (the last one 2 seconds), 10 get 429
{good} plus `nodelay` | 21 go through at once, 10 get 429. Then the bucket must drain first
::

::bars Different doors, different limits
Login, against guessing passwords | 5 per minute | 1 | hot
Search | 10 per second | 5 |
Reading products | 100 per second | 50 | good
::

Tell the caller when to come back: `Retry-After: 60`. You can also limit the open connections per visitor, or the speed of a download.

> warn: Each Nginx counts alone|With 5 of them, a visitor may get 5 times the limit. For an exact number, count together in [Redis](redis.html).

## If the doorman falls ill
::flow Two ways to have more than one
Shared address:p@0,0 | Nginx A:hl@1,0 | Nginx B:x@2,0
Cloud balancer:lb@0,1 | Nginx 1:s@1,1 | Nginx 2:s@1,2
Shared address > Nginx A
Nginx A ~> Nginx B: still alive
Cloud balancer > Nginx 1
Cloud balancer > Nginx 2
::

- **One works, one waits.** Both share an address. If A is silent, B takes the address within seconds (*Keepalived*). Half of the machines do nothing.
- **All work.** A load balancer of the cloud stands in front and leaves out sick ones. Today the usual way.

How much can one do? That depends on what is short: the network for files, the processor for encryption, open connections for chat. Measure it with your own traffic.

## Nginx or something else?
::stack The neighbours
cols: Product | Take it when
{good} Nginx | Files, passing on, copies, encryption, all in one
{plain} Apache | Old PHP sites, or settings per folder (`.htaccess`) for many small customers
{tcp} HAProxy | Only load balancing, but very good: health questions and numbers included. No files
{ip} Envoy | Many small services that talk to each other ([service mesh](service-mesh.html)), gRPC, settings changed by program
{app} Cloud balancer | You want no machine of your own. It grows by itself, but has fewer possibilities
::

Not for Nginx: your business rules ("may Anna give a discount?"). They belong in your code.

## The official words
| They say | It means |
| **Event loop (epoll, kqueue)** | One worker looks after thousands of connections |
| **Master process, worker process** | One that leads, and one for each core |
| **TLS termination** | The lock is opened here |
| **Session resumption, OCSP stapling** | Two tricks for a quicker lock |
| **limit_req, limit_conn** | How many calls a second, and how many connections |
| **VRRP (virtual IP)** | A second machine takes over the address |
| **Active passive, active active** | One waits, or both work |
| **Graceful reload** | New rules without losing a connection |

!! I put Nginx, or a managed balancer, at the edge. It ends TLS, routes by path, limits per client and serves static files.
!! For the hot home page I use a one second micro cache with a lock, so the backend sees one request per second instead of thousands.
!! The limits are per instance. If the quota must be exact, I count in Redis.

?? Why can a few workers serve 10,000 connections?
They never wait. The system tells them which connection has something to do, and they do only that small piece.
?? The server behind sees only the address of Nginx. How does it learn the visitor's address?
From the notes that Nginx adds: X-Real-IP and X-Forwarded-For.
?? What does a cache of only one second bring?
For a page that everybody wants, thousands of requests become about one per second. For pages that are all different it brings nearly nothing.
?? burst with and without nodelay?
Without: the extra requests wait in line. With: they go through at once, and only what is above the bucket is refused.
?? How do you change the settings without losing visitors?
Reload: new workers take the new visitors, old workers finish their work and then leave.
