title: REST: designing a good web API
sum: Give every thing an address, use the HTTP methods as verbs, and answer in a way nobody has to guess.
words: rest resource endpoint pagination cursor offset versioning idempotency key filtering error format hateoas nested status
---
**REST** is a style for web APIs. The idea: your system is full of **things** (users, orders, photos). Each thing has an address. The HTTP method says what you want to do with it. Because all REST APIs look alike, a new developer can almost guess yours.

## Things are nouns, methods are verbs
::stack A small shop as a REST API
cols: I want to | Method and address | Answer
{ip} See all books | `GET /books` | 200 + list
{ip} See book 7 | `GET /books/7` | 200 + the book, or 404
{app} Add a book | `POST /books` | 201 + where it is
{tcp} Replace book 7 | `PUT /books/7` | 200
{eth} Change its price | `PATCH /books/7` | 200
{hot} Delete it | `DELETE /books/7` | 204
{ip} See the reviews of book 7 | `GET /books/7/reviews` | 200 + list
::

| Not like this | Like this | Why |
| `GET /getBook?id=7` | `GET /books/7` | The method already says "get" |
| `POST /books/7/delete` | `DELETE /books/7` | There is a method for it |
| `GET /book/7` and `GET /books` | `/books` for both | One plural name for one kind of thing |
| `/users/3/orders/9/items/2/book` | `/books/7` | More than two levels is hard to use |

> note: What about actions that are not things?|"Cancel this order" is a verb. Two good ways: make it a thing, `POST /orders/9/cancellation`, or change the state, `PATCH /orders/9` with `{"status": "cancelled"}`.

## Rules that make it REST
::stack The ideas behind it
cols: Rule | In simple words
{plain} Client and server are separate | The app and the server can change on their own
{plain} **Stateless** | Every request brings everything needed. The server remembers nothing between two calls
{plain} Can be cached | Answers say if and how long they may be kept
{plain} Same style everywhere | Addresses, methods and formats always work the same way
{plain} Layers | A proxy or CDN may stand in between, and nobody has to know
::

> note: A long word you may hear: HATEOAS|Strict REST also wants every answer to contain **links to what you can do next**, for example `"links": {"cancel": "/orders/9/cancellation"}`. Then a client only needs to know the first address. It is a nice idea, but few real APIs do it.

## One full example: creating an order
::seq From the cart to the order
App | API | Database
0>1: POST /orders, Idempotency-Key: k-551 || {"bookId": 7, "count": 2}
1: token valid? body correct?
1>2: insert the order
2>1: id 9
1+>0: 201 Created, Location: /orders/9 || {"id": 9, "status": "new", "total": 19.98}
0>1: GET /orders/9
1>0: 200 OK || the same order, whenever you ask
::

## Long lists: give them in pages
Never return a million rows. There are two ways to cut a list into pages.

### By counting (offset)
`GET /books?limit=3&offset=3` means: skip 3, give me 3.

::cells Page 2 with offset: the database reads and throws away what comes before
row Rows: 1:dim, 2:dim, 3:dim, 4:ok, 5:ok, 6:ok, 7, 8, 9
brace 0-2: read, then thrown away
brace 3-5: page 2
::

Easy, and you can jump to page 50. But two problems: for page 10,000 it reads and throws away 30,000 rows. And when somebody adds a row at the top while you are reading, everything shifts:

::cells A new row X comes in between page 1 and page 2: row 3 appears twice
row I read page 1: 1:ok, 2:ok, 3:ok, 4, 5, 6
row New row X: X:new, 1, 2, 3:hot, 4:ok, 5:ok
brace 3-5: page 2 = skip 3, take 3: row 3 again
::

### By a bookmark (cursor)
`GET /books?limit=3&after=3` means: give me 3 rows **after row 3**. With an index the database jumps there at once, and new rows do not disturb.

::cells Page 2 with a cursor: jump straight to the bookmark
row Rows: X:new, 1, 2, 3, 4:ok, 5:ok, 6:ok, 7, 8
ptr 3: bookmark: after row 3
brace 4-6: page 2, always right
::

