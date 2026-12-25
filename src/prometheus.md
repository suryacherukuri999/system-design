title: Prometheus: the nurse who takes the temperature
sum: How numbers are fetched every 15 seconds, the kinds of numbers, the question language, why one bad label can kill it, alarms that make sense, and how it grows.
words: prometheus monitoring metrics pull scrape push pushgateway exporter node exporter counter gauge histogram summary label cardinality time series promql rate increase irate sum by histogram_quantile recording rule alert rule alertmanager grouping routing silence inhibition for pending firing tsdb head block write ahead log retention remote write thanos mimir cortex victoriametrics federation high availability service discovery relabel grafana opentelemetry datadog cloudwatch influxdb golden signals red use slo
---
Is the shop well at this moment? Prometheus goes round **every 15 seconds**, asks every server for its numbers, and writes them down with the time. From this come curves, and alarms.

> ex: The nurse with the thermometer|She walks from bed to bed every hour and writes the temperature on the sheet. If the fever stays above 39 for two rounds, she calls the doctor. She does not write down what the patients said. For that there is another book.

::flow The whole hospital
Shop:s@0,0 | Database helper:s@0,1 | Prometheus:hl@1,0 | Grafana (curves):c@2,0 | Alertmanager:s@2,1 | Phone or chat:c@2,2
Prometheus > Shop: ask
Prometheus > Database helper: ask
Grafana (curves) > Prometheus: ask
Prometheus > Alertmanager: alarm
Alertmanager > Phone or chat
::

It fits for **numbers over time**: how many requests, how many errors, how slow, how full. This is one of three parts of [watching a system](monitoring.html). The words belong into [logs](logging.html), the way of a single request into [traces](tracing.html).

## It asks. Nobody sends.
Every program opens a small page `/metrics` with its numbers **right now**:

```
http_requests_total{route="/cart", status="200"} 48210
http_requests_total{route="/cart", status="500"} 37
queue_length 12
```

::seq One round
Prometheus | Shop 1 | Shop 2
0>1: GET /metrics
1+>0: 48210, 37, 12
0>2: GET /metrics
2=>0: no answer
0!: note for Shop 2 that up = 0
wait 0: 15 seconds, then again
::

::stack Why ask and not let them send?
cols: Point | Asking (*pull*) | Sending (*push*)
{good} Is it alive? | No answer = something is wrong | Silence can mean anything
{good} Too much at once | Prometheus sets the speed | A thousand servers can flood the collector
{good} Check by hand | Open the page in the browser | Look at the collector
{hot} Work of 10 seconds | May be over before anybody asks | Fits well
{hot} Behind a firewall | Prometheus must be able to get in | Simple
::

- **Which servers are there?** It asks [Kubernetes](kubernetes.html) or the cloud. New ones are found by themselves (*service discovery*).
- **Short jobs** (a backup at night) leave their last numbers in a letter box, the *Pushgateway*. Use it only for this. Old numbers stay there until somebody deletes them.
- **Things that do not know Prometheus**, like MySQL, Redis or Linux, get a translator next to them, an *exporter*.

## Three kinds of numbers
::stack Which kind do you need?
cols: Kind | Behaves like | Example
{good} **Counter** | The kilometre counter in a car: only up | Requests, errors, bytes
{tcp} **Gauge** | The fuel gauge: up and down | Messages waiting, memory, open connections
{ip} **Histogram** | Boxes: how many were under 100 ms, under 300 ms... | How long, how large
::

### A counter alone says nothing
"48,210 requests" since when? Interesting is how fast it grows:

::cells rate = growth per second
row Time: 0 s, 60 s, 120 s, 180 s
row Counter: 1200, 1500, 1800:cool, 30:warm
row per second: 0:gap, 5:ok, 5:ok, new start:warm
note: (1500 − 1200) / 60 = 5. When it falls, the program was started again. rate() knows that.
::

### Boxes give you the slowest 5 percent
1,000 requests were sorted into boxes. Each box also counts all smaller ones:

