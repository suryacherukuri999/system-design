title: Sidecar: a helper that rides along
sum: Collecting logs, encrypting, fetching passwords: a second small program beside your service does it, so your service does not have to know about it.
words: sidecar pattern container pod kubernetes ambassador adapter log shipping proxy envoy secrets shared volume localhost startup shutdown node agent library daemonset
---
You have 40 services in four languages. All of them must send their logs to one place, encrypt their calls, and fetch new passwords every hour. You can write this four times, once for each language, and change 40 services each time something is new. Or you put a small **helper program** beside each service.

> ex: The motorcycle|A motorcycle with a sidecar: the driver drives, the person in the sidecar reads the map. They always travel together and arrive together. And the driver does not have to know how to read maps.

::flow Two programs, one little house
Your service:hl@0,0 | Helper:s@1,0
Shared folder:db@0,1 | Rest of the world:c@2,0
Your service <> Helper: localhost
Your service > Shared folder
Helper ~> Shared folder
Helper > Rest of the world
zone One pod: they start, live and end together@0,0,1,1
::

In Kubernetes such a little house is called a **pod**. The two programs share the network (they reach each other as `localhost`, which costs almost nothing) and, if you like, a folder. Your service can be Java and the helper Go. They do not care.

## Three typical helpers
### Logs
Your service just writes into a file. The helper reads the file and sends it away, also in the right form and again after an error.

::seq The service knows nothing about it
Your service | Shared folder | Helper | Log store
0>1: "order 51 placed"
2>1: anything new?
1>2: one line
2>3: with the name of the service, packed
3+>2: got it
::

### The network
Every call goes through the helper. It encrypts, tries again, measures the time and finds the address. Your code only calls `http://payment`.

::flow The helpers do the hard part
Orders:hl@0,0 | Helper A:s@1,0 | Helper B:s@2,0
Payment:hl@2,1
Orders > Helper A: plain
Helper A +> Helper B: encrypted, measured
Helper B > Payment: plain
::

If **all** services have such a helper, and one place steers them all, it is called a [service mesh](service-mesh.html).

### Passwords and settings
The helper fetches the password of the database from the [safe](secrets.html), puts it into the shared folder, and changes it every hour. Your service only reads a file.

## Two special names
::stack Which direction?
cols: Name | It does | Example
{tcp} **Ambassador** | Stands between you and the **outside**. You talk to it as if it were the other side | "Database on localhost", but it finds the right one of 5
{ip} **Adapter** | Changes how **you** look from outside | Your old program shows its numbers in a strange form, the helper turns them into the usual one
::

## Who comes first, who goes last?
Two programs, so there is a question of order:

::lanes The start and the end are the tricky moments
x: 0, 2 s, 4 s, 6 s, 8 s, 10 s
lane Helper :: 0-1 starts:warm; 1-5 works:ok
lane Your service :: 1-2 starts:warm; 2-3.6 works:ok; 3.6-4.4 finishes:cool
::

- **Start:** the helper first. Otherwise your service has no network or no password in its first seconds.
- **End:** your service first. If the helper goes too early, the last answers and logs are lost.

Newer versions of Kubernetes can take care of this order themselves.

## What you gain
- The services stay simple. They only do their job.
- Written **once**, works for every language.
- A new version of the helper does not need a new version of 40 services.

## What it costs
Each copy of each service gets its own helper.

::bars 500 copies, each with a helper of 60 MB
One helper | 60 MB | 60 | good
All together | 30 GB | 30000 | hot
scale: log
::

- Each call through the network helper needs about 1 ms more.
- Twice as many programs to watch. "Is it me or my helper?"
- They share their fate: if the helper takes all the memory, your service falls with it.

## Library, sidecar, or one for the whole machine?
::stack Three places for the same task
cols: | Library in your code | Sidecar | One helper per machine
{plain} Runs | Inside your program | Beside it | Once for all on this machine
{plain} Memory | Least | Most | Little
{plain} Any language? | No, one per language | **Yes** | **Yes**
{plain} New version | Rebuild every service | Restart the pod | Change it once
{plain} One goes wrong | Only this service | Only this service | All on this machine
{good} Good for | One language, very quick calls | Network, secrets | Collecting logs
::

## What the helper must not do
It may carry, encrypt, measure. It must **not** decide anything about the business: "is this order allowed?", or write into your database. Otherwise half of your program is hidden in a place where nobody looks for it.

## When?
**Yes:** many services in several languages, and the same boring task in all of them. Or an old program that you cannot change.
**No:** three services in one language. Take a library.

## The official words
| They say | It means |
| **Sidecar pattern** | A helper program beside each program, in the same pod |
| **Envoy proxy** | The best known helper. All traffic goes through it |
| **Log shipping** | The helper reads the log and sends it on |
| **Shared volume, localhost** | The two ways in which both talk to each other |
| **Startup order, graceful shutdown** | The helper comes first and goes last |
| **DaemonSet (node agent)** | One helper for a whole machine instead of one for each program |

!! A sidecar is a second program in the same pod. It does the general work, such as logs, encryption and secrets.
!! It shares network and folders with the service, so any language can use it without a change in the code.
!! The price is memory for each copy, about a millisecond per call, and the order of starting and stopping.
?? Why is a sidecar better than a library when you have four languages?
The library must be written and updated four times, the sidecar only once.
?? Who should stop first, the service or the helper?
The service. Otherwise its last logs and answers are lost.
?? How do the two talk to each other?
Over localhost or a shared folder, because they live in the same pod.
?? What is an ambassador?
A sidecar that stands for something outside, so your program can talk to it as if it were near.
?? Name something that does not belong into a sidecar.
Business rules, such as whether an order is allowed.
