title: Inside one computer: processor, memory, programs
sum: What a server does all day, why most of its time is waiting, and how one machine serves thousands of people at once.
words: cpu core ram memory ssd hdd disk process thread context switch concurrency parallelism async asynchronous event loop blocking race condition mutex lock container docker virtual machine vm hypervisor kernel io bound cpu bound garbage collector
---
Every large system is made of single computers. If you know what one of them is good and bad at, most design decisions explain themselves.

## The four parts
::stack Four parts, like in a kitchen
cols: Part | In the kitchen | What it does
{hot} **Processor (CPU)** | The cooks | Does the work. Each **core** is one cook
{eth} **Memory (RAM)** | The worktop | Very quick, but small, and empty after a power cut
{tcp} **Disk (SSD)** | The storeroom | Large, keeps everything, but slower
{app} **Network** | The door | Everything from outside comes through here
::

### How far apart are they?
A processor thinks in billionths of a second (nanoseconds). Nobody can imagine that. So let us stretch time: one nanosecond becomes one second.

::steps If one nanosecond were one second
In the processor's own cache | 1 ns | 1 second
In memory | 100 ns | 1 minute 40
On an SSD | 100 µs | 28 hours
On a spinning disk | 10 ms | 116 days
From the USA to India and back | 230 ms | 7 years
::

For the processor, one question over the ocean feels like seven years of waiting. That is why so much of system design is about **not waiting**.

## Many things at once
One core can do only one thing at any moment. But it switches so quickly (thousands of times per second) that it looks like many.

::lanes Concurrent: one core switches. Parallel: three cores really work together
x: 0, 1, 2, 3, 4, 5, 6
lane One core :: 0-1 A:cool; 1-2 B:warm; 2-3 C:ok; 3-4 A:cool; 4-5 B:warm; 5-6 C:ok
lane Core 1 :: 0-2 A:cool
lane Core 2 :: 0-2 B:warm
lane Core 3 :: 0-2 C:ok
::

- **Concurrency:** dealing with many things during the same time.
- **Parallelism:** doing many things in the same moment. For that you need several cores.

## Process and thread
> ex: House and people|A **process** is a house with its own rooms (its own memory). A **thread** is a person living there. People in the same house share the kitchen, so they can help each other quickly, but also get in each other's way. People from another house cannot come in.

::flow Two processes. Threads of one process share its memory
Thread 1:s@0,0 | Thread 2:s@1,0 | Thread 3:s@2,0
Memory of A:cache@0,1 | Memory of B:cache@2,1
Thread 1 <> Memory of A
Thread 2 <> Memory of A
Thread 3 <> Memory of B
zone Process A@0,0,1,1
zone Process B@2,0,2,1
::

| | Process | Thread |
| Memory | Its own | Shared with the other threads |
| Starting one | Slower (milliseconds) | Quick (microseconds) |
| If it crashes | The others live on | Often the whole process dies |
| Talking to each other | Through messages | Directly through the memory |

### Two threads, one number: a race
"plus 1" is really three steps: read, add, write. If two threads mix their steps, one of them is lost.

::seq The counter should be 7, but it is 6
Thread 1 | Counter = 5 | Thread 2
0>1: read
1>0: 5
2>1: read
1>2: 5
0>1: write 6
2=>1: write 6
1!: 6, one is missing
::

This is a **race condition**. The cure is a **lock** (mutex): only the thread that holds it may read and write, the others wait. The same problem in a database: [isolation](isolation.html).

## Most of the time is waiting
A web server gets a request, asks the database, and answers. Look what the processor really does:

::lanes One request of 52 ms: only 12 ms are work
x: 0, 10 ms, 20 ms, 30 ms, 40 ms, 50 ms
lane The thread :: 0-0.6 work:hot; 0.6-4.6 waiting for the database:dim; 4.6-5.2 work:hot
::

### Way 1: one thread for each request
Simple. But each waiting thread needs about 1 MB of memory, and 10,000 waiting threads make the machine slow only by switching between them.