::bars How many were done within ...
100 ms | 700 | 700 | good
300 ms | 920 | 920 |
1 second | 990 | 990 |
any time | 1,000 | 1000 | hot
::

Number 950 lies between 300 ms and 1 second. Prometheus guesses inside this box: 300 + 30/70 of 700 = **600 ms**. So 95% are faster than 600 ms (*p95*). It is a guess, so put a border of a box exactly where your promise is.

> tip: Never average percentiles|Server 1 says "p95 = 100 ms", server 2 says "p95 = 900 ms". The middle, 500 ms, is wrong. But boxes can be **added** and then calculated once. That is why histograms are better than *summaries*, where each server does its own calculation.

## Labels: the best and the most dangerous thing
A label is a note on a number: `route="/cart"`. With it you can ask "only errors, only the cart". But **every new combination is a new curve** that needs memory.

::bars Curves for one number
4 methods × 25 pages × 5 results × 20 servers | 10,000 | 10000 | good
The same, plus the user number (1 million users) | 10 billion | 10000000000 | hot
scale: log
::

> warn: Never use as a label|User number, order number, e-mail, the full address `/orders/8417`. Write `/orders/{id}` instead. This is the most frequent way to kill a Prometheus.

Good names tell the unit: `_seconds`, `_bytes`, and `_total` for counters.

## Asking questions (PromQL)
::stack Four questions you should know
cols: Question | In PromQL
{good} How many requests per second? | `sum(rate(http_requests_total[5m]))`
{hot} Which part fails? | `sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))`
{ip} How slow for the slowest 5%? | `histogram_quantile(0.95, sum by (le) (rate(request_seconds_bucket[5m])))`
{tcp} Which page has the most? | `topk(5, sum by (route) (rate(http_requests_total[5m])))`
::

Read it from the inside to the outside:

::steps sum by (route) (rate(requests[5m]))
`requests[5m]` | All values of the last 5 minutes, for each curve
`rate(...)` | Growth per second, for each curve
`sum by (route)` | Add all servers together, but keep the pages apart
::

- First `rate`, then `sum`. The other way round, one restart of a server spoils the result.
- `le` is the border of the box. If you forget it in `sum by (le)`, the percentile is nonsense.
- The window must hold several rounds. With a round every 15 seconds, take at least 1 minute.

**Which numbers first?** Four are enough for the beginning: how many, how many errors, how slow, how full (*the golden signals*).

## Alarms that somebody takes seriously
A rule says what is bad **and for how long**:

```
- alert: ManyErrors
  expr: error_part > 0.05
  for: 5m
  labels: { severity: page }
  annotations: { summary: "Shop: more than 5% errors", runbook: "wiki/many-errors" }
```

::plot Why "for 5 minutes"
x: minutes
y: errors
yt: 1=1%, 5=5%, 9=9%
xt: 0=0, 5=5, 10=10, 15=15, 20=20
line Errors [hot]: 0 1, 3 1, 4 8, 5 1, 10 1, 11 8, 20 9
line Limit [dim]: 0 5, 20 5
mark 4 8 a: short peak, nobody wakes up
mark 16 8.5 b: 5 minutes over: ring
::

::flow Three states of an alarm
Quiet:ok@0,0 | Waiting:p@1,0 | Ringing:bad@2,0
Quiet > Waiting: over 5%
Waiting > Ringing: 5 minutes
Ringing +> Quiet: good again
::

Then the *Alertmanager* takes over, so that 200 dead pods do not mean 200 calls:

::stack What the Alertmanager does
cols: Work | Example
{good} Put together | 200 alarms of one shop become **one** message
{tcp} Send to the right place | Serious: ring the phone. Less serious: write into the chat
{ip} Leave out followers | The whole building is down? Then nobody needs "service X is slow" too
{plain} Be quiet for a time | We are repairing tonight from 2 to 3
{app} Remove doubles | Two Prometheus servers report the same thing: one message
::

> tip: Ring for pain, not for reasons|Wake somebody when customers suffer (errors, slowness), not when a processor is at 80%. And put into every message what to do first ([alerts](alerts.html)).

