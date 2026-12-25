title: Proxies, firewalls and gateways
sum: Machines that stand in the middle. Some hide the visitor, some hide the servers, some only guard the door.
words: forward proxy reverse proxy vpn firewall api gateway nginx envoy sidecar waf
---
A **proxy** is somebody who does something for you in your name. In networks it is a machine in the middle: it takes a request, passes it on, and brings the answer back. The important question is always: **whose helper is it?** The visitor's, or the server's?

## Forward proxy: the visitor's helper
It stands in front of **people**. All requests of a school or company go through it. The website sees only the proxy.

::flow A forward proxy speaks for many people
Laptop 1:c@0,0 | Laptop 2:c@0,1 | Laptop 3:c@0,2
Forward proxy:hl@1,1
Website A:x@2,0 | Website B:x@2,2
zone Inside the company@0,0,1,2
Laptop 1 > Forward proxy
Laptop 2 > Forward proxy
Laptop 3 > Forward proxy
Forward proxy > Website A
Forward proxy > Website B
::

What for?
- **Rules:** a school blocks games.
- **Hiding:** the website sees the proxy's address, not yours.
- **Saving:** a file that 100 people want is fetched once.
- **Checking:** what leaves the company?

## Reverse proxy: the server's helper
It stands in front of **servers**. The visitor thinks the proxy is the website. What is behind it stays hidden.

::flow A reverse proxy speaks for many servers
Visitor:c@0,1 | Reverse proxy:hl@1,1
Web pages:s@2,0 | API:s@2,1 | Pictures:st@2,2
zone Inside the data centre@1,0,2,2
Visitor > Reverse proxy: shop.com
Reverse proxy > Web pages: /
Reverse proxy > API: /api
Reverse proxy > Pictures: /img
::

What for?
- **Security:** nobody outside knows the real servers.
- **TLS in one place:** certificates only here.
- **Sharing the load** between several servers.
- **Caching** ready answers.
- **Sorting:** `/api` goes here, `/img` goes there.
- **Slow visitors:** the proxy collects a slow phone's request and hands it to the server in one go.

Common programs are Nginx, HAProxy and Envoy.

> tip: How to keep them apart|**Forward** proxy: the server does not know who the visitor is. **Reverse** proxy: the visitor does not know who the server is.

## What a reverse proxy does with one request
::seq The proxy has two separate connections
Visitor^203.0.113.9 | Reverse proxy | API server
0>1: GET /api/cart (HTTPS)
1: ends TLS, checks limits, picks a server
1=>2: GET /cart, X-Forwarded-For: 203.0.113.9 || the note says who really asked
2>1: 200 OK
1: compresses, may keep a copy
1>0: 200 OK (HTTPS)
::

Look at `X-Forwarded-For`. The server's connection comes from the proxy, so without this note every visitor would seem to have the same address. Only trust this header if **your own** proxy wrote it, because anybody can send it.

## Four machines that sound alike
A load balancer, an API gateway and a CDN are all reverse proxies with one special talent.

::stack Which one is it?
cols: Name | Special talent | Example
{tcp} Reverse proxy | Stands in front and passes on | Nginx
{ip} Load balancer | Spreads requests over many equal servers and skips dead ones | AWS ALB, HAProxy
{app} API gateway | Knows APIs: login check, limits per customer, versions, joining several calls | Kong, AWS API Gateway
{eth} CDN | Stands in hundreds of cities and keeps copies | Cloudflare, Akamai
::

::flow In a big system you may meet them one after another
Visitor:c@0,0 | CDN:cache@1,0 | Load balancer:lb@2,0
API gateway:hl@2,1 | Orders service:s@1,1 | Users service:s@1,2
Visitor > CDN
CDN > Load balancer: if no copy
Load balancer > API gateway
API gateway > Orders service: /orders
API gateway > Users service: /users
::

