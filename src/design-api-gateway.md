title: Design an API gateway
sum: One front door for 200 services and 100,000 requests per second. It may only cost 10 ms, so every step has to be cheap, and it may never be the thing that breaks.
words: design api gateway routing table trie jwt api key oauth rate limit cache transform circuit breaker config store hot reload stateless nodes observability kong nginx envoy
---
In the lesson about the [API gateway](api-gateway.html) you saw **what** it does. Now we build one ourselves. The hard part is not one single function. The hard part is that **every** request of the whole company goes through it.

> ex: The security check at an airport|Every passenger must pass. If one check takes a minute longer, the queue goes out of the building. So everything is prepared: the rules are known by heart, the machines stand side by side, and if one breaks, the next one takes over.

## What should it do?
::stack Agree on this first
cols: It should | It should not
{good} Find the right service | Know the rules of the business
{good} Check who is calling | Decide whether Anna may see order 51
{good} Hold back too many calls | Store orders or customers
{good} Protect services that are ill | Become a second, hidden application
::

And three promises: it adds **at most 10 ms**, it is available 99.99% of the time, and a rule can be changed **without a restart**.

## Rough numbers
::steps What comes through the door
Requests | 100,000 per second at the peak, 40,000 on average, so about 3.5 billion per day
Bytes | 2 KB come in, 15 KB go out: 1.5 GB per second at the peak | 12 Gbit/s
Open at the same time | 100,000 per second × 0.05 s = 5,000 requests are on their way at any moment
Machines | one handles about 10,000 per second: 10, plus half as reserve | 15 machines
Counters | 1 million callers × 100 bytes | 100 MB, that is tiny
::

You see: storing is not the problem. **Time** is the problem. In 10 ms there is no room for a slow question to a database.

## Every request walks past the same stations
::flow Each station may say "stop" and answer at once
Request:c@0,0 | Unpack TLS:s@1,0 | Who are you?:s@2,0 | Too many?:s@3,0
Service:s@0,1 | Breaker:hl@1,1 | Known answer?:cache@2,1 | Which service?:s@3,1
Request > Unpack TLS
Unpack TLS > Who are you?
Who are you? > Too many?
Too many? > Which service?
Which service? > Known answer?
Known answer? > Breaker
Breaker > Service
::

::stack Who stops what
cols: Station | It stops | The answer
{hot} Who are you? | Wrong or missing key | 401
{hot} Too many? | The 101st call of this minute | 429, "try again in 12 seconds"
{warm} Which service? | A path that nobody knows | 404
{good} Known answer? | A question we answered a moment ago | 200 from the cache
{hot} Breaker | A service that is ill right now | 503, or a spare answer
::

The order is on purpose. **Cheap checks come first.** Why look for an answer if the caller is not allowed in?

## Station 1: which service?
The rules look like this. There are a few thousand of them.