## Where do the numbers stay?
::flow First memory, then blocks on the disk
Newest 2 hours:cache@0,0 | Safety log:st@0,1 | Block 2 h:db@1,0 | Larger blocks:db@2,0 | Deleted after 15 days:x@2,1
Newest 2 hours > Safety log: also written
Newest 2 hours > Block 2 h
Block 2 h > Larger blocks: put together
Larger blocks ~> Deleted after 15 days
::

It works like an [LSM tree](lsm-trees.html): only add, never change, tidy up later. One value needs only about **2 bytes**, because neighbours are alike.

**How large?** 200,000 curves, every 15 seconds: 13,300 values per second × 2 bytes × 86,400 seconds = **2.3 GB per day**, about 35 GB for 15 days.

## If one is not enough
::steps In this order
Throw out useless labels and numbers | Nearly always the real problem
Ask less often, take more memory | One good server holds millions of curves
Calculate heavy questions in advance | A rule stores the answer every 30 seconds as a new curve (*recording rule*)
Split | One Prometheus per team or per cluster
Put a store behind | For years, and for one view over all: Thanos, Mimir or VictoriaMetrics
::

::flow Many clusters, one view, many years
Cluster Europe:s@0,0 | Cluster America:s@0,2 | Thanos or Mimir:hl@1,1 | Object storage:st@2,1 | Grafana:c@1,2
Cluster Europe > Thanos or Mimir
Cluster America > Thanos or Mimir
Thanos or Mimir > Object storage: old blocks
Grafana > Thanos or Mimir
::

- **If Prometheus dies?** Run **two equal ones**. Both ask everything. They do not talk to each other, and the Alertmanager removes the doubles.
- **Who watches the watcher?** One alarm that always rings, sent to another system. If it stops, the watching is broken.

## Prometheus or something else?
::stack The neighbours
cols: You need | Take
{good} Numbers of servers and services, own control, no price per machine | Prometheus with Grafana
{plain} Everything ready, numbers and logs and traces, and money for it | Datadog
{plain} Only AWS, no work | CloudWatch
{plain} Measurements of machines and sensors | InfluxDB ([time series](time-series-databases.html))
{tcp} One way for all programs to **give out** their numbers | OpenTelemetry. It collects, Prometheus stores
{hot} Exact bills, "who logged in when" | No Prometheus. It looks only every 15 seconds. Use [Kafka](kafka.html) or a database
::

## The official words
| They say | It means |
| **Cardinality** | How many different rows of numbers |
| **rate, irate, increase** | How quick, how quick just now, how much in all |
| **Grouping, inhibition, silence** | One mail for many, the big alarm hides the small ones, quiet for a while |
| **Pending, firing** | Bad, but not for long enough yet. And now it calls |
| **Head block, WAL** | The newest numbers in memory, and the notebook for them |
| **Remote write (Mimir, Thanos)** | Sent on to a store for years |
| **Relabeling** | Changing or dropping labels on the way in |

!! Every service exposes /metrics, Prometheus scrapes it every 15 seconds, Grafana shows it and Alertmanager routes the alarms.
!! I keep labels bounded: route template, method, status. Never a user ID, because each value makes a new time series.
!! I alert on symptoms like error rate and p95 latency, with a duration, so a short peak does not wake anybody.

?? Why does Prometheus ask, instead of being sent the numbers?
It sets the speed itself, and when a server does not answer it knows at once that something is wrong.
?? Why is the value of a counter useless without rate()?
It only grows since the start. Interesting is how much per second, and rate() also understands a restart.
?? Somebody adds the label user_id. What happens?
Each user makes new curves. With a million users the memory runs full and Prometheus dies.
?? Two servers report p95 = 100 ms and p95 = 900 ms. What is the p95 of both?
You cannot know it from these two numbers. Add the boxes of both histograms and calculate once.
?? Can you use Prometheus to count the clicks that a customer must pay for?
No. It looks only from time to time and may miss some. Use a system that stores every single event.
