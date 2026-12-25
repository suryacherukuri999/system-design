title: HTTPS and TLS: talking so nobody can listen
sum: How two computers that never met agree on a secret key, in front of everybody, and how you know the other side is real.
words: https tls ssl encryption symmetric asymmetric public private key certificate ca chain of trust handshake diffie hellman mtls termination
---
Plain HTTP is a postcard. Everybody who carries it can read it and even change it: the Wi-Fi in the café, the internet company, anyone in between. **HTTPS** is the same HTTP inside a locked box. The lock is called **TLS** (its old name is SSL).

## Three promises
::stack What TLS gives you
cols: Promise | Means | Without it
{good} **Secret** | Nobody in between can read it | Your password is visible on open Wi-Fi
{good} **Unchanged** | Nobody can change it without being noticed | Someone adds ads or a virus to the page
{good} **Real** | You talk to the true bank.com, not to a copy | A fake site takes your password
::

::stack What someone on the same Wi-Fi can see
cols: | HTTP | HTTPS
{plain} Which site | shop.com | shop.com (the name is still visible)
{plain} Which page | /cart/checkout | hidden
{plain} Passwords, cookies | everything | hidden
{plain} How much data | yes | yes, roughly
::

## Two kinds of keys
### One shared key (symmetric)
Both sides have the **same** key. It locks and unlocks. This is very fast. The problem: how do you hand over the key, if everybody is listening?

::flow The same key locks and unlocks
Hello:t@0,0 | Lock with key K:s@1,0 | x8#kQ2..:w@2,0
Hello again:t@0,1 | Unlock with key K:s@1,1
Hello > Lock with key K
Lock with key K > x8#kQ2..
x8#kQ2.. > Unlock with key K: travels openly
Unlock with key K > Hello again
::

### A pair of keys (asymmetric)
Two keys that belong together. The **public key** may be seen by everybody. The **private key** never leaves its owner. What one of them does, only the other can undo or check.

::flow Two uses of a key pair
Anybody:c@0,0 | Lock with the public key:s@1,0 | Only the owner can open it:ok@2,0
The owner:c@0,1 | Sign with the private key:s@1,1 | Everybody can check the signature:ok@2,1
Anybody > Lock with the public key
Lock with the public key > Only the owner can open it: secret
The owner > Sign with the private key
Sign with the private key > Everybody can check the signature: proof
::

This solves the key problem, but it is about 1,000 times slower. So TLS uses both: the slow pair **once** at the start, to prove who is who and to agree on a shared key. Then the fast shared key for everything else.

## Agreeing on a secret while everybody listens
This sounds impossible. The trick (**Diffie-Hellman**) is a sum that is easy forwards and practically impossible backwards. Here it is with tiny numbers. Both know 5 and 23, and so does the listener.

::seq Both reach the same secret, and the listener cannot
You | Listener | Server
0: pick a secret: 6
2: pick a secret: 15
0>2: 5 to the power of 6, rest after dividing by 23 = **8**
2>0: 5 to the power of 15, rest after dividing by 23 = **19**
1!: sees 5, 23, 8 and 19. That is not enough
0+: 19 to the power of 6, rest = 2
2+: 8 to the power of 15, rest = 2
---+ Both have the secret number 2. It was never sent
::

Real TLS uses numbers with about 77 digits. Nobody can go backwards from 8 to 6 when the numbers are that long.

New numbers are used for every connection. So even if someone steals the server's private key next year, they cannot open the conversations they recorded today. This is called **forward secrecy**.

## How do I know it is the real server?
A secret talk with the wrong person is no use. So the server shows a **certificate**, a kind of passport.

::note What is written in a certificate
Subject: shop.com || for which name it is good
Public key: 04:a3:5f:... || the server's public key
Valid: 1 Dec 2026 to 1 Mar 2027 || from when to when
Issuer: Let's Encrypt || who checked and signed it
Signature: 7b:21:9c:... || the signer's proof. If anybody changes a letter above, this no longer fits
::

Who signs it? A **certificate authority** (CA). Your computer comes with a list of about 150 of them that it trusts.

::flow The chain of trust: each one signs the next
Root CA, already in your computer:hl@0,0
Middle CA:s@0,1
Certificate of shop.com:ok@0,2
Your browser:c@1,1
Root CA, already in your computer > Middle CA: signed
Middle CA > Certificate of shop.com: signed
Your browser ~> Root CA, already in your computer: 3. do I trust you? yes
Your browser ~> Middle CA: 2. who signed you?
Your browser ~> Certificate of shop.com: 1. who signed you?
::

