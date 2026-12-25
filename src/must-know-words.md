title: The 30 words you will hear again and again
sum: Each word in two lines, in six groups with a picture. Read it now for a first feeling, and once more at the very end.
words: 30 concepts glossary overview summary words must know list client server ip dns proxy latency http api rest graphql websocket webhook database sql nosql index partitioning caching denormalization blob storage scaling load balancer replication sharding cap cdn idempotency microservices message queue rate limiting api gateway cheat sheet
---
You do not have to learn this page. Read it once, like a menu. Every word has its own lesson later, and the links take you there.

## 1. How computers talk
::flow The words of the first group in one picture
Client:c@0,0 | DNS:s@1,1 | Reverse proxy:lb@1,0 | Server:hl@2,0
Client > DNS: name?
Client <> Reverse proxy: HTTPS
Reverse proxy <> Server
::

| Word | In simple words |
| **Client and server** | One asks, the other answers. Your phone is the client. [More](client-server.html) |
| **IP address** | The number under which a machine is found, like 93.184.216.34. [More](ip-addresses.html) |
| **DNS** | The phone book: turns shop.com into an IP address. [More](dns.html) |
| **Proxy, reverse proxy** | A helper in the middle. The proxy stands in front of the users, the reverse proxy in front of the servers. [More](proxies.html) |
| **Latency** | The time between asking and getting the first answer. [More](latency.html) |
| **HTTP and HTTPS** | The language of the web: one question, one answer. The S means nobody in between can read it. [More](http.html) |

## 2. How programs talk
::stack Who starts, and who gets what?
cols: Word | Who speaks first? | Picture it as
{tcp} REST | The client asks for one thing | Ordering from a menu
{tcp} GraphQL | The client asks for exactly these fields | Writing your own menu
{tcp} WebSocket | Both, whenever they want | An open phone line
{tcp} Webhook | The server calls you when something happened | "We ring you when it is ready"
::

| Word | In simple words |
| **API** | The agreed list of things one program may ask another. [More](what-is-an-api.html) |
| **REST** | An API made of things (`/books/7`) and a few verbs (GET, POST, DELETE). [More](rest.html) |
| **GraphQL** | One address, and the client writes down which fields it wants. [More](graphql.html) |
| **WebSocket** | A connection that stays open, so the server can speak at any time. [More](websockets.html) |
| **Webhook** | You leave an address, and the other program calls it when there is news. [More](webhooks.html) |

## 3. Where data lives
::tables The same order: joined, or copied together
[orders] id, user_id, total
51, 7, 40
[users] id, name
7, Anna
[orders with the name copied in] id, user_name, total
51, Anna, 40 !cool
::

| Word | In simple words |
| **Database** | The place where facts are kept so that they survive and can be found. [More](tables.html) |
| **SQL or NoSQL** | Strict tables that can be joined, or freer shapes that spread more easily. [More](nosql.html) |
| **Index** | The list at the end of a book: jump to the page instead of reading everything. [More](indexes.html) |
| **Vertical partitioning** | Cut a wide table between its columns: the often needed ones here, the big ones there. [More](partitioning.html) |
| **Cache** | A small, very fast memory for things that are asked for often. [More](caching.html) |
| **Denormalization** | Copy a value into a second table on purpose, so that reading needs no join. [More](denormalization.html) |
| **Blob storage** | A store for large files. The database keeps only the address. [More](file-storage.html) |

## 4. Growing
::flow Bigger, more, copied, cut
Users:c@0,1 | Load balancer:lb@1,1
Server 1:s@2,0 | Server 2:s@2,1 | Server 3:s@2,2
Shard A:db@3,0 | Shard B:db@3,1 | Copy of B:db@3,2
Users > Load balancer
Load balancer > Server 1
Load balancer > Server 2
Load balancer > Server 3
Server 1 > Shard A
Server 2 > Shard B
Shard B ~> Copy of B
::

| Word | In simple words |
| **Vertical scaling** | Buy a bigger machine. Simple, but there is an end. [More](scaling.html) |
| **Horizontal scaling** | Put more machines side by side. [More](scaling.html) |
| **Load balancer** | Sends each request to one of the machines. [More](load-balancers.html) |
| **Replication** | The same data on several machines: more reading, and one may die. [More](replication.html) |
| **Sharding** | Each machine keeps another part of the data. [More](sharding.html) |

## 5. Many machines together
::seq Idempotent: asking twice does it once
Phone | Shop
0>1: pay 40, number k7
1: takes 40
1x>0: done || the answer is lost
0>1: pay 40, number k7 || the phone tries again
1+>0: already done || nothing is taken twice
::

| Word | In simple words |
| **CAP** | When the line between two data centres is cut, you choose: always answer, or always be right. [More](cap.html) |
| **CDN** | Copies of your files in hundreds of cities, near the users. [More](cdn.html) |
| **Idempotency** | Doing it twice has the same effect as doing it once. So trying again is safe. [More](idempotency.html) |

## 6. Shapes of large systems
::flow One door, small services, and a list for later
Users:c@0,1 | API gateway:lb@1,1
Orders:s@2,0 | Users service:s@2,1 | Queue:q@2,2
Mail:w@3,2
Users > API gateway
API gateway > Orders
API gateway > Users service
API gateway > Queue
Queue > Mail
::

| Word | In simple words |
| **Microservices** | Many small programs, each with one job and its own data. [More](microservices.html) |
| **Message queue** | A list between two programs: one writes work on it, the other takes it when it can. [More](queues.html) |
| **Rate limiting** | "At most 100 requests per minute from you." [More](rate-limiting.html) |
| **API gateway** | The one door in front of all services: checks who you are, then sends you on. [More](api-gateway.html) |

## All in one sentence each
If you had one breath for each group:

- **Talk:** the name becomes an address, a connection is opened, and HTTP carries a question and an answer.
- **APIs:** ask, subscribe, or be called back.
- **Data:** keep facts in a database, find them with an index, keep the hot ones in a cache, and large files elsewhere.
- **Grow:** first bigger, then more. Copies help reading, cutting helps writing.
- **Many machines:** lines break and messages come twice, so make everything safe to repeat.
- **Shapes:** one door, small services, and queues between them.

!! I can explain each building block in one sentence and say which problem it solves.
!! Copies help with reading, shards help with writing and size, a cache helps with repeated questions.
!! Networks fail and messages repeat, so every write should be safe to do twice.
?? What is the difference between replication and sharding?
Replication: every machine has the same data. Sharding: every machine has a different part.
?? You need live news in the browser. Which two words come to mind?
WebSocket (both sides may speak) and pub/sub or server-sent events for spreading the news.
?? Why not keep photos in the database?
They are large and make it slow and expensive. Keep them in blob storage and only their address in the database.
?? What does idempotent mean?
Doing the same thing twice has the same effect as doing it once.
?? Which parts stand between a user and the program that does the work?
DNS, perhaps a CDN, a load balancer or API gateway, and then the service.
