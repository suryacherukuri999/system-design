title: Good log lines: notes that help at 2 in the morning
sum: What belongs into a log line, how loud it should be, how lines find each other, what must never be written, and how to keep the amount small.
words: logging structured json log level debug info warn error fatal correlation id request id trace id context pii redaction masking asynchronous buffer sampling rate limit stdout noise retention centralized
---
2 AM. Payments fail. You open the log and find this:

```
Something went wrong
Error in payment
Retrying...
Something went wrong
```

Whose payment? Which order? Why? Nobody knows. A log is a letter to somebody who is tired and does not know what you were thinking. Perhaps that is you.

> ex: The logbook of a ship|"Storm" is a bad entry. "14:03, wind force 9 from the west, front sail torn, course changed to north" helps everybody who reads it later.

## A good line answers five questions
::note One line, as fields
"time": "2026-12-24T02:03:07.412Z" || when? Always world time (UTC)
"level": "error", "service": "payment" || how bad, and who speaks?
"trace": "9f2c", "order": 7, "customer": 42 || which request, whom does it concern?
"message": "Bank did not answer" || what happened?
"reason": "timeout", "ms": 3000, "try": 3 || why, and what was tried?
::

**Fields instead of sentences.** "Payment of customer 42 for order 7 failed after 3000 ms" is nice for people, but a computer cannot search in it well. With fields you can ask: all lines with `service = payment` **and** `ms > 2000`, grouped by `reason`. In books: *structured logging*.

And everybody must use **the same names**. If one team writes `customer`, another `cust_id` and a third `userId`, no search finds all of them.

## How loud?
::stack Five levels
cols: Level | Meaning | Example
{plain} DEBUG | Only for searching mistakes. Off in the live system | "Cache asked for key p:5"
{tcp} INFO | An important step went well | "Order 7 placed"
{warm} WARN | Strange, but we could go on | "Bank slow, second try worked"
{hot} ERROR | One request has failed | "Order 7 could not be paid"
{bits0} FATAL | The program cannot go on | "No connection to the database at the start. Bye"
::

The wrong level does harm. If "wrong password" is an ERROR, there are 10,000 errors a day, and the real one drowns. A customer who types a wrong password is not a mistake of the program. That is INFO.

## The lines of one request must find each other
A click passes five services, and each writes its own lines, mixed with those of a thousand other clicks. So the first one gives the request a number, and everybody passes it on and writes it into every line.

::seq One number for the whole journey
Gateway | Orders | Payment
0: new request: trace 9f2c
0>1: place order (trace 9f2c)
1: writes: 9f2c, order 7 placed
1>2: pay (trace 9f2c)
2!: writes: 9f2c, bank timeout
::

::tables Search: trace = 9f2c
[all lines, from five services] time, service, message
02:03:04.100, gateway, POST /orders
02:03:04.180, orders, Order 7 placed !ok
02:03:07.412, payment, Bank did not answer: timeout !hot
02:03:07.430, orders, Order 7 cancelled !warm
::

You do not have to think of it in each line. Put the number and the customer once into the "context" at the beginning of the request, and the logging library adds them everywhere.

## What do I write, and what not?
::stack A small list
cols: Yes | No
{plain} Start and end of a request, with time and result | Each round of a loop
{plain} Important steps: order placed, money paid | "Now I am in function X"
{plain} Each error, once, with its reason | The same error again in every layer
{plain} Calls to other systems: who, how long, result | The whole answer with 2 MB
{plain} Start of the program, with its version and settings | Passwords that are in the settings
::

**Once per error.** The database layer writes it, the service writes it again, the page writes it a third time: one failure, three alarms. Rule: pass it on **or** write it down, not both.

> warn: Never into the log|Passwords, card numbers, login tokens, health data, whole requests. Many people can read logs, they are copied to many places and kept for months. Let the library cover such fields by itself: `"card": "**** 4242"`.

## Logging costs, too
Writing a line to disk takes time. If a customer waits for it, 100 lines make each click slower.

::flow The customer does not wait for the log
Request:c@0,0 | Program:s@1,0 | Answer:ok@2,0
Small buffer:q@1,1 | Writer in the background:w@2,1
Request > Program
Program +> Answer
Program > Small buffer: drop it there
Small buffer > Writer in the background
::

The price: if the program crashes, the last lines are missing, and exactly those would be interesting. So write errors at once, and only the rest later.

::bars A service with 2,000 requests per second, 1 KB a line
20 lines per request | 3.5 TB a day | 3456 | hot
3 lines per request | 0.5 TB a day | 518
Errors all, the rest 1 of 20 | 0.03 TB a day | 30 | good
::

- INFO in the live system, DEBUG only for an hour when you search something. It must be possible to switch without a new version.
- The same warning 5,000 times a second? Write it once, with "5,000 times".
- Of normal, successful requests keep a part, of errors keep all.

## Where to?
Not into a file on the server: servers come and go, and nobody wants to open 200 of them. The program simply writes to its normal output (*stdout*), and a collector brings all lines to one place. That is the next lesson: [collecting logs](log-aggregation.html).

## The official words
| They say | It means |
| **Structured logging (JSON)** | Fields instead of a sentence, so that a machine can search |
| **Log level** | DEBUG, INFO, WARN, ERROR |
| **Correlation ID** | One number for one call, in every line |
| **PII redaction (masking)** | Names and cards are blacked out |
| **Sampling** | Keep only a part of the harmless lines |
| **Asynchronous logging** | The app does not wait for the disk |
| **Retention** | How long the lines are kept |

!! I write fields, not sentences: time, level, service, trace number, who, what, why.
!! The trace number is in every line, so I find all lines of one request over all services.
!! Never passwords, cards or tokens. And each error once, not in every layer.

?? Why are fields better than sentences?
A computer can search, filter and count by them, for example all payments slower than 2 seconds.
?? A customer types a wrong password. Which level?
INFO. The program works as it should. ERROR is only for things that went wrong in the system.
?? How do lines from five services find each other?
By the same request number (trace id), which each service passes on and writes into each line.
?? What is bad about writing lines in the background?
After a crash the last lines may be missing. So write errors at once.
?? The same error is logged in three layers. What is better?
Pass it on in the lower layers, and write it once, where it is handled.
