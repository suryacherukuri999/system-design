title: Designing the tables
sum: From an idea to good tables: find the things, link them, store each fact once, then repeat on purpose where reading must be quick.
words: schema design normalization normal form 1nf 2nf 3nf denormalization er diagram entity relationship anomaly data modeling junction table soft delete migration expand contract star schema fact dimension
---
Good tables make every later step easy, and bad ones hurt for years. Here is a calm way to get there, with a small photo app as the example.

::steps Five steps
Find the things | Users, photos, comments
Link them | Who has many of what?
Store each fact once | The normal forms
Write down the questions | "The newest photos of the people I follow"
Make those questions quick | Indexes, and copies on purpose
::

## 1 and 2. Things and links
Write one sentence about the app and mark the words: "A **user** posts **photos**. Other users **like** them, **comment** on them, and **follow** each other."

- Things become tables: users, photos, comments.
- "Many to many" becomes a table in between: likes (user and photo), follows (user and user).

::flow The photo app: an arrow means "points to"
likes:db@1,0
users:hl@0,1 | photos:hl@2,1
follows:db@0,2 | comments:db@1,2
photos > users: user_id
likes > users
likes > photos
comments > users
comments > photos
follows > users: twice
::

```sql
CREATE TABLE photos (
  id         BIGINT PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id),
  url        TEXT   NOT NULL,          -- the picture itself is not in the database
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE likes (
  user_id    BIGINT REFERENCES users(id),
  photo_id   BIGINT REFERENCES photos(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, photo_id)      -- nobody can like the same photo twice
);
```

> tip: Pictures and videos|Large files do not belong into the tables. They go into [file storage](file-storage.html), and the table keeps only the address.

## 3. Store each fact once: the normal forms
Many people start with one large table, like in a spreadsheet:

::tables Everything in one table
[orders] order, customer, city, items
101, Anna, Dallas, 2 pens + 1 book
102, Anna, Dallas, 1 lamp
103, Ben, Austin, 3 pens
::

Three kinds of accidents wait here:

| Accident | Example |
| When changing | Anna moves, one row is forgotten. Now she lives in two cities |
| When adding | A new customer without an order cannot be saved |
| When deleting | Delete order 103, and Ben is gone too |

### First normal form: one value in each box
"2 pens + 1 book" cannot be searched or added up. So: one row per product.

::tables After step 1. But look at the doubles
[order_items] order, product, price, amount, customer, city
101, pen, 2, 2, Anna, Dallas !hot
101, book, 15, 1, Anna, Dallas !hot
102, lamp, 30, 1, Anna, Dallas !hot
103, pen, 2, 3, Ben, Austin
::

One row is now named by two columns together: **order and product**.

### Second normal form: depend on the whole key
The price belongs to the product alone. The customer belongs to the order alone. So they move into their own tables.

::tables After step 2
[order_items] order, product, amount
101, pen, 2
101, book, 1
102, lamp, 1
103, pen, 3
[products] name, price
pen, 2
book, 15
lamp, 30
[orders] id, customer, city
101, Anna, Dallas !hot
102, Anna, Dallas !hot
103, Ben, Austin
::

### Third normal form: depend on nothing else
In `orders` the city belongs to the customer, not to the order. So it moves too.

::tables After step 3: every fact is stored once
[orders] id, customer_id
101, 1 !cool
102, 1 !cool
103, 2 !warm
op points to
[customers] id, name, city
1, Anna, Dallas !cool
2, Ben, Austin !warm
::

::stack The three normal forms
cols: Form | Rule | Sign that it is broken
{app} **1NF** | One value in each box | Lists with commas
{tcp} **2NF** | Nothing depends on only a part of the key | The price again in every order line
{ip} **3NF** | Nothing depends on another normal column | The city next to the customer's name
::

A famous way to remember it: every column depends on **the key, the whole key, and nothing but the key**.

## 4 and 5. Then repeat on purpose
Clean tables are right, but some pages would need heavy work each time. "This photo has 2,413,902 likes." Do you want to count 2.4 million rows whenever somebody opens it?

