title: Seeing what happens: logs, metrics, traces, alarms
sum: How you notice that something is wrong before the users call, and how you find the cause in minutes.
words: monitoring observability logs metrics traces tracing span opentelemetry prometheus grafana elk alert alarm golden signals red use method percentile p99 slo dashboard health check liveness readiness on call correlation id histogram
---
"The page is slow." Which page? For whom? Since when? Because of what? Without measuring you can only guess.

> ex: A hospital|The **metrics** are the thermometer: 39.5 degrees, something is wrong. The **trace** is the X-ray: here is the place. The **log** is the patient's file: exactly this happened at 14:03.

::stack Three kinds of eyes
cols: | What it is | Answers | Price
{good} [Metrics](metrics.html) | Numbers over time | Is something wrong? Since when? | Cheap
{tcp} [Traces](tracing.html) | The way of one request through all services | Where does it hang? | Medium
{eth} [Logs](logging.html) | Single events in words | What exactly happened? | Dear, very much data
::

People also distinguish two words. **Monitoring** watches things that you have thought of before: "errors above 2 percent". **Observability** means that you can also ask **new** questions afterwards: "Is it only slow for customers in India with an old phone?" For that the three must be tied together by the same request number:

::flow From one eye to the next
Metric: errors go up:ok@0,0 | Trace: the bank hangs:s@1,0 | Log: timeout 30 ms:st@2,0
Metric: errors go up > Trace: the bank hangs: examples
Trace: the bank hangs > Log: timeout 30 ms: its number
::

Where do the three come from? Today mostly from **OpenTelemetry**, a common library for all languages. It writes all three in the same form, and you can choose the tool for looking at them freely.

## Metrics
Each server counts: requests, errors, milliseconds. Every 15 seconds a collector fetches the numbers and puts them into a database for time series.

::flow From the server to the picture and to the alarm
Server 1:s@0,0 | Collector (Prometheus):hl@1,0 | Pictures (Grafana):ok@2,0
Server 2:s@0,1 | Rules:s@1,1 | Phone of the team:bad@2,1
Server 1 > Collector (Prometheus): numbers
Server 2 > Collector (Prometheus)
Collector (Prometheus) > Pictures (Grafana)
Collector (Prometheus) > Rules
Rules => Phone of the team: too many errors!
::

### Three kinds of numbers
| Kind | Example | Behaves like |
| **Counter** | Requests since the start | Only goes up |
| **Gauge** | Memory in use, length of the queue | Up and down |
| **Histogram** | How many answers took 0 to 100 ms, 100 to 200 ms ... | Needed for percentiles |

### The four golden signals
If you may look at only four numbers, take these:

::stack Four numbers for every service
cols: Signal | Question | Example
{tcp} **Traffic** | How much is going on? | 2,000 requests per second
{hot} **Errors** | How many go wrong? | 0.2%
{eth} **Latency** | How long does it take? | p99 = 300 ms
{ip} **Saturation** | How full is it? | Processor 65%, queue 120 long
::

## The average lies
100 requests: 95 take 50 ms, five take 5 seconds. The average is about 300 ms. Nobody has seen 300 ms!

::bars 100 answers, sorted from quick to slow
Number 50 (p50) | 50 ms | 50 | good
Number 95 (p95) | 50 ms | 50 | good
The average | 298 ms | 298
Number 99 (p99) | 5,000 ms | 5000 | hot
::

**p99 = 5 seconds** means: 99 of 100 are quicker than that, one is slower. Those slow ones are often your best customers, because they have the most data. More about it: [latency](latency.html).

> warn: Never average percentiles|p99 of server 1 is 100 ms, of server 2 it is 900 ms. The common p99 is **not** 500 ms. Add up the histograms and calculate again.

## Traces: follow one request
At the entrance each request gets a number (**trace id**). Every service passes it on. Afterwards you can put the whole journey together.

::lanes "Show my order" took 480 ms. Where?
x: 0, 100 ms, 200 ms, 300 ms, 400 ms, 500 ms
lane Gateway :: 0-4.8 480 ms:cool
lane Orders :: 0.2-4.7 450 ms:cool
lane Login check :: 0.3-0.7 40:ok
lane Database :: 0.8-1.2 40:ok
lane Delivery :: 1.3-4.6 330 ms:hot
::

You see at once: delivery is the slow one. You also see that it starts only when the database is finished. Could both run at the same time?

