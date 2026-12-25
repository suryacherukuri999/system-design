title: OAuth 2: letting an app in without giving it your password
sum: "Connect your calendar", "Sign in with Google". Who talks to whom, step by step, and why there are so many small safety parts.
words: oauth oauth2 openid connect oidc authorization code flow pkce scope access token refresh token client id client secret redirect uri state consent resource owner authorization server resource server client credentials id token sign in with google
---
You find a nice app that makes a photo book. Your photos are at Google. How does the app get them? The old and terrible way: you type your Google password into the app. Now it can read your mail too, forever.

> ex: The cleaner's key card|A hotel does not give the cleaner the master key. It gives a card that opens only rooms 10 to 19, only today, and that can be switched off at any time. **OAuth** is a machine that makes such cards, and you are asked before one is made.

## Four players
::stack Who is who
cols: Name in the books | In our story | Its part
{tcp} Resource owner | You | Owns the photos and says yes or no
{ip} Client | The photo book app | Wants something from you
{app} Authorization server | Google's login page | Asks you, and makes the cards (tokens)
{eth} Resource server | Google Photos | Has the photos, and opens only for a good card
::

## The whole way, step by step
This is the **authorization code flow**. It is the one to know.

::seq From the button to the photos
You | Photo book app | Google login | Google Photos
0>1: "Connect Google Photos"
1>0: go to Google with this note || app id, wanted rights, way back
0>2: opens Google's own page
2>0: "The app wants to SEE your photos. OK?"
0>2: password (only Google sees it), and yes
2>0: go back to the app with this code || short, one use only
0>1: the code
1>2: the code, and my own proof
2+>1: access token, refresh token
1>3: GET /photos, access token
3+>1: your photos
::

Look at two things. The app **never saw your password**. And the token went directly from Google's server to the app's server, not through your browser. Only the short code went through the browser, and it is useless alone.

## Scopes: how much may it do?
The app must say what it wants. You see the list before you say yes.

::flow One card for one purpose
Photo book app:c@0,1 | Token, only "see photos":hl@1,1
See photos:ok@2,0 | Delete photos:bad@2,1 | Read mail:bad@2,2
Photo book app > Token, only "see photos"
Token, only "see photos" +> See photos: yes
Token, only "see photos" => Delete photos: no
Token, only "see photos" => Read mail: no
::

A good app asks for as little as possible, and for more only when it needs it.

## Two tokens
| | Access token | Refresh token |
| Shown to | Google Photos, with every request | Only to Google's login server |
| Lives | About an hour | Weeks, or until you take the right away |
| If it is stolen | Harm for a short time | More dangerous: keep it on the server only |

You can take the right away at any time in your Google account. Then the refresh token is dead, and soon the access token too.

## Why are there so many small safety parts?
Each one closes a hole that somebody once used.

::stack Small parts, and the attack behind each
cols: Part | What it is | Stops this
{tcp} Fixed way back (redirect URI) | Google sends the code only to an address registered before | A thief puts in another address and gets the code
{ip} Client secret | A password of the app itself, kept on its server | Somebody else uses the code
{app} **PKCE** | A one time puzzle for each login | A code stolen from a phone is worthless
{eth} **State** | A random number that must come back unchanged | A foreign page connects your account to the attacker's
::

### PKCE in three steps
A phone app cannot keep a secret, because everybody can take the app apart. So it makes a new secret for every login:

::seq The hash goes first, the secret itself comes last
Phone app | Google login
0: makes a random secret, and its hash
0>1: login, please. The hash is 7c1e...
1+>0: the code
0>1: the code, and the secret itself
1: hash of the secret = 7c1e...? yes!
1+>0: token
::

A thief who caught the code has only seen the hash. From a [hash](checksums.html) nobody can get back to the secret. Today PKCE is recommended for all apps, not only for phones.

## OAuth is not a login
OAuth answers: "**May** this app see the photos?" It does not say: "This **is** Anna." For the login there is a small layer on top, **OpenID Connect** (OIDC). It adds one more token:

::stack Three tokens, three readers
cols: Token | Says | Who reads it
{tcp} Access token | "The bearer may see photos" | Google Photos
{ip} Refresh token | "Give me a new access token" | Google login
{app} **ID token** (a [JWT](jwt.html)) | "This is Anna, she logged in at 14:02" | The app itself
::

"Sign in with Google" is OAuth **plus** OpenID Connect.

> warn: A typical mistake|"I have an access token from Google, so the user is logged in." No. Any other app could have got that token and hand it to you. For the login check the ID token, and check that it was made for **your** app (`aud`).

## When no human is there
A program fetches numbers every night. Nobody can press "yes". Then the program shows its own id and secret and gets a token directly. This is the **client credentials** flow.

::seq Machine to machine
Night program | Login service | Numbers API
0>1: my id and my secret
1+>0: access token, one hour
0>2: GET /numbers, token
2+>0: the numbers
::

## How does the photo service check a token?
- **A signed one (JWT):** check the signature with the public key. Quick, but it cannot be called back.
- **A meaningless one (opaque):** ask the login service "is this good?" Slower, but always up to date. Keep the answer for a minute.

## The official words
| They say | It means |
| **Scope, consent** | The rights that are asked for, and your "yes" |
| **State parameter** | A random word that proves the answer belongs to your own request |

!! OAuth gives an app limited access without the password. OpenID Connect on top of it says who the user is.
!! Only a short code travels through the browser. The token itself goes from server to server.
!! PKCE protects the code, state protects the login, and a fixed way back protects both.
?? Why is it better than giving the app your password?
The app gets only the rights you saw, for a limited time, and you can take them back. The password stays with Google.
?? What is a scope?
One named right, like "see photos". The token opens only what its scopes allow.
?? Why does the browser get a code and not the token?
What goes through the browser can leak. The code works once and only together with a proof that the thief does not have.
?? What is the difference between an access token and an ID token?
The access token opens an API. The ID token tells the app who logged in.
?? Which flow do two servers use when no user is there?
Client credentials: the program shows its own id and secret.
