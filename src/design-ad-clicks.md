title: Design an ad click counter
sum: Every click costs the advertiser money, so each one must be counted exactly once. How 200,000 clicks per second become live numbers after a minute and a correct bill the next day.
words: design ad click aggregator aggregation clickstream kafka flink clickhouse deduplication exactly once late events watermark reconciliation fraud billing dashboard redirect 302
---
A shop pays 50 cents each time somebody clicks on its advertisement. Now the clicks are money. One counted twice: the shop pays too much. One forgotten: the website that showed the ad gets too little.

> ex: The gate at a fair|At the gate a counter clicks once for each visitor. The town and the fair share the money by this number. So both want it to be right, also when someone runs back in, or when the counter gets stuck for a moment.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Count every click exactly once | It is money
{plain} Live numbers for the shop | 1 to 2 minutes old
{plain} By ad, country, kind of phone | Answers in under a second
{plain} Clicks that arrive late (phone in a tunnel) | Still counted, up to 24 hours later
{plain} The bill | Exact, on the next day
::

Look at the second and the last line: the live number may be a little wrong, the bill may not. This difference makes the whole design easier.

## Rough numbers

::steps Many tiny events, small results
Clicks | 5 billion per day | 58,000 per second
In the evening | more than three times as many | 200,000 per second
Every click written down | 200 bytes each | 1 TB per day
Finished minutes | 300 million rows × 40 bytes | 12 GB per day
::

The dashboard never looks at 1 TB. It reads the small table with finished minutes.

## 1. The click

The link in the ad does not go to the shop. It goes to **us** first, and we send the visitor on:

::seq The note is safe before the visitor leaves
Phone | Our receiver | Kafka | Shop
0>1: click, number 7f3a
1>2: write down 7f3a
2+>1: written
1+>0: go on to the shop (302)
0>3: open the page
::

The visitor loses a few milliseconds, but no click is lost. The other way, a small message in the background while the shop already opens, is quicker for the visitor. But if the page closes too early, the message never leaves.

::stack What stands on each note
cols: Field | For example | What for
{hot} Click number | 7f3a | so that it counts only once
{plain} Ad, campaign, shop | 7, spring, lamp shop | who pays
{plain} Website | news page | who gets the money
{plain} Country, kind of phone | IT, mobile | for the reports
{plain} Time on the phone | 10:00:50 | when it really happened
{plain} Time at our side | 10:02:10 | when we heard of it
::

## 2. From the note to the number

::flow Every note goes two ways: into the store and into the counter
Receivers:s@0,0 | Kafka:q@1,0 | Raw store:db@2,0
Counter (Flink):hl@1,1 | Minute table:db@2,1
Shop owner:c@0,2 | Reports:s@1,2
Receivers > Kafka
Kafka > Raw store: every note, unchanged
Kafka > Counter (Flink)
Counter (Flink) > Minute table: once a minute
Shop owner > Reports
Minute table > Reports
::

- **[Kafka](kafka.html)** takes the rush. If the counter is slow for a minute, the notes wait there.
- **The raw store** keeps every note as it came, in cheap [file storage](file-storage.html). With it we can count again at any time.
- **The counter** adds up, minute by minute. How such a program works is shown in [streaming engines](streaming-engines.html).
- **The minute table** lies in a database made for reports that stores [by column](data-warehouse.html), for example ClickHouse.

::tables Millions of notes become a few rows
[Minute table] minute, ad, country, clicks
10:00, 7, IT, 1204
10:00, 7, FR, 311
10:00, 9, IT, 58
10:01, 7, IT, 1187
::

## 3. Each click only once

The same click can reach us twice: somebody taps twice, or the phone got no answer and sends the note again. So each click needs a **number that is the same both times**.

::flow The number is made when the ad is shown, not when it is clicked
Ad server:s@0,0 | Phone:c@1,0 | Receiver:s@2,0
Seen numbers:cache@2,1
Ad server > Phone: ad + number 7f3a
Phone > Receiver: click 7f3a
Phone => Receiver: click 7f3a (again)
Receiver > Seen numbers: is 7f3a new?
::

