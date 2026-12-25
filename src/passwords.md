title: Keeping the passwords of your users
sum: Why you never save a password, what salt and slow hashing do, how a thief guesses, and how to build "I forgot my password".
words: password hashing salt pepper bcrypt argon2id scrypt pbkdf2 sha-256 md5 rainbow table lookup table work factor memory hard brute force credential stuffing rate limit mfa nist password policy reset token legacy hash breach
---
Plan for the bad day: one day somebody will steal your user table. The goal is that they can do nothing with it.

> ex: The cloakroom ticket|You want to check that somebody knows a secret word, but you do not want to know the word yourself. So you keep only a strange print of it. When they say the word again, you make the print again and compare the two.

## Why it matters so much
People use the same password in many places.

::flow One stolen list opens other doors
Your small forum:bad@0,1 | Anna's password:p@1,1
Her email:x@2,0 | Her bank:x@2,1 | Online shop:x@2,2
Your small forum => Anna's password: stolen
Anna's password => Her email
Anna's password => Her bank
Anna's password => Online shop
::

## Three ways to save it, two are wrong
::stack What does the thief have in the end?
cols: You save | The thief gets
{hot} The password itself | Everything, at once
{hot} The password [encrypted](encryption-at-rest.html) | Everything, as soon as they also find the key. And the login server must have the key
{good} A **hash** of the password | Only prints. They have to guess
::

A [hash](checksums.html) goes in one direction only. From the word you can make the print, but not the word from the print. And that is enough, because you never need to *know* the password. You only need to *compare*.

::seq Sign up and log in
Anna | Server | Database
0>1: sign up: sunflower7
1: hash it
1>2: save only the hash
--- the next day
0>1: log in: sunflower7
1>2: Anna's hash, please
2>1: 9f2c..
1: hash what she typed, compare
1+>0: the same, welcome
::

## A quick hash is a bad hash
SHA-256 and MD5 are made to be **fast**. Good for checking files, bad for passwords. The thief cannot go back from the print, but they can **guess**: take a word, hash it, compare, next word. And they do not start at "aaaa". They have lists with real passwords from old thefts.

::bars Guesses per second with one strong graphics card (about)
scale: log
SHA-256 | 10 billion | 10000000000 | hot
A slow password hash | 1 thousand | 1000 | good
::

::bars Time to try every password of 8 small letters
scale: log
SHA-256 | 21 seconds | 21 | hot
Slow password hash | 6.6 years | 208800000 | good
::

There are 26 × 26 × ... (8 times) = 209 billion such words. Divide by the guesses per second and you get these times.

## Salt: the same word, different prints
Without salt, everybody who chose "sunflower7" has the same print. Guess once, open 10,000 accounts. There are even ready lists on the internet: print on the left, word on the right.

The fix is a **salt**: a random text, new for each user, that is mixed in before hashing. It is saved right beside the hash. It is not a secret.

::tables Anna and Ben chose the same password
[Without salt] user, hash
Anna, 81580afc !hot
Ben, 81580afc !hot
[With salt] user, salt, hash
Anna, k3, 39fc4d28 !ok
Ben, q9, 167ea057 !ok
op Now nobody sees that they are the same, and a ready list is useless.
::

Salt does not make guessing slower. For that you need the next step.

## Slow on purpose
Special password hashes have a wheel that you can turn: the **cost**. Set it so that one hash takes about a tenth of a second.
- Anna does not notice 0.1 seconds.
- The thief needs a tenth of a second for **every** guess on a normal processor.
- In a few years computers are faster. Then you turn the wheel a little further.

::stack The four names
cols: Name | Good to know
{good} **Argon2id** | The first choice today. It also needs a lot of **memory** for each guess. Graphics cards have thousands of small cores, but not enough memory for all of them
{good} **bcrypt** | Old and still fine. It looks only at the first 72 bytes of a password
{plain} **scrypt** | Needs memory too
{plain} **PBKDF2** | For places where an official rule asks for it. Needs very many rounds
::

Never build this yourself. Take a known library. It also saves all settings together with the hash:

::note What is in the column
$argon2id$v=19 || which method, which version
$m=19456,t=2,p=1 || the cost: 19 MB of memory, 2 rounds, 1 lane
$c2FsdHNhbHRz || the salt
$Jh8kQ2...x1 || the hash
::

Because the settings are inside, you can raise the cost next year, and old hashes still work.

## Pepper: one more secret, kept somewhere else
A **pepper** is one secret for all users. It is not in the database, but in the [secrets manager](secrets.html).

