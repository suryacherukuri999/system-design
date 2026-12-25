title: SQL: joins, groups and windows
sum: Putting two tables together, adding up per group, and ranking rows. Each one drawn with real rows.
words: join inner left right full outer cross self group by having window function row_number rank running total subquery cte exists union order of execution n+1
---
In a good database each fact is stored once, so your answer is usually spread over several tables. **JOIN** puts them back together. We use the same shop as before:

::tables Our two tables
[customers] id, name
1, Anna !cool
2, Ben !warm
3, Cara
op orders.customer_id points to customers.id
[orders] id, customer_id, total
101, 1, 30 !cool
102, 1, 50 !cool
103, 2, 20 !warm
104, NULL, 15
::

Note two odd ones: **Cara** never ordered, and order **104** has no customer (a guest).

## How a join works
For every row on the left, look for rows on the right that fit the rule after `ON`. Every match makes one row in the result. Anna has two orders, so she appears **twice**.

```sql
SELECT c.name, o.id, o.total
FROM   customers c
JOIN   orders o ON o.customer_id = c.id;
```

## The kinds of joins
The only difference is what happens to rows **without** a partner.

### INNER JOIN: only pairs
::tables Cara and order 104 are left out
[result] name, order, total
Anna, 101, 30 !cool
Anna, 102, 50 !cool
Ben, 103, 20 !warm
::

### LEFT JOIN: everybody from the left
::tables Cara stays. Her order columns are NULL
[result] name, order, total
Anna, 101, 30 !cool
Anna, 102, 50 !cool
Ben, 103, 20 !warm
Cara, NULL, NULL !ok
::

### RIGHT JOIN: everything from the right
::tables Order 104 stays, with no name
[result] name, order, total
Anna, 101, 30 !cool
Anna, 102, 50 !cool
Ben, 103, 20 !warm
NULL, 104, 15 !ok
::

### FULL JOIN: all from both sides
::tables Nobody is left out
[result] name, order, total
Anna, 101, 30 !cool
Anna, 102, 50 !cool
Ben, 103, 20 !warm
Cara, NULL, NULL !ok
NULL, 104, 15 !ok
::

::stack All kinds in one look
cols: Join | Keeps | Typical question
{tcp} **INNER** | Only pairs | Orders with their customer's name
{ip} **LEFT** | All left + pairs | All customers, with orders if they have any
{ip} **RIGHT** | All right + pairs | The same, written the other way round
{app} **FULL** | Everything | Compare two lists and find what is missing
{eth} **CROSS** | Every row with every row | All sizes with all colours
{bits0} **SELF** | A table with itself | Each worker with their boss
::

> tip: Who never ordered?|A favourite interview question. LEFT JOIN, then keep those without a partner: `... LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL`. Result: Cara.

> warn: A filter in the wrong place|`LEFT JOIN orders o ON ... WHERE o.total > 25` throws Cara out again, because her total is NULL. Put the rule into the ON part: `ON o.customer_id = c.id AND o.total > 25`.

### SELF JOIN: a table with itself
::tables Who is whose boss?
[workers] id, name, boss_id
1, Rao, NULL
2, Anna, 1
3, Ben, 1
op workers w JOIN workers b ON w.boss_id = b.id
[result] worker, boss
Anna, Rao
Ben, Rao
::

## GROUP BY: one line per group
"How much did each customer spend?" Put rows with the same value into one pile, then add up each pile.

```sql
SELECT   customer_id, COUNT(*) AS orders, SUM(total) AS spent
FROM     orders
GROUP BY customer_id;
```

::tables Rows are put into piles, each pile becomes one row
[orders] customer_id, total
1, 30 !cool
1, 50 !cool
2, 20 !warm
NULL, 15 !new
op GROUP BY customer_id
[result] customer_id, orders, spent
1, 2, 80 !cool
2, 1, 20 !warm
NULL, 1, 15 !new
::

Rule: every column you select must either be in GROUP BY or inside a function such as SUM.

### HAVING: filter the piles
`WHERE` looks at single rows, **before** grouping. `HAVING` looks at the piles, **after** it.

```sql
SELECT   customer_id, SUM(total) AS spent
FROM     orders
WHERE    customer_id IS NOT NULL     -- throw out rows first
GROUP BY customer_id
HAVING   SUM(total) > 50;            -- then throw out piles
```

::tables First rows, then piles
[after WHERE] customer_id, total
1, 30 !cool
1, 50 !cool
2, 20 !warm
op GROUP BY
[piles] customer_id, spent
1, 80 !cool
2, 20 !dim
op HAVING spent > 50
[result] customer_id, spent
1, 80 !ok
::

