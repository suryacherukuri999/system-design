title: API styles: REST, GraphQL, gRPC, WebSocket, webhook
sum: Seven ways two programs can talk. What each one looks like, what it is good at, where it hurts, and how one system uses several at once.
words: api style rest graphql rpc grpc websocket webhook sse soap message driven overfetching underfetching n+1 polling choose comparison
---
An [API](what-is-an-api.html) is an agreement between two programs. But there are different **kinds** of agreement. You can order from a menu, you can keep a phone line open, or you can say "call me when it is ready".

> ex: Four ways to get news from a shop|You walk in and ask for one thing (REST). You hand over a list with exactly what you want (GraphQL). You keep the line open and both talk all day (WebSocket). You leave your number and they ring you (webhook).

## All kinds in one picture
There are only two questions behind all of them: *who starts the talk?* and *how many answers come?*

::stack Seven kinds of API
cols: Kind | The idea | Typical use
{app} **REST** | Things have addresses, HTTP methods act on them | Public APIs, web apps
{tcp} **gRPC** | Call a function on another machine | Between your own services
{ip} **GraphQL** | The client says exactly which fields it wants | Apps with many different screens
{eth} **WebSocket** | An open line, both sides talk any time | Chat, games, live editing
{eth} **SSE** | One question, then a stream of news from the server | Live scores, AI answers word by word
{bits0} **Webhook** | "Do not call us, we call you" | A payment has arrived
{plain} **SOAP** | Strict XML messages, with a contract | Old banks, offices, airlines
::

## One question, one answer: REST, gRPC, GraphQL
All three do the same job here: show order 42 with the customer's name.

::seq REST: ask for things by address
App | Server
0>1: GET /orders/42
1>0: {"id": 42, "customerId": 7, "total": 30, "items": [...], ...} || everything about the order
0>1: GET /customers/7
1>0: {"id": 7, "name": "Anna", "email": ..., ...} || everything about the customer
::

::seq GraphQL: one question that lists the wanted fields
App | Server
0>1: POST /graphql { order(id: 42) { total customer { name } } }
1>0: {"total": 30, "customer": {"name": "Anna"}} || exactly that, nothing more
::

::seq gRPC: like calling a function in your own code
Service A | Service B
0: orders.getOrder(id = 42)
0>1: small binary message over HTTP/2
1>0: small binary answer
0: order.total, order.customer.name
::

The details are in [REST](rest.html), [GraphQL](graphql.html) and [gRPC](grpc.html).

### Things or actions?
REST and gRPC think differently. REST gives names to **things** and has only a few verbs. RPC (remote procedure call) gives names to **actions**, like functions in code.

::stack The same shop, said in two ways
cols: You want to | REST: things | RPC, gRPC: actions
{plain} See an order | `GET /orders/42` | `getOrder(42)`
{plain} Make an order | `POST /orders` | `createOrder(...)`
{plain} Cancel it | `POST /orders/42/cancellation` | `cancelOrder(42)`
{plain} Feels like | A web address | A function in your own code
::

### Too much, or not enough
With REST the server decides what is in an answer. A small phone screen often gets too much (**over-fetching**) or must ask several times (**under-fetching**):

::bars What must travel to show "order 42, Anna, 30 euros"
REST: whole order + whole customer | 2 requests, 4,000 bytes | 4000 | hot
GraphQL: three fields | 1 request, 60 bytes | 60 | good
::

GraphQL pays for this freedom in other places: the server must defend itself against huge questions, it can easily ask the database a hundred times for one list (the "N + 1" problem), and normal web caches cannot help, because all questions go to the same address.

## News that comes by itself: WebSocket, SSE, webhook
With the three above, the client must ask. What if something happens later?

::seq WebSocket: both may talk at any time
Browser | Server
0>1: may we keep this line open?
1>0: yes
0>1: "hello"
1>0: "Anna is typing"
1>0: "Anna: hi!"
0>1: "how are you?"
::

::seq SSE: the server keeps sending
Browser | Server
0>1: GET /scores
1>0: 0 : 0
1>0: 1 : 0
1>0: 1 : 1
::

