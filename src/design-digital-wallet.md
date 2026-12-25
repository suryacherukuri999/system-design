title: Design a digital wallet (like PayPal)
sum: Anna sends Ben 20 dollars, and one second later he has them. The money must never get lost, never appear twice, and at night every cent must be explained.
words: design digital wallet paypal venmo cash app balance transfer peer to peer p2p top up withdraw double spending ledger double entry idempotency hot wallet deadlock lock ordering fraud reconciliation money in transit
---
The [payment lesson](design-payment.html) is about paying in a shop with a card. A wallet goes one step further: people keep money **with us**, and send it to each other. So we are a little like a bank.

> ex: A notebook in a shared flat|Everybody puts money into one box. A notebook says how much of it belongs to whom. When Anna pays Ben back, nobody touches the box. One line is written: "Anna 20 less, Ben 20 more". A wallet is this notebook, only for 60 million people.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Load money, from a card or a bank | Some seconds
{plain} Send money to another person | Within one second
{plain} Pay money out to a bank | One or two days, that is normal
{plain} See the balance and the history | Always right
{hot} Nobody spends money they do not have | Never, not even with two phones at once
{hot} Every cent can be explained | Even after seven years
::

## Rough numbers

::steps Small numbers, but no mistake allowed
Payments | 30 million a day | 350 per second
On pay day in the evening | 5 times more | 1,700 per second
Looks at the balance | 12 million people × 10 | 1,400 per second
All wallets | 60 million × 200 bytes | 12 GB
The book | 2 lines × 300 bytes each time | 6.6 TB per year
::

A good database can nearly do this alone. So the question is not "how fast?", it is "how do we stay **right**, even if something breaks in the middle?"

## 1. Three ways the money moves

::flow Only the middle one happens completely in our house
Anna's card:x@0,0 | Anna:hl@1,0 | Ben:hl@2,0 | Ben's bank:x@3,0
zone Our notebook@1,0,2,0
Anna's card > Anna: load
Anna > Ben: send
Ben > Ben's bank: pay out
::

## 2. A number and a book
For each wallet we keep two things: the **balance**, one number, quick to read. And the **book** (ledger): every movement, one line each.

::tables Anna's day
[book] what, change, after it
loaded from card, +50.00, 50.00
to Ben, -20.00, 30.00
from Cara, +5.00, 35.00 !ok
op must be the same
[wallets] person, balance
Anna, 35.00 !ok
::

- In the book nothing is ever changed or deleted. If something was wrong, a **new** line puts it right.
- Every movement has two sides, minus here and plus there, so the sum of all lines is always zero. How this works is shown in the [payment lesson](design-payment.html).
- We count whole cents: 20.00 is stored as 2000. Computers make small mistakes with numbers like 0.1.

## 3. Sending money
Four things must happen together, or not at all. That is exactly what a [transaction](transactions.html) is for.

```sql
BEGIN;
UPDATE wallets SET balance = balance - 2000
WHERE id = 1 AND balance >= 2000;   -- Anna. 0 rows changed? Then stop
UPDATE wallets SET balance = balance + 2000
WHERE id = 2;                       -- Ben
INSERT INTO book VALUES (77, 1, -2000), (77, 2, +2000);
COMMIT;
```

If the machine dies after the second line, the database forgets everything that came before. Anna still has her money.

And if Anna's phone hears nothing and sends the same thing again? Each payment has a number that the phone chose (here 77). The second try finds "77 is already done" and gets the same answer ([idempotency](idempotency.html)).

## 4. Two phones, one wallet
Anna has 100.00. On two phones she presses "send 100" at the same moment.

::seq The row is locked, so the second one has to wait
Phone 1 | Wallet of Anna | Phone 2
0>1: take 100, if there are 100
1!: locked for phone 1
2>1: take 100, if there are 100
wait 2: phone 2 waits some ms
0>1: done
1: balance 0, open again
1x>2: only 0 there, sorry
::

"Look" and "take" are **one** step here. If the program first read the balance and then wrote it, both phones would see 100.

## 5. Both at once, in both directions
Anna sends to Ben, and Ben sends to Anna, in the same millisecond. One holds Anna's row and wants Ben's. The other holds Ben's row and wants Anna's. Both wait forever. That is a **deadlock**.

The cure is a simple rule: **always lock the wallet with the smaller number first**, no matter who pays.

::seq Both begin with wallet 1, so nobody blocks the other
Anna pays Ben | Wallet 1 | Wallet 2 | Ben pays Anna
0>1: lock
3>1: lock
wait 3: has to wait
0>2: lock
0: pays, then opens both
1+>3: now it is your turn
3>2: lock
3: pays, then opens both
::

## 6. Money from outside, money to outside
Here a bank takes part, and it may need seconds or days. We cannot keep a row locked for so long. So it becomes two steps. But which one first?

::stack First take, then give
cols: | First | Then | The wrong way round
{plain} Load | Take it from the card | Add it to the wallet | Anna spends it here, and then the card says "no"
{plain} Pay out | Take it out of the wallet | Send it to the bank | The bank pays, and Ben spends the same money here again
::

::flow The life of a pay out
Asked:p@0,0 | Out of the wallet:s@1,0 | Sent to the bank:s@2,0 | Arrived:ok@3,0
Put back:bad@2,1
Asked > Out of the wallet
Out of the wallet > Sent to the bank
Sent to the bank +> Arrived: yes
Sent to the bank => Put back: no
::

