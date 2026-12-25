title: Service mesh: the network that takes care of itself
sum: Encryption, retries, measuring and careful releases for every call between services, without a line in their code. How it works, and why small systems do not need it.
words: service mesh istio linkerd envoy sidecar proxy data plane control plane mtls mutual tls canary traffic splitting observability retries timeouts ambient sidecarless east west
---
200 services call each other. Every call needs a timeout, a second try, encryption, a check "are you really the order service?" and a measurement. That is the same work in 200 programs and four languages. A **service mesh** takes all of it out of the programs and puts it into the network.

> ex: The post office inside the company|In a small company you carry a letter to your colleague yourself. In a large one there is a house post: on every floor a person takes your letter, puts it into a sealed envelope, notes the time and passes it on. You only write the letter.

## Two parts: those who carry, and the one who plans
Beside **each** service stands a small helper, a [sidecar](sidecar.html). All calls go through these helpers. They are the **data plane**. One place gives them their rules: the **control plane**.

::flow The helpers carry, the control plane plans
Control plane:hl@0,0
Orders helper:s@0,1 | Payment helper:s@2,1
Orders:c@0,2 | Payment:c@2,2
Control plane ~> Orders helper: rules
Control plane ~> Payment helper: rules
Orders > Orders helper
Orders helper +> Payment helper: encrypted
Payment helper > Payment
::

Important: no request goes through the control plane. If it is down for an hour, the helpers go on with their last rules.

## One call, step by step
::seq Orders calls Payment
Orders | Its helper | Helper of Payment | Payment
0>1: http://payment/pay || plain, as always
1: who is payment? 3 copies, take the quickest
1>2: encrypted, with my identity card
2: is this really Orders? may Orders call me?
2>3: /pay
3+>2: ok, 12 ms
2+>1: ok
1: write down: 14 ms, success
1+>0: ok
::

The programs at both ends have no idea that all this happened.

## What you get
### 1. Rules for every call, in one place
::note A rule for all calls to "payment"
timeout: 2s || nobody waits longer
retries: 2, only for errors 502 and 503 || try again, but not for everything
max_requests: 100 || a [bulkhead](bulkhead.html)
eject_after: 5 errors || a sick copy gets no more work for a while
::

No service has to be built again when you change it.

### 2. Everything is encrypted, and both show their card
Normal [HTTPS](https-tls.html): the server shows who it is. Here **both** do (**mutual TLS**). The control plane gives every service its own certificate and changes it every day, for example.

So you can say: "Only Orders may call Payment." Even if a stranger gets into the network, their calls are refused.

::flow Who may call Payment?
Orders:s@0,0 | Reports:s@0,1 | Stranger:bad@0,2
Payment:hl@2,1
Orders +> Payment: yes
Reports => Payment: no, not allowed
Stranger => Payment: no certificate
::

### 3. Careful releases
"5% of the calls to version 2", without changing the number of copies. See [canary](canary.html).

::flow A new version for a few
Orders helper:s@0,1
Payment version 1:s@2,0 | Payment version 2:ok@2,2
Orders helper > Payment version 1: 95%
Orders helper > Payment version 2: 5%
::

### 4. You see everything
Every helper measures every call. So on the first day you get for all 200 services: how many calls, how many errors, how long, who calls whom.

> note: One thing it cannot do alone|To follow **one** click through ten services, each service must pass on the number of the request from the incoming to the outgoing call. The helper cannot know which belongs to which. See [tracing](tracing.html).

## What it costs
::bars A call that passes two helpers
Without mesh | 10 ms | 10 | good
With mesh | about 12 ms | 12
::

- **Time:** 1 to 3 ms for each call. If a click causes ten calls in a row, that adds up.
- **Memory:** a helper for each copy, for example 50 MB × 500 = 25 GB.
- **Knowledge:** a large new system that somebody must understand at 3 in the morning, when something is wrong.

## Without a helper beside each one
Newer meshes save most of the helpers: one shared one **per machine** encrypts and measures. Only services that need clever rules (retries, percentages) get a second one, shared by several.

::stack Old and new way
cols: | Helper beside each copy | One per machine
{plain} Memory | Much | Little
{plain} Update | Restart every service | Restart nothing
{plain} Walls between services | Strong | A bit weaker, they share it
::

## Mesh or gateway?
::stack From outside, or between
cols: | [API gateway](api-gateway.html) | Service mesh
{plain} Traffic | From outside to the inside | Between the services
{plain} Asks | Which **person** is this? | Which **service** is this?
{plain} Typical | Login, limits per customer, one address | Encryption, retries, percentages
::

They are not rivals. A large system has the gateway at the door and the mesh inside.

## Do I need one?
::flow Be honest
More than about 30 services?:hl@0,0 | Use a library:ok@2,0
Several languages, or strict security?:s@0,1 | Probably not yet:ok@2,1
Somebody who can look after it?:s@0,2 | Better wait:ok@2,2
Take a mesh:ok@0,3
More than about 30 services? +> Use a library: no
More than about 30 services? > Several languages, or strict security?: yes
Several languages, or strict security? +> Probably not yet: no
Several languages, or strict security? > Somebody who can look after it?: yes
Somebody who can look after it? +> Better wait: no
Somebody who can look after it? > Take a mesh: yes
::

Known names: **Istio** (can do everything, much to learn), **Linkerd** (small and simple), and the built-in ones of the clouds.

## The official words
| They say | It means |
| **Envoy, Istio, Linkerd** | The helper, and two well known meshes |
| **mTLS (mutual TLS)** | Both sides show who they are |
| **Traffic splitting** | 95 of 100 to the old version, 5 to the new one |
| **Observability** | You can see from outside what goes on inside |
| **East west traffic** | Calls between the services |
| **Ambient mesh (sidecarless)** | One helper for each machine instead of one for each program |

!! A mesh moves retries, encryption and measuring out of the services into proxies beside them. A control plane gives the rules.
!! With mutual TLS both sides prove who they are, so I can say which service may call which.
!! It costs some milliseconds, memory and knowledge, so it only pays with many services.
?? What happens when the control plane is down?
The calls go on. The helpers keep their last rules, only new rules do not arrive.
?? What is special about mutual TLS?
Both sides show a certificate, not only the server.
?? Can a mesh follow one click through ten services without any change?
Not completely. Each service must pass on the number of the request.
?? What is the difference to an API gateway?
The gateway guards the way from outside. The mesh takes care of the calls between services.
?? Your startup has six services in one language. Mesh or not?
No. A good library does the same with much less effort.