::flow Count each time, or keep a counter
Open the photo#1:c@0,0 | Count 2.4 million rows:bad@1,0
Open the photo#2:c@0,1 | Read photos.like_count:ok@1,1
New like:c@2,1
Open the photo#1 => Count 2.4 million rows: slow
Open the photo#2 +> Read photos.like_count: quick
New like > Read photos.like_count: plus 1
::

A copy like `like_count` is called **denormalisation**. The price: two places must stay in step. Do both changes in one transaction, or let a job correct the counters every night.

| Repeat on purpose when | Example |
| It is read far more often than changed | like_count, name of the author |
| The old value must stay | Price in an order line, address on an invoice |
| The join would go over several machines | [Sharding](sharding.html) |

## Small choices with a long life
### Which id?
::stack Four kinds of keys
cols: Kind | Example | Good | Careful
{tcp} **Rising number** | 101, 102 | Small and sorted | Everybody can guess the next one
{ip} **UUID v4** | 3f2a9c... | Any machine can make it | Long and random, slow in an index
{good} **UUID v7** | 0191f0... | Any machine, and sorted by time | Shows when it was made
{hot} **Email as key** | anna@x.com | Nothing extra needed | One day she changes it
::

### The rest
| Question | Good habit |
| Money | Whole cents, or NUMERIC. Never floating numbers |
| Time | TIMESTAMPTZ, kept in UTC, shown in the user's time zone |
| Status | A short text with a CHECK: new, paid, sent |
| Deleting | `deleted_at` keeps the row and allows "undo". But every question must then skip these rows, and privacy laws may ask for real deletion |
| Extra data of any shape | One JSONB column. Not for things you search all the time |
| Always useful | created_at and updated_at in every table |

## Changing a table while people use it
You want to rename `name` to `full_name`. In one go, the running program would break. So **first add, later remove**:

::steps Renaming a column without a break
Add the new column | It may be empty. The old program does not care
Write both | New program version fills name and full_name
Copy the old rows | In small portions, in the background
Read the new one | Next program version
Remove the old column | Some days later, when nobody uses it
::

At each step the old and the new program work side by side. So you can go back at any time.

## Tables for reports: the star
A shop's daily work reads and writes single rows. The boss asks other things: "Sales per month and city, for three years." For that, people build a second database with one large **fact table** and small **dimension tables** around it.

::flow A star: the facts in the middle
Dates:db@1,0
Customers:db@0,1 | Sales, billions of rows:hl@1,1 | Products:db@2,1
Shops:db@1,2
Sales, billions of rows > Dates
Sales, billions of rows > Customers
Sales, billions of rows > Products
Sales, billions of rows > Shops
::

This second kind of work is called **OLAP** (analysis), the daily work is **OLTP** (transactions). Why they like different storage: [how data lies on the disk](storage-engines.html).

## The official words
| They say | It means |
| **Entity** | A thing you keep facts about, like an order |
| **ER diagram (entity relationship diagram)** | The drawing of the things and how they belong together |
| **Normalization** | Each fact stands in one place only |
| **Denormalization** | The same fact stored again on purpose, to read quicker |
| **Update anomaly** | One fact in many rows, and only some of them are changed |
| **Junction table** | The table in the middle that connects two others |
| **Soft delete** | The row stays, with a note that it is deleted |
| **Expand and contract** | Add the new, move over, then take the old away |

!! I find the things and the links first, then store every fact once (third normal form).
!! Then I look at the most frequent questions. Where a join or a count would be too slow, I keep a copy on purpose and say how it stays correct.
!! I change tables in small steps: add, write both, copy, switch, remove.

?? What is wrong with a column "phone1, phone2, phone3"?
A fourth phone has no place, and searching needs three columns. Make a table phones with one row per number.
?? Which normal form is broken if the city stands next to the customer's name in every order?
The third. The city depends on the customer, not on the order.
?? When is it right to store the price again in the order line?
Always. The invoice must show the price of that day, even if the product costs more tomorrow.
?? How do you stop a user from liking a photo twice?
Primary key (user_id, photo_id) in the likes table. The second try is refused.
?? How do you rename a column without stopping the app?
Add the new one, write both, copy old rows, read the new one, then remove the old one.
