title: Tracing: follow one click through ten services
sum: A checkout takes three seconds. Which of ten services is slow? Spans, how the number travels, what a picture shows, and which requests to keep.
words: distributed tracing trace span parent id context propagation traceparent w3c opentelemetry jaeger zipkin tempo waterfall n+1 query sequential parallel head sampling tail sampling clock skew automatic instrumentation attributes baggage queue link
---
A checkout goes through the gateway, orders, stock, payment, the bank, email. It takes 3 seconds. Each team says: "We are quick." Looking at single logs you would search for hours. A **trace** shows the whole journey in one picture:

::lanes Checkout: 3.0 seconds. Where?
x: 0, 0.5 s, 1 s, 1.5 s, 2 s, 2.5 s, 3 s
lane Gateway :: 0-6 3.0 s:cool
lane Orders :: 0.1-5.9 2.9 s:cool
lane Stock :: 0.2-0.8 0.3 s:ok
lane Payment :: 0.9-5.4 2.25 s:warm
lane Bank :: 1-5.3 2.15 s: the bank is slow!:hot
::

> ex: A parcel with stamps|At each station somebody writes "arrived 9:00, left 9:40" on it. At the end you see at once that it lay in Memphis for two days.

## What is it made of?
One bar in the picture is a **span**: one piece of work with a start and an end. All spans of one click have the same **trace number**, and each one knows **who called it** (its parent). So a tree comes out:

::tree Who called whom?
Gateway
  Orders *
    Stock
    Payment *
      Bank *
::

::note One span
trace: 4bf92f35 || the same for the whole journey
span: a1, parent: 7c || this piece, and who called it
name: "POST /charge" || what was done
start: 14:03:05.100, took: 2150 ms || when, how long
status: ok, bank: "north", try: 1 || details, to filter by
::

## How does the number travel?
No service can know by itself which click it belongs to. So the caller **sends it along**, in a header. There is a common standard for it, so that all languages and tools understand each other:

::note The header "traceparent"
00 || version
4bf92f3577b34da6a3ce929d0e0e4736 || number of the trace
00f067aa0ba902b7 || number of my span: I am your parent
01 || "please keep this one"
::

::seq Each one passes it on
Gateway | Orders | Payment
0: starts trace 4bf9, span 7c
0>1: traceparent: 4bf9, 7c
1: new span a1, parent 7c
1>2: traceparent: 4bf9, a1
2: new span d8, parent a1
::

If only **one** service forgets to pass it on, the trace breaks into two pieces. That is the most frequent problem.

### Through a queue
Orders writes "order placed" into [Kafka](kafka.html), and the email service reads it ten seconds later. The number must be **in the message**, too. Otherwise the journey ends at the queue. The same trap exists inside a program, if work is handed to another thread.

## What a trace shows at one glance
### One after the other, although it could be side by side
::lanes Before: 600 ms
x: 0, 200 ms, 400 ms, 600 ms
lane Price :: 0-1 price:cool
lane Stock :: 1-2 stock:cool
lane Reviews :: 2-3 reviews:cool
::

::lanes After: 200 ms, nobody needs the answer of the other
x: 0, 200 ms, 400 ms, 600 ms
lane Price :: 0-1 price:ok
lane Stock :: 0-1 stock:ok
lane Reviews :: 0-1 reviews:ok
::

### A hundred little questions
::lanes First the list, then one question for each entry
x: 0, 100 ms, 200 ms, 300 ms, 400 ms
lane Orders :: 0-4 show 100 orders:cool
lane Database :: 0-0.5 list:ok; 0.5-1 no. 1:hot; 1-1.5 no. 2:hot; 1.5-2 no. 3:hot; 2-2.5 no. 4:hot; 2.5-4 ... and so on:hot
::

It is called the **N+1 problem**: 1 question for the list and N for the entries. In the code you hardly see it, in the trace it jumps out at you. One question for all of them together solves it ([joins](joins.html)).

You also find: hidden retries, services that nobody knew were asked, and waiting times where **nothing** happens (a full connection pool).

## Where do the spans come from?
**By themselves:** libraries such as OpenTelemetry sit between your program and the network. They make a span for each request, each database question and each message.

**By hand:** only you know that "calculate discount" is an interesting step. So put a span around it.

::flow The way of the spans
Programs:s@0,0 | Collector:s@1,0 | Store:db@2,0
You, looking:c@2,1
Programs > Collector: in packets
Collector > Store: choose, then save
You, looking > Store
::

## Which ones do you keep?
2,000 requests per second with 20 spans each: that is more data than your orders. So you keep only a part.

::stack When is it decided?
cols: | At the start (*head*) | At the end (*tail*)
{plain} How | "Keep 1 of 100", by chance | Wait until the trace is complete, then decide
{plain} Good | Simple, cheap | Keeps **all** slow ones and all with errors
{plain} Bad | The one interesting trace is probably gone | The collector must hold everything for some seconds
{good} Take it | To begin with | When you search for rare problems
::

::cells At the end: keep what is interesting
row Trace: 1, 2, 3, 4, 5, 6, 7, 8
row Time: 80 ms, 95 ms, 3.1 s:hot, 70 ms, 88 ms, error:hot, 90 ms, 75 ms
row Keep?: no:dim, no:dim, yes:ok, no:dim, no:dim, yes:ok, no:dim, 1 of 100:ok
::

## Two rules for names
- **Name of the span: few different ones.** `GET /orders/{id}`, not `GET /orders/7`. Otherwise you cannot group them.
- **No secrets in the details.** Passwords, cards and tokens do not belong there, just as in [logs](logging.html).

> note: Strange pictures|Sometimes a child begins before its parent. That is no time travel: the [clocks](clock-synchronization.html) of two machines differ by some milliseconds.

## The official words
| They say | It means |
| **Distributed tracing** | Following one call through all services |
| **Context propagation (traceparent)** | The number travels along in a header |
| **Head sampling, tail sampling** | Decide at the start, or at the end when you know it was slow |
| **Critical path** | The pieces that decide the total time |
| **Jaeger, Zipkin, Tempo** | Places to keep and look at them |

!! A trace follows one request through all services. Each step is a span with a start, an end and its parent.
!! The trace number travels in a header, and also in messages of a queue. One service that forgets it breaks the chain.
!! I keep all slow and broken traces and 1 percent of the normal ones.

?? What is a span?
One piece of work inside a trace: name, start, length, and who called it.
?? How does the payment service know to which trace it belongs?
The caller sends the trace number along in the header "traceparent".
?? What is the N+1 problem, and how does a trace show it?
One question for a list and then one for each entry. In the picture you see many equal small bars in a row.
?? Head or tail sampling to find rare errors?
Tail. It decides when the trace is complete, so it can keep all slow and broken ones.
?? A trace ends at the queue. Why?
The trace number was not written into the message.
