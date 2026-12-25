title: Big data: all at once, or as it comes in
sum: Counting a billion clicks. Batch jobs, streams, time windows, late events, and how changes travel from the database to everywhere else.
words: batch stream processing mapreduce spark flink hadoop window tumbling sliding session watermark event time lambda kappa cdc change data capture event sourcing etl warehouse materialized view debezium
---
You want to know: "How often was each video watched yesterday?" That is 5 billion lines. No single machine reads them in useful time.

::stack Two ways of working
cols: | Batch | Stream
{plain} Like | Washing up once in the evening | Washing each plate at once
{plain} Input | A finished heap, for example a whole day | Never ends
{plain} Result after | Hours or minutes | Seconds
{plain} Machines | Work hard for an hour, then they are free | Must be on day and night
{plain} If you made a mistake | Simply run it again | Harder: you must play the events again
{good} Good for | Reports, training AI models, monthly bills | Fraud, trends, live numbers
::

## Batch: a job for a finished heap
::steps The nightly job
It is 1 AM, a planner starts the job | input: all events of yesterday, a fixed heap | start
Many machines each read a part | nobody waits for them, so they may use everything | work
The result goes to a **new** place | readers still see the old numbers | safe
Everything is fine? Switch to the new numbers | something is wrong? Run it again | done
::

Because the heap does not change, the same job always gives the same result. That makes batch so easy to repair. The price: a click from 0:05 is seen in the numbers more than 24 hours later.

### Cut, count, bring together
The idea is called **MapReduce**. Example: count the words in many books.

::flow Three helpers count, two add up
Book 1:s@0,0 | milk 2, eggs 1:cache@1,0 | milk 3, eggs 1:ok@2,0
Book 2:s@0,1 | milk 1, tea 4:cache@1,1 | tea 6, bread 5:ok@2,2
Book 3:s@0,2 | tea 2, bread 5:cache@1,2
Book 1 > milk 2, eggs 1
Book 2 > milk 1, tea 4
Book 3 > tea 2, bread 5
milk 2, eggs 1 > milk 3, eggs 1
milk 1, tea 4 > milk 3, eggs 1
milk 1, tea 4 > tea 6, bread 5
tea 2, bread 5 > tea 6, bread 5
::

::steps The three phases
Map | Each machine works only on its own part | side by side
Shuffle | The same words go to the same machine | expensive: network
Reduce | Add up | side by side
::

The slow part is the **shuffle**, because data travels between all machines. If one word is extremely frequent, one machine gets nearly everything (**skew**). Today people use **Spark**, which does the same but keeps the data in memory between the steps. ([MapReduce step by step](mapreduce.html))

> tip: Bring the program to the data|A program has 10 MB, the data has 10 TB. So the program is sent to the machines where the data already lies, not the other way round.

## Stream: every event at once
::flow Clicks become live numbers
App:c@0,0 | Kafka:q@1,0 | Flink, counts:hl@2,0 | Live numbers:db@3,0
Cheap archive:x@1,1
App > Kafka
Kafka > Flink, counts
Flink, counts > Live numbers
Kafka > Cheap archive
::

A stream never ends. So "how many?" makes sense only with a time span: a **window**.

### Three kinds of windows
::lanes Tumbling: every minute its own box, no overlap
x: 12:00, 12:01, 12:02, 12:03, 12:04
lane Windows :: 0-1 window 1:cool; 1-2 window 2:ok; 2-3 window 3:warm; 3-4 window 4:cool
::

::lanes Sliding: "the last 2 minutes", new every minute
x: 12:00, 12:01, 12:02, 12:03, 12:04
lane Window A :: 0-2 12:00 to 12:02:cool
lane Window B :: 1-3 12:01 to 12:03:ok
lane Window C :: 2-4 12:02 to 12:04:warm
::

::lanes Session: as long as the user is active
x: 12:00, 12:01, 12:02, 12:03, 12:04
lane Anna :: 0-1.3 visit 1:cool; 2.6-3.8 visit 2:ok
lane Ben :: 0.5-3.2 one long visit:warm
::

### Late events
Anna clicks in a tunnel at 12:00:50. Her phone sends it at 12:02. To which minute does it belong? To 12:00, because **that is when it happened**. But is that box not closed long ago?

::lanes The watermark: we wait a little before we close
x: 12:00, 12:01, 12:02, 12:03, 12:04
lane Box 12:00 :: 0-1 collects:ok; 1-2.2 waits for late ones:warm
lane Anna's click :: 0.3-0.85 happened:cool; 1.6-2.1 arrives:hot
mark 2.2: close
::

