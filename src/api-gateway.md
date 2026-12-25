title: API gateway: one front door for all services
sum: The app knows one address. Behind it the gateway checks who you are, counts your requests, finds the right service and hides how the house is built.
words: api gateway routing authentication jwt rate limit aggregation protocol translation tls termination north south single point of failure kong apigee aws edge partial response header
---
The product page of a shop needs details, price, stock, reviews, pictures and ideas for more. That is six services. If the phone called all six itself, it would have to know six addresses, log in six times, and wait for six answers over a slow line.

> ex: The reception of a hotel|You do not walk through the hotel to find the cook, the cleaner and the bookkeeper. You go to the reception. They check who you are, know every department, and if the bookkeeper moves to another room, you never notice.

::flow Without a front door: the phone must know everybody
Phone:c@0,1
Products:s@2,0 | Reviews:s@2,1 | Orders:s@2,2
Phone => Products: address 1, login
Phone => Reviews: address 2, login
Phone => Orders: address 3, login
::

::flow With one front door
Phone:c@0,1
Gateway:hl@1,1
Products:s@2,0 | Reviews:s@2,1 | Orders:s@2,2
Phone > Gateway: one address
Gateway > Products
Gateway > Reviews
Gateway > Orders
::

## What goes wrong without it?
::stack Three troubles
cols: Trouble | Why
{hot} The phone knows too much | If "Reviews" is split into two services, all apps in the world must be changed
{hot} Everybody does the same work | 20 services check logins, count requests, write logs. Twenty times, slightly different
{hot} Six trips over a slow line | Inside the data centre a call takes 1 ms, from a phone 80 ms
::

## One request on its way
::steps What the gateway does, in this order
Unpack | End the encryption (TLS)
Who are you? | Check the token. Wrong: **401**, and the services never see it
Not too much? | Count the requests. Too many: **429**
Where to? | Look at the path and the method
Pass on | Add who it is and a number for this request, then call the service
Give back | Remove internal things, add headers, note the time
::

::seq A good and a bad request
Phone | Gateway | Orders
0>1: GET /orders/51, token of Anna
1: token is fine, 12 of 100 requests used
1>2: GET /51, user = 7, request id = ab12
2+>1: order 51
1+>0: 200 OK
0>1: GET /orders/51, no token
1=>0: 401, who are you?
::

## The map: which path goes where?
::tables The routing table
[routes] path, method, goes to
/products/*, GET, products service
/orders/*, any, orders service
/reviews/*, GET, reviews service version 2 !ok
/reviews/*, POST, reviews service version 1
op the phone does not notice when this table changes
::

So you can exchange a service, split it, or send 5% of the visitors to a [new version](canary.html), and no app has to be changed. This is also how an old system is [replaced step by step](strangler-fig.html).

## Checking who, and checking whether
The gateway checks **who** you are (is the token real, is it still valid?). It does this once, for all.

But **may Anna see order 51?** Only the orders service knows whose order it is. So this check stays there. If the gateway tried to know such things, it would need the whole business inside.

## Several answers in one
The phone asks once, the gateway asks several services at the same time and puts the answers together.

::lanes Six calls: from the phone, or from the gateway
x: 0, 100 ms, 200 ms, 300 ms, 400 ms, 500 ms
lane Phone, one after the other :: 0-0.8 1:hot; 0.8-1.6 2:hot; 1.6-2.4 3:hot; 2.4-3.2 4:hot; 3.2-4 5:hot; 4-4.8 6:hot
lane Phone, one call :: 0-1.1 all together:ok
::

And if Reviews is slow? Then the page comes **without** reviews. Better than no page.

> warn: Only for reading|Put together only things that you read. "Take the money, then lower the stock, then send" is a chain with rules. It belongs into a service, not into the front door.

## It can also translate
Outside JSON over HTTP, inside [gRPC](grpc.html). Old partners send XML, and the gateway turns it into JSON. The services speak only one language.

## What does not belong into it
::stack Doorman or manager?
cols: Yes, the doorman | No, that is the business
{plain} "/orders goes to the orders service" | "Above 500 euros there is a discount"
{plain} "This token is not valid" | "This order can still be cancelled"
{plain} "100 requests per minute" | "Order 51 belongs to Anna"
{plain} "Remove internal fields" | Writing into a database
::

If the gateway gets too clever, every team must change it for every little thing, and it becomes the bottleneck of the whole company.

## The price
- **It stands in every way.** If it fails, all is down. So run several copies, in several buildings, with a load balancer in front. It must remember nothing itself.
- **It costs a little time:** 1 to 10 ms for each request.
- One more thing to run and to keep up to date.

::flow Never only one
Phone:c@0,1 | Load balancer:lb@1,1
Gateway 1:hl@2,0 | Gateway 2:hl@2,2 | Services:s@3,1
Phone > Load balancer
Load balancer > Gateway 1
Load balancer > Gateway 2
Gateway 1 > Services
Gateway 2 > Services
::

## One for all?
Web, phone and partners want different things. Then several gateways, or one small helper per app, are better: [backend for frontend](backend-for-frontend.html).

::stack Three that are easily mixed up
cols: | Watches over | Knows about
{tcp} [Load balancer](load-balancers.html) | Copies of **one** service | Connections, who is alive
{hot} **API gateway** | Traffic from **outside** to all services | Paths, logins, limits
{ip} [Service mesh](service-mesh.html) | Traffic **between** the services | Encryption, retries, measuring
::

A large system uses all three. You do not build a gateway yourself: Amazon API Gateway, Kong, Apigee or NGINX are ready.

## When?
**Yes:** several services, and apps or partners from outside.
**No:** one program. A normal [reverse proxy](proxies.html) is enough.

## The official words
| They say | It means |
| **Authentication, authorization** | Who are you, and what may you do |
| **SSL termination** | The lock is opened here, inside it goes on without |
| **Request aggregation** | One call outside, several calls inside, one answer |
| **Protocol translation** | REST outside, gRPC inside |
| **North south, east west traffic** | In and out of the system, and between the services |
| **Single point of failure** | The one part that stops everything, so run several |
| **Kong, AWS API Gateway, NGINX** | Three that are often named |

!! The gateway is the single front door: it ends encryption, checks the token, limits, routes and hides the services behind it.
!! It asks who you are. Whether you may see this order is decided by the service that owns the order.
!! It is in every way, so I run several copies without memory and keep business rules out of it.
?? What are the usual steps in a gateway?
End the encryption, check who it is, count the requests, choose the service, pass on, and tidy the answer.
?? Why is one call through the gateway quicker than six from the phone?
The phone's line is slow. Inside the data centre the six calls take milliseconds and run at the same time.
?? The reviews service is slow. What should the gateway do?
Give the page without reviews after a short time limit.
?? Where do you check that Anna owns order 51?
In the orders service.
?? What is the difference to a load balancer?
A load balancer spreads requests over copies of one service. A gateway knows many services, checks logins and limits.
