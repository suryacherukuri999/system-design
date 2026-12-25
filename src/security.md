title: Keeping attackers out
sum: The most common attacks, each drawn step by step, with the one habit that stops it.
words: security sql injection xss cross site scripting csrf cors access control authorization idor secrets vault encryption at rest in transit least privilege ddos waf firewall password hashing salt ssrf vpc private network audit zero trust
---
A system on the internet is attacked from the first minute, mostly by programs that try all addresses one after another. You do not have to be famous for that.

> ex: A castle|One wall is not enough. There is a moat, a wall, a gate with guards, and the treasure is in a locked room. Who gets over one of them still stands in front of the next. This is called **defence in depth**.

::flow Several walls, one behind the other
Internet:c@0,0 | DDoS shield, CDN:cache@1,0 | Load balancer:lb@2,0
Database:db@0,1 | Services:s@1,1 | Gateway, login, limits:hl@2,1
Internet > DDoS shield, CDN
DDoS shield, CDN > Load balancer
Load balancer > Gateway, login, limits
Gateway, login, limits > Services
Services > Database
::

## 1. Never trust what comes from outside
Everything in a request can be made up: fields, addresses, prices, even the "hidden" ones. A check in the browser is only comfort for honest people. The **server** has to check it again.

::seq The price comes from the client? Then it will be 1 cent
Attacker | Shop
0=>1: POST /orders { lamp, price: 0.01 }
1!: takes the price from the request
1>0: thank you for your order
---+ Better
0=>1: POST /orders { lamp, price: 0.01 }
1+: looks up the price: 30 dollars
::

## 2. SQL injection
The program glues a user's text into an SQL command.

::note What the attacker types as the name
' OR '1'='1 || looks harmless
SELECT * FROM customers WHERE name = '' OR '1'='1' || and this is the finished command: "1 = 1" is always true, so ALL customers come back
::

**The habit:** never glue. Hand over the text separately (*prepared statement*). Then the database knows: this is only data, never a command.

```
db.query("SELECT * FROM customers WHERE name = ?", [name])
```

## 3. XSS: a stranger's script in your page
Somebody writes a comment that is really a small program. If the page shows it as it is, it runs in the browser of **every** reader, with their login.

::seq The comment that steals
Attacker | Shop | Anna
0=>1: comment: <script>send the cookie to me</script>
1: saved
2>1: show the comments
1=>2: the page, with the script in it
2=>0: Anna's cookie
::

**The habit:** when showing text, turn `<` into `&lt;`, so it is shown and not run (modern frameworks do it by themselves). Also: set login cookies to **HttpOnly**, then no script can read them, and use a **Content Security Policy**: a list of places where scripts may come from.

## 4. CSRF: your browser is tricked
The browser sends your cookies along with every request to the bank, even if **another** page started the request.

::seq One click on a funny picture
Anna | Evil page | Bank
0>2: login
2>0: cookie
0>1: opens a funny page
1=>0: hidden form: "send 500 dollars"
0=>2: the form, WITH the cookie
2!: looks like Anna
::

**The habit:** cookies with **SameSite** (they are not sent along from foreign pages), and a secret random number in each form that the evil page cannot know (*CSRF token*).

## 5. The most common mistake of all: nobody checks "may you?"
Anna is logged in. That is correct. But she changes the number in the address.

::seq Logged in is not the same as allowed
Anna | Shop
0>1: GET /orders/101 || her own order
1>0: here it is
0=>1: GET /orders/103 || this one belongs to Ben
1=>0: here it is || mistake: only "logged in?" was checked
---+ Right
0=>1: GET /orders/103
1: 103 belongs to customer 2, you are 1
1+>0: 404
::

**The habit:** put the owner into every question: `WHERE id = 103 AND customer_id = 1`. The number of the customer comes from the login, never from the request. How to build rights with [roles](rbac.html) is a lesson of its own.

## 6. Passwords
Never save them. Save only the result of a slow one-way calculation (bcrypt, Argon2), with a different bit of chance (**salt**) for every user. How and why, step by step: [keeping passwords](passwords.html).

## 7. Secrets do not belong in the code
Database passwords and keys in the code end up on GitHub sooner or later, and programs look for them there day and night.