## In which order does it run?
You write SELECT first, but it runs nearly last. This explains many strange errors.

::steps The real order
FROM and JOIN | Collect the rows
WHERE | Throw out rows
GROUP BY | Make piles
HAVING | Throw out piles
SELECT | Work out the columns, give them names
DISTINCT | Remove doubles
ORDER BY | Sort
LIMIT | Cut
::

So you cannot use a name from SELECT in WHERE: at that moment it does not exist yet. In ORDER BY you can.

## Window functions: look at the neighbours
GROUP BY melts rows together. A **window function** keeps every row and adds a value worked out from the rows around it.

```sql
SELECT customer_id, total,
       ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY total DESC) AS place,
       SUM(total)   OVER (PARTITION BY customer_id ORDER BY total DESC) AS running
FROM   orders;
```

::tables Every row stays, and gets its place and a running total
[orders] customer_id, total
1, 30 !cool
1, 50 !cool
2, 20 !warm
NULL, 15 !new
op numbered inside each customer
[result] customer_id, total, place, running
1, 50, 1, 50 !cool
1, 30, 2, 80 !cool
2, 20, 1, 20 !warm
NULL, 15, 1, 15 !new
::

`PARTITION BY` is like GROUP BY without melting. Classic uses: the newest order of each customer (`place = 1`), running totals, difference to the day before (`LAG`).

::tables Three ways to number equal values
[scores] name, points, ROW_NUMBER, RANK, DENSE_RANK
Anna, 90, 1, 1, 1
Ben, 90, 2, 1, 1 !cool
Cara, 80, 3, 3, 2 !warm
::

## Questions inside questions
**Subquery:** use an answer inside another question.
```sql
SELECT name FROM customers
WHERE  id IN (SELECT customer_id FROM orders WHERE total > 40);
```

**CTE** (`WITH`): the same, but readable from top to bottom.
```sql
WITH spent AS (
  SELECT customer_id, SUM(total) AS money FROM orders GROUP BY customer_id
)
SELECT c.name, s.money
FROM   spent s JOIN customers c ON c.id = s.customer_id
ORDER  BY s.money DESC;
```

**EXISTS:** is there at least one? It stops at the first match, so it is quick.
```sql
SELECT name FROM customers c
WHERE  EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

## Putting lists on top of each other
A join puts tables **side by side**. These put them **on top of each other**:

::tables List A = 1, 2, 3 and list B = 3, 4
[UNION] all without doubles
1
2
3
4
[UNION ALL] with doubles
1
2
3
3
4
[INTERSECT] in both
3
[EXCEPT] in A only
1
2
::

`UNION ALL` is quicker than `UNION`, because it does not have to look for doubles.

## The N+1 trap
A program loads 100 orders, and then asks for the customer of each one: 1 + 100 questions. Each one costs a trip over the network.

::lanes The same page, two ways
x: 0, 10 ms, 20 ms, 30 ms, 40 ms, 50 ms
lane N+1 :: 0-0.5 orders; 0.5-1 c1:hot; 1-1.5 c2:hot; 1.5-2 c3:hot; 2-2.5 c4:hot; 2.5-5 ... and 96 more:hot
lane One JOIN :: 0-1 all at once:ok
::

Libraries that write SQL for you (ORMs) do this quietly. If a page is slow, look at how many questions it sends.

## The official words
| They say | It means |
| **Execution plan** | The way the database chose, to be seen with EXPLAIN |
| **Cartesian product** | Every row with every row, when the rule is forgotten |

!! INNER keeps only pairs, LEFT keeps all rows of the left table. For "who has no orders" I use LEFT JOIN and IS NULL.
!! WHERE filters rows before grouping, HAVING filters groups after it.
!! For "the newest row per customer" I use ROW_NUMBER with PARTITION BY and keep number 1.

?? Anna has 2 orders. How often does she appear after a join with orders?
Twice, once per matching order.
?? Why can you not write `WHERE SUM(total) > 50`?
WHERE runs before the groups exist. Use HAVING.
?? What is the difference between RANK and DENSE_RANK?
After two equal first places RANK goes on with 3, DENSE_RANK with 2.
?? How do you find customers without orders?
LEFT JOIN orders and keep the rows where the order's id IS NULL, or use NOT EXISTS.
?? A page sends 101 SQL questions for 100 rows. What is it, and what do you do?
The N+1 problem. Use one JOIN, or one question with IN (...).
