title: Idempotency: safe to do twice
sum: Answers get lost, so people and programs try again. How to make sure that trying again never charges a card twice.
words: idempotent idempotency key retry duplicate request exactly once effect unique constraint race condition put delete post 409 202 payment stripe deduplication
---
> ex: The lift button and the sugar|You press the lift button five times. One lift comes. Pressing again changed nothing. That is **idempotent**. Now put sugar into your tea five times. That is not. Paying is like sugar. This lesson turns it into a lift button.

## The problem: the answer gets lost
::seq The money was taken, but the phone does not know it
Phone | Shop | Bank
0>1: pay 40 for order 51
1>2: take 40
2+>1: done
1x>0: done || the connection breaks here
0: nothing came. Did it work?
0>1: pay 40 for order 51 || so it tries again
1=>2: take 40
2=>0: 80 gone instead of 40
::

From the phone's side three things look exactly the same: the request never arrived, the shop is still working, or only the answer was lost. So it **must** try again. The server has to make that harmless.

## Some things are safe by nature
**Idempotent** means: doing it twice leaves the world in the same state as doing it once.

::stack Look at the state afterwards, not at the answer
cols: Command | Once | Twice | Safe?
{good} "The status is: paid" | paid | paid | Yes
{good} "The email is: anna@x.com" | anna@x.com | anna@x.com | Yes
{good} "Delete photo 7" | gone | still gone | Yes
{hot} "Add 10 to the balance" | +10 | +20 | No
{hot} "Make a new order" | 1 order | 2 orders | No
::

So the first trick costs nothing: **say what the result shall be, not what to change.** "Set the count to 3" is safe, "one more" is not.

HTTP has the same idea in its methods:

| Method | Meant to be idempotent? | Why |
| GET | Yes | It only reads |
| PUT | Yes | "Make it look like this" |
| DELETE | Yes | Gone is gone, even if the second answer is 404 |
| POST | No | "Make a new one", each time |
| PATCH | Depends | "set price to 5" yes, "price + 1" no |

## The cure for the others: a key
The phone makes a long random number **once per button press** and sends it with every try. This is the **idempotency key**.

::seq The same key, so the shop recognises the second try
Phone | Shop | Bank
0: key = 8f3a...
0>1: pay 40, key 8f3a
1: key is new: write it down
1>2: take 40
2+>1: done
1: write the answer next to the key
1x>0: done
0>1: pay 40, key 8f3a || same key!
1: I know this key
1+>0: done || the saved answer. The bank is not asked
::

> warn: One key per wish, not per try|If the phone makes a new key for the second try, everything was for nothing. Make the key before the first try and keep it until the answer is there. And a new purchase of the same thing needs a new key.

## What the server writes down
::tables One row per key
[idempotency_keys] key, user, fingerprint, state, answer
8f3a, 7, c41d, done, 201 + payment 581 !cool
b702, 7, 09ee, working, (empty) !warm
::

- **user:** two people may use the same key by accident. They must not see each other's answer.
- **fingerprint:** a [hash](checksums.html) of the request. See below.
- **state:** working or done.
- **answer:** what we said the first time, so that we can say it again.

::flow What happens when a request comes in
Request with key:c@0,0 | Key known?:hl@1,0
Write "working":s@2,0 | Do the work:s@2,1 | Save the answer:ok@2,2
Same content?:s@1,1 | Refuse, 422:bad@0,1
Done already?:s@1,2 | Send the saved answer:ok@1,3 | "Still working", 409:w@0,2
Request with key > Key known?
Key known? > Write "working": no
Write "working" > Do the work
Do the work > Save the answer
Key known? > Same content?: yes
Same content? => Refuse, 422: no
Same content? > Done already?: yes
Done already? +> Send the saved answer: yes
Done already? > "Still working", 409: no
::

### The same key for something else
Key 8f3a came with "pay 40". Now it comes with "pay 400". That is a bug in the client. The fingerprint shows it: **refuse**, do not guess.

### Both tries at the same moment
The user pressed twice, very quickly. Both requests look for the key, both find nothing, both pay.

::seq Look first, then write: a hole of some milliseconds
Request 1 | Table of keys | Request 2
0>1: is 8f3a there?
2>1: is 8f3a there?
1>0: no
1>2: no
0!: pays
2!: pays too
::

The cure: do not look first. **Write at once**, and let the database decide. The column `key` is unique, so only one of the two can write it.

```
INSERT INTO idempotency_keys (key, user_id, fingerprint, state)
VALUES ('8f3a', 7, 'c41d', 'working')
ON CONFLICT DO NOTHING;
-- 1 row written: I am the first, do the work
-- 0 rows written: somebody was before me, look at the state
```

### The first try is still running
| Answer | Meaning for the phone |
| 409 Conflict | "Already working on it, ask again in a moment" |
| 202 Accepted | "Taken, here is where you can see the result" |
| Wait some seconds | The second request simply gets the first one's answer |

All three are fine. Starting the work a second time is not.

## What if the server dies in the middle?
The key says "working", and nobody is working any more. Was the card charged or not?

::steps Three rules that close the hole
Write the key and your own data in **one** transaction | Then either both are there or none
Pass a key on to the bank as well | If you ask the bank again with the same key, it does not pay twice
A small program looks for "working" older than some minutes | It asks the bank what happened and finishes the row
::

## Where, and how long?
- **Where:** in the database, next to the payments. A cache such as Redis is fine for things that do not hurt. If losing the key can charge somebody twice, do not keep it in a memory that may forget.
- **How long:** longer than anybody tries again. 24 hours is common. Then delete, or the table grows forever.

## The same idea with queues
A [queue](queues.html) may bring a message twice. The worker has the same cure: it writes down which messages it has done.

::seq A message comes twice, and the mail goes out once
Queue | Worker | Table "done"
0>1: message m9
1>2: write m9
2+>1: written, you are the first
1: sends the mail
0>1: message m9 again
1>2: write m9
2=>1: already there
1+>0: thank you, finished || and does nothing
::

> note: "Exactly once"|Nobody can promise that a message **arrives** exactly once. But "arrives at least once" plus "safe to do twice" has the same **effect** as exactly once. That is what people mean.

## The official words
| They say | It means |
| **Naturally idempotent** | Safe by itself, for example "set the name to Anna" |
| **Deduplication** | Noticing the second copy and leaving it out |
| **Race condition** | Two copies arrive at the same moment, and both think they are first |
| **Retention period** | How long the numbers are remembered |

!! The client cannot know whether the request or only the answer was lost, so it must retry, and I must make the retry safe.
!! The client sends one key per wish. I write the key with a unique constraint before I do the work, and I return the saved answer for repeats.
!! At least once delivery plus an idempotent worker gives the effect of exactly once.
?? What does idempotent mean?
Doing it several times leaves the same state as doing it once.
?? Why must the key be made before the first try?
So that all tries carry the same key. A new key would look like a new wish.
?? Why is "look for the key, then write it" wrong?
Two requests can look at the same moment and both find nothing. Write at once with a unique column and see who wins.
?? The same key comes with another amount. What do you do?
Refuse. The fingerprint shows that it is not the same request.
?? Is DELETE idempotent, although the second answer may be 404?
Yes. The state afterwards is the same: the thing is gone.
