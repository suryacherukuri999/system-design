title: Hexagonal: the rules in the middle, technology outside
sum: Your business rules should not know which database or payment company you use. Ports and adapters keep them apart, so you can test and exchange.
words: hexagonal architecture ports and adapters core domain use case driving driven inbound outbound adapter dependency inversion clean onion testing fake swap framework
---
"Free shipping above 50 euros" is a rule of the shop. It has nothing to do with PostgreSQL. But in many programs the two are in the same function: a bit of rule, a bit of SQL, a call to the payment company, a bit of rule. Then you cannot test the rule without a database, and you cannot change the payment company without touching the rules.

> ex: The lamp and the plug|A lamp does not know where its power comes from: coal, sun or a battery. It only knows the **socket**. In another country you take an **adapter**, and the lamp stays the same.

**Hexagonal architecture** (also called ports and adapters) puts the rules into the middle and all technology outside. Between them are sockets.

::flow The core in the middle, adapters around it
Web page:s@0,0 | Test:s@0,1 | Nightly job:s@0,2
Core^rules of the shop:hl@1,1
PostgreSQL:db@2,0 | Payment company:s@2,1 | Email:s@2,2
Web page > Core^rules of the shop
Test > Core^rules of the shop
Nightly job > Core^rules of the shop
Core^rules of the shop > PostgreSQL
Core^rules of the shop > Payment company
Core^rules of the shop > Email
::

The form of a hexagon means nothing. The inventor only wanted a shape with room for many sockets.

## The three parts
::stack Core, port, adapter
cols: Part | What it is | In the shop
{hot} **Core** | The rules and the things. No SQL, no web, no company names | Order, price, "free shipping above 50"
{tcp} **Port** | A socket: a list of what is needed. It belongs to the **core** | "I need somebody who can save orders"
{ip} **Adapter** | Fits one technology to the socket | "I save orders, in PostgreSQL"
::

```
class OrderStore:                 # port: what the core needs
    def save(self, order): ...

class PostgresOrderStore:         # adapter: how it is done
    def save(self, order):
        db.run("INSERT INTO orders ...")

class PlaceOrder:                 # core: the rule
    def __init__(self, store, payment):
        self.store, self.payment = store, payment

    def run(self, cart):
        order = Order(cart)
        if order.total > 50:
            order.shipping = 0
        self.payment.take(order.total + order.shipping)
        self.store.save(order)
```

Look at `PlaceOrder`: there is no word about PostgreSQL. You could read it to the boss of the shop.

## Two sides
::stack Left calls, right is called
cols: | Left side (driving) | Right side (driven)
{plain} Who starts? | The outside starts the core | The core starts the outside
{plain} Examples | Web, app, test, clock | Database, payment, email
{plain} The port says | "This you can ask me" | "This I need from you"
::

## The arrows point inwards
Here is the trick. When the program **runs**, the core calls the database. But in the **code**, the core does not know the database. The adapter knows the core.

::flow Who knows whom in the code?
Web adapter:s@0,0 | Core with its ports:hl@1,0 | Database adapter:s@2,0
Web adapter > Core with its ports: knows
Database adapter > Core with its ports: knows
::

So a change outside never forces a change inside.

## One order on its way
::seq From the click to the table
Browser | Web adapter | Core | Payment adapter | Database adapter
0>1: POST /orders
1>2: place order (cart)
2: total 60, so free shipping
2>3: take 60
3+>2: paid
2>4: save order 51
4+>2: saved
2>1: order 51
1+>0: 201 Created
::

The web adapter turns web things into plain things, and back. The core never sees "201 Created".

At the start of the program there is one place where all plugs are put into their sockets: `PlaceOrder(PostgresOrderStore(), CardPayment())`.

## What you gain
### Tests in a blink
For a test plug in a fake: a list in memory instead of the database.

::bars 500 tests of the rules
scale: log
With a real database and payment | about 8 minutes | 480 | hot
With fakes | less than 1 second | 0.5 | good
::

### Exchange one part
The new payment company is cheaper? Write one new adapter. The rules stay untouched.

::flow Only one box is new
Core:hl@0,0 | Payment port:t@1,0 | Old company:x@2,0 | New company:ok@2,1
Core > Payment port
Payment port ~> Old company: before
Payment port +> New company: now
::

### More ways in
The same rule can be used by the website, the app and a nightly job, without writing it three times.

## What you pay
- More files: a port and an adapter for each thing.
- More translating: the order of the core, the row in the table, and the JSON of the web are three shapes of the same thing.
- When reading you ask yourself: "And who really does it?" You must look up what is plugged in.

## Three common mistakes
| Mistake | Why it hurts |
| The core uses the table classes of the database tool | Technology sneaks in through the back door |
| The port is called `StripePort` | It should say **what** is needed (`TakePayment`), not who does it |
| A port for every small function | A hundred sockets for one lamp |

## Its relatives
*Onion architecture* and *clean architecture* say the same with rings instead of a hexagon: rules inside, technology outside, and the code only knows things further **in**.

This is about the inside of **one** program. It fits a [monolith](monolith.html) as well as one of many [microservices](microservices.html).

## When?
**Worth it** if there are real rules (insurance, bank, booking) that live longer than the technology around them, or if you talk to several outside companies.

**Too much** for a small tool that only takes data and puts it into a table.

## The official words
| They say | It means |
| **Domain** | The rules of the business, without any technology |
| **Use case** | One thing a user can do |
| **Inbound port, outbound port** | The door through which it is asked, and the door through which it asks |
| **Dependency inversion** | The outside depends on the inside, never the other way round |

!! The core holds the rules and owns the ports. Adapters connect them to the web, the database and other companies.
!! In the code all knowledge points inwards: the adapter knows the core, never the other way round.
!! I gain quick tests and parts that I can exchange, and pay with more files and translating.
?? What is the difference between a port and an adapter?
The port says what is needed. The adapter does it with one certain technology.
?? Who owns the port?
The core. It describes its own need, in its own words.
?? Why are the tests so quick?
Fakes are plugged in instead of the real database and the payment company.
?? Name one thing that must not appear in the core.
SQL, web status codes, or the name of a payment company.
?? When would you not use it?
For a small program without real rules, which only stores and shows data.