::flow A safe for secrets
Service:s@0,0 | Safe (Vault, KMS):hl@1,0 | Database:db@2,0
Audit log:st@1,1
Service > Safe (Vault, KMS): who I am
Safe (Vault, KMS) +> Service: password, valid 1 hour
Safe (Vault, KMS) > Database: makes a new one
Safe (Vault, KMS) > Audit log: who took what
::

If a key has leaked: **change it at once**. Deleting the line in the code does not help, because it stays in the history. The whole story: [secrets](secrets.html).

## 8. Encrypt, on the way and at rest
::stack Two places
cols: | On the way | At rest
{plain} Protects against | Somebody who listens on the line | Somebody who steals a disk or a copy
{plain} With | [TLS](https-tls.html), also between your own services | Encrypted disks, single fields extra
{plain} Does not protect against | A hacked server | A program that is allowed to read
::

Where the keys live, and how you search in locked data: [locking data on a disk](encryption-at-rest.html).

## 9. As few rights as possible
The service that shows product photos needs to **read** photos. Not to delete them, and not to see the customers. If it is hacked, the damage stays small. This is called **least privilege**.

::flow The database is not reachable from the internet
Internet:c@0,0 | Load balancer:lb@1,0
Services:s@1,1 | Database:db@2,1
Internet > Load balancer
Load balancer > Services
Services > Database
zone Open part@1,0,1,0
zone Private network@1,1,2,1
::

## 10. DDoS: far too many at once
Thousands of hacked devices all send requests at the same time, until nothing works any more.

::steps What helps, from the outside to the inside
A large network in front | A CDN swallows most of it far away from you
Filters | Drop packets that make no sense
[Rate limits](rate-limiting.html) | Per address, per user
A riddle for suspicious ones | "Are you a human?"
Refuse early | A quick 503 instead of a collapse
::

## 11. When your server fetches addresses (SSRF)
"Give us the link to your profile picture." The attacker gives an address **inside** your network, and your own server fetches it for them.

::seq Your server as a helper of the attacker
Attacker | Your server | Inner network
0=>1: my picture is at http://10.0.0.5/admin
1=>2: GET /admin
2>1: secret data
1=>0: here is your "picture"
::

**The habit:** resolve the name first, forbid all private addresses, and let such downloads run in a separate corner without access to the inner network.

## The list for an interview
::stack Say it in one minute
cols: Layer | What I do
{app} **Entrance** | HTTPS, CDN against DDoS, rate limits
{tcp} **Who are you?** | Login with short tokens, second factor for important things
{hot} **May you?** | Checked at every single request, on the server
{ip} **Input** | Check everything, prepared statements, show text only as text
{eth} **Data** | Encrypted on the way and at rest, passwords only as slow hashes
{good} **Inside** | Private network, few rights, secrets in a safe
{plain} **Afterwards** | Write down who did what, alarms, and a plan for the bad day
::

## The official words
| They say | It means |
| **Authentication, authorization** | Who are you, and what may you do |
| **Defense in depth** | Several walls, one behind the other |
| **Zero trust** | Nobody is trusted only because they are inside |
| **XSS (cross site scripting), CSRF, SQL injection** | Strange code in the page, a call in your name, a command in a text field |
| **IDOR (broken access control)** | Changing the number in the address and seeing somebody else's order |
| **WAF, DDoS protection** | Filters bad calls, and stops floods |
| **Encryption in transit, at rest** | Locked on the way, and locked on the disk |

!! I check on the server, for each request, whether this user may touch this very thing. Being logged in is not enough.
!! User text never becomes part of a command: prepared statements for SQL, escaping for HTML.
!! Several layers, few rights and a private network, so that one mistake does not open everything.

?? How do you prevent SQL injection?
Prepared statements: the command and the data are handed over separately.
?? What is the difference between XSS and CSRF?
XSS: a foreign script runs inside your page. CSRF: a foreign page makes your browser send a request with your cookies.
?? Anna opens /orders/103, which belongs to Ben. What must the server do?
Compare the owner with the logged-in user and refuse, best with 404.
?? A key was pushed to GitHub and deleted again a minute later. Is that enough?
No. It stays in the history and may already be copied. Make a new key and switch off the old one.
?? What does least privilege mean?
Every program and person gets only the rights that are really needed, so that a break-in does little damage.