::seq How the number travels
Phone | Gateway | Orders | Delivery
0>1: GET /orders/7
1: new number: abc
1>2: ... trace abc
2>3: ... trace abc
3: writes into its log: "abc: slow map service"
::

Saving every trace costs too much. So you keep about 1% of the normal ones, and **all** that were slow or had errors.

## Logs: write them so that a machine can read them
::note Hard to search
Payment failed for order 7 || which customer? how long? which request?
::

::note Good: fields instead of sentences
{ "time": "14:03:07", "level": "error", || when, and how bad
  "trace": "abc", || leads to all other lines of this request
  "order": 7, "customer": 1, || whom it concerns
  "message": "payment failed", || what happened
  "reason": "timeout", "ms": 3000 } || why
::

::flow All logs come together in one place
Server 1:s@0,0 | Collector:s@1,0 | Search store:db@2,0 | You:c@3,0
Server 2:s@0,1 | Cheap storage:x@2,1
Server 1 > Collector
Server 2 > Collector
Collector > Search store: 14 days
Collector > Cheap storage: 1 year
You > Search store: trace = abc
::

Never write passwords, card numbers or login tokens into a log. Many people can read logs. ([Good log lines](logging.html), [collecting them](log-aggregation.html))

## Alarms that people take seriously
At 3 in the morning a phone rings. That is only right if somebody must do something **now**.

::stack Good and bad alarms
cols: Bad | Better
{plain} "Processor of server 14 is at 90%" | "For 5 minutes now, 2% of all payments have been failing"
{plain} Rings 40 times a night | Rings only when users are really hurt
{plain} "Error!" | "Payment: errors 2%. Here is the picture, here is what to do"
::

> tip: Symptom before cause|Wake people for what the **users** feel (errors, slowness). The causes (processor, memory, disk) belong on a screen that you look at when you search.

### Alarm by error budget
Your goal is 99.9%, so 0.1% may fail in 30 days ([availability](availability.html)). How quickly is this budget being used up?

::plot How much of the budget is left?
x: day of the month
y: budget left in percent
xt: 0, 5, 10, 15, 20, 25, 30
yt: 0, 50, 100
line normal month [good]: 0 100, 10 82, 20 60, 30 40
line big failure on day 8 [hot]: 0 100, 8 88, 8.4 30, 12 22, 20 8, 24 0, 30 0
::

- At today's speed it would be gone in 2 days? Ring at once.
- In 10 days? A ticket for tomorrow morning is enough.

More in the lesson about [alarms](alerts.html).

## Is this server healthy?
::stack Two different questions
cols: | Alive? (liveness) | Ready? (readiness)
{plain} Asks | Does the program still react? | Can it take requests right now?
{plain} If not | Start it again | Send it no requests for the moment
{plain} Example | It hangs in an endless loop | It has just started and is still loading
::

> warn: Do not ask the database in "alive?"|If the database is down for a minute, all servers would say "not alive" and be restarted all at once. That makes everything worse.

## From the alarm to the cause
::steps A usual evening
The phone rings | Payments: 4% errors since 19:42 | metric
Which part? | Only the server group in Mumbai | metric
What changed at 19:40? | A new version went out | list of changes
First stop the pain | Back to the old version, errors go away | 19:51
Then understand | Traces hang at the currency service | trace
Why? | Log: "timeout is 30 ms" (it should be 300) | log
Learn | A test for it, and a check on settings. Nobody is blamed | write-up
::

First make it work again, **then** search for the cause. A good screen and a written plan help with that: [screens and plans](dashboards-runbooks.html).

## The official words
| They say | It means |
| **RED method, USE method** | For services: rate, errors, duration. For machines: use, waiting, errors |
| **SLI, SLO** | What is measured, and the goal for it |
| **Correlation ID (trace ID)** | One number that ties everything of one call together |

!! For each service I watch traffic, errors, latency (p50, p95, p99) and how full it is.
!! Metrics say that something is wrong, traces say where, logs say why. The trace id ties them together.
!! I wake people for what users feel, not for a busy processor.

?? Why is an average a bad number for latency?
A few very slow answers disappear in it. Percentiles such as p99 show them.
?? A request goes through six services and is slow. What helps you most?
A trace. It shows how long each service took.
?? What is the difference between alive and ready?
Not alive: restart it. Not ready: send it no requests for now.
?? What should never stand in a log?
Passwords, card numbers, tokens and other secrets.
?? The alarm rings. What do you do first?
Stop the pain for the users, for example go back to the old version. Then search for the cause.
