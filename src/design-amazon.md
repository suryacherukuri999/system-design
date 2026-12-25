title: Design an online shop like Amazon
sum: 700 people look for each one who buys. So looking must be fast, and buying must be right. From the product page over the cart to an order that is paid exactly once.
words: design amazon e-commerce online shop product catalog search cart checkout inventory stock oversell order saga reservation recommendation black friday
---
An online shop is really two systems under one roof. In the first one people **look around**. In the second one they **pay**. Both need the opposite of each other. Whoever says that first has half the interview behind them.

> ex: A large department store|Thousands walk through the rooms, look and touch. There must be space for all of them, and nobody minds if a price tag is a minute old. At the till only a few people stand. But there every cent must be right.

## What should it do?

::stack Agree on this first
cols: What people can do | How well
{plain} Search and look at products | Under 200 ms
{plain} Put things into a cart | At once, also without an account
{plain} Pay | Exactly once, never more pieces than there are
{plain} Follow the order | "Packed", "on its way"
{plain} All of this on Black Friday | With ten times as many people
::

We leave out the sellers' side and the work inside the warehouse.

## Rough numbers

::steps Almost everybody only looks
Pages | 80 million people × 20 pages | 18,500 per second
Changes in carts | 400 million per day | 4,600 per second
Orders | 3 of 100 people buy: 2.4 million per day | 28 per second
Products | 200 million × 10 KB | 2 TB
Pictures | 200 million × 5 × 300 KB | 300 TB
::

About **700 pages for one order**. So we build the two sides in different ways:

::stack Two halves of the same shop
cols: Question | Looking | Buying
{plain} How often? | 18,500 per second | 28 per second
{plain} May it be a few seconds old? | yes | no
{plain} If something is broken | show the page without this part | better stop than sell wrongly
{plain} Helps most | copies, copies, copies | one place that knows the truth
::

## 1. The product page

It looks like one page. In truth it is put together from many answers:

::flow Red may be missing, and the page still opens
Phone:c@0,1 | Page builder:s@1,1
CDN:cache@0,0 | Texts:db@2,0 | Price and stock:db@2,1
Reviews:s@2,2 | Others bought:bad@1,2
Phone > CDN: pictures
Phone > Page builder
Page builder > Texts
Page builder > Price and stock
Page builder > Reviews
Page builder => Others bought: waits 100 ms at most
::

- **Pictures** come from a [CDN](cdn.html) near you. That alone takes away most of the load.
- **Texts** hardly ever change, so they come from a [cache](caching.html). A lamp has watts, a shirt has a size, a book has pages. Such different things fit well into a [document database](document-databases.html).
- **Price and stock** are asked fresh, or are a few seconds old at most.

## 2. Search

The search does not look into the product database. It has its own [word index](search.html), and every change flows into it by itself, after 1 to 5 seconds ([change data capture](change-data-capture.html)).

What is special in a shop: the best answer is not only the one that fits the words. It is the one people are happy to buy.

::stack Points for "red lamp"
cols: Product | Words fit | Sold often | Stars | In stock | Together
{plain} Red lamp, no name | 10 | 1 | 2 | 2 | 15
{good} Table lamp, red | 9 | 8 | 4 | 2 | 23
{plain} Lamp, also in red | 6 | 9 | 5 | 2 | 22
{hot} Red lamp De Luxe | 10 | 7 | 5 | sold out | to the end
::

## 3. The cart

A cart is a wish, not a purchase. **7 of 10 carts are left standing.** So we do not take anything off the shelf when somebody clicks "into the cart". Otherwise half the shop would lie in forgotten carts.

The cart lies in [Redis](redis.html), because it is read on every page, and a copy goes to a database so that it is still there next week and on your other phone.

What if you filled a cart as a guest and then sign in?

::tables Two carts become one, and nothing is forgotten
[As a guest] product, pieces
Lamp, 1
Book, 1
[In the account] product, pieces
Book, 1
Cable, 2
[After signing in] product, pieces
Lamp, 1 !hot
Book, 1
Cable, 2
::

The rule: rather one thing too much than one thing lost. You can take it out again, but you will not notice what is missing.

## 4. The stock

For each product and warehouse we store not one number but two: free and held.

::stack One lamp goes through the checkout
cols: Moment | Free | Held | What happens
{plain} Before | 5 | 0 |
{warm} Anna goes to the till | 4 | 1 | held for 10 minutes
{good} She pays | 4 | 0 | the lamp leaves the house
{hot} Or: she does not pay | 5 | 0 | back on the shelf
::

Taking a lamp is **one step** in the database. The question and the change belong together:

```sql
UPDATE stock
SET    free = free - 1, held = held + 1
WHERE  product = 7 AND warehouse = 'Rome' AND free >= 1;
```

One row changed: it is yours. No row changed: sold out. Two people can never get the last lamp. What happens without this trick is shown in [double booking](double-booking.html).

This is enough for normal days. If 100,000 people want the same phone in the same second, one row is too slow: [flash sale](design-flash-sale.html).

## 5. Paying

Four parts must work together: orders, stock, payment, mail. One large transaction over all of them is impossible, because the bank is another company. So the order service goes step by step and knows for each step how to undo it ([saga](saga.html)).

