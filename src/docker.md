title: Docker: pack once, run everywhere
sum: Images made of layers, containers, why they are not small computers, networks, volumes, Compose, and where Docker ends and Kubernetes begins.
words: docker container image layer dockerfile docker compose registry docker hub tag digest namespace cgroup union filesystem copy on write virtual machine hypervisor kernel daemon containerd runc oci bridge network port mapping host network volume bind mount tmpfs multi stage build layer cache dockerignore distroless alpine non root user health check sigterm pid 1 oom killer swarm kubernetes ecs fargate cloud run image scan
---
"But on my computer it works!" Docker ends this sentence. You pack your program **together with everything it needs**: the language, the libraries, the settings that never change. The package runs the same on your laptop, in the test, and on the server.

> ex: Moving house|Without Docker you carry each cup alone and hope the new kitchen has the same shelves. With Docker the whole kitchen is in one box. Put it down, open it, cook.

::flow From your code to the server
Dockerfile:p@0,0 | Image:st@1,0 | Registry:db@2,0 | Test:s@1,1 | Server:s@2,1
Dockerfile > Image: build
Image > Registry: push
Registry > Server: pull
Registry > Test: pull
::

::stack Four words
cols: Word | Meaning
{app} Dockerfile | The recipe, a small text file
{tcp} Image | The finished package. It never changes
{good} Container | A running copy of an image. You can start a hundred from one image
{plain} Registry | The store for images: Docker Hub, or a private one
::

## A container is not a small computer
::stack Two ways to separate programs
cols: Point | Virtual machine | Container
{plain} What is inside | A whole operating system plus your program | Only your program and its libraries
{ip} Shared with others | Only the hardware | Also the core of the system (the *kernel*)
{good} Start | About a minute | About a second
{good} Extra memory | Often 1 GB or more | A few MB
{plain} On one machine | Some 10 | Some 100
{hot} Wall between them | Very strong | Good, but thinner
::

::cells What stands on the machine
row Virtual machines: hardware:dim, hypervisor:dim, system 1:hot, app 1:ok, system 2:hot, app 2:ok
row Containers: hardware:dim, system:dim, Docker:dim, app 1:ok, app 2:ok, app 3:ok
note: Red is what you pay twice.
::

So a container is just a normal process that the Linux kernel keeps in its own little world. Two tools do that:

::stack How the kernel does it
cols: Tool | Question it answers | Example
{tcp} *Namespaces* | What can it **see**? | Its own processes, its own network, its own files. Inside, your program is number 1
{ip} *Cgroups* | How much may it **use**? | At most 2 cores and 512 MB
::

- Too much processor: it is slowed down.
- Too much memory: it is **killed** at once (*OOM*). So always set a limit, and leave some air.

> note: Strangers need a thicker wall|All containers share one kernel. If you run code of people you do not trust, put each customer in its own virtual machine. Very often you see both: virtual machines, and containers inside them.

## What happens on `docker run shop`
::seq Four helpers, one container
You | Docker | Registry | Kernel
0>1: docker run shop
1: do I have the image?
1>2: no, please send shop
2+>1: only the layers that are missing
1: put a thin layer for writing on top
1>3: start it in its own world, with these limits
3+>0: running after about a second
::

::flow The life of a container
Created:p@0,0 | Running:ok@1,0 | Stopped:x@2,0 | Gone:bad@2,1
Created > Running: start
Running > Stopped: stop
Stopped > Gone: remove
::

**Stopping politely:** Docker sends a signal (*SIGTERM*) and waits 10 seconds. Then it pulls the plug (*SIGKILL*). Your program should use this time to finish its requests and close its connections.

> warn: A classic mistake|Write the start command as a list, `CMD ["node", "app.js"]`. Written as plain text, a shell sits in between, your program never hears the signal, and every stop takes the full 10 seconds.

## An image is a pile of layers
Each line of the recipe makes one layer. A layer holds only what is **new** compared to the one below.

::cells One pile, two containers
row Container A: writes a bit:ok
row Container B: writes a bit:ok
row Your code: 5 MB:cool
row Libraries: 120 MB:cool
row Node: 80 MB:cool
row Small Linux: 60 MB:cool
note: The four lower layers lie on the disk only once. Containers can read them, never change them.
::

This has two gifts: ten images with the same base need its space only once, and a new version sends only the layers that changed.

### The order of the lines decides the build time
If one layer changes, **all layers above it** are built again.

::cells You changed one line of code
row Bad order: base:ok, copy everything:hot, install 3 min:hot
row Good order: base:ok, copy the list:ok, install:ok, copy the code:hot
note: Green is reused, red is done again. The good order does not install again.
::

```
FROM node:22-slim
WORKDIR /app
COPY package*.json ./        # changes seldom
RUN npm ci --omit=dev        # slow, but reused
COPY . .                     # changes every day
USER node                    # not as root
CMD ["node", "server.js"]
```

### Keep it small
Building needs compilers and tools. Running does not. So build in one image and take only the result into a second one (*multi-stage build*):

