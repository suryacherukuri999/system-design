title: HTTP: how a browser and a server talk
sum: A request goes out, a response comes back. Both are plain text you can read. This lesson shows every line, every method and every kind of answer.
words: http request response methods get post put patch delete head options idempotent safe status codes 200 201 301 304 400 401 403 404 409 429 500 502 503 504 headers cookies cache etag cors
---
**HTTP** is the language of the web. The rules are simple: the client asks, the server answers, always in that order. One question (**request**), one answer (**response**).

> ex: In a restaurant|You give the waiter a slip: what you want to do ("order"), which dish, and notes such as "no onions". The kitchen sends back a plate with a note: "here you are", "we do not have that", or "sorry, the kitchen is on fire".

::seq One request, one response
Client (browser, app) | Server
0=>1: GET /books/7 || please give me book 7
1: find book 7
1+>0: 200 OK + the book || here it is
::

## A request, line by line
::note This is really what is sent
POST /books HTTP/1.1 || the **method** (what to do), the **path** (on what), the version
Host: api.shop.com || which website, because one server can hold many
Content-Type: application/json || the body below is JSON
Authorization: Bearer eyJhbGci... || who I am
Accept: application/json || please answer in JSON
Content-Length: 32 || how many bytes the body has
(blank) || an empty line: the headers end here
{"title": "Dune", "price": 9.99} || the **body**: the data itself
::

Every request has these parts: **method, path, headers, body**. GET requests normally have no body.

## A response, line by line
::note And this comes back
HTTP/1.1 201 Created || the version and the **status code**: how it went
Content-Type: application/json || the body is JSON
Location: /books/8 || where the new book now lives
Cache-Control: no-store || nobody may keep a copy of this answer
(blank) || an empty line again
{"id": 8, "title": "Dune", "price": 9.99} || the body
::

## The methods: what do you want to do?
The path names a **thing**. The method says what to do with it. These are the ones you will meet.

::stack Seven methods
cols: Method | Meaning | Example | Changes data?
{ip} **GET** | Read it | `GET /books/7` | No
{app} **POST** | Add a new one, or start an action | `POST /books` | Yes
{tcp} **PUT** | Replace all of it | `PUT /books/7` | Yes
{eth} **PATCH** | Change a part of it | `PATCH /books/7` | Yes
{hot} **DELETE** | Remove it | `DELETE /books/7` | Yes
{bits0} **HEAD** | Like GET, but only the headers | `HEAD /video.mp4` | No
{bits0} **OPTIONS** | What am I allowed to do here? | `OPTIONS /books` | No
::

### GET: read
::tables GET /books/7 changes nothing
[books] id, title, price
6, Emma, 7.00
7, Dune, 9.99 !ok
op the answer: 200 OK and row 7
[books after] id, title, price
6, Emma, 7.00
7, Dune, 9.99
::

Extra wishes go into the query: `GET /books?author=herbert&sort=price&page=2`.

### POST: add a new one
The server chooses the id.

::tables POST /books with { "title": "Ulysses", "price": 12.00 }
[books] id, title, price
6, Emma, 7.00
7, Dune, 9.99
op 201 Created, Location: /books/8
[books after] id, title, price
6, Emma, 7.00
7, Dune, 9.99
8, Ulysses, 12.00 !ok
::

### PUT and PATCH: replace all, or change a part
This is a favourite question. We send only a price, once with PUT and once with PATCH.

::tables PUT /books/7 with { "price": 5.00 } replaces the whole thing
[before] id, title, price
7, Dune, 9.99
op PUT: what I did not send is gone
[after PUT] id, title, price
7, NULL, 5.00 !hot
::

::tables PATCH /books/7 with { "price": 5.00 } changes only that field
[before] id, title, price
7, Dune, 9.99
op PATCH: the rest stays
[after PATCH] id, title, price
7, Dune, 5.00 !ok
::

So with PUT always send the complete thing.

