title: Kappa architecture: one stream, and a tape you can rewind
sum: Only one path for live and old data. After a mistake you play the old events again into a new table, compare, and switch over.
words: kappa architecture stream log replay kafka flink retention tiered storage compaction reprocess backfill new table cut over lambda late events event time idempotent
---
A taxi app shows its drivers: "Earned today: 142 dollars." With the [Lambda architecture](lambda-architecture.html) the rules for that (tips, night bonus, fees) are written twice, once for the stream and once for the night. In the **Kappa architecture** there is only the stream:

::flow One path
Trips:c@0,0 | Log (Kafka):q@1,0 | Stream program:hl@2,0
Driver app:c@1,1 | Earnings table:db@2,1
Trips > Log (Kafka)
Log (Kafka) > Stream program
Stream program > Earnings table
Earnings table > Driver app
::

The idea behind it: a finished heap of old data is only **a stream that has already passed**. If the log keeps the events, you can simply rewind it, like a tape, and let them run through the same program again.

> ex: A film|You do not need one film for the cinema and another one for people who come late. Whoever wants to see the beginning rewinds.

## How do you repair a mistake?
You find out: the night bonus has been calculated wrongly for three weeks. All these numbers are in the table. What now?

::flow The new program runs beside the old one
Log (Kafka):q@0,1
Program 1:s@1,0 | Table 1:db@2,0
Program 2, repaired:ok@1,2 | Table 2:ok@2,2
Driver app:c@3,1
Log (Kafka) > Program 1: from now
Log (Kafka) > Program 2, repaired: from the start
Program 1 > Table 1
Program 2, repaired > Table 2
Table 1 > Driver app: still
Table 2 ~> Driver app: soon
::

::steps In this order
Repair the program | but do not touch the running one | drivers notice nothing
Start the new one at the beginning of the log | it fills a **new** table | runs for hours
Wait until it has caught up | both are now at the present event | table 2 is complete
Compare both tables | differences only where the bonus was wrong? | check
Switch the app to table 2 | one small change | done
Keep the old one for some days | then delete it | the way back
::

::lanes Six hours of catching up
x: 0 h, 2 h, 4 h, 6 h, 8 h
lane Program 1 :: 0-3.5 live, wrong bonus:warm
lane Program 2 :: 0-3 reads three weeks again:cool; 3-4 live, right:ok
mark 3.2: switch
::

## How long does rewinding take?
Say 2,000 events come in per second, and one machine manages 10,000.

::note The calculation
21 days × 86,400 s × 2,000 = 3.6 billion events || that must be read again
3.6 billion / 10,000 per second = 101 hours || with one machine: four days!
With 20 machines: 5 hours || so borrow many machines for the replay
::

While it catches up, new events keep coming. So it must be **much** faster than live.

And the log must have as many [partitions](kafka.html) as machines, otherwise they cannot share the work. The target table must stand so many writes, too.

## The log must keep the events
::stack How long do you keep them?
cols: Way | Meaning
{plain} 7 days | The usual setting. Then you can repair only one week
{good} Very long, old parts in cheap storage | Kafka keeps the last days on its disks, the rest lies in an [object store](object-storage.html)
{good} An archive beside it | Everything is also written to a [lake](data-lake.html), and is read from there for a replay
{plain} Only the newest value per key | Enough for "present address of customer 42", not for earnings
::

## Things that must be right
- **Doubles must be harmless.** After a crash some events come twice. Write "driver 9 on Dec 24: 142 dollars" and not "add 12 dollars".
- **Use the time of the event.** In a replay three weeks run through in six hours. Whoever looks at the clock on the wall puts everything into today. ([Event time](streaming-engines.html))
- **Late events.** A phone was offline for two days. How long do you wait, and what happens to what comes even later?
- **No side effects.** The program sends an email "Your weekly earnings"? In a replay all of them would go out again! Such things belong into a separate step.
- **Old forms of events.** After two years the events look different. The program must understand the old ones too.

## When does it not fit?
::flow Two questions decide
Same calculation for old and new?:p@0,0 | Can all old events be replayed?:p@1,0 | Kappa:ok@2,0
Lambda or a plain night job:s@1,1
Same calculation for old and new? > Can all old events be replayed?: yes
Can all old events be replayed? +> Kappa: yes
Same calculation for old and new? > Lambda or a plain night job: no
Can all old events be replayed? > Lambda or a plain night job: no
::

- A calculation over **everything at once**, such as training a model or joining five years of data, is easier and cheaper as a batch job.
- With hundreds of terabytes a replay takes too long.
- If nobody needs live numbers, a simple job at night is the best solution. A stream has to be watched day and night.

::stack Compared once more
cols: | Lambda | Kappa
{plain} Programs | Two | One
{plain} Truth | The archive of all events | The log of all events
{plain} After a mistake | The next night job | A replay into a new table
{plain} Hard part | Keeping two programs equal | Long storage and quick replay
::

## The official words
| They say | It means |
| **Single pipeline** | Only the stream, one program |
| **Replay (reprocessing)** | Reading the old events again with new code |
| **Retention, tiered storage** | How long Kafka keeps them, and cheap space for the old ones |
| **Log compaction** | Only the last value of each key is kept |
| **Cut over** | Switching to the new table when it has caught up |
| **Backfill** | Filling in the past |

!! Kappa has one path: a log that keeps all events, one stream program, and result tables.
!! To repair a mistake I start the corrected program at the beginning of the log into a new table, compare, and switch.
!! It only works if the log keeps the events long enough and the replay is much faster than live.

?? What is the difference to Lambda?
There is no separate night job. Old and new data run through the same program.
?? Why a new table and not the old one?
The app keeps working with the old one, you can compare both, and you can go back.
?? What must be true for a replay to end at all?
Reading again must be much faster than new events come in.
?? Why must the program use the time of the event?
In a replay old events come today. By the clock on the wall they would all be counted for today.
?? Which kind of work does not fit?
Large calculations over everything at once, such as training a model, or data that cannot be replayed.