The **watermark** is the promise "I do not expect anything older than this any more." Wait long: exact, but late results. Wait short: quick, but some clicks are missing.

::stack And what comes even after that?
cols: You can | Good for
{plain} Throw it away | Trends, where one click does not matter
{good} Correct the old number | Live numbers that people look at again
{plain} Wait much longer | Few results, but they must be right
{good} Put it into a side list | Money: a person or a night job looks at it
::

### If the counting machine dies
It holds numbers in its memory. So it saves a picture of them now and then (**checkpoint**), together with "I have read Kafka up to place 5,000". After a crash it loads the picture and reads on from 5,000. In its own numbers nothing is missing and nothing is counted twice. What it has already sent out can come a second time, so the receiver must not mind doubles. ([Inside a stream engine](streaming-engines.html))

### In between: many tiny batches
Some tools, such as Spark, collect the stream for a second and then calculate this small heap (*micro-batch*). That is easier to repair than single events, and a delay of one or two seconds is fine for most screens.

## Which one?
::flow Ask only two questions
Must somebody react within seconds?:p@0,0 | Can each event be handled alone?:p@1,0 | A simple queue reader:ok@2,0
Nightly batch job:ok@0,1 | Stream engine:ok@1,1
Must somebody react within seconds? > Can each event be handled alone?: yes
Can each event be handled alone? > A simple queue reader: yes
Must somebody react within seconds? > Nightly batch job: no
Can each event be handled alone? > Stream engine: no
::

| Task | Take |
| Monthly bills, training a model, reports | Batch |
| Stop a stolen card, live scores, alarms | Stream |
| "Popular now", updated every minute | Micro-batch or stream |
| Views: live on the page, exact for payment | Both |

## Both together
::flow Quick now, exact later
Kafka:q@0,1 | Stream, quick:s@1,0 | Batch at night, exact:s@1,2 | Numbers for the page:db@2,1
Kafka > Stream, quick
Kafka > Batch at night, exact
Stream, quick > Numbers for the page: today
Batch at night, exact > Numbers for the page: until yesterday
::

This is called [Lambda architecture](lambda-architecture.html). The price: you write the same calculation twice. If the stream is reliable enough, you keep only the stream and play old events again when something changes ([Kappa architecture](kappa-architecture.html)).

## How do changes get out of the database?
The search index, the cache and the reports all need to know when a row changes. Do not let the program write to four places (one of them will fail). Read the **log of the database** instead: it already contains every change ([replication](replication.html)).

::flow Change data capture: the database tells its own news
Shop:s@0,1 | Database:db@1,1 | Kafka:q@2,1
Search index:st@3,0
Cache:cache@3,1
Reports:db@3,2
Shop > Database
Database > Kafka: its log
Kafka > Search index
Kafka > Cache
Kafka > Reports
::

This is called [change data capture](change-data-capture.html), CDC for short. A known tool is Debezium.

## Event sourcing: keep the story, not only the end
Normally a table shows only the state **now**. Instead you can keep every event, and calculate the state from them. Every bank account works like this.

::cells The account of Anna
row Events: +100:ok, -30:hot, +50:ok, -20:hot
row Balance: 100, 70, 120, 100
brace 0-3: the sum is always the balance
::

- **Good:** you can answer "why is it 100?", go back to any day, and calculate new things from old events.
- **Price:** more data, and asking for the state needs a second, ready-made table ([CQRS](microservices.html)).

## The official words
| They say | It means |
| **Batch processing, stream processing** | A big heap at once, or each thing as it comes |
| **Bounded, unbounded data** | It has an end, or it never ends |
| **Throughput, latency** | How much, and how quickly |

!! If the answer may be some hours old, I take batch: simple, and I can run it again.
!! For live numbers I take a stream with windows, by the time when it happened, and a watermark for late events.
!! Other systems learn about changes from the database log (CDC), not by writing to several places.

?? What is the slow part of MapReduce?
The shuffle: all data with the same key must travel over the network to the same machine.
?? What is a watermark?
The point in time up to which the system believes it has seen everything. After that a window is closed.
?? What is the difference between a tumbling and a sliding window?
Tumbling windows lie side by side. Sliding ones overlap, for example "the last 5 minutes", new every minute.
?? How does a stream program continue after a crash?
From the last checkpoint: saved numbers plus the place in the queue up to which it had read.
?? Why CDC instead of writing to the database and to the search index?
If one of two writes fails, they no longer match. The log contains each change exactly in order.
