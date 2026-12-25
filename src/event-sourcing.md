title: Event sourcing: keep every change, not only the result
sum: Like a bank statement: the balance is only the sum of the lines. How state is rebuilt from events, why mistakes are never erased, and when this is worth it.
words: event sourcing event store stream append only replay apply snapshot projection command version optimistic concurrency upcasting crypto shredding audit history immutable compensating event
---
A table says: "lamps in stock: 7". But yesterday there were 12. Who took five? Sold, broken, stolen, a typing mistake? The table does not know. It only holds the **last** state, and each change has wiped out the one before.

**Event sourcing** stores the changes themselves. The state is worked out from them.

::tables Only the end, or the whole story
[normal table] product, stock
lamp, 7
op or
[events of the lamp] nr, what happened, how many
1, received, 20
2, sold, 8
3, broken, 1
4, sold, 5
5, returned, 1 !ok
::

20 − 8 − 1 − 5 + 1 = 7. The same number, but now with its history.

> ex: The bank statement|No bank stores only your balance. It stores each line: plus 500, minus 30, minus 12. The balance is the sum. And if the bank made a mistake, it does not erase a line. It adds a new one: "correction, plus 12".

## Rebuilding the state
Start with nothing and go through all events. For each kind there is a tiny rule:

```
def apply(stock, event):
    if event.kind in ("received", "returned"): return stock + event.count
    if event.kind in ("sold", "broken"):       return stock - event.count
```

::cells Step by step to the present
row Event: received 20, sold 8, broken 1, sold 5, returned 1
row Stock after it: 20, 12, 11, 6, 7:ok
::

## Where the events live
All events of **one** thing (this lamp, this account) form one **stream**, numbered 1, 2, 3. New ones are only added at the end. Nothing is ever changed or deleted.

::note One event
stream: "lamp-7", version: 6 || belongs to this lamp, and is its sixth
type: "sold", count: 2 || what happened, in the **past tense**
at: "2026-05-02T10:00Z", by: "order 51" || when and why
id: "ev-9001" || to notice doubles
::

A normal table in PostgreSQL is enough to begin with. There are also special databases for it. ([Kafka](kafka.html) is good for passing events on, but not as the only store: you cannot quickly ask it for "all events of lamp 7", nor say "only if the last one is number 5".)

## From a wish to an event
::seq Somebody wants two lamps
Customer | Program | Event store
0>1: sell 2 of lamp-7 (a command, a wish)
1>2: all events of lamp-7
2>1: 1 to 5
1: rebuild: stock is 7
1: rule: 7 is enough
1>2: add "sold 2" as number 6
2+>1: added
1+>0: done
::

A **command** is a wish and can be refused. An **event** is a fact and cannot.

### Two at the same moment
Both have read up to number 5. Both want to write number 6. The store accepts only one:

::seq The number protects
Seller A | Event store | Seller B
0>1: sell 5, as number 6
2>1: sell 4, as number 6
1+>0: accepted
1=>2: number 6 is taken
2: read again: stock is only 2. Refuse
::

## A mistake is not erased
Yesterday somebody typed "received 200" instead of 20. You do not touch the line. You add the opposite: "correction, minus 180". Everybody can later see what happened, and when it was noticed.

## Many events: snapshots
An account with 50,000 events would need 50,000 steps for each change. So from time to time you store the state as well:

::cells Start from the last picture, not from zero
row Events: 1:dim, 2:dim, ...:dim, 49900:dim, picture:cool, 49901:ok, ...:ok, 50000:ok
ptr 4: state after event 49900
brace 5-7: only these 100 are applied
::

The picture is only a help. You may throw it away at any time, because the events are the truth. And most things have so few events that they need none.

## Reading: ready tables beside it
"All lamps with less than 5 pieces" would mean rebuilding every product. So a small program follows the events and keeps ready tables. These are called **projections**, and this is exactly [CQRS](cqrs.html).

::flow One history, many views
Events:q@0,1
Stock now:db@1,0 | Sold per day:db@1,1 | What often breaks?:db@1,2
Events > Stock now
Events > Sold per day
Events > What often breaks?
::

These tables are a moment behind. That is the usual price.

## Two gifts
### New questions about the past
Today the boss asks: "Which products break most often on Mondays?" With a normal table you would begin to collect now, and know it in a year. Here you run through all old events, and the answer is there for the last five years.

### What was true on 3 March?
Apply only the events up to that day. Good for the tax office, for complaints and for finding a bug.

## The hard parts
### The events of 2023 have an old shape
They cannot be changed, but the program has moved on. So a small translator sits in between when reading: an old event goes in, one in the new shape comes out. This is called **upcasting**.

::flow Old event in, new shape out
Event from 2023^sold, 2:x@0,0 | Translator:hl@1,0 | New shape^sold, 2, shop unknown:ok@2,0
Event from 2023^sold, 2 > Translator
Translator > New shape^sold, 2, shop unknown
::

### "Please delete all my data"
The law gives people this right, but events are for ever. Two ways:
- Put no names into the events, only a number. The name lives in a normal table and can be deleted.
- Encrypt the personal part with a key for each person. Throw the key away, and nobody can read it any more.

### It is another way of thinking
Everybody in the team must learn it. A simple list needs a projection. Debugging means reading stories. This is a lot, if you only want to save a form.

## Not the same as event-driven
::stack Similar words
cols: | Event sourcing | [Event-driven](event-driven.html)
{plain} Is about | How **one** service stores its own data | How **several** services talk
{plain} The events are | The truth, kept for ever | News for others
{plain} Without them | The data is gone | Others do not hear of it
::

## When?
**Yes:** money, stock, insurance, medicine: wherever "how did it come to this?" matters or the law asks for it.

**No:** simple data, a profile page, a small app. Often a normal table plus a table "changes" is enough.

## The official words
| They say | It means |
| **Append only** | New lines are added, old ones are never changed |
| **Replay** | Going through all the lines again to get the state |
| **Optimistic concurrency** | Add only if nobody else has added since I looked |
| **Compensating event** | A new line that corrects an old one |
| **Audit trail (audit log)** | Who did what and when, complete |
| **Crypto shredding** | Deleting the key, so that a person's data can never be read again |

!! I store every change as an event that is never altered. The state is the result of applying them in order.
!! The version number of the stream makes sure that two writers cannot both add the same next event.
!! Reading goes through projections, long streams get snapshots, and a mistake is fixed with a new event.
?? How do you get the current stock?
Start at zero and apply all events of this product in order, or start from the last snapshot.
?? A wrong event was stored. What do you do?
Add a correcting event. The old one stays.
?? What is a snapshot for?
So that not all events must be applied each time. It is only a help and can be made again.
?? How can you delete personal data if events are for ever?
Keep it outside of the events, or encrypt it with a key per person and destroy the key.
?? What is the difference between a command and an event?
A command is a wish that may be refused. An event is something that has happened.