::seq First hold, then take the money, then promise
Phone | Orders | Stock | Bank
0>1: buy, key 81c2
1>2: hold 1 lamp
2+>1: held until 10:10
1>3: 30 dollars, key 81c2
3+>1: paid
1: writes the order
1+>0: thank you, order 5501
1~>2: held becomes sold
::

::stack Where can it break, and what do we do?
cols: It breaks at | Undo
{plain} Hold the lamp | nothing to undo, say "sold out"
{plain} Take the money | let the lamp go again
{hot} Write the order | give the money back, let the lamp go
{plain} Send the mail | nothing, just try again later
::

The **key** 81c2 is made by the phone. If the answer gets lost and Anna presses again, the same key comes again, and she gets the first answer, not a second bill: [idempotency](idempotency.html).

### After "thank you"

The mail, the warehouse and the statistics do not have to be ready before Anna sees her answer. They listen to an event:

::flow One message, four listeners
Orders:s@0,1 | Kafka:q@1,1
Mail:s@2,0 | Warehouse:s@2,1 | Bonus points:s@2,2 | Reports:s@2,3
Orders > Kafka: order 5501 is paid
Kafka > Mail
Kafka > Warehouse
Kafka > Bonus points
Kafka > Reports
::

If the mail service is down, the shop still sells. The mail comes a bit later.

## 6. The life of an order

::flow Only these steps are allowed
New:p@0,0 | Paid:ok@1,0 | Packed:ok@2,0 | Sent:ok@3,0
Cancelled:bad@1,1 | Returned:w@2,1 | Arrived:ok@3,1
New > Paid
Paid > Packed
Packed > Sent
Sent > Arrived
New => Cancelled: no money
Paid => Cancelled: changed my mind
Arrived ~> Returned
::

A parcel that is on its way cannot be cancelled any more, it can only come back. The program checks this before each change, and writes down who did what, and when.

::tables The order remembers the price of that day
[Products today] id, name, price
7, Table lamp red, 34
[Order 5501] product, name then, price then
7, Table lamp, 29 !ok
::

Next week the lamp costs more and has a new name. The old order must not change. So name and price are copied into it.

## 7. "Others also bought"

At night a program goes through all orders and counts which things were bought together. The result is a small ready-made list for each product:

::bars Bought together with the red lamp, last 90 days
Light bulb | 4,120 | 4120 | good
Extension cable | 960 | 960 | good
Desk | 310 | 310
Tea | 4 | 4 | dim
::

The page only reads this list from the cache. New orders of today are missing until tomorrow, and nobody minds.

## 8. Black Friday

Everything ten times: 185,000 pages and 280 orders per second. We start more servers the day before. And we decide beforehand what may be switched off if it gets too hot:

::stack Switch off from the top, the till stays open to the end
cols: Part | If it is off
{plain} "Others also bought" | an empty place on the page
{plain} Personal start page | everybody sees the same one
{plain} New reviews | can be written tomorrow
{warm} Exact stock number | "only a few left" instead of "3"
{good} Cart, till, payment | **never**
::

More about such days: [traffic spikes](traffic-spikes.html).

## The whole picture

::flow Above looking, below buying
CDN:cache@1,0 | Search:s@2,0 | Word index:db@3,0
Phone:c@0,1 | Gateway:lb@1,1 | Products:s@2,1 | Product texts:db@3,1
Cart:s@1,2 | Orders:hl@2,2 | Stock:db@3,2
Cart store:cache@1,3 | Kafka:q@2,3 | Bank:x@3,3
Phone > CDN
Phone > Gateway
Gateway > Search
Search > Word index
Gateway > Products
Products > Product texts
Gateway > Cart
Cart > Cart store
Gateway > Orders
Orders > Stock
Orders > Bank
Orders > Kafka
::

## When something fails

| What happens? | What do we do? |
| The search index is down | Show categories and popular things from the cache |
| The cart store loses a machine | Its copy takes over, the database has the rest |
| The bank does not answer | We do not know if the money was taken. Ask again with the same key, never simply "again" |
| The order service dies in the middle | Its notes say which step was last. Another one goes on or undoes it |
| A warehouse has fewer lamps than the computer says | Tell the customer quickly, give the money back, and count the shelf |

## The official words
| They say | It means |
| **Product catalog** | All things with their facts |
| **Inventory reservation** | Kept for you until you have paid |
| **Overselling** | More sold than there is |
| **Eventual consistency** | The stars may be old, the stock may not |

!! I split the shop into a read side for browsing, with CDN, cache and search index, and a write side for checkout that is strongly consistent.
!! Adding to the cart reserves nothing. Stock is held at checkout for ten minutes with one conditional update, so we never oversell.
!! Checkout is a saga: hold stock, charge, create the order, and every step has an undo. An idempotency key makes retries safe.

?? Why is nothing taken off the shelf when a thing goes into the cart?
Most carts are never paid. The things would be blocked for real buyers. So we hold them only at the till, and only for some minutes.

?? How do we make sure that the last lamp is sold only once?
The check and the change are one step in the database: reduce by 1 only where at least 1 is free. If no row was changed, it is sold out.

?? The money was taken, but the order could not be written. What now?
Give the money back and let the lamp go. Each step has a step that undoes it, and the order service keeps notes of how far it came.

?? Why are name and price copied into the order?
Because the product may change later. The order must show what was agreed on that day.

?? "Others also bought" does not answer. What does the page do?
It waits a very short time and then shows the page without this part. Only the till must never be left out.