::bars Size of the image
All tools inside | 1,100 MB | 1100 | hot
Only the result | 160 MB | 160 | good
::

Small images are pulled faster, start faster, and give an attacker fewer tools. Also:
- `.dockerignore`: leave out `.git`, `node_modules`, and `.env` with the passwords.
- Clean up **in the same line** in which you installed something. A later line cannot make a lower layer smaller.
- Very tiny bases (Alpine) can break some libraries. Try it before you rely on it.

## How containers talk
On one machine, put them in a network of your own. Then they find each other **by name**:

::flow Two networks, and the database is safe
Browser:c@0,0 | web:s@1,0 | api:hl@1,1 | db:db@2,1 | cache:cache@2,2
Browser > web: port 80
web > api
api > db: db:5432
api > cache
zone front@1,0,1,1
::

The name `db` always leads to the right place, even when the container got a new address. `web` is not in the back network, so it cannot reach the database at all.

::stack Kinds of networks
cols: Kind | What it means
{good} bridge | The normal one: own little network, doors only where you open them (`-p 8080:80` = door 8080 of the machine leads to 80 inside)
{plain} host | No own network. A bit faster, but no wall
{plain} none | No network at all
{ip} overlay | One network over several machines
::

## Where does the data stay?
A container is thrown away and made new all the time. What it wrote into its own layer is **gone** with it.

::stack Four places for data
cols: Place | After removing the container | For
{hot} Own layer | Gone | Short work files
{good} *Volume* | Still there | A database
{plain} *Bind mount* (a folder of the machine) | Still there | Your code while you develop
{ip} *tmpfs* (only memory) | Gone, never on disk | Secrets
::

- A volume lies on **one** machine. If the machine burns, it is gone too. In the cloud use a disk of the network, and make backups.
- Best: your services keep nothing themselves ([stateless](scaling.html)), and the data lives in a database run by the cloud.

## Several containers together: Compose
One file describes the whole set. `docker compose up` starts all of it, and a new colleague works after five minutes.

```
services:
  api:
    build: ./api
    ports: ["3000:3000"]
    environment: [ "DB_HOST=db" ]
    depends_on:
      db: { condition: service_healthy }
  db:
    image: postgres:17
    volumes: [ "pgdata:/var/lib/postgresql/data" ]
    healthcheck: { test: ["CMD", "pg_isready"], interval: 10s }
volumes: { pgdata: {} }
```

"Started" does not mean "ready". That is why the database has a **health check**, and the api waits for it. Even so, your code must try again when the database is away for a moment.

## One machine is not enough
Docker packs and starts. It does not decide on which of 50 machines, and it does not replace a dead machine. That is the job of an *orchestrator*.

::stack Who runs your containers?
cols: You have | Take
{plain} One machine, development, tests | Docker Compose
{good} A few services, a small team | A service of the cloud: ECS with Fargate, Cloud Run
{ip} Many services, many teams | [Kubernetes](kubernetes.html)
{plain} Docker's own way (Swarm) | Simple, but few still use it
::

## In real life
::steps The same package goes through all tests
Build once | Name it after the code version, for example `shop:4f2a91c`. Never only `latest`, because that name moves
Test | Run the tests inside this image
Scan | Look for known holes in the libraries
Try it | On the test system
Go live | Exactly the same image. Not built again
::

- Do not run as *root*. Make the files read-only where you can.
- Passwords never go into the image. Everybody who has the image can read them ([secrets](secrets.html)).
- Write logs to the normal output and collect them ([logs](log-aggregation.html)). Limit the size of the log files, or they fill the disk.

**Not** for: a big important database without experience, programs with windows, or one small program on one server that never changes.

## The official words
| They say | It means |
| **Union filesystem (overlay2)** | Thin layers that look like one disk |
| **Tag, digest** | A name that can move, and a fingerprint that never does |
| **containerd, runc** | The programs below Docker that really start it |
| **OCI** | The common rules, so that images run everywhere |
| **Multi stage build, distroless** | Build in a big one, run in a tiny one |
| **PID 1** | The first program. It must listen to the stop signal |
| **Port mapping** | A door of the machine leads to a door of the container |

!! Docker gives me the package, the orchestrator runs it. I build one image, tag it with the commit, and move the same image through all stages.
!! Containers share the kernel, so they start in a second and are light. For code of strangers I add a virtual machine as a wall.
!! The containers are stateless. Data goes to a managed database or a volume, never into the container.

?? What is the difference between an image and a container?
The image is the finished package that never changes. The container is a running copy of it with a thin layer for writing.
?? Why does a container start so much faster than a virtual machine?
It does not start an operating system. It is only a process on the kernel that is already running.
?? Your build takes 5 minutes after every small change. What do you check?
The order in the Dockerfile: first the list of libraries and the installation, and the code only after that.
?? What happens when a container uses more memory than allowed?
The kernel kills it. With too much processor use it is only slowed down.
?? The container of your database was removed. Where is the data?
In the volume, if you gave it one. Without a volume it is gone.