Before signing, the CA checks that you really control the name, for example by asking you to put a certain file on the site. **Let's Encrypt** does this automatically and for free, and its certificates last 90 days or less, so renewing must be automatic too.

## The handshake (TLS 1.3)
After the TCP handshake, **one** round trip is enough.

::seq TLS 1.3: one round trip, then the first request
Browser | Server
--- TCP is already connected
0>1: ClientHello || I speak TLS 1.3. These are my ciphers. Here is my half of the key (the 8). I want shop.com
1: works out the shared key
1=>0: ServerHello || Here is my half (the 19). From here on, encrypted:
1=>0: certificate + signature || this is my passport, and proof that it is mine
1=>0: Finished
0: works out the same key, checks the passport
0+>1: Finished + GET /cart || encrypted
1+>0: 200 OK || encrypted
::

- The browser's wish for `shop.com` is the **SNI**. It lets one server with one address hold certificates for many sites.
- The **signature** proves that the server has the private key that belongs to the certificate. Copying someone's certificate is not enough.
- **Finished** is a check over all messages so far, so nobody could have changed one.

### Older and quicker variants
::lanes From connecting to the first byte of the answer
x: 0, 1 trip, 2 trips, 3 trips, 4 trips
lane TLS 1.2 :: 0-1 TCP; 1-3 TLS 1.2:warm; 3-4 request:ok
lane TLS 1.3 :: 0-1 TCP; 1-2 TLS 1.3:warm; 2-3 request:ok
lane Known server (0-RTT) :: 0-1 TCP; 1-2 TLS + request:ok
lane HTTP/3 :: 0-1 QUIC + TLS:warm; 1-2 request:ok
::

With **0-RTT** a returning visitor sends the request together with the hello. A listener could send that packet again, so use it only for reading (GET), never for payments.

## Where does the lock end?
In a big system the TLS work is usually done at the front door.

::flow Three ways to do it
Way 1:t@0,0 | User#1:c@1,0 | Load balancer#1:lb@2,0 | Server#1:s@3,0
Way 2:t@0,1 | User#2:c@1,1 | Load balancer#2:lb@2,1 | Server#2:s@3,1
Way 3:t@0,2 | User#3:c@1,2 | Load balancer#3:lb@2,2 | Server#3:s@3,2
User#1 +> Load balancer#1: HTTPS
Load balancer#1 => Server#1: plain HTTP
User#2 +> Load balancer#2: HTTPS
Load balancer#2 +> Server#2: HTTPS again
User#3 +> Load balancer#3: HTTPS
Load balancer#3 +> Server#3: not opened
::

| Way | Good | Not so good |
| 1. End it at the load balancer (**termination**) | One place for certificates, can read paths | Plain text inside your network |
| 2. Open and lock again (**re-encryption**) | Safe inside too, can still read paths | A bit more work |
| 3. Pass through | Only the server can read it | The load balancer cannot see the path |

**mTLS** means both sides show a certificate, not just the server. Services inside a company use it so that only known services can talk to each other.

## When the browser complains
| Message | Reason | Fix |
| Certificate has expired | Nobody renewed it | Automatic renewal and an alert 2 weeks before |
| Name does not match | The certificate is for www.shop.com, not for shop.com | Get one that lists both |
| Not trusted, self-signed | No known CA signed it | Use a real CA |
| Works in the browser, fails in an app | The middle certificate is not sent | Send the whole chain |

> tip: Make sure nobody stays on HTTP|Answer port 80 with a 301 to https. Then add the header `Strict-Transport-Security`, so the browser never even tries plain HTTP again.

## The official words
| They say | It means |
| **Symmetric, asymmetric encryption** | One key for both sides, or a public and a private key |
| **TLS termination** | The load balancer opens the lock, so the servers behind it need not |
| **Mutual TLS (mTLS)** | Both sides show a certificate, for example service to service |
| **Man in the middle** | Somebody between you and the server who reads or changes things |

!! TLS uses a key pair once, to prove the server and agree on a key, then a fast shared key for the data.
!! I end TLS at the load balancer and use mTLS between services when the data is sensitive.
!! TLS 1.3 costs one round trip, TLS 1.2 costs two, and a kept-open connection costs none.

?? Why not use the public and private key for all the data?
It is far too slow. It is only used to start, then both use one shared key.
?? What does a certificate prove?
That a trusted authority checked that this public key belongs to this name.
?? Someone records your encrypted traffic today and steals the server's key next year. Can they read it?
No. The key was made fresh for that connection and never sent. That is forward secrecy.
?? What can your internet company still see when you use HTTPS?
The site's name, the time and the amount of data. Not the page, the passwords or the content.
