title: Roles: who may do what
sum: Rights are collected in roles, and people get roles. With the check step by step, the tables, the other models, and how it goes wrong over the years.
words: rbac role based access control permission role user authorization deny by default role hierarchy separation of duties multi tenant idor object level acl abac rebac role explosion permission creep least privilege access review audit log
---
[Login](login-auth.html) answers "who are you?". This lesson is about the second question: **"may you do this?"**

> ex: Keys in a hotel|Nobody in a hotel gets 200 single keys. There is a card for cleaners, one for the kitchen and one for the manager. A new cleaner starts on Monday: hand over a cleaner card, done. They leave: take it back, done.

## Without roles
A company has 5,000 people and 100 different rights ("see orders", "give money back", ...). Everybody needs about 20 of them. You could give each person their 20 rights one by one.

::bars How many entries do you have to look after?
Right by right | 5,000 × 20 = 100,000 | 100000 | hot
With 12 roles | 5,000 + 12 × 20 = 5,240 | 5240 | good
::

And worse than the work: when somebody changes the team, the old rights stay. After two years nobody can say who may do what.

## Three words
::flow People get roles, roles get rights
Anna:c@0,0 | Ben:c@0,1
Role "support":hl@1,0 | Role "stock":hl@1,1
see orders:ok@2,0 | give money back:ok@2,1 | edit products:ok@2,2
Anna > Role "support"
Ben > Role "stock"
Role "support" > see orders
Role "support" > give money back
Role "stock" > edit products
::

- **Right** (permission): one single action, like "give money back".
- **Role**: a named bundle of rights that fits a job.
- **User**: a person or a program. Gets roles, **never** single rights.

A new colleague in support? One entry. Support needs a new right? One entry, and all of them have it. This is called **RBAC**: role based access control.

## Good names for rights
::note Thing : action
orders:refund || clear: money back for orders
products:archive || a new feature came, so a new right came
manager_access || bad: nobody can tell what it allows
::

A right says **what** can be done. Not **who** may do it. The "who" is the role.

## The check, step by step
::seq A request comes in
Anna | Shop | Roles
0>1: POST /orders/7/refund
1: who is this? the login says Anna
1>2: which rights does Anna have?
2>1: orders:read, orders:refund
1+: orders:refund is needed, it is there
1+: and she looks after order 7
1+>0: 200, done
::

- No login or a wrong one: **401** ("who are you?").
- Logged in, but the right is missing: **403** ("you may not").

> warn: No is the normal answer|If no rule says yes, the answer is **no**. Somebody forgot to set up a rule? Then a door stays closed, and somebody complains. The other way round a door stays open, and nobody tells you.

## Ask for the right, not for the role
```
if user.role == "admin":            bad
if user.can("orders:refund"):       good
```

Next month there is a role "finance" that may also give money back. With the first line somebody has to find all places in the code, and will miss one. With the second line you only add one right to one role. The code never changes.

## Roles that contain other roles
::cells Each role has everything of the one before
row Role: read, comment, edit, delete
row Viewer: yes:ok, no:dim, no:dim, no:dim
row Editor: yes:ok, yes:ok, yes:ok, no:dim
row Admin: yes:ok, yes:ok, yes:ok, yes:ok
::

"Editor is a viewer and a bit more." That saves double lists. But keep it to two or three levels. With six levels nobody finds out any more *where* a right comes from.

## Two people for dangerous things
::seq Nobody approves their own payment
Anna | Payments | Ben
0>1: create: 9,000 dollars to "Anna Ltd"
0=>1: approve
1=>0: no, you created it yourself
2>1: approve or refuse?
2=>1: refuse
::

Some roles must never be held by the same person ("creates payments" and "approves payments"). You can check it when a role is given out, or at each request. The name for it is **separation of duties**.

## Many companies in one system
Anna is admin in her own company. In the other company she is nobody. So a role is not "user and role", but **user, role and company**.

::tables The third column is the important one
[user_roles] user, role, company
Anna, admin, Lake Bikes
Anna, viewer, North Coffee
Ben, admin, North Coffee
op Anna wants to delete something at North Coffee: viewer there, so no.
::

Forgetting the company is one of the worst mistakes of all: one customer sees the data of another. More in [many customers in one system](security.html).

## The role is only half the answer
Everybody may edit documents. Their **own** ones. Anna sends "change document 123", but 123 belongs to Ben.

