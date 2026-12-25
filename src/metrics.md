title: Metrics: the thermometer of your system
sum: Counters, gauges and histograms, why percentiles, what to measure, and why a label with user numbers brings the whole thing down.
words: metrics instrumentation counter gauge histogram summary percentile p50 p95 p99 rate red method use method golden signals label cardinality time series prometheus pull push scrape pushgateway retention downsampling naming business metric opentelemetry
---
A log line tells about **one** request. A metric tells about **all** of them, in one number: "2,041 requests per second, 0.3 percent errors". It costs nearly nothing, whether 100 or 100 million requests come. So metrics are the first thing you look at.

## Three kinds of numbers
::stack Counter, gauge, histogram
cols: Kind | Behaves like | Example | What you ask
{tcp} Counter | The kilometres of a car: only goes up | Requests since the start | How many per second?
{ip} Gauge | The fuel gauge: up and down | Memory in use, length of a queue | How much now? How much at most?
{eth} Histogram | Letter boxes: each value falls into its box | Time per answer | How slow are the slowest 1 percent?
::

### A counter only becomes useful through its slope
Nobody wants to know "8,120,455 requests since Monday". You want: per second.

::plot The counter climbs, the server is started again at minute 6
x: minutes
y: requests since the start, in thousands
xt: 0, 2, 4, 6, 8, 10
yt: 0, 300, 600
line Counter [hot]: 0 0, 2 120, 4 240, 5 420, 6 600, 6.05 0, 8 120, 10 240
mark 5 420 al: steeper = more per second
::

After a new start it begins at 0. The database notices the fall and does not calculate a negative number of requests.

### A histogram: count into boxes
Keeping each single time would be too much. So there are fixed boxes, and each answer increases only one number:

::cells 1,000 answers fall into six boxes
row Up to: 50 ms, 100 ms, 200 ms, 500 ms, 1 s, more
row Answers: 620:ok, 250:ok, 90:ok, 28:warm, 9:hot, 3:hot
row Together: 620, 870, 960, 988, 997, 1000
note: 99 of 100 (number 990) lies in the box "up to 1 s"
::

You can add such boxes from 50 servers, and only then calculate the percentile. That is why histograms are so useful, and why you must never take the average of ready-made percentiles.

## Why percentiles and not the average
::bars 1,000 answers of a page
Average | 73 ms | 73
Half are quicker than (p50) | 45 ms | 45 | good
95 of 100 are quicker than (p95) | 190 ms | 190
99 of 100 are quicker than (p99) | 650 ms | 650 | hot
::

"On average 73 ms" sounds wonderful. But one of 100 waits more than half a second. If a page asks 20 services, nearly one in five visitors meets at least one such slow answer. ([Why](latency.html))

## What should I measure?
For everything that **answers requests**, three numbers (called **RED**):

::flow RED: rate, errors, duration
Requests:c@0,1 | Service:hl@1,1
Rate, per second:ok@2,0 | Errors, in percent:ok@2,1 | Duration, p50 and p99:ok@2,2
Requests > Service
Service > Rate, per second
Service > Errors, in percent
Service > Duration, p50 and p99
::

For everything that **can be full**, three others (called **USE**):

::stack USE: how busy, how long is the queue, which errors
cols: Thing | How busy? | Who waits? | Errors
{plain} Processor | 85 % | 12 programs in the queue | (rare)
{plain} Disk | 60 % | 3 requests waiting | Read errors
{plain} Connections to the database | 98 of 100 | 40 requests waiting | Refused
::

And at least one number that **the boss understands**: orders per minute. All machines can be green while nobody can buy anything, because the button is broken.

## How do the numbers get out of the program?
```
requests.inc(path="/orders", status=200)
duration.observe(0.087)
```

Two lines per request. Often not even that: libraries such as **OpenTelemetry** measure each request and each database question by themselves. You only add your own, such as "orders placed".

::stack Who brings them?
cols: | Fetch (*pull*) | Send (*push*)
{plain} How | The collector visits each server every 15 seconds: "your numbers, please" | Each server sends its numbers
{good} Good | A server that does not answer is noticed at once | Works for short jobs and behind firewalls
{plain} Bad | Must know and reach every server | Too many senders can bury the collector
{plain} Known tool | [Prometheus](prometheus.html) | StatsD, OpenTelemetry
::

## Labels, and the trap in them
With labels you can split a number: requests by path, by status, by country.

::note Each combination is a series of its own
requests{path="/orders", status="200", country="US"} || one series
requests{path="/orders", status="500", country="US"} || another one
50 paths × 5 statuses × 20 countries × 40 servers || = 200,000 series
× 1,000,000 customers || = 200 billion: the database is dead
::

So labels only for things with **few** different values. Never the number of the customer, the order or the request. For those there are [logs](logging.html) and [traces](tracing.html).

## Where are they kept?
In a [time series database](database-types.html). A series is mostly a row of nearly equal numbers at equal distances, so it can be packed very well: about 1 or 2 bytes per value.

::stack The older, the coarser
cols: Age | One value every
{plain} Up to 2 weeks | 15 seconds
{plain} Up to 3 months | 5 minutes
{plain} Up to 2 years | 1 hour
::

For "was last Christmas also like this?" one value per hour is enough.

## Names that everybody understands
`http_requests_total`, `payment_duration_seconds`, `queue_length`. What is measured, and in which unit, always the basic one: seconds and bytes, not sometimes milliseconds and sometimes minutes. A space probe to Mars was once lost because two teams used different units.

## The official words
| They say | It means |
| **Counter, gauge, histogram, summary** | Only up, up and down, in boxes, or percentiles ready made |
| **Instrumentation** | Putting the counters into the code |
| **Cardinality** | How many different rows of numbers. Never use a user number as a label |
| **Scrape (pull), push** | The server fetches the numbers, or they are sent |
| **Downsampling** | Old numbers become coarser |
| **RED, USE, golden signals** | Three lists of what to measure |
| **Business metric** | Orders a minute, not only the processor |

!! A counter only goes up, a gauge goes up and down, a histogram counts into boxes and gives me percentiles.
!! For services I measure rate, errors and duration. For machines how busy, how long is the queue, and errors.
!! Labels only with few values. A label with the customer's number creates millions of series.

?? Why is the rate of a counter more useful than its value?
The value only says how much since the start. The slope says how much is happening now.
?? How do you get the p99 of 50 servers?
Add the boxes of all histograms, and then calculate it. Never average the p99 of each server.
?? What does RED stand for?
Rate, errors, duration: how many requests, how many fail, how long do they take.
?? Why no label with the user's ID?
Each value makes a new series. A million users mean millions of series, and the database breaks down.
?? What is good about fetching the numbers (pull)?
If a server does not answer, that is noticed at once.