### What an API gateway checks
::steps One request at the gateway
Is the certificate fine? | End TLS here | TLS
Who is it? | Check the token or the API key | 401 if not
Too many calls? | Count the calls of this customer | 429 if so
Where to? | Look at the path and version | /v2/orders
Pass it on | Add who the user is, so services do not have to check again | request
Write it down | Time, status, size | logs
::

> warn: Do not put your business in the gateway|It should check and pass on. If it starts to work out prices, every team must change the same machine, and it becomes the place that breaks everything.

## VPN: a tunnel
A **VPN** wraps your complete packets in new, encrypted ones and sends them to a VPN server, which unwraps them.

::wrap A packet inside a packet
What you send | to office printer 10.0.0.9:ip, print this:app
On the internet | to VPN server 198.51.100.1:eth, locked:tls
Inside the office | to office printer 10.0.0.9:ip, print this:app
::

::stack Forward proxy or VPN?
cols: | Forward proxy | VPN
{plain} Works for | One program, mostly the browser | Everything on the machine
{plain} Encryption | Not by itself | Always, up to the VPN server
{plain} Typical use | Rules, shared cache | Working from home as if in the office
::

## Firewall: the guard at the door
A **firewall** has a list of rules. It looks at each packet and lets it pass or not. The first rule that fits decides, and at the end stands "everything else: no".

::tables Rules for a web server
[Firewall] Rule, From, Port, Decision
1, everybody, 443, allow !ok
2, everybody, 80, allow (only to say: use https) !ok
3, office 198.51.100.0/24, 22, allow !ok
4, everybody, everything, deny !hot
::

::stack Three kinds of guard
cols: Kind | Looks at | Can stop
{ip} Packet filter | Addresses and ports | "Nobody from outside on port 5432"
{tcp} Stateful firewall | Also remembers connections | Answers without a question before them
{app} WAF (web application firewall) | The HTTP request itself | Known attack texts in a form, bad robots
::

In the cloud the firewall around each machine is called a **security group**. A good habit: the database accepts connections only from the app servers' group, and from nowhere else.

::flow Each layer only lets in the one before it
Internet:x@0,0 | Load balancer:lb@1,0 | App servers:s@1,1 | Database:db@1,2
Internet +> Load balancer: port 443
Load balancer +> App servers: port 8080, only from the load balancer
App servers +> Database: port 5432, only from the app
Internet => Database: blocked
::

## Sidecar: a proxy for every service
With many small services, each one gets its own little proxy right beside it. The services speak only to their own proxy. The proxies do encryption, retries, time limits and measuring. This is a **service mesh** (Istio, Linkerd).

::flow Two services, each with its own small proxy
Orders:s@0,0 | Orders' proxy:hl@1,0
Payment:s@0,1 | Payment's proxy:hl@1,1
Orders > Orders' proxy: plain, same machine
Orders' proxy +> Payment's proxy: encrypted, retried, measured
Payment's proxy > Payment: plain, same machine
::

## The official words
| They say | It means |
| **Backend** | The servers behind it |
| **TLS termination** | The proxy opens the lock for the servers behind it |
| **Ingress, egress** | Traffic that comes in, and traffic that goes out |
| **Access control** | Who may go through, and where to |

!! A forward proxy hides the clients, a reverse proxy hides the servers.
!! I put a reverse proxy in front for TLS, routing, limits and caching, and I keep business rules out of it.
!! The database is not reachable from the internet. Its firewall only allows the app servers.

?? What is the difference between a forward and a reverse proxy?
The forward proxy works for the visitors and hides them. The reverse proxy works for the servers and hides them.
?? Is a load balancer a reverse proxy?
A layer 7 one is: it takes the request and passes it to one of many servers. Its special talent is sharing the load.
?? All visitors in your logs have the same IP address. Why?
You see the address of the proxy. Read X-Forwarded-For, written by your own proxy.
?? What does a WAF see that a simple firewall does not?
The content of the HTTP request, not only addresses and ports.