If the bank does not answer, that is not a "no". The money stays in the state "sent", and we ask again later with the same number. Never simply send it twice.

## 7. A wallet that never rests
Changing one row takes about 5 ms, and only one can do it at a time. So one wallet can take part in 200 payments per second. That is plenty for a person. But a big shop or a concert gets 2,000.

::bars Payments per second into one wallet
One by one | 200 | 200 | hot
Ten drawers | 2,000 | 2000 | warm
100 in one go | 20,000 | 20000 | good
::

::cells Ten drawers of one shop, each is an own row
row Drawer: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
row Has: 410, 395, 402, 388, 420, 399, 405, 391, 415, 375
note: Each payment goes into any drawer. The balance is the sum, 4,000
::

- **Ten drawers**: ten people can put money in at the same time. Taking out is harder, one drawer may have too little.
- **100 in one go**: write 100 lines into the book, then change the balance once. The shop sees its money a tenth of a second later.

Both are only good for money that comes **in**. For normal people we keep the simple way.

## 8. Anna here, Ben there
If we grow, the wallets lie on many machines ([sharding](sharding.html)). Then one transaction cannot reach both. The trick: an account called **"on the way"**.

::seq Two small steps, each one complete in itself
Machine 1 (Anna) | Kafka | Machine 2 (Ben)
0: Anna -20, on the way +20
0>1: 20 for Ben, number 77
1>2: 20 for Ben, number 77
2: on the way -20, Ben +20
2+>1: got it
::

::tables At every moment the sum is zero
[machine 1] account, change
Anna, -20.00
on the way, +20.00
op a second later
[machine 2] account, change
on the way, -20.00
Ben, +20.00
::

Nothing can get lost in between: line and message are saved together ([outbox](outbox.html)). If the message comes twice, machine 2 already knows number 77. If Ben's wallet is closed, the money takes the same way back.

## 9. Is this really Anna?
Where there is money, there are thieves. Before each payment we have about 100 ms for some questions.

::steps Quick questions, before the money goes
Too often? | more than 10 payments in one hour | a counter in Redis
Too much? | over 2,000 a day, for new accounts 300 | a counter in Redis
Too strange? | new phone, new receiver, and everything at once | some fixed rules
Like known frauds? | a model has learned from old cases | points from 0 to 100
::

::stack What happens then
cols: Points | We do this
{good} 0 to 30 | The money goes at once
{warm} 31 to 80 | "Please type the code we sent you"
{hot} over 80 | Stop. A person looks at it
::

## 10. Every night we count
- Is the sum of all lines in the book zero?
- Is each balance the same as the sum of its lines?
- Does our list say the same as the list of the bank?

If one answer is no, somebody gets a call. We never quietly "correct" a balance.

## The whole picture
::flow Around the book, everything else
Anna's phone:c@0,0 | Gateway:lb@1,0
Risk check:hl@0,1 | Wallet service:s@1,1 | Numbers seen:cache@2,1 | Banks, cards:x@3,1
Night check:w@0,2 | Wallets, book:db@1,2 | Kafka:q@2,2 | Bank link:w@3,2
Message to Ben:w@2,3
Anna's phone > Gateway
Gateway > Wallet service
Wallet service > Risk check
Wallet service > Numbers seen
Wallet service > Wallets, book
Wallets, book > Kafka
Kafka > Bank link
Bank link <> Banks, cards
Kafka > Message to Ben
Night check > Wallets, book
::

## When something fails
| What breaks | What happens |
|---|---|
| The app hears nothing | It sends the same number again. The money moves only once |
| A server dies in the middle | The transaction is thrown away, nobody has lost anything |
| The database | A copy that has every line takes over ([synchronous](replication.html)). Better wait 30 seconds than lose one payment |
| The bank | Loading and paying out wait. Sending between people goes on |
| The risk check | Small sums go through, large ones wait |

## The official words
| They say | It means |
| **Double entry ledger** | Each payment is two lines whose sum is zero |
| **Idempotency key** | A second click does not pay twice |
| **Pessimistic lock, lock ordering** | Lock both accounts, always the smaller number first |
| **Hold (money in transit)** | Left here, not yet arrived there |
| **Saga (compensation)** | The step that gives the money back |
| **Reconciliation** | Compare our book with the bank every day |

!! "The balance and two ledger entries change in one ACID transaction, with a conditional update, so nobody can spend the same money twice."
!! "I always lock the wallet with the smaller id first. That prevents deadlocks when two people pay each other."
!! "For loading I charge first and credit second, for withdrawals I debit first and send second. So a failure never creates money."

?? Why do we keep the balance, if it can be counted from the book?
Because reading one number is quick. The book is the truth, and each night we check that both say the same.
?? What happens when Anna sends her last 100 dollars twice at the same moment?
The first one locks the row and takes the money. The second one waits, then sees 0 and is refused.
?? Why do we lock the smaller number first?
Then two payments between the same people begin at the same wallet. One waits for the other, and nobody waits in a circle.
?? Ben wants his money on his bank account. Do we send it first or take it out of the wallet first?
Take it out first. Otherwise he could spend it here while it is already on its way to the bank.
?? Anna and Ben are on two machines. Where is the money between the two steps?
In the account "on the way". So the sum is zero at every moment, and nothing gets lost.
