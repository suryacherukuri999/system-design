title: Login: sessions, tokens and "Sign in with Google"
sum: First prove who you are, then check what you may do. How passwords are kept, and how the server remembers you.
words: authentication authorization session cookie jwt access token refresh token oauth openid connect api key password hash bcrypt salt mfa rbac csrf
---
Two words look alike and mean different things:

::stack Two questions
cols: Word | Question | If it fails
{tcp} **Authentication** | Who are you? | 401
{ip} **Authorization** | What may you do? | 403
::

> ex: In a hotel|At the desk you show your passport: that is authentication. You get a key card that opens room 412 and the pool, but not room 413: that is authorization.

## How a password is kept
Never save the password itself. If the database is stolen, every user is lost, also on other sites where they use the same one. Save a **hash**: a fingerprint that is easy to make and impossible to turn back.

::flow At sign up and at login
Password typed at sign up:c@0,0 | Slow hash + salt:hl@1,0 | Database: 9f2c..:db@2,0
Password typed at login:c@0,1 | Slow hash + same salt:hl@1,1 | Same result?:s@2,1
Password typed at sign up > Slow hash + salt
Slow hash + salt > Database: 9f2c..: save
Password typed at login > Slow hash + same salt
Slow hash + same salt > Same result?: 9f2c..
Same result? > Database: 9f2c..: compare
::

- The **salt** is a random text, different for each user. So two people with the same password get different hashes, and ready-made lists of hashes are useless.
- The hash must be **slow** on purpose (bcrypt, argon2). 0.2 seconds does not hurt one user, but a thief who wants to try a billion passwords needs years.

::tables What the thief sees with and without salt
[Without salt] user, hash
anna, 5e88.. !hot
ben, 5e88.. !hot
cara, 77ab..
op Anna and Ben have the same password
[With salt] user, salt, hash
anna, x7Pq, 9f2c.. !ok
ben, k3Vm, 1d80.. !ok
cara, w9Ds, c4e1..
::

## After the login: how does the server remember you?
HTTP forgets you after every request. So the browser must show something each time. There are two ways.

### Way 1: session (a ticket with a number)
::seq The server keeps the data, the browser keeps a number
Browser | Server | Session store
0>1: name + password
1>2: save: s_81 = Anna, admin
1=>0: Set-Cookie: s_81
0>1: GET /orders, Cookie: s_81
1>2: who is s_81?
2>1: Anna, admin
1>0: her orders
::

### Way 2: token (a signed letter)
A **JWT** carries the facts itself, with a signature. The server only checks the signature, and does not have to look anything up.

::seq The browser keeps the data, the server only checks the seal
Browser | Server
0>1: name + password
1: write a letter: "Anna, admin, good until 12:15" and sign it
1=>0: the token
0>1: GET /orders, Authorization: Bearer token
1+: signature is right, 12:15 is not over
1>0: her orders
::

::note Inside a JWT: three parts, with a dot between them
{"alg": "RS256"} || **header**: how it was signed
{"sub": "anna", "role": "admin", "exp": 1798200900} || **payload**: the facts and when it ends. Anybody can read this, so no secrets here
f7Kd92... || **signature**: made with the server's private key. Change one letter above and it no longer fits
::

::stack Session or token?
cols: | Session | Token (JWT)
{plain} Where are the facts? | On the server | In the token
{plain} Work per request | One lookup | Only a signature check
{plain} Log somebody out at once | Easy: delete the session | Hard: it stays good until it ends
{plain} Many servers | Need a shared store | Any server can check it
{good} Good for | Normal websites | APIs, many services, phone apps
::

### Short and long tokens
A stolen token is good until it ends. So the **access token** lives only about 15 minutes. A **refresh token** lives for weeks, is kept safely, and is only used to get a new access token.

::seq A new access token without logging in again
App | API | Login server
0>1: GET /orders, access token
1=>0: 401, it has ended
0>2: refresh token, please a new one
2: is the refresh token still allowed?
2+>0: new access token || 15 more minutes
0>1: GET /orders, new access token
1+>0: 200 OK
::

To log somebody out, delete the refresh token. After at most 15 minutes everything is closed.