### DELETE: remove
::tables DELETE /books/6
[books] id, title, price
6, Emma, 7.00 !hot
7, Dune, 9.99
op 204 No Content: done, and there is nothing to show
[books after] id, title, price
7, Dune, 9.99
::

### HEAD and OPTIONS: ask about it
- **HEAD** returns the same headers as GET, without the body. Handy to ask "how big is this video, and has it changed?" before downloading it.
- **OPTIONS** asks which methods are allowed. Browsers send it by themselves before some requests, see CORS below.

## Is it safe to send it twice?
On a bad network you never know: did the request get lost, or only the answer? So you want to send it again. Is that dangerous?

::seq The answer to a POST is lost, so the client repeats it
Client | Server
0>1: POST /orders
1: order 501 created
1x>0: 201 Created
wait 0: no answer. Try again
0=>1: POST /orders
1!: order 502 created: a double!
1>0: 201 Created
::

A method is **idempotent** when doing it twice leaves the same result as doing it once.

| Method | Safe (changes nothing) | Idempotent (twice = once) | Why |
| GET, HEAD, OPTIONS | Yes | Yes | Only reading |
| PUT | No | Yes | "Set it to this", twice, is still this |
| DELETE | No | Yes | Gone is gone |
| POST | No | **No** | Every call may add another one |
| PATCH | No | Not always | "Set the price to 5" yes, "add 1 to the stock" no |

> tip: Making POST safe to repeat|Send a unique number with the request, for example `Idempotency-Key: 8f1c...`. The server remembers it. If the same key comes again, it returns the first answer and does nothing new. Payment companies work like this.

## Status codes: how did it go?
The first digit tells you almost everything.

::stack Five families
cols: Starts with | Means | Whose turn is it?
{bits0} **1xx** | Wait, still going | Nobody's
{good} **2xx** | It worked | Nobody's
{tcp} **3xx** | Look somewhere else | The client goes there
{eth} **4xx** | **You** made a mistake | The client must change the request
{hot} **5xx** | **I** made a mistake | The server must be fixed. Trying again later may help
::

| Code | Name | When |
| 200 | OK | Normal answer |
| 201 | Created | POST made something new |
| 202 | Accepted | I will do it later, in the background |
| 204 | No Content | Done, nothing to show |
| 301 / 308 | Moved for good | The page has a new address, remember it |
| 302 / 307 | Moved for now | Go there this time only |
| 304 | Not Modified | Your saved copy is still good |
| 400 | Bad Request | I cannot understand this |
| 401 | Unauthorized | I do not know **who you are**. Log in |
| 403 | Forbidden | I know who you are, but you **may not** |
| 404 | Not Found | There is no such thing |
| 409 | Conflict | Somebody changed it before you, or it exists already |
| 422 | Unprocessable | I understand it, but the values are wrong |
| 429 | Too Many Requests | Slow down |
| 500 | Internal Server Error | My code crashed |
| 502 | Bad Gateway | The machine behind me answered nonsense |
| 503 | Service Unavailable | Overloaded or under repair |
| 504 | Gateway Timeout | The machine behind me did not answer in time |

::flow Which status should my server return?
Request arrives:t@0,0
Do I understand it?:s@0,1 | 400:bad@1,1
Do I know who you are?:s@0,2 | 401:bad@1,2
Are you allowed?:s@0,3 | 403:bad@1,3
Does the thing exist?:s@0,4 | 404:bad@1,4
Did my own code work?:s@0,5 | 500:bad@1,5
200, 201 or 204:ok@0,6
Request arrives > Do I understand it?
Do I understand it? > 400: no
Do I understand it? > Do I know who you are?: yes
Do I know who you are? > 401: no
Do I know who you are? > Are you allowed?: yes
Are you allowed? > 403: no
Are you allowed? > Does the thing exist?: yes
Does the thing exist? > 404: no
Does the thing exist? > Did my own code work?: yes
Did my own code work? > 500: no
Did my own code work? +> 200, 201 or 204: yes
::