::flow The thief has the table, but not the pepper
Password:c@0,0 | Mix with pepper:hl@1,0 | Argon2id + salt:hl@2,0
Secrets manager:ok@1,1 | Database:db@2,1
Password > Mix with pepper
Secrets manager > Mix with pepper: pepper
Mix with pepper > Argon2id + salt
Argon2id + salt > Database
::

Without the pepper the thief cannot even begin to guess. But: if you lose it, **nobody** can log in any more, and changing it is hard. So it is an extra, not a replacement for a slow hash.

## Guessing at the front door
Everything so far was about a stolen table. But somebody can also simply try passwords on your login page. Here a slow hash does not help: *your* server does the work for them. Even worse: 0.1 seconds for each try is an easy way to overload you.

::flow Count first, hash later
Login:c@0,0 | Too many tries?:p@1,0 | Slow hash:hl@2,0
Wait or refuse:bad@1,1 | Second proof:ok@2,1
Login > Too many tries?
Too many tries? > Slow hash: no
Too many tries? => Wait or refuse: yes
Slow hash > Second proof: right
::

- A [limit](rate-limiting.html) per account **and** per address, checked **before** the hash.
- Longer waiting after each mistake: 1, 2, 4, 8 seconds.
- A **second proof** (phone, key). Then a right password alone is not enough.

## Which rules for the password?
::stack Old advice and new advice (NIST, the American office for standards)
cols: Before | Now
{warm} One capital letter, one number, one sign | **Length** is what counts. Long sentences with spaces are fine
{warm} New password every 90 days | Only if there is a sign that it was stolen
{warm} Nothing was checked | Compare with lists of known stolen passwords, and refuse those
::

The old rules made people write `Password1!`, and after 90 days `Password2!`.

## "I forgot my password"
This is a second door to the account. It must be as strong as the first one.

::seq A link that works once
Anna | Shop | Her mailbox
0>1: I forgot it, anna@mail.com
1: long random code, saves only its hash
1>2: link with the code, good for 30 minutes
1>0: "If we know this address, we have sent a mail"
2>0: she opens the link
0>1: code + new password
1+: code fits, not used, not too old
1: closes all her open logins
::

- Always the **same answer**, whether the address exists or not. Otherwise strangers can find out who has an account.
- The code is saved as a hash too. A stolen table must not contain working links.
- It works **once**, and only for a short time.
- Afterwards all open logins are closed, because the thief may already be inside.

## You take over an old system with MD5
You cannot turn old hashes into new ones, because you do not know the passwords. Two ways:

::stack From weak to strong
cols: Way | How | But
{warm} **At the next login** | For a moment you have the real password. Check it with the old hash, save a new one | Who never comes back keeps the weak hash for ever
{good} **Wrap it, today** | Take each old MD5 hash and put it into Argon2id. All rows are strong tonight | At login: first MD5, then Argon2id
::

::flow Wrapped
sunflower7:c@0,0 | MD5:bad@1,0 | Argon2id + salt:ok@2,0 | Database:db@3,0
sunflower7 > MD5
MD5 > Argon2id + salt
Argon2id + salt > Database
::

Then, at each login, replace the wrapped one by a clean Argon2id hash. That is why both ways are used together.

## The table was stolen. What now?
::steps Slow hashes give you time. Use it
**New passwords** | Everybody who is affected must choose a new one
**Close all logins** | Sessions and [tokens](login-auth.html) end at once
**Tell the people** | Honest and fast, because they may use the same password somewhere else
**Turn the wheel** | Raise the cost, finish an old MD5 move
::

## The official words
| They say | It means |
| **Rainbow table (lookup table)** | A ready list of hashes. The salt makes it useless |
| **Brute force** | Trying everything |
| **Credential stuffing** | Passwords stolen elsewhere, tried here |
| **MFA (multi factor authentication)** | A second proof, like the phone |

!! I never store passwords, only a slow salted hash: Argon2id or bcrypt, with a cost of about 100 ms.
!! The salt makes equal passwords look different. The slowness makes guessing expensive. You need both.
!! Login has a limit per account and per address before the hash is calculated, and a second factor.

?? Why not encrypt passwords?
Encryption can be undone with the key, and the login server has the key. A hash cannot be undone, and comparing is all you need.
?? Why is SHA-256 bad for passwords?
It is too fast. A thief can try billions of words per second.
?? Is the salt a secret?
No. It is saved beside the hash. It only makes every hash different.
?? What is special about Argon2id?
It needs much memory for every guess, so graphics cards lose their advantage.
?? What should the "forgot password" page say if the address is unknown?
The same as always: "If we know this address, we have sent a mail."
