title: One login for the whole company (SAML)
sum: How single sign-on works, what is inside the signed letter, which checks the receiver must make, and how SAML compares with OAuth and OpenID Connect.
words: saml sso single sign on identity provider idp service provider sp assertion xml signature metadata entity id acs url redirect binding post binding nameid audience inresponseto replay xml signature wrapping idp initiated just in time provisioning scim single logout okta entra oauth openid connect oidc
---
A company uses twenty programs: mail, chat, code, customers, holidays. With twenty passwords for each person, people write them on paper. And when somebody leaves, one account out of twenty is forgotten.

> ex: The badge at the front desk|You show your passport once in the morning, at the front desk. They give you a badge with a stamp. Every door in the house trusts the stamp. No door ever sees your passport.

::flow Before: a password for each door
Anna:c@0,1 | Mail:x@1,0 | Chat:x@1,1 | Customers:x@1,2
Anna > Mail: password 1
Anna > Chat: password 2
Anna > Customers: password 3
::

::flow After: one login, and all doors trust it
Anna:c@0,1 | Company login:hl@1,1
Mail:s@2,0 | Chat:s@2,1 | Customers:s@2,2
Anna > Company login: one password
Company login +> Mail
Company login +> Chat
Company login +> Customers
::

That is **single sign-on** (SSO). **SAML** is the most used language for it in companies (version 2.0, from 2005).

## Three roles
::stack Who is who
cols: Name | Short | In our example
{plain} Principal | the user | Anna
{hot} Identity provider | **IdP** | The company login: Okta, Microsoft Entra ID, Google Workspace
{tcp} Service provider | **SP** | The program she wants to use: the customer program
::

The IdP writes a letter, the **assertion**: "This is Anna, she logged in at 9:00, she is in the sales group." It is written in XML, and it is **signed**. The program checks the [signature](https-tls.html). It never sees the password.

## First they must know each other
Once, before anybody logs in, the two sides exchange a small file (**metadata**).

::flow Done once, by the admins
Company login:hl@0,0 | Customer program:s@2,0
Its name, login address,^public key:st@1,0
Its name, address^for the letters:st@1,1
Company login > Its name, login address,^public key
Its name, login address,^public key > Customer program
Customer program > Its name, address^for the letters
Its name, address^for the letters > Company login
::

Now the program knows whose signature it may trust. And the login knows to which address it may send letters (the **ACS URL**).

## The login, step by step
::seq Anna opens the customer program
Browser | Customer program | Company login
0>1: open the page
1: no session, I do not know them
1>0: go to the company login, request no. 88
0>2: request no. 88
2: asks for password and second proof
2+>0: a page with the signed letter in it
0>1: the letter (sent by itself)
1+: checks it, makes its own session
1>0: welcome, Anna
::

::seq Five minutes later, the holiday program
Browser | Holiday program | Company login
0>1: open the page
1>0: go to the company login, request no. 91
0>2: request no. 91
2+: I still know Anna, no password needed
2+>0: a new letter, for the holiday program
0>1: the letter
1+>0: welcome, Anna
::

She clicked once and typed nothing. That is single sign-on.

## The browser is the postman
Look again at the pictures: the program and the company login **never talk to each other**. The browser carries everything.

::flow Every letter goes through the browser
Customer program:s@0,0 | Browser:c@1,0 | Company login:hl@2,0
Customer program > Browser: 1
Browser > Company login: 2
Company login > Browser: 3
Browser > Customer program: 4
::

- The **request** is small. It travels in the address of the page (*redirect*).
- The **letter** is larger. It sits in a hidden form that sends itself (*POST*).

Good: the program needs no network connection to the login server. Bad: the letter passes through a place where somebody could read or change it. That is why the signature and the checks are everything.

## Inside the letter
::note An assertion, in plain words
Issuer: login.lakebikes.com || who wrote it
Subject: anna@lakebikes.com || about whom
Valid: 9:00:00 to 9:05:00 || only five minutes
Audience: customers.example || for whom. Only this program may use it
InResponseTo: 88 || the answer to request no. 88
Login: 9:00, password + phone || when and how she logged in
Attributes: group = sales || extra facts
Signature: Mq81.. || over all of this
::

## What the program must check
::steps One "no" and the login is refused
**The signature** | With the key from the metadata. **Never** with a key that is in the letter: a thief would simply put in their own
**The writer** | Is it our company login?
**For whom?** | Is my own name in it? Otherwise a letter for the chat could open the bank account
**The time** | Is it inside the five minutes? A few seconds of [clock difference](clocks-order.html) are allowed
**The question** | Did I really send request no. 88?
**New?** | Has this letter been used before? Remember its number until it is too old
::

