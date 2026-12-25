title: What is an API?
sum: An API is a menu: it says what there is, how you order it, and what comes to your table. One call step by step, and what makes a good one.
words: api endpoint request response json protobuf contract version public private partner documentation openapi curl status code library operating system
---
An **API** (application programming interface) is how one program asks another one for something. It is an agreement: *these are the questions I understand, and this is how my answers look.* How the work is done inside stays hidden.

> ex: The menu in a restaurant|You do not go into the kitchen. You choose from the menu, in the words of the menu, and the plate comes back. If the cook is replaced, your order still works.

::flow The same API serves everybody
Phone app:c@0,0 | Website:c@0,1 | Partner company:x@0,2
API:hl@1,1
Orders code:s@2,0 | Database:db@2,2
Phone app > API
Website > API
Partner company > API
API > Orders code
Orders code > Database
::

You use APIs all day without seeing them. The weather app asks a weather service. The shop asks a payment company. "Sign in with Google" asks Google. And the word is older than the web:

| Kind of API | Who talks to whom | Example |
| Of a library | Your code calls other code in the same program | `list.sort()` in Python |
| Of the operating system | A program asks the computer | "open this file", "use the camera" |
| Of the web | A program asks another machine | `GET /v1/orders/42` |

In system design we nearly always mean the last one.

## One call, step by step
::seq The app wants to show order 42
Phone app | API | Orders code | Database
0>1: GET /v1/orders/42, and my key
1: who are you? may you? not too often?
1>2: order 42, please
2>3: look it up
3+>2: the row
2+>1: only the fields that belong outside
1+>0: 200, {"id": 42, "status": "paid"}
::

The app sees two of these seven steps. That is the point: tomorrow the team can take another database, and no app notices.

## What a request and an answer are made of
::stack Four parts each
cols: Part | In the question | In the answer
{tcp} First line | `POST /v1/orders` : what, and where | `201 Created` : how it went
{ip} Headers | Who I am, which format I send | Which format this is, how many calls are left
{app} Body | `{"book": 7, "count": 1}` | `{"id": 43, "status": "new"}`
{eth} In the address | `?page=2&sort=price` | nothing
::

Every word of this is explained in [HTTP](http.html).

## What belongs to an API
::note Everything the other side must know to use it
GET /v1/orders/42 || the **endpoint**: what can be asked, and where
Authorization: Bearer ... || who may ask
{"id": 42, "status": "paid"} || how the answer looks (its **schema**)
404, 429, 500 || what the errors look like
100 calls per minute || the limits
v1 || the version, so that old apps keep working
::

## The same data, two ways to write it
::stack JSON (text) and Protobuf (binary)
cols: | JSON | Protobuf
{plain} Looks like | `{"id": 42, "name": "Anna"}` | `08 2A 12 04 41 6E 6E 61`
{plain} Size here | 26 bytes | 8 bytes
{plain} Can a person read it? | Yes | No, you need the schema
{plain} Speed | Good enough | Several times faster
{plain} Used by | REST, GraphQL | gRPC
::

## The kinds of web APIs
REST, GraphQL, gRPC, WebSocket, webhook: how each one works, and when to take which, is in [API styles](api-styles.html).

## Who may use it
| Kind | Who | What matters most |
| Public | Any developer in the world | Never break it, good docs, limits |
| Partner | Some chosen companies | Contracts, keys, webhooks |
| Internal | Your own teams | Speed, easy to change |

## Changing an API without breaking anybody
You cannot force people to update their app. So:
- **Adding** an optional field is safe. Old apps ignore it.
- **Removing** or **renaming** a field breaks them.
- For such a change make a new version, `/v2/orders`, and keep v1 alive for some months.

## What makes a good one
- **No surprises.** If orders are at `/orders/42`, then customers are at `/customers/7`.
- **Small.** What nobody needs is not in it. You can add later, but you can hardly take away.
- **Clear errors.** "email is missing" instead of "error 17".
- **Safe to repeat.** A lost answer must not lead to a second order ([idempotency](idempotency.html)).
- **Written down.** A description that people and tools can read (OpenAPI), with an example for every call.

## The official words
| They say | It means |
| **Request, response** | The question, and the answer |
| **Public, private API** | For everybody outside, or only for our own programs |
| **Payload** | The data in the body |
| **API key** | A secret word that says which program is asking |

!! An API is a contract: which questions I understand and what the answers look like. The inside can change, the contract cannot.
!! I only add optional fields, and I use a new version for changes that break clients.
!! Every public API needs four things from the first day: login, limits, clear errors, and a version.
?? What is an API in one sentence?
An agreement about which questions a program understands and what its answers look like.
?? Why is it good that the inside stays hidden?
You can replace the database or rewrite the code, and no client has to change.
?? Which change breaks old apps: a new optional field or a renamed field?
The renamed one. Old apps still look for the old name.
?? Name four things a request can carry.
Method and address, headers, a body, and parameters in the address.
?? What is different between a public and an internal API?
A public one can hardly be changed and needs docs, keys and limits. An internal one can be changed together with the teams that use it.
