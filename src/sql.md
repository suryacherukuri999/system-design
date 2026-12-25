title: SQL: asking the database
sum: You say what you want, the database finds out how. Read, filter, sort, add, change and delete, each with a picture.
words: sql select where order by limit insert update delete null like in between distinct create table count sum injection
---
**SQL** is the language for talking to a relational database. It reads almost like English: *select the name from customers where the city is Dallas.* You describe **what** you want. The database works out **how** to get it.

All pictures here use these two tables:

::tables Our small shop
[customers] id, name, city
1, Anna, Dallas
2, Ben, Austin
3, Cara, Dallas
4, Dev, NULL
op and
[orders] id, customer_id, total
101, 1, 30
102, 1, 50
103, 2, 20
104, NULL, 15
::

## The four things you can do
::stack Everything is one of these
cols: Command | Does | In HTTP it is like
{ip} **SELECT** | Reads rows | GET
{app} **INSERT** | Adds rows | POST
{eth} **UPDATE** | Changes rows | PATCH
{hot} **DELETE** | Removes rows | DELETE
::

## SELECT: read
```sql
SELECT name, city
FROM   customers
WHERE  city = 'Dallas'
ORDER  BY name
LIMIT  10;
```

::steps What each line does
FROM customers | Take this table | 4 rows
WHERE city = 'Dallas' | Keep only rows that fit | 2 rows
SELECT name, city | Keep only these columns | 2 columns
ORDER BY name | Sort (add DESC for Z to A) | sorted
LIMIT 10 | At most this many | cut
::

::tables WHERE chooses rows, SELECT chooses columns
[customers] id, name, city
1, Anna, Dallas !ok
2, Ben, Austin !dim
3, Cara, Dallas !ok
4, Dev, NULL !dim
op becomes
[result] name, city
Anna, Dallas
Cara, Dallas
::

`SELECT *` means "all columns". Handy when you are looking around, but in a program name the columns. It is quicker, and nothing breaks when somebody adds a column.

## WHERE: all the ways to filter
| Write | Means |
| `total = 50` | Exactly 50 |
| `total <> 50` | Not 50 |
| `total > 20 AND total <= 50` | Both must be true |
| `city = 'Dallas' OR city = 'Austin'` | One is enough |
| `city IN ('Dallas', 'Austin')` | The same, shorter |
| `total BETWEEN 20 AND 50` | From 20 to 50, both ends included |
| `name LIKE 'A%'` | Starts with A. `%` is any text, `_` is one letter |
| `city IS NULL` | City is not known |
| `NOT (city = 'Dallas')` | The opposite |

### The trap with NULL
NULL means "I do not know". Is an unknown city equal to Dallas? *I do not know.* Is it different from Dallas? *I do not know either.* So a row with NULL fits **neither** question.

::tables WHERE city <> 'Dallas' does not find Dev
[customers] name, city, city <> 'Dallas' ?
Anna, Dallas, false !dim
Ben, Austin, true !ok
Cara, Dallas, false !dim
Dev, NULL, unknown !hot
::

`city = NULL` never finds anything. Write `city IS NULL`.

## INSERT: add
```sql
INSERT INTO customers (id, name, city)
VALUES (5, 'Eve', 'Boston');
```

::tables One more row
[customers before] id, name, city
3, Cara, Dallas
4, Dev, NULL
op INSERT
[customers after] id, name, city
3, Cara, Dallas
4, Dev, NULL
5, Eve, Boston !ok
::

You can add many rows in one command, which is much quicker than one by one. And `INSERT ... ON CONFLICT (id) DO UPDATE ...` means: add it, or change it if it is already there (an **upsert**).

## UPDATE: change
```sql
UPDATE customers
SET    city = 'Paris'
WHERE  id = 1;
```

::tables Only the rows that fit WHERE are changed
[before] id, name, city
1, Anna, Dallas !hot
2, Ben, Austin
3, Cara, Dallas
op UPDATE ... WHERE id = 1
[after] id, name, city
1, Anna, Paris !ok
2, Ben, Austin
3, Cara, Dallas
::

> warn: Forget the WHERE, and everybody lives in Paris|`UPDATE customers SET city = 'Paris';` changes **every** row. Same with DELETE. A good habit: first write it as a SELECT with the same WHERE and look at the rows. Then change it to UPDATE, inside a transaction, so that you can take it back.

## DELETE: remove
```sql
DELETE FROM orders WHERE total < 20;
```

::tables Order 104 is gone
[orders before] id, customer_id, total
101, 1, 30
102, 1, 50
103, 2, 20
104, NULL, 15 !hot
op DELETE ... WHERE total < 20
[orders after] id, customer_id, total
101, 1, 30
102, 1, 50
103, 2, 20
::

| Command | Removes | Can be taken back? |
| DELETE | The rows that fit | Yes, inside a transaction |
| TRUNCATE | All rows, very quickly | Depends on the database |
| DROP TABLE | The whole table, with its structure | Mostly no |

Many systems do not delete at all. They set `deleted_at = now()` and hide such rows (**soft delete**). Then mistakes can be repaired.

## Counting and adding up
```sql
SELECT COUNT(*), SUM(total), AVG(total), MIN(total), MAX(total)
FROM   orders;
```

::tables Many rows become one
[orders] id, total
101, 30
102, 50
103, 20
104, 15
op becomes one row
[result] count, sum, avg, min, max
4, 115, 28.75, 15, 50 !ok
::

`COUNT(*)` counts rows. `COUNT(customer_id)` counts only rows where it is not NULL, here 3. `COUNT(DISTINCT customer_id)` counts different ones, here 2.

To do this **per customer** you need GROUP BY. That is in the next lesson, together with [joins](joins.html).

## The five families of commands
::stack You will see these short names
cols: Family | For | Commands
{ip} **DQL** (query) | Reading | SELECT
{app} **DML** (manipulation) | Changing rows | INSERT, UPDATE, DELETE
{eth} **DDL** (definition) | Building tables | CREATE, ALTER, DROP
{tcp} **DCL** (control) | Who may do what | GRANT, REVOKE
{bits0} **TCL** (transaction) | All or nothing | BEGIN, COMMIT, ROLLBACK
::

## From your program
Your program sends the SQL as text. The values must be sent **separately**, never glued into the text.

::seq Why gluing text is dangerous
Attacker | Your app | Database
0>1: name = x' OR '1'='1
1=>2: ... WHERE name = 'x' OR '1'='1' || glued: the input became a command
2!: '1'='1' is always true
2=>1: ALL users || SQL injection
--- The right way
0>1: name = x' OR '1'='1
1+>2: ... WHERE name = $1   ($1 = the whole text) || the text stays a value
2+>1: nobody has that name
::

This is a **prepared statement**. It also saves time, because the database plans the command only once.

!! I name the columns instead of SELECT *, and I always send values as parameters, never glued into the SQL.
!! NULL is not equal to anything, not even to NULL, so I use IS NULL.
!! Before an UPDATE or DELETE on real data I run the same WHERE as a SELECT first.

?? What is the difference between WHERE and SELECT in choosing?
WHERE chooses which rows stay. SELECT chooses which columns are shown.
?? `WHERE city <> 'Dallas'` misses a customer without a city. Why?
Comparing with NULL gives "unknown", and only rows that are true are returned.
?? What is the difference between DELETE, TRUNCATE and DROP?
DELETE removes the rows that fit. TRUNCATE removes all rows quickly. DROP removes the table itself.
?? What is SQL injection and how do you stop it?
Input is glued into the SQL text and becomes a command. Send values as parameters with a prepared statement.