::seq Webhook: the other company calls your address
Your server | Payment company
0>1: when something happens, call https://shop.com/paid
wait 0: hours later
1=>0: POST /paid {"order": 42, "paid": true}
0+>1: 200 OK, got it
::

More in [real-time updates](realtime.html).

## SOAP, the older one
SOAP packs everything into XML with an envelope, a header and a body, and has a formal contract file (WSDL). It is long and strict. You will not choose it for something new, but you may have to talk to it.

```xml
<soap:Envelope>
  <soap:Body>
    <GetOrder><OrderId>42</OrderId></GetOrder>
  </soap:Body>
</soap:Envelope>
```

## Good at, and hard with
| Style | Good at | Hard with |
| REST | Simple, known by everybody, answers can be cached | Many different screens |
| GraphQL | Exactly the wanted fields in one request | Caching, protection against heavy questions |
| gRPC | Speed, strict types, streams between services | Browsers, reading messages with your own eyes |
| WebSocket | Both sides talk at once | Keeping a million lines open, coming back after a break |
| SSE | Very simple news from the server | Only one direction |
| Webhook | No useless asking | You must be reachable, check the sender, and accept repeats |

And one more way: programs that never speak directly, but put messages on a [queue](queues.html). The sender does not even know who reads them.

## One system, many styles
::flow A shop with an app, partners and its own services
Phone app:c@0,0 | Browser:c@0,1 | Payment company:x@0,2
API gateway:lb@1,0.5 | Hook server:s@1,2
Orders:s@2,0 | Payments:s@2,1 | Queue:q@2,2
Phone app > API gateway: REST
Browser > API gateway: GraphQL
Payment company ~> Hook server: webhook
API gateway > Orders: gRPC
API gateway > Payments: gRPC
Hook server > Queue
::

## Which one do I choose?
::flow A few questions lead you there
Must news arrive by itself?:hl@0,0
Do both sides send?:s@1,0 | WebSocket:ok@2,0
Is the receiver a browser?:s@1,1 | SSE:ok@2,1
Webhook:ok@2,2
Is it between my own services?:s@0,3 | gRPC:ok@2,3
Do many screens need different fields?:s@0,4 | GraphQL:ok@2,4
REST:ok@0,5
Must news arrive by itself? > Do both sides send?: yes
Do both sides send? > WebSocket: yes
Do both sides send? > Is the receiver a browser?: no
Is the receiver a browser? > SSE: yes
Is the receiver a browser? > Webhook: no, a server
Must news arrive by itself? > Is it between my own services?: no
Is it between my own services? > gRPC: yes, speed matters
Is it between my own services? > Do many screens need different fields?: no
Do many screens need different fields? > GraphQL: yes
Do many screens need different fields? > REST: no
::

Many systems use several at once: REST outside, gRPC inside, a WebSocket for the chat, webhooks for partners.

> tip: The short answer|Outside REST, inside gRPC, GraphQL when many screens differ a lot, a live connection only where something is really live, and a webhook when another company has news for you.

## The official words
| They say | It means |
| **Resource** | A thing with an address, for example an order |
| **N+1 problem** | One question for the list, then one more for every entry |
| **Service definition (.proto)** | The file from which gRPC makes the code for both sides |
| **Request-response, event-driven** | One asks and waits, or one tells and the others listen |

!! My default is REST outside and gRPC between my own services. I add a live connection only where people really see things change.
!! REST names things, RPC names actions. GraphQL lets the client name the fields.
!! With webhooks I check the signature, answer quickly, and expect the same message twice.
?? What do over-fetching and under-fetching mean?
Over-fetching: the answer has more than you need. Under-fetching: you need several requests to get everything.
?? Why is GraphQL harder to cache than REST?
All questions go to one address with different contents. With REST each thing has its own address, and caches work by address.
?? When is SSE enough, and when do you need a WebSocket?
SSE is enough when only the server sends news. A WebSocket is needed when both sides send often.
?? Why is gRPC quicker than JSON over REST?
Small binary messages, a fixed schema, and many calls at once over one HTTP/2 connection.
?? A payment company tells you hours later that the money arrived. Which style is that?
A webhook: they call your address when it happens.
