title: Session or token: how a server remembers you
sum: HTTP forgets you after every request. Two ways to stay logged in, what each one costs with many servers, and how large systems mix them.
words: session token authentication cookie session id opaque token stateless stateful revocation logout sticky session redis refresh token bff gateway httponly samesite bearer authorization header
---
You type your password once. The next click is a new request, and [HTTP](http.html) has already forgotten who you are. Sending the password with every click would be terrible. So after the login the server gives you something small that you show each time.

> ex: The cloakroom and the letter|At the theatre you get a ticket with the number 58. The number says nothing. Only the cloakroom has the list "58 = Anna's coat". That is a **session**. At the border you show a passport. Everything stands in it, with a stamp nobody can copy, and the officer needs no list. That is a **signed token**.

## Way 1: the session
::seq The browser holds a number, the server holds the facts
Browser | Server | List of sessions
0>1: name and password
1>2: write: s-91f = user 7, seller
1+>0: cookie: s-91f
--- every click after that
0>1: GET /orders, cookie s-91f
1>2: who is s-91f?
2+>1: user 7, seller
1+>0: your orders
::

::tables What stands in the list
[sessions] id, user, role, last_seen, valid_until
s-91f, 7, seller, 14.02, 20.00
s-a03, 12, buyer, 13.55, 20.00
::

**What is good about it**
- **You can end it.** Delete the row, and the next click is refused. "Log out on all devices" is one command. A stolen phone, a new password, a fired employee: all solved at once.
- The number tells a thief nothing about you.
- The cookie is tiny.

**What it costs:** one look into the list for every single request.

## Sessions with many servers
If each server keeps the list in its own memory, you are a stranger on the next one:

::flow The login is known to server 1 only
Browser:c@0,1 | Load balancer:lb@1,1
Server 1, knows Anna:ok@2,0 | Server 2, who are you?:bad@2,2
Browser > Load balancer
Load balancer > Server 1, knows Anna: 1st click
Load balancer => Server 2, who are you?: 2nd click
::

::stack Three ways out
cols: Way | How | Weak side
{plain} Sticky | The balancer always sends you to the same server | It dies, and you are logged out. The load gets uneven
{good} A shared list | All servers ask one quick store, usually [Redis](redis.html) | One more part that must never be down. About 1 ms per request
{plain} No list at all | Way 2, the token | You cannot end it so easily
::

The shared list is the usual answer.

## Way 2: the signed token
The server writes a short letter: "This is user 7, a seller, valid until 14:15", and **signs** it. The browser or app keeps the letter. Any server with the right key can check the signature, without asking anybody.

::seq No list is needed
App | Login service | Orders service
0>1: name and password
1: writes and signs a letter
1+>0: token
--- every request after that
0>2: GET /orders, token
2: is the signature good? is it still valid?
2+>0: your orders || nobody else was asked
::

The most common format is the [JWT](jwt.html).

**What is good about it**
- No shared list. Twenty services can each check the letter on their own.
- It works for phone apps, partner companies and machines, not only for browsers.

**What it costs:** a letter that is out is out.

## The hard part of tokens: taking them back
::seq Stolen at 14:00. The server cannot call it back
Thief | Orders service | Login service
0: copied the token
0>1: GET /orders, token
1+>0: here you are || the signature is fine!
2: the user logs out, or changes the password
0>1: GET /orders, token
1=>0: here you are || still fine, until it runs out
::

The usual cure: two tokens.

::lanes A short token for the work, a long one only to get the next short one
x: 0, 15 min, 30 min, 45 min, 60 min
lane Access token :: 0-1 A1:cool; 1-2 A2:cool; 2-3 A3:cool; 3-4 A4:cool
lane Refresh token :: 0-4 kept safe, shown only to the login service:ok
::

- The **access token** lives some minutes. If it is stolen, the harm ends soon.
- The **refresh token** lives days or weeks. It is only sent to the login service, and that one **has a list**. Remove it from the list, and after at most 15 minutes the user is really out.

So even the "no list" way has a small list in the end. It is just asked every 15 minutes and not at every click.

## A common mix-up: cookie is not the opposite of token
Two different questions are often mixed:

::stack Where it travels, and where the truth lives
cols: | In a cookie | In the Authorization header
{tcp} The truth is in the server's list | Classic website | Some APIs ("opaque tokens")
{ip} The truth is in the signed letter | Token in a cookie | Classic app with JWT
::

The real question is only: **does the server look something up, or does it trust the signature?**

| | Cookie | Header |
| Who sends it | The browser, by itself, every time | Your own code |
| Main danger | A foreign page makes your browser send it (CSRF). Set SameSite | A foreign script reads it from where you stored it (XSS) |
| Good setting | HttpOnly, Secure, SameSite | Keep it in memory, not in local storage |

## The mix that many companies use
Outside, for the browser, a session. Inside, between the services, a short signed token:

::flow A session at the door, a signed letter inside
Browser:c@0,1 | Gateway:lb@1,1 | Sessions:cache@1,0
Orders:s@2,0 | Payments:s@2,1 | Stock:s@2,2
Browser > Gateway: cookie
Gateway > Sessions
Gateway > Orders: signed letter
Gateway > Payments
Gateway > Stock
::

The browser never sees the letter. Logging out works at once, because the door asks its list. And the services inside do not need the list.

## Which one?
| Situation | Take |
| A normal website with its own server | Session |
| Bank, office tools: you must be able to throw somebody out now | Session |
| Phone apps, partner programs | Short access token and refresh token |
| Many services that need to know who is asking | Signed token inside |
| Not sure | Session. It is simpler and safer to start with |

## The official words
| They say | It means |
| **Stateful, stateless** | The server keeps something about you, or the token brings everything along |
| **Revocation** | Making a login worthless before its time is over |
| **Bearer token** | Whoever holds it may use it, like a cinema ticket |
| **Self-contained** | Everything needed for the check is inside the token |

!! With a session the server keeps the state and the browser only holds a number. With a signed token the state travels with the request.
!! Sessions are easy to end but need a shared store. Tokens need no store but are hard to take back, so I keep them short and use a refresh token.
!! A good mix: a session cookie at the gateway, and short signed tokens between the services.
?? Why do we need sessions or tokens at all?
HTTP does not remember anything between two requests. The browser must show each time who it is.
?? A user presses "log out everywhere". Which way makes this easy?
Sessions: delete all rows of this user.
?? Why is the access token so short?
Because it cannot be taken back. If it is stolen, it is useless after some minutes.
?? Is "cookies or tokens" a good question?
Not really. A cookie is only the way of travelling. The question is whether the server looks up a list or trusts a signature.
?? Two servers each keep sessions in their own memory. What happens?
You are logged in on one and a stranger on the other. Use a shared store.