## Why you never write this yourself
The signature covers only **one part** of the XML. A thief with a real letter of their own can add a second part.

::cells The trick with the second letter
row Part: Letter about Eve, Letter about "admin"
row Signed: yes:ok, no:hot
row The check looks at: this one:ok, :dim
row The program reads: :dim, this one:hot
note: The check is green, and Eve is admin. This happened in real products.
::

So use a known library, keep it new, and read the user **only** from the part that was checked.

## Starting at the other end
Many companies have a page with tiles: click "Customers", and you are in. Then the letter comes **without a question before it**. The program cannot check "did I ask for this?". A stranger could push Anna into *their* account, and she would type her secrets there.

::seq Safer: the tile only rings the bell
Browser | Company login | Customer program
0>1: click on the tile "Customers"
1>0: go to the customer program
0>2: hello
2>0: please log in, request no. 95 || the normal way starts
0>1: request no. 95
1+>0: letter for no. 95
0>2: letter
::

## After the login
SAML is used **once**. Then the program has its own [session](login-auth.html), usually with a cookie. It can use the facts in the letter: group "sales" becomes the [role](rbac.html) "seller". Many programs even create the account at the first login (**just-in-time**).

But here is a gap:

::seq Anna leaves the company at 14:00
Company login | Customer program | Anna's browser
0!: account closed at 14:00
2>1: 14:10, next page
1=>2: here you are || the old session is still good
---+ With a second line between them (SCIM)
0>1: Anna is gone
1: deletes her session and account
2>1: next page
1=>2: 401, please log in
::

**SCIM** is a small standard with which the login tells all programs: new person, changed, gone. Without it, keep sessions short.

## Things that break in real life
### The key gets old
::lanes First show the new key, then use it
x: Mon, Tue, Wed, Thu, Fri
lane Programs trust :: 0-1 key 1; 1-3 key 1 and key 2:warm; 3-4 key 2
lane Login signs with :: 0-2 key 1; 2-4 key 2:ok
mark 2: change
::

If the login changes its key without telling anybody, **nobody** in the company can work. So the new key is shown days before, and for a while both are trusted. Set an [alarm](alerts.html) for the end date.

### The clock is wrong
If a server's clock is ten minutes late, every letter looks as if it came from the future, and is refused.

### Logging out everywhere
::flow One program does not answer
Company login:hl@0,1 | Mail:ok@1,0 | Chat:bad@1,1 | Customers:ok@1,2
Company login > Mail: log out
Company login => Chat: no answer
Company login > Customers: log out
::

"Log out of everything" exists, but you cannot rely on it. If one program is down, its session lives on. So also use short sessions and SCIM.

## SAML, OAuth, OpenID Connect
::stack Three names that are often mixed up
cols: | What for | Format | Where
{warm} **SAML** | Who is this? | XML letter | Companies, old and new business software
{good} **OpenID Connect** | Who is this? | Small JSON token | Websites, phone apps. Easier to build
{tcp} **OAuth 2** | What may this app do for me? | Access token | "May read my calendar"
::

OAuth alone does not say who somebody is. OpenID Connect is built on top of it and adds exactly that. If you sell to companies, you will need both SAML and OpenID Connect.

## The official words
| They say | It means |
| **SP initiated, IdP initiated** | You start at the app, or at the company page |
| **Entity ID, ACS URL** | The name of each side, and the address where the letter goes |
| **Replay attack** | Somebody sends an old letter again |
| **JIT provisioning, SCIM** | The account is made at the first visit, or kept in step all the time |
| **OIDC (OpenID Connect)** | The younger way, with JSON instead of XML |

!! With SSO the application never sees the password. It gets a signed statement from the identity provider and then makes its own session.
!! I check the signature with the key from the metadata, the audience, the time window, the request number, and that it was not used before. With a library.
!! Leaving employees: short sessions, and SCIM to close accounts at once.

?? Who are the IdP and the SP?
The IdP is the central login that knows the people. The SP is the program somebody wants to use.
?? How does the signed letter get to the program?
Through the user's browser, in a form that sends itself.
?? Why must the program check the audience?
Otherwise a letter that was written for another program could be used here.
?? Anna's account was closed. Why can she still work in one program?
That program has its own session. It ends only when it is old, or when SCIM tells the program.
?? SAML or OpenID Connect for a new phone app?
OpenID Connect: small JSON tokens and easier to build. SAML is for company customers who ask for it.