The ad server also **signs** the number ([signature](checksums.html)). So nobody can invent numbers and send a million false clicks.

The question "is it new?" and the note "now I know it" must be **one** step. Otherwise two copies could both hear "new". Redis can do this:

```
SET click:7f3a 1 NX EX 86400
```

`NX` means: only if it is not there yet. `EX 86400` means: forget it after 24 hours. The answer is "OK" (new, count it) or nothing (seen already).

::stack Where do we remember the numbers?
cols: Place | How it goes | Good for
{plain} Database with a "unique" rule | safe, but some ms for each click | a few hundred per second
{good} Redis, spread over some machines | under 1 ms, forgets by itself | most systems
{plain} Bloom filter first, then Redis | "surely new" needs no Redis at all | millions per second
::

5 billion numbers of 16 bytes are 80 GB. With everything Redis needs around them it is about 400 GB, so 10 to 20 machines. How a filter saves most questions: [Bloom filter](bloom-filter.html).

## 4. Clicks that come late

Anna clicks at 10:00:50. Then her train goes into a tunnel. The note arrives at 10:02:10. Which minute does it belong to? **The minute in which she clicked.** So we count by the time on the phone, not by our own clock.

::lanes Two clicks that belong to 10:00
x: 10:00, 10:01, 10:02, 10:03, 10:04
lane Clicked :: 0.05-0.45 Ben:ok; 0.5-0.95 Anna:hot
lane Arrived :: 0.1-0.5 Ben:ok; 2.15-2.6 Anna:hot
lane Counter :: 0-1 minute 10:00; 1-3 wait for late ones:warm; 3-4 write it down:ok
::

How long should the counter wait? Long waiting is exact, but the shop owner wants numbers now. So we do it in three steps:

::steps Quick first, exact later
After 1 to 2 minutes | write the number | the shop owner sees it
Up to 24 hours later | late clicks raise the number | nobody has to do anything
At night | count everything again | the bill is made from this
::

And if a phone has a wrong clock? A click "from tomorrow", or older than a day, gets our own time and a mark.

## 5. A crash in the middle

The counter dies at 10:05 and starts again. Has it counted note 5,000 already or not?

::cells Position and sums are saved together, every minute
row Notes: ..., 4998, 4999, 5000, 5001, 5002, ...
ptr 3: saved: "up to here, ad 7 has 1,204"
note: After the crash it goes back to 5000 and begins again from 1,204. Nothing is lost, nothing is double
::

One gap is left: what if the minute table was already written before the crash? Then it is written a second time. This does no harm if we write it in the right way:

::stack Say the result, not the change
cols: What we write | Once | Twice
{hot} "add 1,204 to ad 7, 10:05" | 1,204 | 2,408, wrong
{good} "ad 7, 10:05 **is** 1,204" | 1,204 | 1,204, still right
::

Doing something twice with the same result is called [idempotent](idempotency.html).

## 6. One ad that everybody clicks

The notes are spread over the counters by ad. During a big football match one ad gets 50,000 clicks per second. Its counter sweats, the others sleep.

The cure is known from [hot keys](hot-keys.html): split this one ad into eight parts (`7-0` to `7-7`), let eight counters work, and add up their eight sums at the end of the minute.

## 7. Quick reports

The shop owner asks for the last 30 days. How many rows must be read for one ad?

::bars The same 30 days, three tables
Minute table | 43,200 rows | 43200 | hot
Hour table | 720 rows | 720 | good
Day table | 30 rows | 30 | good
::

So a small job adds minutes to hours, and hours to days. The report service picks the table: up to a day: minutes, up to a week: hours, longer: days.

The rows are sorted by **shop first**, then by time. Every question is about one shop, so its rows lie side by side and are read in one go.

> warn: Different people cannot be added|1,000 different people on Monday and 1,000 on Tuesday are not 2,000: some came on both days. So we store a small sketch for each hour that can be joined with others: [HyperLogLog](hyperloglog.html).

