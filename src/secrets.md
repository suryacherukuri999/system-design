title: Secrets: the passwords of your programs
sum: How keys and passwords leak, what a secrets manager does, how a program proves who it is, and how to change a password without a break.
words: secrets management vault secrets manager api key credential hardcoded git history env file environment variables ci logs machine identity iam role service account secret zero sidecar agent dynamic secrets lease rotation least privilege leak
---
Your programs need passwords too: for the database, for the bank, for the mail service. A **secret** is any text that opens a door. Whoever has it can act as your program.

> ex: The key of the shop|You do not tape the key to the front door. You also do not give the same key to 40 people and hope for the best. You have a key box, with a list of who may take which key, and a book where everybody signs.

::flow One small service, four secrets
Shop service:s@1,1
Database:db@1,0 | Bank:x@2,1 | Mail service:x@0,1 | Queue:q@1,2
Shop service > Database: password
Shop service > Bank: API key
Shop service > Mail service: token
Shop service > Queue: login
::

With the key for the bank a thief could send refunds to themselves.

## Leak 1: in the code
Somebody writes the password into a file and saves it in Git. It works at once. Now everybody who can read the code has it: every colleague, everybody who left, every build server.

::seq A public repository, a few minutes
Developer | GitHub | Robot | Cloud
0>1: push, with the cloud key in it
2>1: anything new?
1=>2: yes, a file with a key
2=>3: start 200 large servers
0!: gets the bill
::

Robots look at new public code all day. A few minutes are enough. And deleting the line later does not help:

::cells Git keeps the past
row Commit: 1, 2, 3, 4
row What: add shop, add key, remove key, fix text
row Key can be read: no, yes:hot, yes:hot, yes:hot
note: Everybody can still open commit 2. A secret that was in Git once is a leaked secret. Change it.
::

## Leak 2: all the other places
Better: the secret comes from outside, as an **environment variable** or a small `.env` file. That is a step forward, but the secret still passes through many hands.

::stack Where secrets turn up
cols: Place | How it gets there
{hot} `.env` file | Committed by accident, because it was not in the ignore list
{hot} Environment variables | A debug page or a crash report prints them all, and child programs get them too
{hot} [Container image](docker.html) | Copied in while building. A later "delete" does not help, the old layer is still there
{hot} Build log | A script prints its command, with the token in it
{hot} [Logs](logging.html) | "Request received", with the whole login header
::

And environment variables do not answer: who may read it? Who did read it last week? How do we change it?

## Leak 3: one old password for all
::flow If one falls, all fall
Orders:s@0,0 | Search:bad@0,1 | Reports:s@0,2
Same password, 3 years old:x@1,1 | Database:db@2,1
Orders > Same password, 3 years old
Search => Same password, 3 years old: hacked
Reports > Same password, 3 years old
Same password, 3 years old > Database
::

- The thief of one service gets everything.
- In the database's diary all look the same. You cannot see who did it.
- Nobody dares to change it, because all services would have to change at the same second.

## The key box: a secrets manager
One service that keeps all secrets: HashiCorp Vault, AWS Secrets Manager, Google Secret Manager, Azure Key Vault. Programs ask for a secret when they need it.

::flow Ask, and only get what is yours
Payment:s@0,0 | Secrets manager:hl@1,0 | Bank key:ok@2,0
Search:s@0,1 | Diary:st@1,1
Payment > Secrets manager: bank key?
Secrets manager +> Bank key: allowed
Search => Secrets manager: refused
Secrets manager > Diary: who, what, when
::

::stack What it does for you
cols: Thing | Meaning
{app} **Locked** | Secrets are [encrypted](encryption-at-rest.html) on its disk
{tcp} **Rules** | The payment service may read the bank key. Search may not
{ip} **Diary** | Every reading is written down
{eth} **Versions** | The new value was wrong? Go back
{good} **Changing** | It can make new passwords by itself
::

## But who opens the key box?
The program needs a password to get its passwords? Then we are back at the start. This riddle is called **secret zero**.

The answer: the program does not *know* something, it *is* somebody. The platform that started it (AWS, [Kubernetes](kubernetes.html)) vouches for it.

