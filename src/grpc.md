title: gRPC: calling a function on another machine
sum: It looks like a normal function call in your code. Underneath travels a tiny binary message over HTTP/2.
words: grpc rpc protobuf protocol buffers proto stub streaming unary bidirectional deadline http2 field numbers
---
With REST you think in things and addresses. With **RPC** (remote procedure call) you think in **functions**: `getUser(7)`, `chargeCard(card, 20)`. The function just happens to run on another machine. **gRPC** is the most used RPC system today. It was made at Google and is free.

## It starts with a contract
You write one small file that lists the functions and the messages. Both sides use the same file.

```proto
syntax = "proto3";

service Orders {
  rpc GetOrder (GetOrderRequest) returns (Order);
}

message GetOrderRequest { int64 id = 1; }

message Order {
  int64  id     = 1;
  string status = 2;
  double total  = 3;
}
```

From this file a tool **writes the code** for you, in almost any language.

::flow One contract, code for both sides
orders.proto:hl@1,0
Generator (protoc):s@1,1
Client code in Python (stub):ok@0,2 | Server code in Go (skeleton):ok@2,2
orders.proto > Generator (protoc)
Generator (protoc) > Client code in Python (stub)
Generator (protoc) > Server code in Go (skeleton)
::

## What happens in one call
::seq Your code sees only the first and the last line
Your code | Client stub | Server stub | Real function
0>1: GetOrder(id = 42)
1: pack it into bytes
1=>2: POST /Orders/GetOrder || HTTP/2, binary
2: unpack it
2>3: GetOrder(id = 42)
3>2: Order
2: pack the answer
2=>1: bytes + status OK
1: unpack it
1>0: Order {id: 42, total: 30}
::

> warn: It is still a network|The call looks like a local function, but it can be slow, fail half way, or run twice. So always give it a time limit, and only repeat calls that are safe to repeat.

## Why the messages are so small: Protobuf
JSON writes the name of every field, every time. **Protobuf** writes only the field's **number** from the contract.

::cells { "id": 42, "status": "paid" } as Protobuf: 8 bytes, against 28 as JSON
row Bytes: 08:cool, 2A:ok, 12:cool, 04:warm, 70:ok, 61:ok, 69:ok, 64:ok
brace 0: field 1, a number
brace 1: 42
brace 2: field 2, a text
brace 3: 4 letters
brace 4-7: p a i d
::

Both sides have the contract, so they know that field 1 is the id. That is also why the rules for changing a contract are about numbers:

| Change | Safe? | Why |
| Add a field with a new number | Yes | Old programs skip numbers they do not know |
| Rename a field | Yes | Names are never sent |
| Change a field's number | **No** | It would be read as something else |
| Use an old number again | **No** | Old data would land in the new field. Mark it `reserved` |

## Four ways to call
::stack Who sends how many messages
cols: Kind | Client sends | Server sends | Example
{tcp} **Unary** | 1 | 1 | Get one order
{ip} **Server streaming** | 1 | many | Follow a taxi on the map
{eth} **Client streaming** | many | 1 | Upload measurements, get one summary
{app} **Both ways** | many | many | Chat, live translation
::

::seq Server streaming: one question, many answers
App | Taxi service
0>1: TrackTaxi(id = 12)
1>0: position 1
1>0: position 2
1>0: position 3
1+>0: end: OK || arrived
::

::seq Both ways, on one connection
App | Translator
0>1: sound 1
0>1: sound 2
1>0: "Good"
0>1: sound 3
1>0: "Good morning"
0>1: end
1+>0: end: OK
::

## A time limit that travels along
A caller gives a **deadline**: "I need this within 200 ms." gRPC passes the rest of the time on to the next service. So nobody keeps working on something that nobody waits for any more.

::seq 200 ms, and what is left of it
App | Orders | Payment
0>1: GetOrder, deadline 200 ms
1: works for 50 ms
1>2: GetPayment, deadline 150 ms
wait 2: slow today
1!: 150 ms are over
1=>0: DEADLINE_EXCEEDED
2: is told to stop too
::

## Status codes
gRPC has its own small set, not the HTTP ones.

| gRPC | Meaning | Like HTTP |
| OK | Fine | 200 |
| INVALID_ARGUMENT | Your values are wrong | 400 |
| UNAUTHENTICATED | Who are you? | 401 |
| PERMISSION_DENIED | You may not | 403 |
| NOT_FOUND | No such thing | 404 |
| RESOURCE_EXHAUSTED | Too many calls | 429 |
| UNAVAILABLE | Try again in a moment | 503 |
| DEADLINE_EXCEEDED | Took too long | 504 |

## gRPC or REST?
::stack Side by side
cols: | REST + JSON | gRPC + Protobuf
{plain} You think in | Things | Functions
{plain} Message | Text you can read | Binary, 3 to 10 times smaller
{plain} Contract | Optional (OpenAPI) | Required (.proto)
{plain} Streaming | Not really | Built in, both ways
{plain} In a browser | Works everywhere | Needs a helper (gRPC-Web)
{plain} Test by hand | curl, the browser | Special tools such as grpcurl
{good} Best for | Public APIs | Fast calls between your own services
::

## The load balancer trap
gRPC opens **one** HTTP/2 connection and keeps it for hours. A layer 4 [load balancer](load-balancers.html) chooses a server only when a connection opens. So all calls of one client go to the same server.

::flow Layer 4 against layer 7
Client#1:c@0,0 | Layer 4 balancer:lb@1,0 | Server 1, very busy:bad@2,0
Server 2, bored:s@2,1
Client#2:c@0,2 | Layer 7 balancer:lb@1,2 | Server 1:ok@2,2
Server 2:ok@2,3
Client#1 > Layer 4 balancer: one connection
Layer 4 balancer => Server 1, very busy: all calls
Layer 4 balancer -- Server 2, bored: nothing
Client#2 > Layer 7 balancer: one connection
Layer 7 balancer +> Server 1: call 1, 3, 5
Layer 7 balancer +> Server 2: call 2, 4, 6
::

The fix: a layer 7 balancer that understands HTTP/2, or a client that knows all servers and takes turns by itself.

## The official words
| They say | It means |
| **Protocol Buffers (protobuf)** | The language of the contract, and the small binary form of the data |
| **Bidirectional streaming** | Both sides send whenever they like, over one connection |
| **Deadline propagation** | The time that is left travels along to the next service |
| **Interceptor** | Code that runs around every call: login, logging, measuring |
| **Transcoding** | A door that turns normal JSON requests into gRPC |

!! Inside the system I use gRPC: small messages, a strict contract, deadlines and streaming. Outside I offer REST.
!! In Protobuf the numbers matter, not the names. I add new fields with new numbers and never reuse old ones.
!! gRPC needs a layer 7 load balancer, because it keeps one long connection.

?? What is a stub?
Code written by the generator. On your side it looks like the function, and it does the packing, sending and unpacking.
?? Why is Protobuf smaller than JSON?
It sends field numbers instead of names, and values in binary form.
?? You rename a field in the .proto file. What breaks?
Nothing on the wire, because only the number is sent. Only the code that uses the old name must change.
?? What does a deadline do that a simple timeout does not?
It is passed on, so the services further down also know how much time is left and stop when it is over.
