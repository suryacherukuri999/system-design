title: Design a payment system
sum: Money may never be lost and never be taken twice, although every part in between can fail. Keys, states, double bookkeeping, and the nightly comparison.
words: design payment system stripe paypal wallet ledger double entry idempotency key psp webhook reconciliation authorize capture refund exactly once pci tokenization saga
---
## What should it do?
::stack Agree on this first
cols: What it does | How well
{plain} Take money from customers (by card) | Never twice, never lost
{plain} Pay out to the sellers | Every cent can be explained, also years later
{plain} Give money back | 1 million payments per day
::

1 million per day are only **about 10 per second**. So this is not a question of speed. It is a question of **being right**. Say this in the interview, many people get it wrong.

## Who takes part?
::flow We never touch the card number
Anna:c@0,0 | Shop:s@1,0 | Payment service:hl@2,0 | Payment company:x@3,0
Ledger:db@2,1 | Banks:x@3,1
Anna > Shop
Shop > Payment service
Payment service > Payment company
Payment company > Banks
Payment service > Ledger
Anna ~> Payment company: card number
::

The card number goes from Anna's browser **directly** to the payment company (Stripe, Adyen ...). We only get a replacement (`card_x71`, a **token**). If somebody steals our database, there are no card numbers in it. It also saves us very strict rules (PCI).

## A payment is a small machine
::flow The states, and nothing else is allowed
created:s@0,0 | sent:cache@1,0 | paid:ok@2,0 | given back:x@3,0
failed:bad@1,1
created > sent
sent +> paid
sent => failed
paid > given back
::

Each step is written into the database **before** we do it. So after a crash we always know where we were.

## The worst case: silence
We ask the payment company, and no answer comes. Is the money taken or not?

::seq The key makes the repeat harmless
Shop | Payment service | Payment company
0>1: charge 30, order 7
1: saves: sent, key pay-7
1>2: charge 30, key pay-7
2: takes the money
2x>1: done || the answer gets lost
wait 1: 10 seconds, nothing
1=>2: charge 30, key pay-7 || the same key!
2+>1: this one was already paid
1+>0: paid
::

The key is made **once** for each order and saved before the first try. A new key for the second try would mean: pay twice ([idempotency](retries-breakers.html)).

Never answer "failed" after silence. The right state is "**not clear yet**". Then: ask again, or wait for the message from the payment company.

### They also call us
Some payments take longer (bank transfer, a check by the bank). The payment company then calls an address of ours when it is finished: a **webhook**.

::steps What to do with such a call
Is it really them? | Check the signature
Do I know it already? | It may come twice: compare the number
Save it | first save, then answer 200
Then work | "paid" may also arrive before my own answer
::

## The ledger: every cent has two sides
Do not write "Anna's balance = 70". Write down each **movement**, always in pairs: what one account loses, another one gets. Shops have done this for 500 years (double bookkeeping).

::tables Anna pays 30 dollars, 1 is our fee
[entries] payment, account, amount
pay-7, Anna's card, -30 !hot
pay-7, seller Ben, +29 !ok
pay-7, our fee, +1 !ok
::

- The sum of each payment is **0**. If not, something is wrong, and an alarm rings.
- Entries are never changed or deleted. A mistake is corrected by a new, opposite entry.
- The balance is the sum of all entries. (For quick reading you also keep it ready.)

::cells The sum of all entries is always zero
row pay-7: -30:hot, +29:ok, +1:ok, = 0
row pay-8: -50:hot, +48:ok, +2:ok, = 0
row back-7: +30:ok, -29:hot, -1:hot, = 0
::

All entries of one payment are written in **one** [transaction](transactions.html). This is a clear case for SQL.

> warn: Never count money with 0.1 + 0.2|Computers are a little inexact with decimal numbers: 0.1 + 0.2 gives 0.30000000000000004. So store whole **cents**: 3000 instead of 30.00.

## Reserve and take
Cards know two steps: first **reserve** (the money is blocked), later **take**. Hotels and shops use it: reserve when ordering, take when the parcel leaves. If the lamp is sold out, simply let the reservation go. That is much better than giving money back ([sagas](distributed-transactions.html)).

## After the payment
Many others want to know about it: send the email, start the parcel, pay the seller. Do not call them one after the other. Write an event into the **outbox**, in the same transaction as the ledger:

::flow Saved and told, in one step
Payment service:s@0,0 | Ledger + outbox:db@1,0 | Queue:q@2,0 | Email:s@3,0
Parcel:s@3,1
Payment service > Ledger + outbox: 1 step
Ledger + outbox > Queue
Queue > Email
Queue > Parcel
::

## Every night: compare
Trust nobody, not even yourself. Every night the payment company sends a list of all its payments. A job compares it line by line with our ledger (**reconciliation**).

::tables Three cases
[comparison] payment, ours, theirs, what_to_do
pay-7, 30, 30, fine !ok
pay-8, 50, -, did our request arrive? !warm
pay-9, -, 20, money without an order! !hot
::

The differences go to a person. This finds every mistake that all other safety nets have missed.

## When something fails
| What happens? | What do we do? |
| Anna presses "pay" three times | One key per order: one payment |
| No answer | State "not clear", ask again with the same key |
| Payment company is down | [Circuit breaker](retries-breakers.html), and a second company as reserve |
| Our database is down | Then take no payments. Better closed than wrong |
| Fraud | A quick check before: too many tries, unusual country, stolen card list |

## The official words
| They say | It means |
| **PSP (payment service provider)** | The company that talks to the card networks, like Stripe |
| **Authorize, capture** | Reserve the money, and take it later |
| **Idempotency key** | One number for one payment, so that nobody pays twice |
| **Double entry ledger** | Each payment is two lines whose sum is zero |
| **Tokenization (PCI DSS)** | We keep a stand in for the card, never the card |
| **Refund, chargeback** | We give it back, or the bank takes it back |

!! This is about being right, not about speed: 1 million payments a day are only 10 per second.
!! Each payment gets one key, saved before the first try. After silence I ask again with the same key.
!! I keep a ledger with two sides whose sum is zero, never change entries, and compare every night with the payment company.

?? Why must the key be saved before the first try?
After a crash we would otherwise not know it any more, make a new one, and charge a second time.
?? What does the ledger look like?
Every movement as entries whose sum is zero. Nothing is changed or deleted, mistakes get an opposite entry.
?? No answer from the payment company. Do you tell the customer "failed"?
No. It is not clear. I ask again with the same key, or wait for their message.
?? Why do you store cents as whole numbers?
Decimal numbers are slightly inexact in computers, and money must be exact.
?? What is reconciliation?
Comparing our ledger with the list of the payment company every night, to find any difference.
