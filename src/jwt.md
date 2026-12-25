title: JWT: a signed letter anybody can check
sum: What the three parts of a JSON Web Token are, why nobody can change it, how services check it without asking, and the mistakes that open the door.
words: jwt json web token header payload signature claims sub iss aud exp hs256 rs256 es256 jwks public key private key kid refresh token rotation revocation denylist base64url alg none clock skew
---
A **JWT** (say "jot") is a small text that says who you are and until when, with a signature at the end. The one who made it is the only one who can sign. The one who gets it can check it alone, without a phone call. When to use it, and when a session is better, is in [the lesson before](session-or-token.html).

> ex: The wristband at a festival|At the entrance they look at your ticket and put a band on your arm: "Friday, area A". It cannot be opened and closed again. At every stage a guard only looks at the band. Nobody calls the entrance.

## Three parts with dots between them
::stack One long line, cut at the dots
cols: Part | As it travels | What it says
{tcp} Header | `eyJhbGciOiJIUzI1NiIs...` | {"alg": "HS256", "typ": "JWT"}
{ip} Payload | `eyJzdWIiOiI3IiwibmFt...` | {"sub": "7", "name": "Anna", "role": "seller", "exp": 1893456000}
{hot} Signature | `eFGIPxTzOTiDsR9i...` | 32 bytes, calculated from the first two parts and a key
::

- **Header:** how it was signed.
- **Payload:** the facts. Each fact is called a **claim**.
- **Signature:** the seal.

> warn: Written strangely, but not secret|The strange letters are only base64, another way of writing the same text. **Anybody can read it.** Never put a password or a credit card number into a JWT.

### The usual claims
| Claim | Means | Example |
| `sub` | Who it is about (subject) | 7 |
| `iss` | Who made it (issuer) | https://login.shop.com |
| `aud` | For whom it is meant (audience) | orders-api |
| `exp` | Valid until, in seconds since 1970 | 1893456000, that is 1 January 2030 |
| `iat` | Made at | 1893452400 |
| your own | What your services need | role, company |

## Why can nobody change it?
::seq A cheater tries to become an admin
Cheater | Orders service
0: opens the payload, writes role = admin
0: the old signature no longer fits
0>1: GET /admin, changed token
1: calculates the signature again
1!: it does not match
1=>0: 401, go away
::

To make a new fitting signature he would need the key. And the key never leaves the login service.

## One key or two?
::stack Two ways to sign
cols: | One shared secret (HS256) | A pair of keys (RS256, ES256)
{plain} Who can sign | Everybody who knows the secret | Only the owner of the **private** key
{plain} Who can check | Everybody who knows the secret | Everybody, with the **public** key
{plain} Danger | Each service that can check could also forge | None of that kind
{plain} Good for | One program that makes and checks | Many services, many teams
::

For many services take the pair. Only the login service can sign, and the twenty others can only check.

::flow One signs, all can check
Login service, private key:hl@0,1 | App:c@1,1
Orders, public key:ok@2,0 | Payments, public key:ok@2,1 | Stock, public key:ok@2,2
Login service, private key > App: token
App > Orders, public key
App > Payments, public key
App > Stock, public key
::

### Where does the public key come from?
The login service shows it at a public address (called **JWKS**). Each key has a name (`kid`), and the header of the token says which one was used. So keys can be changed without a break:

::lanes Changing the key: for a while both are good
x: Mon, Tue, Wed, Thu, Fri
lane Key 1 :: 0-1.5 signs and checks:cool; 1.5-3 only checks old tokens:warm; 3-4 deleted:dim
lane Key 2 :: 0.5-1.5 shown:warm; 1.5-4 signs and checks:ok
::

## What the service checks, in this order
::steps Every check is needed
Is the signing method the one I expect? | Never believe the header. Have your own fixed list
Does the signature fit? | With the public key of that `kid`
Is it from my login service? | `iss`
Is it meant for me? | `aud`. A token for the photo app must not open the bank
Is it still valid? | `exp`, with one minute of tolerance, because clocks differ a little
May this person do **this**? | The token says who you are. If you may see order 42 is still your question
::

Do not write this yourself. Use a known library, and set all of these options.

## A short one and a long one
A JWT cannot be called back. So it lives only 5 to 15 minutes, and a second token fetches the next one:

::seq A new access token, and a new refresh token each time
App | Orders service | Login service
0>1: GET /orders, access token A1
1=>0: 401, too old
0>2: refresh token R1, please
2: R1 is in my list. Strike it out
2+>0: access A2, refresh R2
0>1: GET /orders, access token A2
1+>0: your orders
::

The refresh token is used **once** (this is called rotation). If R1 shows up a second time, somebody has a copy. Then the login service cancels all tokens of this login.

### And if I must stop one right now?
| Way | Price |
| Wait until it runs out | Up to 15 minutes |
| A list of forbidden token numbers, asked at each request | You have a list again, but a small one |
| A number "tokens before 14:05 are bad" for each user | One small lookup |

## Where does a browser keep it?
- **Local storage:** easy, but every script on the page can read it. One bad script, and it is stolen.
- **HttpOnly cookie:** scripts cannot read it. But the browser sends it by itself, so set `SameSite` against [foreign pages](security.html).
- **Best for a website:** the browser gets only a session cookie, and the tokens stay on your server.

## The classic mistakes
| Mistake | What happens |
| Thinking it is encrypted | Private data is readable for all |
| Accepting the method named in the token (`alg`) | The attacker writes "none", and no signature is checked |
| Not checking `aud` | A token for one service opens another |
| Valid for 30 days | Stolen once, open for a month |
| 40 claims inside | It is sent with every request and gets heavy |
| Writing tokens into the logs | Everybody who reads logs can be anybody |
| The same key for test and real | A token from the test system opens the real one |

## The official words
| They say | It means |
| **Base64url** | Only another way of writing. Everybody can read it, it is not a lock |
| **Revocation, denylist** | Making a token worthless early, with a list of blocked numbers |
| **Clock skew** | The clocks of two servers differ a little, so allow some seconds |
| **XSS, CSRF** | Strange code runs in your page, or a strange page sends requests in your name |

!! A JWT is signed, not encrypted. Everybody can read it, nobody can change it without the key.
!! With a key pair only the login service can sign, and all other services check with the public key, without asking anybody.
!! Because it cannot be taken back, the access token lives some minutes, and a refresh token that is used once brings the next one.
?? What are the three parts of a JWT?
Header (how it was signed), payload (the claims), signature (the seal).
?? Why does changing the payload not work?
The signature was calculated from the payload. After a change it no longer fits, and a new one needs the key.
?? When do you take RS256 instead of HS256?
When several services check tokens. They get only the public key and cannot make tokens themselves.
?? What is `aud` good for?
It says for which service the token is meant, so a token for one cannot be used at another.
?? A refresh token is used a second time. What does that mean?
Somebody has a copy. Cancel all tokens of this login.