## 8. The nightly recount

Programs have mistakes, and machines die at bad moments. So each night a second program counts the raw notes of the day, slowly and carefully, and compares.

::flow Two ways to the same number, and a judge
Raw store:db@0,0 | Night count:s@1,0 | Compare:p@2,0
Minute table:db@1,1 | Bill:ok@3,0
Raw store > Night count
Night count > Compare: 48,233
Minute table > Compare: 48,210
Compare +> Bill: 48,233
::

::stack What does the difference tell us?
cols: Difference | What we do
{good} Under 0.1% (here: 0.05%) | normal, take the number of the night
{plain} 0.1% to 1% | somebody looks for the reason
{hot} More than 1% | stop the bills, wake somebody up
::

## 9. False clicks

Some people click to hurt others, or to earn money with their own website.

::stack Signs of a false click
cols: What we see | Why it is strange
{plain} 100 clicks a minute from one address | nobody does that by hand
{plain} Click 50 ms after the ad appeared | no finger is so quick
{plain} The browser says "I am a robot program" | some do not even hide it
{plain} Hundreds of "different people" on one phone | probably a click farm
::

We do not throw such clicks away. They are **marked** and not billed. The shop owner can see: 48,233 clicks, of which 1,120 were not charged.

## The whole picture

::flow Quick numbers in the middle, the exact ones below
Phone:c@0,0 | Receivers:s@1,0 | Seen numbers:cache@2,0
Kafka:q@1,1 | Counter:hl@2,1 | Minute table:db@3,1
Raw store:db@1,2 | Night count:s@2,2 | Bill:ok@3,2
Shop's reports:s@3,0
Phone > Receivers
Receivers <> Seen numbers
Receivers > Kafka
Kafka > Counter
Counter > Minute table
Kafka > Raw store
Raw store > Night count
Night count > Bill
Minute table > Shop's reports
::

## When something fails

| What happens? | What do we do? |
| A receiver dies | The load balancer sends clicks to the others. The visitor still reaches the shop |
| Kafka does not answer | The receiver keeps notes on its own disk and sends them later |
| The counter dies | It goes back to its last saved position. Live numbers are late for a minute |
| Redis with the seen numbers dies | Its copy takes over. Double clicks that slip through are found at night |
| A mistake in the counting program | Repair it, and count the raw notes of these days again |

## The official words
| They say | It means |
| **Click stream** | All clicks as an endless row of events |
| **Stream aggregation (Flink)** | Adding up while they come |
| **Tumbling window, watermark** | One minute after the other, and "nothing older will come" |
| **Idempotency (impression ID)** | One number for each shown ad, so a click counts once |
| **Reconciliation** | Counted again at night from the raw clicks |
| **Click fraud** | Clicks by machines or rivals |
| **OLAP store** | A database for big questions about many rows |

!! Raw events are the truth: I store every click unchanged, so any number can be computed again.
!! Live numbers may be a little wrong, the bill may not. So a stream makes the dashboard and a nightly batch job makes the invoice.
!! I remove duplicates with a click ID that is created and signed when the ad is shown, and I write totals instead of increments, so a retry does no harm.

?? Why does the link go to our server first and not straight to the shop?
Then the note is safely written before the visitor leaves. A message sent in the background can get lost when the page closes.

?? Why is the click number made when the ad is shown?
Then a repeated click carries the same number and is found. And because the number is signed, nobody can invent clicks.

?? A click happened at 10:00:50 and arrives at 10:02:10. Where does it count?
In the minute 10:00, because the time of the click decides. The counter waits a little, and later clicks raise the finished number.

?? The counter writes a result, dies, and writes it again. Why is the number still right?
Because it writes "is 1,204" and not "add 1,204". The second time changes nothing.

?? What is the nightly recount good for if we already have live numbers?
It finds mistakes: lost, late or double clicks, and errors in the program. The bill uses its result.