::flow Two questions, one after the other
Change 123:c@0,0 | May Anna edit documents?:p@1,0 | Is 123 hers, or shared with her?:p@1,1
Refuse:bad@0,1 | Do it:ok@2,1
Change 123 > May Anna edit documents?
May Anna edit documents? > Is 123 hers, or shared with her?: yes
Is 123 hers, or shared with her? => Refuse: no
Is 123 hers, or shared with her? +> Do it: yes
::

The role says **which kind of action**. The owner says **on which thing**. Programs that ask only the first question are broken into by changing a number in the address.

## The other models
::stack Four ways to decide
cols: Name | The rule sits on | Example | But
{app} **ACL** (list) | Each single thing | File 7: Anna reads, Ben writes | Millions of lists
{tcp} **RBAC** (roles) | The job | Support may give money back | Does not know the single thing
{ip} **ABAC** (facts) | Facts about both | Same department, and only in working hours | Hard to understand and to test
{eth} **ReBAC** (relations) | Who belongs to what | You are in the team that owns the folder | Needs a [graph](graph-databases.html) of relations
::

Most real systems mix them: roles for the big lines, owner or relation for the single thing.

## The tables
::tables The two tables that matter
[role_rights] role, right
support, orders:read !ok
support, orders:refund !ok
stock, products:edit
[user_roles] user, role, company
Anna, support, 1 !ok
Ben, stock, 1
op Anna in company 1: join both tables, and you get orders:read and orders:refund
::

Three more tables only hold the names: users, roles, rights.

### Remember it, but not for long
Joining tables at every request takes time. So you [cache](caching.html) the rights of a user, or write the role into the [token](login-auth.html). Then this can happen:

::lanes Fired at 10:15, still inside until 11:00
x: 10:00, 10:15, 10:30, 10:45, 11:00, 11:15
lane Truth :: 0-1 admin; 1-5 no rights:hot
lane Cache, 1 hour :: 0-4 admin:warm; 4-5 none:hot
mark 1: role removed
::

So: keep it only a few minutes, and when a role is taken away, delete the cached entry at once. With several servers send the "forget it" message to all of them, for example over [pub/sub](pub-sub.html).

## How it goes wrong over the years
### Too many roles
"Like support, but with export." "Like that one, but without refunds." After three years there are 300 roles that differ in one right.

::cells The roles that nobody understands any more
row Names: support, support-export, support-export-eu, support-export-eu-2:hot
row Better: support, + right "export", + region: EU:ok, :gap
::

Usually the difference is not a new job but a **fact**: the region, the team, the customer. Save that as a fact beside the role. Keep only as many roles as there are real jobs.

### Rights that never go away
::lanes One person after four years
x: 2023, 2024, 2025, 2026, 2027
lane Support :: 0-1 needed:ok; 1-4 forgotten:hot
lane Database admin :: 1-1.5 one night:ok; 1.5-4 forgotten:hot
lane Product team :: 1-3 needed:ok; 3-4 forgotten:hot
lane Finance :: 3-4 needed:ok
::

What helps:
- **An end date** for special rights. "Admin until 18:00."
- **A look twice a year**: each manager says yes or no to every role in the team.
- **A diary**: who gave which role to whom, and when.

The rule behind all this is **least privilege**: everybody has what they need for today's work, and nothing more.

## The official words
| They say | It means |
| **Principal, resource, action** | Who, on what, does what |
| **Role hierarchy** | The bigger role holds the smaller one |
| **Privilege creep** | People change jobs and keep the old rights |
| **Multi tenant** | A role counts only inside one customer |
| **IDOR** | Changing the number in the address and seeing somebody else's data |
| **Audit log** | Who did what and when |

!! The code checks a permission like orders:refund, never a role name. Roles are only bundles.
!! Deny by default, and after the role check I check the object: does this order belong to this user or this company?
!! Cached roles live only for minutes, and removing a role clears the cache at once.

?? What is the difference between 401 and 403?
401: I do not know who you are. 403: I know you, but you may not do this.
?? Why check rights and not roles in the code?
A new role then needs only a new entry, not a change in the program.
?? Anna may edit documents. Why is that not enough for document 123?
It may belong to somebody else. The program also has to check the owner.
?? What is role explosion, and what helps?
Hundreds of roles that differ a little. Save region, team or customer as facts, not as new roles.
?? What must a role entry contain if many companies use the system?
User, role and company.