## Headers worth knowing
| Header | Sent by | Says |
| Host | client | Which site on this server |
| Authorization | client | My proof of who I am |
| Content-Type | both | What kind of data the body is |
| Accept | client | What kind of answer I can read |
| Cookie / Set-Cookie | client / server | Small notes the browser keeps |
| Cache-Control | mostly server | Who may keep a copy, and how long |
| ETag / If-None-Match | server / client | Version stamp of the answer |
| Location | server | Where to go, or where the new thing is |
| Retry-After | server | Come back in so many seconds |

## HTTP forgets you: cookies remember
HTTP is **stateless**. The server treats every request as if it had never seen you. To stay logged in, the browser must show a note every time. That note is a **cookie**.

::seq Log in once, stay logged in
Browser | Server
0>1: POST /login (name and password)
1: check, make session "abc123", save it
1=>0: 200 OK, Set-Cookie: session=abc123 || please keep this note
0: saves the cookie for this site
0=>1: GET /cart, Cookie: session=abc123 || sent by itself every time
1: abc123 is Anna
1>0: 200 OK, Anna's cart
::

Being stateless is a big advantage for growing: any server can answer any request, as long as the note is there and the sessions are kept in a shared place.

## Not asking twice: caching
::seq First visit, and then "has it changed?"
Browser | Server
0>1: GET /logo.png
1>0: 200 OK, max-age=3600, ETag "v5" || keep it for an hour. Its version is v5
0+: within the hour: use my copy, no request at all
wait 0: the hour is over
0>1: GET /logo.png, If-None-Match: "v5" || I have v5. Still good?
1+>0: 304 Not Modified || yes. No picture is sent, only this line
::

- `max-age=3600`: use the copy for 3,600 seconds without asking.
- `no-cache`: you may keep it, but ask me every time before you use it.
- `no-store`: never keep it. For bank pages.
- `private`: only the browser may keep it. `public`: a CDN may keep it too.

## Why does the browser send OPTIONS first? (CORS)
A page from `shop.com` wants to call `api.other.com`. For your protection the browser first asks the other site whether that is allowed. This check is **CORS**, and the question is called a **preflight**.

::seq A preflight, then the real request
Page from shop.com | api.other.com
0~>1: OPTIONS /orders, Origin: https://shop.com || a page from shop.com wants to send a POST. OK?
1+>0: 204, Access-Control-Allow-Origin: https://shop.com || yes, that site may
0=>1: POST /orders
1>0: 201 Created
::

If the permission line is missing, the browser stops there and never sends the real request. The server is not broken, and tools like curl work fine, because only browsers do this check.

## Try it yourself
```bash
curl -v https://example.com              # shows request and response headers
curl -I https://example.com              # HEAD: only the headers
curl -X POST https://httpbin.org/post \
     -H "Content-Type: application/json" \
     -d '{"title": "Dune"}'
```

## The official words
| They say | It means |
| **Safe method** | It only reads and changes nothing: GET, HEAD |
| **Persistent connection (keep-alive)** | The same connection is used for many requests |
| **Payload** | The content in the body |

!! GET, PUT and DELETE are idempotent, POST is not, so for payments I add an idempotency key.
!! 4xx means the client must change something, 5xx means my side failed, and only 5xx and 429 are worth retrying.
!! HTTP is stateless, so any server can take any request. I keep sessions in a shared store such as Redis.

?? What is the difference between PUT and PATCH?
PUT replaces the whole thing, so fields you leave out are gone. PATCH changes only the fields you send.
?? 401 or 403?
401: I do not know who you are, please log in. 403: I know you, but you are not allowed.
?? What does idempotent mean? Give an example of each kind.
Doing it twice gives the same result as once. PUT price = 5 is idempotent. POST an order is not, it makes two orders.
?? How does a stateless protocol keep you logged in?
The browser sends a cookie or a token with every request, and the server looks up who it belongs to.
?? What does 304 save?
The body. The server only says "your copy is still good", so nothing large is sent again.