### Way 2: one thread that never waits (event loop)
The thread sends the question to the database and immediately goes on with the next request. When an answer arrives, it continues there. This is called **asynchronous**.

> ex: One waiter|A good waiter does not stand beside your table until you have chosen. They bring the menu, go to the next table, and come back when you wave. One waiter serves twenty tables.

::lanes One thread serves three requests at the same time
x: 0, 10 ms, 20 ms, 30 ms, 40 ms, 50 ms, 60 ms
lane Request A :: 0-0.7 work:hot; 0.7-4.6 waiting:dim; 4.6-5.3 work:hot
lane Request B :: 0.7-1.4 work:hot; 1.4-5.3 waiting:dim; 5.3-6 work:hot
lane Request C :: 1.4-2.1 work:hot; 2.1-6 waiting:dim
::

The red parts never lie on top of each other, so one thread is enough. Node.js, Nginx and Python's asyncio work this way, and one machine can hold 100,000 open connections.

> warn: Never block the loop|If the single thread calculates for 2 seconds, everybody waits 2 seconds. Heavy work belongs in other threads or into a [queue](queues.html).

## What is my program short of?
::stack Two kinds of work
cols: | Waits a lot (I/O-bound) | Calculates a lot (CPU-bound)
{plain} Examples | Web pages, chats, asking databases | Videos, pictures, encryption, AI
{plain} Processor | Mostly bored | Always at 100%
{plain} What helps | Async, more connections at once | More cores, more machines, better algorithm
::

### How many requests can one server take?
Count only the time the processor is busy: 8 cores, and each request needs 10 ms of real work. One core does 1,000 / 10 = 100 per second. So 8 cores do **800 requests per second**. Plan to use about 60 to 70% of that, because close to 100% the waiting grows quickly ([see latency](latency.html)).

## Virtual machines and containers
One large computer is usually shared by many programs. How do you keep them apart?

::stack Two ways to share a computer
cols: | Virtual machine | Container (Docker)
{plain} What it is | A complete pretended computer | A closed box around a program
{plain} Own operating system | Yes, each one | No, all share the one below
{plain} Size | Gigabytes | Megabytes
{plain} Start | A minute | Less than a second
{plain} Wall between them | Very strong | Good
{good} Used for | Renting out computers | Running many small services
::

A container also solves "but it works on my machine": the program travels together with everything it needs, and runs the same everywhere. A manager such as **Kubernetes** decides which container runs on which machine, and starts a new one when one dies.

## The official words
| They say | It means |
| **HDD, SSD** | The old disk with a turning plate, and the new one without moving parts |
| **I/O (input and output)** | Reading and writing disk or network. The processor mostly waits meanwhile |
| **Context switch** | The processor puts one thread aside and takes up another |
| **Kernel** | The core of the operating system. Programs ask it for disk and network |
| **Virtual machine (VM)** | A whole computer, played by a program. A hypervisor runs several on one machine |
| **Garbage collector** | Frees memory that nobody needs any more, sometimes with a short pause |

!! Most servers wait more than they work. So async code lets one machine hold very many connections.
!! For heavy calculation async does not help. There I need more cores, or I move the work to workers.
!! Threads share memory, so two threads that change the same thing need a lock.

?? What is the difference between concurrency and parallelism?
Concurrency: many things are in progress during the same time, maybe by switching. Parallelism: they really run in the same moment on several cores.
?? 4 cores, 5 ms of real work per request. How many requests per second at most?
Each core does 200, so 800 per second.
?? Why does an event loop handle 100,000 connections and threads do not?
A waiting connection costs the loop only a few bytes, but each waiting thread needs its own memory and switching.
?? What is a race condition?
The result depends on who is quicker. Two threads read the same old value and one change is lost.
?? Why does a container start so much quicker than a virtual machine?
It does not start an operating system of its own. It uses the one that is already running.
