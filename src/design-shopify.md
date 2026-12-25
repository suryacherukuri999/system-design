title: Design a platform for shops (like Shopify)
sum: 2 million shops live in one system. Each has its own address, its own look and its own customers, and a big sale in one of them must not hurt the others.
words: design shopify e-commerce platform multi-tenant multitenancy tenant shop merchant storefront pods cell noisy neighbour variants sku custom domain webhooks apps flash sale checkout inventory
---
The [Amazon lesson](design-amazon.html) shows how **one** big shop works: cart, till, stock, order. Here we build something else: a machine that makes shops. Anna opens a lamp shop in five minutes, without a programmer. So the main question is: how do 2 million shops live together in one system?

> ex: A shopping centre|One building, one heating, one guard at the door. But each shop has its own key, its own window and its own till. And if 5,000 people queue for new shoes, the baker next door must still sell bread.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Open a shop, add products, choose a look | Ready within minutes
{plain} Customers look around | A page in 200 ms, also on a sale day
{hot} Customers buy | Never sell more than there is, never charge twice
{hot} Shops are separated | Shop A never sees anything of shop B
{plain} One shop is suddenly famous | The others do not notice
::

We do not build our own bank and no parcel service. We connect to them.

## Rough numbers

::steps Many look, few buy
Orders | 12 million a day | 140 per second
Orders on a sale day | about 30 times more | 4,200 per second
Pages | 1 of 40 visitors buys, 5 pages each | 28,000 per second
Products | 150 million × 5 KB | 750 GB
Pictures | 150 million × 3 × 400 KB | 180 TB
::

These numbers are not frightening. The hard part is that nobody knows **which** shop will need everything tomorrow.

## 1. Many shops, one system
A customer of a system like this is called a **tenant**, like somebody who rents a flat. Where do the data of 2 million tenants lie?

::stack Three ways to live together
cols: | Good | Not so good
{good} Same tables, a shop number in each row | Cheap. A new shop is only a new row | One forgotten filter, and shop A sees the orders of shop B
{plain} Own tables for each shop | Not so easy to mix up | 2 million sets of tables, and each change must be made in all of them
{plain} Own database for each shop | Best separation | Much too expensive for a small shop
::

We take the first one for nearly everybody. A very large customer may get an own database and pays for it.

::tables One table, two shops
[products] shop, product, price
7, Red lamp, 30.00 !ok
7, Blue lamp, 35.00 !ok
9, Football, 19.00
op never without WHERE shop = 7
::

> warn: Do not trust people to think of it|Sooner or later somebody forgets the filter. So the program adds it itself, in one single place. PostgreSQL can also check it: with **row level security** a request for shop 7 simply does not see the rows of shop 9.

## 2. Small copies of everything
One database cannot carry 2 million shops. So we [shard](sharding.html) by shop number. And we go one step further: we do not only cut the database. We build 100 small copies of the **whole** system, each with its own database, cache and queue. Such a copy is called a **pod** or a cell. Each shop lives in exactly one.

::flow The entrance knows where each shop lives
Customer:c@0,1 | Entrance:lb@1,1 | Which shop, which pod?:cache@1,0
Pod 41:s@2,0 | Pod 42:s@2,1 | Pod 43:s@2,2
Data 41:db@3,0 | Data 42:db@3,1 | Data 43:db@3,2
Customer > Entrance
Entrance <> Which shop, which pod?
Entrance ~> Pod 41
Entrance > Pod 42
Entrance ~> Pod 43
Pod 41 ~> Data 41
Pod 42 > Data 42
Pod 43 ~> Data 43
::

- 20,000 shops per pod, 42 orders per second even on a sale day. One normal database can do that.
- An order of one shop never needs two databases, so simple [transactions](transactions.html) are enough.
- If pod 42 burns, 1 of 100 shops is closed, and not all of them.

