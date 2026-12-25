title: Designing the API in the interview
sum: From wishes to calls, in five minutes. With names, methods, codes, pages, double clicks, two people at once, long jobs and versions, all on one example.
words: api design interview rest endpoints resources nouns methods safe idempotent status codes pagination cursor idempotency key etag if-match optimistic concurrency reserve confirm 202 long running polling sse websocket rate limit 429 versioning authentication authorization
---
After the questions and before the large drawing you write down the calls. They are the contract: what goes in, what comes out.

::flow Its place in the talk
Ask:c@0,0 | Rough numbers:s@1,0 | API:hl@2,0 | The drawing:s@3,0
Ask > Rough numbers
Rough numbers > API
API > The drawing
::

Our example: **renting bikes** in a city. Find a bike near you, reserve it, ride, give it back, see old rides.

## 1. From wishes to nouns
::stack What are the things in this world?
cols: Wish | Thing (noun) | Call
{plain} See bikes near me | bikes | `GET /bikes?near=59.91,10.75`
{plain} Reserve one | reservations | `POST /reservations`
{plain} Start a ride | rides | `POST /rides`
{plain} Give it back | rides | `POST /rides/88/end`
{plain} See my old rides | rides | `GET /rides?limit=20`
::

Addresses are **nouns**, in the plural. The verb is the method (GET, POST ...).

::note Good and not so good
GET /bikes/17 || good
GET /getBike?id=17 || the verb is already in GET
GET /users/5/cities/2/bikes/17/rides/88 || too deep. GET /rides/88 is enough
POST /rides/88/end || not every wish fits create, read, change, delete. Then a small verb at the end is fine
::

## 2. Which style?
::stack One sentence is enough
cols: Style | Take it when
{good} **[REST](rest.html)** | Public or simple. The normal choice
{tcp} **[GraphQL](graphql.html)** | Many different screens want different pieces of the same data
{ip} **[gRPC](grpc.html)** | Between your own services, quick and strict
::

## 3. Methods: is twice the same as once?
::cells What happens if the same request comes again?
row Method: GET, PUT, DELETE, PATCH, POST
row Does it: read, replace, remove, change a part, create
row Twice is fine: yes:ok, yes:ok, yes:ok, depends:warm, no:hot
::

This matters because networks lose answers. The phone does not know whether the request arrived, so it sends it again. For `POST` you need a trick: a **number that the phone makes up** ([idempotency key](idempotency.html)).

::seq One reservation, even if the answer is lost
Phone | Server
0>1: POST /reservations, key k-51
1: makes reservation 300, notes k-51
1x>0: 201 (lost on the way)
0>1: POST /reservations, key k-51
1: k-51? I know that one
1+>0: 201, reservation 300
::

## 4. What goes where
::note POST /reservations
/reservations || the path: which thing
Authorization: Bearer eyJ... || a header: who I am
Idempotency-Key: k-51 || a header: so that twice is once
{ "bike": 17 } || the body: the data
::

::note GET /bikes?near=59.91,10.75&type=electric&limit=20
near, type, limit || the part after the "?": filters, order, how many
::

> warn: Never take the user from the body|`{ "user": 5, "bike": 17 }`: then everybody can reserve in the name of user 5. Who it is comes from the **login token**. And then check: may this user do this with this thing? ([Rights](rbac.html))

## 5. The answer in one number
::stack Who has to do something?
cols: Code | Meaning | Try again?
{good} **200, 201, 204** | Fine, created, fine and nothing to say | no need
{warm} **400, 422** | Your request makes no sense | No, change it first
{warm} **401, 403** | Who are you? / You may not | No
{warm} **404** | No such thing | No
{warm} **409** | Conflict: somebody was faster | Load again, then decide
{tcp} **429** | Too many requests | Yes, after the time in `Retry-After`
{hot} **500, 503** | My fault | Yes, with pauses
::

## 6. Long lists come in pages
Anna has 900 rides. Send 20, and a marker for the next 20.

::note A page with a marker (cursor)
GET /rides?limit=20 || the first 20
{ "rides": [...], "next": "r-880" } || and a marker
GET /rides?limit=20&after=r-880 || the next 20, exactly after that one
::