| | Offset | Cursor |
| Jump to page 50 | Yes | No, only next and previous |
| Fast on late pages | No | Yes |
| Right while data changes | No | Yes |
| Good for | Small admin lists | Feeds, chats, big tables |

## Filter, sort, choose
Put wishes into the query, never into the path:

`GET /books?author=herbert&minPrice=5&sort=-price&fields=id,title`

Here `-price` means: highest first. Allow only sorting by columns that have an [index](indexes.html), or one request can slow down everybody.

## Errors a person can understand
Use the right status code, and always the same shape for the body.

::note One error format for the whole API
HTTP/1.1 422 Unprocessable Content || the code: your values are wrong
{ "error": { ||
    "code": "PRICE_TOO_LOW", || for the program: fixed, never translated
    "message": "Price must be above 0.", || for the person
    "field": "price", || where to look
    "requestId": "req_81hd2" || tell support this number, they find it in the logs
} } ||
::

> warn: Never do this|Status 200 with `{"success": false}`. Every tool in between thinks all is well: caches keep the error, and alarms stay silent.

## Safe to send twice
A POST may arrive twice when the network fails (see [HTTP](http.html)). With an **idempotency key** the second one does no harm.

::seq The same key brings the same answer
App | API | Key store
0>1: POST /payments, key k-77
1>2: k-77 new?
2>1: yes, new
1: take 20 dollars
1>2: save: k-77 = "201, payment 5"
1x>0: 201 Created || the answer gets lost
0=>1: POST /payments, key k-77 || try again
1>2: k-77 new?
2>1: no: "201, payment 5"
1+>0: 201 Created, payment 5 || no money is taken twice
::

## Two people change the same thing
Anna and Ben both open book 7 and both save. The second one would wipe out the first change without knowing. With a version stamp (**ETag**) the server notices.

::seq The second save is refused
Anna | API | Ben
0>1: GET /books/7
1>0: price 9.99, ETag "v1"
2>1: GET /books/7
1>2: price 9.99, ETag "v1"
0>1: PUT, If-Match: "v1", price 8.00
1+>0: 200 OK, now ETag "v2"
2=>1: PUT, If-Match: "v1", price 12.00
1=>2: 412 Precondition Failed || it has changed, read it again first
::

## Work that takes long
Do not let the client wait five minutes. Say "I started" and give an address to look at.

::seq 202 Accepted, then ask how it is going
App | API | Worker
0>1: POST /reports
1~>2: job in the queue
1=>0: 202 Accepted, Location: /jobs/31
0>1: GET /jobs/31
1>0: {"status": "running", "percent": 40}
2+>1: ready
0>1: GET /jobs/31
1+>0: {"status": "done", "result": "/reports/88"}
::

## Versions
`/v1/books` and `/v2/books` is the simplest way, and everybody understands it. Others put the version into a header. Whatever you choose: only make a new version for changes that **break** somebody.

> tip: Before you say it is done|Plural nouns. Right status codes. Pages for every list. One error format. Idempotency keys on POST. Login and limits. A version in the address. Docs (OpenAPI).

## The official words
| They say | It means |
| **Resource** | A thing with an address: /orders/42 |
| **Endpoint** | An address together with a method, for example GET /orders |
| **CRUD** | Create, read, update, delete |
| **Nested resource** | A thing inside another: /users/7/orders |
| **Filtering, sorting** | Choosing with words in the address: ?status=open&sort=date |
| **Optimistic locking (ETag, If-Match)** | A change is refused if somebody else was quicker |

!! I name things with plural nouns and let the HTTP method be the verb.
!! For feeds I use cursor pagination, because offset gets slow and shows doubles when data changes.
!! Every POST that costs money takes an idempotency key.

?? What is wrong with `POST /deleteUser?id=5`?
The verb is in the address. Better: `DELETE /users/5`.
?? Why does offset paging get slow?
The database must read and throw away all rows before the page. A cursor jumps to the place with an index.
?? What do you return for a job that takes ten minutes?
202 Accepted and an address where the client can ask for the status, or a webhook when it is done.
?? How do you stop two people from overwriting each other?
Send an ETag with the data and ask for it back in If-Match. If it no longer fits, answer 412.