::seq The platform says who you are
Payment service | Platform | Secrets manager
1: I started this program, as "payment"
0>1: my pass, please
1+>0: signed pass, good for 15 minutes
0>2: here is my pass, I need the bank key
2: signature fits, "payment" may read it
2+>0: the bank key
::

No password was typed in anywhere. On AWS this is an **IAM role**, in Kubernetes a **service account**.

## Three ways to hand it over
::stack From the box into the program
cols: Way | How | Good | Bad
{app} **Ask directly** | The program calls the manager | Always fresh | Extra code in every program
{tcp} **Helper beside it** | A small second program fetches it and writes a file | The program only reads a file, new values come by themselves | One more thing that runs
{ip} **At the start** | The platform puts it in before the program starts | Very simple | New value only after a restart
::

## Secrets that live for one hour
Even better: there is no fixed password at all. The manager makes a **new database user for each program**, and deletes it again.

::seq A user that disappears by itself
Orders, copy 3 | Secrets manager | Database
0>1: I need the database
1>2: create user tmp-orders-3
1+>0: that name + password, 1 hour
0>2: works with it
--- one hour later
1>2: delete tmp-orders-3
::

- The new user may only do what this service needs: read and write orders.
- In the diary of the database you see exactly **which copy** did what.
- A leaked password is dead after an hour.
- The price: if the secrets manager is down when the hour ends, the services lose the database. So run it with [several copies](availability.html).

## Changing a password without a break
If you simply change it, all programs that still have the old one stand in front of a closed door. So for a while **both** are good.

::lanes Old and new overlap
x: Mon, Tue, Wed, Thu, Fri, Sat
lane Old password :: 0-3.5 works; 3.5-5 switched off:hot
lane New password :: 1-5 works:ok
lane Programs use :: 0-1.5 old; 1.5-3 mixed:warm; 3-5 new:ok
mark 1: create the new one
::

1. Make the new password. The old one still works.
2. Put the new one into the secrets manager.
3. The programs take it, one after the other.
4. **Look** whether anybody still uses the old one.
5. Only then switch the old one off.

In a database you use two users in turn. Many API companies let you have two keys at once for exactly this reason.

## Everybody gets as little as possible
::cells Who may read what
row Secret: Bank key, Orders database, Mail token
row Payment: yes:ok, no:dim, no:dim
row Orders: no:dim, yes:ok, no:dim
row Newsletter: no:dim, no:dim, yes:ok
row People: no:dim, no:dim, no:dim
::

- **Test and real life are separate.** A stolen laptop with test passwords must not open the real shop.
- **People normally see no real secrets.** If somebody must, then for one hour, with a yes from a second person, and written down.

## It leaked. What now?
::steps In this order
**Change it** | First. Deleting the line is not enough, somebody may have copied it
**Look** | In the diary: was this key used from strange places, at strange times?
**Find the hole** | How did it get out? Code, log, image?
**Close the hole** | A check that searches every commit for keys, before it is saved
::

If changing a secret is one command, a leak costs you minutes. If nobody knows how, it costs days.

## The official words
| They say | It means |
| **Hardcoded credentials** | A password in the code. Never do it |
| **Lease, revocation** | How long it counts, and ending it early |
| **Least privilege** | Each app gets only its own secrets |
| **Workload identity (IAM role)** | The machine proves who it is, without a password |

!! Secrets are never in the code or in the image. The service gets them at run time from a secrets manager, with its machine identity.
!! Database logins are short-lived: one user per copy, good for an hour. A leak dies by itself, and the log shows who it was.
!! For rotation old and new are valid together for a while. I switch the old one off only when nobody uses it any more.

?? A key was in Git for two minutes, then deleted. What do you do?
Change the key. It is still in the history, and robots may have copied it.
?? What is the "secret zero" problem?
The program needs a secret to get its secrets. Machine identity solves it: the platform vouches for the program.
?? What is a dynamic secret?
A login that is made for one program and deleted again after a short time.
?? How do you change a password without a break?
Both are valid for a while: new one in, programs move over, check, old one off.
?? Why one login per service and not one for all?
Smaller damage, you see who did what, and you can change one without the others.