::tables Some rules, and what they catch
[rules] pattern, kind, goes to
/health, exact, the gateway itself
/users/me, exact, profile service !ok
/users/{id}, with a gap, user service
/users/{id}/orders, with a gap, order service
/shop/*, beginning, shop service
::

What if two rules fit? `/users/me` fits the second and the third line. The rule of thumb: **the most exact one wins**. First exact, then with a gap, then the longest beginning.

Going through thousands of rules one by one would be slow. So the rules are stored as a **tree of path parts**.

::tree Looking for /users/7/orders: only three steps
/
  users *
    me ~
    {id} *
      orders: order service *
  shop ~
    everything: shop service ~
::

```java
class Router {
    static class Node {
        Map<String, Node> next = new HashMap<>();
        Node gap;            // for {id}
        String service;      // set if a rule ends here
    }
    private final Node root = new Node();

    void add(String pattern, String service) {
        Node n = root;
        for (String part : pattern.substring(1).split("/")) {
            if (part.startsWith("{")) {
                if (n.gap == null) n.gap = new Node();
                n = n.gap;
            } else {
                n = n.next.computeIfAbsent(part, k -> new Node());
            }
        }
        n.service = service;
    }

    String find(String path) {
        return walk(root, path.substring(1).split("/"), 0);
    }

    private String walk(Node n, String[] parts, int i) {
        if (n == null) return null;
        if (i == parts.length) return n.service;
        String s = walk(n.next.get(parts[i]), parts, i + 1);  // exact first
        return s != null ? s : walk(n.gap, parts, i + 1);     // then the gap
    }
}
```

The service has a name, but where does it live? There are perhaps 10 copies of it, and they come and go. The gateway keeps the current list in its memory and gets a message when it changes ([service discovery](service-discovery.html)). Then it takes one of them in turn, or the one with the fewest open requests.

## Station 2: who are you?
::stack Three kinds of tickets
cols: Kind | How it is checked | Cost | Good for
{plain} Key for a program | Look up its hash in the memory | almost nothing | partners, scripts
{good} Signed token (JWT) | Check the signature, no question to anybody | below 1 ms | people in apps
{hot} Token that says nothing | Ask the login service each time | 5 ms and more | strangers' apps, instant blocking
::

::seq A signed token needs no phone call
Phone | Gateway | Orders
0>1: GET /orders, token
1+: signature is right, not expired
1>2: GET /orders, user = 7
2+>1: 3 orders
1+>0: 200
::

But a signed token stays valid until its time is over, even after Anna is blocked. The usual answer: tokens live only **5 to 15 minutes**, and a small list of blocked users is sent to all gateways. More about this in [signed tokens](jwt.html).

> note: Never store the keys themselves|Store only a fingerprint of each key ([hash](passwords.html)). When a key is changed, let the old and the new one work together for a day, so nobody stands in front of a closed door.

## Station 3: too many calls?
15 gateways, one limit of 100 per minute. If each counts alone, a caller could make up to 1,500 calls. So they count together in one shared, very fast place.

::flow One shared counter
Caller:c@0,1
Gateway 1:s@1,0 | Gateway 2:s@1,2
Redis:cache@2,1
Caller > Gateway 1
Caller > Gateway 2
Gateway 1 > Redis: +1, is it 83?
Gateway 2 > Redis: +1, is it 84?
::

Which way of counting is best is a question of its own: [design a rate limiter](design-rate-limiter.html). Important here: **if Redis is down, let the calls through** and count roughly in the own memory. A broken counter must not close the shop.

## Station 4: maybe we know the answer already
Only for reading, and only for answers that are the same for everybody. The name of the box: method + path + sorted question part + the few headers that change the answer (for example the language).

::stack May this answer be kept?
cols: Answer | Keep it? | How long
{good} List of categories | Yes | 5 minutes
{good} Page of a product | Yes | 30 seconds
{hot} My basket | No, it belongs to one person | never
{hot} Anything after POST, PUT, DELETE | No | never
::

If 30% of the questions are answered here, only 70,000 instead of 100,000 per second reach the services.

## Station 5: a service is ill
The review service has a bad day. Every call to it waits 30 seconds. Soon all 5,000 places in the gateway are filled with waiting calls, and now **the healthy services cannot be reached either**. One ill service has closed the whole house.

::stack Two walls against this
cols: Wall | How it helps
{good} Own room for each service | At most 200 open calls per service. Reviews can fill its own room only ([bulkhead](bulkhead.html))
{good} Fuse for each service | More than half fail? Do not even call for 30 seconds ([circuit breaker](retries-breakers.html))
::

::lanes The fuse of the review service
x: 0 s, 10 s, 20 s, 30 s, 40 s, 50 s
lane Service :: 0-0.8 fine:ok; 0.8-3.6 ill:hot; 3.6-5 fine again:ok
lane Fuse :: 0-1 closed:ok; 1-4 open, answers at once:hot; 4-4.5 5 tests:warm; 4.5-5 closed:ok
::

While the fuse is open, the gateway can still be friendly: the last known answer, an empty list, or an honest "reviews are not available right now".

## New rules without a restart
A team wants a new path. Nobody may restart 15 gateways for that.

::flow Slow changes on top, fast requests below
Team:c@0,0 | Rules page:s@1,0 | Rules:db@2,0
Callers:c@0,1 | Gateways:hl@1,1 | Services:s@2,1
Team > Rules page
Rules page > Rules
Rules > Gateways: "something is new"
Callers > Gateways
Gateways > Services
::

::steps What happens inside one gateway
Hear | "Version 42 of the rules is there"
Build | The new tree is built **beside** the old one, and tested
Swap | One pointer moves from the old to the new tree. New requests use it at once
Finish | Requests that have begun keep the old tree until they are done
::

And if the rules store is down? Then every gateway simply goes on with the last rules in its memory. The path of the requests **never** asks the store.

> warn: A wrong rule hits everybody|The biggest failures of gateways come from a wrong setting, not from broken machines. So give new rules to one gateway first, watch the errors, then the others. And keep a button "back to version 41".

## Seeing what happens
The gateway sees everything, so it is the best place to measure. It gives every request a number, and all services write this number into their logs ([tracing](tracing.html)). It counts requests, errors and time per service. The logs go into a line ([Kafka](kafka.html)) and are written later, so that nobody waits for them.

## The whole picture
::flow Many equal gateways, a little shared memory
Callers:c@0,1 | Balancer:lb@1,1 | Gateways:hl@2,1 | Services:s@3,1
Rules:db@2,0 | Counters:cache@2,2 | Logs:q@3,2
Callers > Balancer
Balancer > Gateways
Gateways > Services
Rules ~> Gateways: news
Gateways > Counters
Gateways ~> Logs
::

The gateways themselves remember nothing important. So you may add ten or switch one off at any time.

## When something fails
| What breaks | What happens |
|---|---|
| One gateway | The balancer notices within seconds and uses the others |
| A whole data centre | The [name system](dns.html) sends the callers to another region |
| The shared counter | Calls go through, each gateway counts roughly alone |
| The rules store | Nothing. Only new rules have to wait |
| One service | Its fuse opens, all others stay fast |

## The official words
| They say | It means |
| **Reverse proxy** | It stands in front and passes the calls on |
| **Trie (route matching)** | A tree that finds the longest fitting path |
| **Middleware (plugin, filter chain)** | One small check after the other |
| **Hot reload** | New rules without a restart |
| **Stateless** | Any gateway can take any call |
| **Kong, Envoy, NGINX** | Three that are often named |

!! "The gateway is on the path of every request, so I keep routes, keys and public keys in memory. The request path never waits for a database."
!! "Gateways hold no state, so I can add or remove them freely. Only the counters are shared, in Redis, and if that is down I let requests through."
!! "I give each service its own limit of open calls and its own circuit breaker, so one slow service cannot fill the gateway."

?? Why is the cheap check done before the expensive one?
Most unwanted calls are stopped before they cost anything. It makes no sense to look for an answer if the caller has no valid key.
?? Two rules fit the path `/users/me`: `/users/me` and `/users/{id}`. Which one is used?
The exact one, `/users/me`. The more exact rule wins, otherwise "me" would be treated like the number of a user.
?? Why does a gateway need no question to the login service for a JWT?
The token is signed. The gateway has the public key in its memory and can check the signature itself, in less than a millisecond.
?? The review service answers after 30 seconds. Why could the whole shop stand still, and what helps?
Waiting calls fill all places in the gateway, and healthy services get none. A limit of open calls per service and a circuit breaker keep the problem in one room.
?? The store with the rules is down for an hour. What do the callers notice?
Nothing. Every gateway has the last rules in its memory. Only new rules cannot be added during this hour.