"Page 45" makes the database count through 880 rows first, and new rides shift everything. The marker does neither.

## 7. Two people change the same thing
::seq Only if nobody was faster
Anna | Server | Ben
0>1: GET /bikes/17
1>0: brakes: ok, version 6
2>1: GET /bikes/17
1>2: brakes: ok, version 6
2>1: PUT brakes: broken, if version is 6
1+>2: 200, now version 7
0>1: PUT brakes: ok, if version is 6
1=>0: 412: it is version 7 now, look again
::

In HTTP the version travels in `ETag` and `If-Match`. The database does the same in one line: `UPDATE ... WHERE id = 17 AND version = 6`.

## 8. First hold, then use
Walking to the bike takes some minutes. So there are two steps.

::lanes Reservation, with an end by itself
x: 0, 5 min, 10 min, 15 min, 20 min
lane Bike 17, Anna comes :: 0-1.4 held for Anna:warm; 1.4-4 ride:ok
lane Bike 18, Ben does not :: 0-2 held for Ben:warm; 2-4 free again:cool
mark 2: 10 minutes are over
::

The same works for concert seats and hotel rooms: **hold, then confirm**.

## 9. When it takes long
"Send me a report of all my rides as a PDF." That takes a minute. Do not keep the line open.

::seq Take it, give a number, let them ask
Phone | Server
0>1: POST /reports
1>0: 202, look at /reports/7
0>1: GET /reports/7
1>0: still working
0>1: GET /reports/7
1+>0: done, here is the link
::

## 10. When the server wants to say something
::stack The bike moves on the map
cols: Way | Direction | For
{plain} **Ask again and again** | Phone asks | Every 30 seconds is enough
{tcp} **[Long polling](long-polling.html)** | Phone asks, server waits with the answer | Simple, a few messages
{good} **[Server-sent events](server-sent-events.html)** | Server talks | The bike on the map
{ip} **[WebSocket](websockets.html)** | Both talk | Chat, games
::

## 11. Limits
Everybody may make, say, 100 requests per minute. After that: 429, and `Retry-After: 20`. ([How to count](rate-limiting.html))

## 12. Old apps live for years
::stack Which change breaks an old app?
cols: Harmless | Breaks it
{plain} A new call | Removing a call
{plain} A new field in the answer | Removing or renaming a field
{plain} A new optional filter | A new **required** field
::

For a breaking change you need a new version: `/v2/rides`. The old one stays until nobody uses it any more.

## All together
::note The bike API, as it would stand on the board
GET /bikes?near=..&limit=20 || public, may be a few seconds old
POST /reservations {bike} + key || login, 201 or 409 "somebody was faster"
POST /rides {reservation} + key || login, own reservation only
POST /rides/88/end {place} || login, own ride only
GET /rides?limit=20&after=.. || login, only my own
::

Five lines, five minutes. More detail only for the call that is the hard one: here the reservation.

## The official words
| They say | It means |
| **Resource, endpoint** | The thing, and the address where it is asked for |
| **Safe, idempotent** | Changes nothing, or changes nothing more the second time |
| **Status code** | 200, 201, 400, 401, 403, 404, 409, 429, 500 |
| **Cursor pagination** | Go on after the last one, not "page 7" |
| **Optimistic concurrency (ETag, If-Match)** | Save only if nobody was quicker |
| **Long running operation (202)** | "I have it", and an address to ask how far it is |
| **Backward compatible** | Old apps go on working |

!! The user comes from the token, never from the body.
!! POST gets an idempotency key, because phones send things twice.
!! For lists I use a cursor, because page numbers get slow and slip when new entries arrive.

?? Which methods can simply be repeated?
GET, PUT and DELETE. POST not, it needs an idempotency key.
?? 409 or 503: when does it help to send the same request again?
503, after a pause. 409 means that something has changed: load it again first.
?? How do you stop Anna from overwriting Ben's change?
Send the version along. The server only saves if it is still the same.
?? A call takes a minute. What do you answer?
202 and an address where the result can be asked for later.
?? You want to rename a field. What about old phone apps?
They would break. Add the new field beside the old one, or make a version 2.