## 3. Each shop has its own address
Anna does not want "our-platform.com/shop7". She wants "anna-lamps.com".

::seq From the address to the right shop
Customer | DNS | Entrance | Pod 42
0>1: where is anna-lamps.com?
1+>0: at the entrance of the platform
0>2: a page of anna-lamps.com, please
2: finds: shop 7, pod 42
2>3: shop 7: page of the red lamp
3+>0: the page, in Anna's colours
::

Anna only makes one entry in her [DNS](dns.html). We fetch the [certificate](https-tls.html) for her address by machine, and get a new one before the old one ends.

## 4. The page
Every shop looks different, but every page is built from the same few parts.

::stack The parts get old at different speeds
cols: Part of the page | May be this old | Where it comes from
{good} Look, colours, pictures | days | [CDN](cdn.html)
{plain} Name and text of the product | some minutes | CDN, or Redis in the pod
{warm} Price | some seconds | Redis
{hot} Is it still there? | some seconds on the page, **never** old at the till | Redis, at the till the database
::

When Anna changes a price, a message goes out and [throws away](cache-invalidation.html) the old pieces. So 97 of 100 pages never touch the database.

A small thing: the page says "only a few left", not "13 left". Otherwise other shops could count each day how much Anna sells.

## 5. A product is a family
Nobody buys "the T-shirt". They buy "the T-shirt, blue, M". That is called a **variant**. Each has its own number (**SKU**), its own stock, and sometimes its own price.

::tree Six variants of one product
T-shirt "Sun", 20.00
  red
    S: 4 there
    M: 0 there ~
    L: 7 there
  blue
    S: 2 there
    M: 5 there *
    L: 9 there
::

- **Product**: name, text, pictures. Changes rarely.
- **Stock**: one small row per variant. Changes with every purchase.

They lie in different tables, because one is read all day and the other is written all day.

## 6. When do we take it off the shelf?
::stack Three moments, and what each one costs
cols: Hold it... | Good | Not so good
{plain} as soon as it is in the cart | What is in the cart is safe | 7 of 10 carts are never paid. The goods are blocked for nothing
{good} when the customer goes to the till | Blocked for only a few minutes | The last piece may be gone at the till
{hot} after the payment | Nothing is blocked | Paid, but sold out. Never do this
::

Normal shops take the second way. Shops with few and very wanted pieces may switch on the first one, for 10 to 15 minutes, as with [tickets](design-tickets.html).

```sql
UPDATE stock SET held = held + 1
WHERE shop = 7 AND sku = 'SUN-BLUE-M'
  AND pieces - held >= 1;
```

One changed row means "yes, it is yours for ten minutes". No changed row means "sold out". More about it in [never sell twice](double-booking.html).

## 7. The till
::seq Look first, take last
Till | Stock | Bank | Orders
0>1: hold 1 × blue M
1+>0: held
0>2: are 20.00 there? Keep them for us
2+>0: kept, number 881
0>3: write down the order
0>2: now take the 20.00
0>1: sold, not only held
::

The bank works in two steps: first **authorise** (keep), then **capture** (take). If something goes wrong in between, nothing has been taken yet, and letting go costs nothing. Every call carries a key, so that a repeat does no harm ([idempotency](idempotency.html)). The states of a payment are in the [payment lesson](design-payment.html).

## 8. The programs of others
No platform can build everything. So other firms write small **apps**: one prints parcel labels, one writes the taxes, one sends birthday mails.

::flow The order is told to everybody who wants to know
Order 5001:hl@0,1 | Line (Kafka):q@1,1
Mail to the customer:w@2,0 | Statistics for Anna:w@2,1 | Hooks:w@2,2
Parcel app:x@3,1 | Tax app:x@3,2
Order 5001 > Line (Kafka)
Line (Kafka) > Mail to the customer
Line (Kafka) > Statistics for Anna
Line (Kafka) > Hooks
Hooks > Parcel app
Hooks > Tax app
::