## "Sign in with Google": OAuth 2 and OpenID Connect
You want to log in to a photo shop with Google, without telling the shop your Google password.

::seq The shop never sees your password
You | Photo shop | Google
0>1: "Sign in with Google"
1>0: go to Google, and bring me a code
0>2: log in at Google (password stays there)
2>0: "Allow Photo shop to see your name and email?"
0>2: yes
2=>0: code 7xK, take it to the shop
0>1: code 7xK
1=>2: code 7xK + my own shop secret || server to server
2+>1: access token + ID token
1>0: welcome, Anna!
::

- Why a **code** and not the token directly? The code passes through your browser, where it could be seen. It works only once, and only together with the shop's secret.
- **OAuth 2** is about permission ("may read the calendar"). **OpenID Connect** adds the part that says who you are (the **ID token**).
- In companies the same idea often runs under an older name: [SAML](saml.html).
- Phone apps cannot keep a secret, so they use **PKCE**: a one-time secret made for each login.

## Machines log in too
| Way | How | For |
| **API key** | A long random text in a header | Simple, for partners. Tells you which customer |
| **Client credentials** (OAuth) | A service gets its own short token | Service to service |
| **mTLS** | Both sides show a certificate | Inside a company |

## A second proof
Passwords get stolen. So ask for two of three: something you **know** (password), something you **have** (phone, security key), something you **are** (fingerprint). **Passkeys** go further: your device keeps a private key and signs a question from the site. There is no password that could be stolen, and it does not work on a fake site.

## What may you do?
::stack Three ways to decide
cols: Way | Rule looks like | Good for
{tcp} **Roles** ([RBAC](rbac.html)) | An admin may delete, a reader may read | Most apps
{ip} **Attributes** (ABAC) | A doctor may read files of the own ward, in working hours | Fine rules
{eth} **Relations** (ReBAC) | You may open it, because Anna shared the folder with you | Documents, folders
::

::flow Where the check happens
Request with token:c@0,0 | Gateway: is the token real?:s@1,0
401:bad@2,0
Orders service: may Anna see order 42?:hl@1,1
403:bad@2,1 | 200 and the order:ok@1,2
Request with token > Gateway: is the token real?
Gateway: is the token real? > 401: no
Gateway: is the token real? > Orders service: may Anna see order 42?: yes, it is Anna
Orders service: may Anna see order 42? > 403: not her order
Orders service: may Anna see order 42? +> 200 and the order: her order
::

> warn: The most common hole|Anna opens `/orders/42`, then types `/orders/43` and sees Ben's order. The server checked **that** she is logged in, but not that order 43 is **hers**. Check the owner in every single request.

## Where to keep it in the browser
Best: a cookie with these three marks. `HttpOnly`: scripts cannot read it. `Secure`: only over HTTPS. `SameSite=Lax`: other sites cannot use it to send requests in your name (that attack is called **CSRF**). Do not keep tokens in localStorage, because every script on the page can read them.

## The official words
| They say | It means |
| **Authentication (AuthN)** | Who are you? |
| **Authorization (AuthZ)** | What may you do? |
| **MFA (multi-factor authentication)** | Two different proofs, for example password and phone |
| **RBAC, ABAC, ACL** | Rights by role, by facts such as country or time, or by a list on each thing |
| **Least privilege** | Everybody gets only the rights they need |
| **Deny by default** | What is not allowed is forbidden |

!! Authentication asks who you are, authorization asks what you may do. The gateway checks the first, each service checks the second.
!! I use access tokens of about 15 minutes with a refresh token, so a stolen one is soon useless.
!! Passwords are stored with a salt and a slow hash such as argon2, never encrypted and never plain.

?? 401 or 403: Anna is logged in and opens Ben's order.
403. We know who she is, but she may not see it. (Some sites answer 404, so that she does not even learn that it exists.)
?? Why is it hard to log somebody out when you use a JWT?
The server does not look anything up, it only checks the signature and the end time. So the token works until it ends.
?? What does the salt do?
It makes the hashes of equal passwords different, so ready-made lists are useless and every password must be attacked alone.
?? Why does Google send a code first, and not the token?
The code goes through the browser, where others might see it. It works once and only with the shop's own secret.
