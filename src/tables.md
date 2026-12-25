title: What a database is: tables, keys and links
sum: A database keeps data safe, finds it quickly and lets thousands of people use it at once. It starts with a simple table.
words: database table row column primary key foreign key relation one to many many to many constraint null data types dbms excel
---
You could keep your customers in a file or a spreadsheet. That works until two people change it at the same moment, the computer crashes while saving, or there are 50 million lines. A **database** is a program that takes care of exactly these things.

::stack File or database?
cols: Problem | A file | A database
{plain} Two people change it at once | One change is lost | Both are kept, in order
{plain} Power cut while saving | File may be broken | Everything confirmed is safe
{plain} Find one of 50 million | Read everything | Found in a few steps (index)
{plain} Wrong data ("age: banana") | Accepted | Refused
{plain} Who may see what | All or nothing | Rules per user and table
::

## A table
Data of one kind lives in a **table**. A **row** is one thing. A **column** is one fact about it.

::tables One table: customers
[customers] id, name, city, joined
1, Anna, Dallas, 2024-03-01
2, Ben, Austin, 2024-05-17
3, Cara, Dallas, 2025-01-09 !cool
4, Dev, NULL, 2025-02-20
::

- The blue row is one customer.
- Every column has a **type**: whole number, text, date. The database refuses anything else.
- **NULL** means "unknown" or "not given". It is not zero and not an empty text.

| Type | For | Example |
| INTEGER, BIGINT | Whole numbers, ids | 42 |
| NUMERIC(10,2) | Money, always exact | 19.99 |
| TEXT, VARCHAR(50) | Words | 'Anna' |
| BOOLEAN | Yes or no | true |
| DATE, TIMESTAMPTZ | Day, or exact moment with time zone | 2026-12-24 18:30+00 |
| JSONB | Loose data of any shape | {"size": "M"} |

> warn: Never keep money as a floating number|Computers cannot store 0.1 exactly that way: 0.1 + 0.2 gives 0.30000000000000004. Use NUMERIC, or whole cents.

## The primary key: which row exactly?
There may be two Annas in Dallas. So each row needs one value that is **unique and never changes**. This is the **primary key**, usually a number called `id`.

## The foreign key: linking two tables
Anna orders twice. Should we write her name and city into every order?

::tables Bad: the same facts again and again
[orders with everything inside] order, customer, city, total
101, Anna, Dallas, 30
102, Anna, Dallas, 50
103, Ben, Austin, 20
op Anna moves to Paris. Now every one of her rows must change, and if one is forgotten the data is wrong
::

Better: write her down once, and let the order only **point** to her. The pointer is a **foreign key**.

::tables Good: customer_id points to customers.id
[orders] id, customer_id, total
101, 1, 30 !cool
102, 1, 50 !cool
103, 2, 20 !warm
op customer_id 1 means: look at row 1 over there
[customers] id, name, city
1, Anna, Dallas !cool
2, Ben, Austin !warm
3, Cara, Dallas
::

The database guards the link. An order for customer 99 is refused, because there is no customer 99. And you choose what happens when a customer is deleted who still has orders: refuse (**RESTRICT**), delete the orders too (**CASCADE**), or empty the pointer (**SET NULL**).

## Three kinds of links
::stack How things belong together
cols: Link | Example | Where the key goes
{tcp} **One to one** | A person and a passport | In either table, and it must be unique
{ip} **One to many** | A customer and many orders | In the "many" table: orders.customer_id
{app} **Many to many** | Students and courses | In a third table between them
::

For many to many, one pointer is not enough: a student has many courses, and a course has many students. So a small table in the middle holds one row per pair.

::tables Who takes which course?
[students] id, name
1, Anna !cool
2, Ben !warm
op joined by
[takes] student_id, course_id
1, 10 !cool
1, 20 !cool
2, 10 !warm
op points to
[courses] id, title
10, Maths
20, Music
::

## The whole shop as a map
::flow Tables and how they point to each other
customers:db@0,0 | orders:db@1,0
products:db@0,1 | order_items:db@1,1
orders > customers: customer_id
order_items > orders: order_id
order_items > products: product_id
::

One order has many **order_items**, and each item points to one product. This drawing of tables and links is called an **ER diagram** (entity relationship). It is the first thing to draw in many interviews.

## Rules the database watches for you
```sql
CREATE TABLE orders (
  id          BIGINT PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES customers(id),
  total       NUMERIC(10,2) NOT NULL CHECK (total >= 0),
  code        TEXT UNIQUE,
  status      TEXT NOT NULL DEFAULT 'new'
);
```

| Rule | Means |
| PRIMARY KEY | Unique and never empty |
| REFERENCES | Must exist in the other table |
| NOT NULL | Must be filled in |
| UNIQUE | No two rows may have the same value |
| CHECK | Your own rule, here: not below 0 |
| DEFAULT | Used when nothing is given |

Rules in the database are the last line of defence. Your program may have a bug, but the wrong row still does not get in.

## Who talks to whom
::flow From your app to the disk
Your app:c@0,0 | Database server:hl@1,0
Files on the disk:st@2,0
Your app => Database server: SQL: SELECT ...
Database server > Files on the disk: reads and writes pages
Database server +> Your app: rows
::

You never touch the files. You talk to the **database server** in a language called **SQL**. Known databases of this kind (**relational**) are PostgreSQL, MySQL, SQL Server, Oracle and SQLite.

## The official words
| They say | It means |
| **Relation** | The old word for a table. That is why we say relational database |
| **Schema** | The plan: which tables and columns there are, and of which type |
| **Constraint** | A rule that the database itself checks, like "never empty" |
| **Tuple, attribute** | Book words for row and column |
| **DBMS (database management system)** | The program that keeps the tables, like PostgreSQL |

!! I start with a relational database, because the links and rules keep the data right, and one big machine goes a long way.
!! One to many: the key goes into the many side. Many to many needs a table in between.
!! I let the database enforce NOT NULL, UNIQUE and foreign keys, so a bug in the code cannot save wrong data.

?? What is the difference between a primary key and a foreign key?
The primary key names a row in its own table. A foreign key points to the primary key of another table.
?? How do you store which students take which courses?
With a third table that has one row per pair: student_id and course_id.
?? Is NULL the same as 0 or an empty text?
No. NULL means that the value is not known.
?? Why not write the customer's city into every order?
The same fact would be stored many times. When it changes, you must change all of them, and if one is missed the data contradicts itself. (If you need the address as it was on that day, then you copy it on purpose.)