Three rules for such guests:
- They hear about news by [webhook](webhooks.html), so they do not ask every second.
- They get a key ([OAuth](oauth.html)) that opens only this shop, and only what is needed: the parcel app sees addresses, but no prices.
- Each app has a [limit](rate-limiting.html) for each shop.

## 9. One shop gets loud
A famous singer sells shoes in pod 42. Suddenly the 19,999 neighbours are slow too. This is the **noisy neighbour**.

::bars Who uses the database of pod 42?
Shoe shop, normal day | 1% | 1
Shoe shop, sale day | 88% | 88 | hot
All 19,999 others | 12% | 12 | warm
::

::steps What helps, the easy things first
A limit for each shop | nobody may use more than a part of the pod | always
A waiting room | only for this shop, only at the till | during the sale
More room before the sale | the owner tells us the day, we fill the caches | the day before
An own pod | the shop moves out, and stays out | when it stays big
::

How a shop moves, without closing: copy its rows, send every new change after them, stop its orders for some seconds, and change one entry at the entrance. The waiting room itself is in the lesson about the [flash sale](design-flash-sale.html).

## 10. Searching in one shop
All products of a pod lie in one [search index](elasticsearch.html). Here too each question carries the shop number, as a filter. It is also used to choose the piece of the index (**routing**), so only one piece has to work, and not all of them.

## The whole picture
::flow One pod, and what lies around it
Customers:c@0,0 | CDN:cache@1,0 | Shop owner:c@2,0
Entrance:lb@1,1
Office:s@0,2 | Shop pages:s@1,2 | Till:s@2,2 | Bank:x@3,2
Redis:cache@1,3
Database:db@1,4 | Kafka:q@2,4 | Mail, hooks:w@3,4
zone Pod 42@0,2,2,4
Customers > CDN
CDN > Entrance
Shop owner > Entrance
Entrance > Office
Entrance > Shop pages
Entrance > Till
Shop pages > Redis
Redis > Database
Office > Database
Till > Database
Till > Bank
Database > Kafka
Kafka > Mail, hooks
::

## When something fails
| What breaks | What happens |
|---|---|
| One pod | Its copy in another building takes over. All other pods do not notice |
| The list at the entrance | Every entrance keeps a copy. Old entries are nearly always still right |
| The bank does not answer | We ask with the same key what happened, and never simply pay again |
| An app of another firm | Its calls wait and are repeated. The till does not wait for it |
| Redis | Pages come from the database, and each shop gets a smaller limit for a while |

## The official words
| They say | It means |
| **Multi tenancy** | Many shops in one system |
| **Tenant isolation** | One shop never sees the data of another |
| **Shard key (shop ID)** | All of one shop lies together |
| **Inventory reservation** | Kept until it is paid |
| **Custom domain (SNI)** | Their own name, and the right certificate for it |

!! "All shops share the same tables with a shop id in each row, and I shard by shop id into pods. Each pod is a full copy of the stack, so a failure hits only a few shops."
!! "Against noisy neighbours I use limits per tenant, a waiting room for the shop with the sale, and a move to its own pod if it stays big."
!! "Products are read all day, stock is written all day. So I keep them apart: products in caches, stock in one row per variant with a conditional update."

?? Why do the shops not get a database each?
2 million databases would be very expensive and hard to look after. Most shops are tiny. A shop number in each row is enough.
?? What is a pod good for, besides more space?
If it breaks, only its shops are closed. And a loud shop can only disturb its own pod, not the whole platform.
?? How does the entrance know which shop is meant?
From the address. "anna-lamps.com" is in a list: shop 7, pod 42.
?? What do we count in the stock, T-shirts or something smaller?
Each variant for itself: blue M is sold out while red L still lies there.
?? A shop has a big sale tomorrow. What do we do?
Fill the caches, add machines, give it a waiting room at the till, and keep the limit so that the neighbours can go on selling.
