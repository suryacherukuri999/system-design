title: Kubernetes: you say what you want, it takes care
sum: Pods, Deployments and Services, how a pod finds its machine, growing by itself, new versions without a break, disks, secrets, and what Kubernetes does not do for you.
words: kubernetes k8s orchestrator cluster control plane api server etcd scheduler controller manager kubelet kube-proxy container runtime pod replicaset deployment service clusterip nodeport loadbalancer ingress gateway namespace label selector statefulset daemonset job cronjob persistent volume claim storage class hpa vpa cluster autoscaler requests limits qos readiness liveness startup probe rolling update canary blue green configmap secret rbac network policy pod disruption budget gitops argocd helm eks gke aks reconciliation declarative
---
[Docker](docker.html) packs a program and starts it on **one** machine. But if you have 40 programs and 60 machines: who decides where each one runs? Who starts it again at 3 at night? Who shares the requests? Kubernetes (short: *K8s*) does that.

> ex: The heating at home|You do not say "burn wood now". You say "20 degrees". The heating looks at the temperature again and again, and does whatever is needed. In Kubernetes you say "3 copies of the shop", and it takes care day and night.

## The one idea behind everything
You write down **what you want**. Small helpers compare it with what is there, all the time, and repair the difference.

::flow The loop that never stops
Look what is there:s@0,0 | Compare with the wish:p@1,0 | Repair:ok@1,1 | Wait a moment:s@0,1
Look what is there > Compare with the wish
Compare with the wish > Repair: not the same
Repair > Wait a moment
Wait a moment > Look what is there
::

You want 3, but one has crashed: it starts one. You change the 3 to a 5: it starts two more. You never give single orders. (Orders are *imperative*, wishes are *declarative*.)

```
kind: Deployment
metadata: { name: shop }
spec:
  replicas: 3                  # the wish
  selector: { matchLabels: { app: shop } }
  template:
    metadata: { labels: { app: shop } }
    spec:
      containers:
      - name: shop
        image: registry/shop:4f2a91c
```

This file lives in Git, so everybody can see who changed what, and go back.

## Who lives in a cluster?
::map One head, many hands
size: 100, 58
px: 660
area 2 2 96 21 [dim] b: the head (control plane)
area 5 5 19 10 [cool] c: Scheduler
area 28 5 19 10 [hot] c: API server
area 51 5 19 10 [ok] c: etcd
area 74 5 19 10 [cool] c: Controllers
path: 24 10, 28 10
path: 47 10, 51 10
path: 41 5, 41 3.4, 83 3.4, 83 5
path: 37.5 15, 37.5 28, 17 28, 17 34
path: 37.5 28, 50 28, 50 34
path: 50 28, 83 28, 83 34
area 2 34 30 21 [dim] b: machine 1
area 35 34 30 21 [dim] b: machine 2
area 68 34 30 21 [dim] b: machine 3
area 4 37 13 9 [warm] c: kubelet
area 19 37 11 9 [ok] c: pod
area 37 37 13 9 [warm] c: kubelet
area 52 37 11 9 [ok] c: pod
area 70 37 13 9 [warm] c: kubelet
area 85 37 11 9 [ok] c: pod
::

::stack The head
cols: Part | Its job
{tcp} API server | The only door. Everybody talks to it, nobody talks past it
{good} [etcd](key-value-stores.html) | The memory. All wishes and all facts. 3 or 5 copies, plus backups
{ip} Scheduler | Chooses a machine for each new pod. Nothing else
{app} Controllers | The helpers with the loop: "there should be 3, I see 2"
::

::stack The hands: on every machine
cols: Part | Its job
{tcp} kubelet | Starts and watches the containers here, and reports to the head
{plain} Container runtime | Really runs them (containerd)
{ip} kube-proxy | Knows the way from a service name to the right pods
::

If the head is away for ten minutes, the shop goes on running. Only nothing new is started and nothing is repaired.

## From the wish to the running program
::seq You send the file, three copies appear
You | API server | Controllers | Scheduler | Machine
0>1: 3 copies
1: check, write down
2: I see 0 of 3
2>1: note 3 pods
3>1: pod 1: machine 2
4>1: news for me?
4: fetch the image, start it
4+>1: pod 1 is running
::

Nobody commands anybody. Each one watches the API server and does its own small part.

### How does a pod find its machine?
A pod says how much it needs. This one needs 1 core and 2 GB:

::stack First leave out, then choose the best
cols: Machine | Free | Result
{hot} A | 0.5 cores, 8 GB | Not enough processor
{hot} B | 3 cores, 1 GB | Not enough memory
{good} C | 2 cores, 6 GB | Fits
{plain} D | 3 cores, 9 GB, but another shop pod is there | Fits too, but better not both on one machine
::

If no machine fits, the pod waits (*Pending*).

## The words you need
::stack From small to large
cols: Word | What it is
{app} **Pod** | The smallest piece. Usually one container, with its own address
{plain} ReplicaSet | Keeps the number of equal pods. You never touch it yourself
{good} **Deployment** | Looks after ReplicaSets, and changes versions step by step
{tcp} **Service** | One fixed name for many pods that come and go
{ip} **Ingress** | The way in from the internet, by website and path
{plain} Namespace | A folder with its own rights and limits, for a team or "test"
{plain} Label | A small note on a thing, like `app: shop`. Services find their pods with it
::

### A pod may have a helper inside
::flow Two containers, one pod
Shop program:s@0,0 | Folder for both:st@1,0 | Log collector:s@2,0
Shop program > Folder for both: writes
Folder for both > Log collector: reads
zone one pod, one address@0,0,2,0
::

They live and die together and reach each other by `localhost`. The helper is called a [sidecar](sidecar.html).

### Pods die, the service name stays
A new pod gets a new address. So never use the address of a pod. Use the name of the service.

::flow orders is always the same name
web:s@0,1 | orders:hl@1,1 | Pod 10.1.0.4:ok@2,0 | Pod 10.1.0.9:ok@2,1 | Pod 10.1.0.7:x@2,2
web > orders: http://orders
orders > Pod 10.1.0.4
orders > Pod 10.1.0.9
orders ~> Pod 10.1.0.7: not ready
::

::flow From the internet to the right service
Browser:c@0,0 | Cloud balancer:lb@1,0 | Ingress:hl@2,0 | Service shop:s@1,1 | Service api:s@2,1
Browser > Cloud balancer
Cloud balancer > Ingress
Ingress > Service shop: shop.com
Ingress > Service api: api.shop.com
::

> warn: At first everybody may talk to everybody|Every pod can reach every other one in the cluster. Write rules (*NetworkPolicy*): "Only `api` may reach the database." As soon as one rule exists for a pod, everything else is closed for it.

### Not everything is a web service
::stack Other kinds of work
cols: Kind | What it promises | For
{good} Deployment | So many equal copies, all replaceable | Websites, APIs
{ip} StatefulSet | Fixed names (`db-0`, `db-1`), each with its **own disk** | Databases, [Kafka](kafka.html)
{tcp} DaemonSet | One on every machine | Log collectors, measuring
{plain} Job | Run once until it is done | Change a database
{plain} CronJob | A Job by timetable | Report every night
::

## Is it alive? Is it ready?
::stack Three questions to your program
cols: Question | If the answer is no
{tcp} Have you **started**? (*startup*) | Wait, and do not ask the other two yet
{good} Are you **ready** for visitors? (*readiness*) | No requests, but let it live
{hot} Are you **alive**? (*liveness*) | Kill it and start it again
::

> warn: Do not ask the database in the liveness question|If the database is slow for a minute, **all** pods would be "dead" and be killed at the same time. The database check belongs to "ready", if at all.

## A new version, one by one
::cells Three copies, never fewer than three ready
row Start: v1, v1, v1
row One more: v1, v1, v1, v2 starts:warm
row v2 is ready: v1 leaves:dim, v1, v1, v2:ok
row Again: v1, v1, v2:ok, v2 starts:warm
row End: v2:ok, v2:ok, v2:ok
::

How many more or fewer are allowed for a moment, you say with `maxSurge` and `maxUnavailable`. If v2 never gets ready, it stops there, and the old ones go on working. Going back is one command: `kubectl rollout undo`. More ways: [canary](canary.html), [blue-green](blue-green.html).

For a time v1 and v2 work **side by side**. So the [database change](schema-migrations.html) must fit both.

### Leaving politely
::seq A pod is taken away
Kubernetes | Service | Pod
0>1: no more visitors for this pod
0>2: please stop (SIGTERM)
2: finish the open requests
2+>0: done
wait 0: at most 30 seconds, then it is killed
::

The first two go out at the same moment, so a late visitor may still come. A short sleep of about 5 seconds before stopping catches these.

## It grows by itself
::flow First more pods, then more machines
More visitors:c@0,0 | Pod counter (HPA):hl@1,0 | 4 pods to 6:s@2,0 | Any room?:p@2,1 | Machine counter:hl@1,1 | One machine more:ok@0,1
More visitors > Pod counter (HPA)
Pod counter (HPA) > 4 pods to 6
4 pods to 6 > Any room?
Any room? > Machine counter: no
Machine counter > One machine more
::

**How many pods?** New = old × measured / wanted. With 4 pods at 90% processor and a wish of 60%: 4 × 90 / 60 = **6**.

- Instead of the processor you can use other numbers: requests per second, or messages waiting in a [queue](queues.html).
- Growing is fast, shrinking is slow on purpose (it waits 5 minutes), so it does not swing up and down.
- A third helper (*VPA*) makes single pods larger or smaller. Do not let it and the pod counter use the same number.

::lanes It is not immediate
x: 0, 1 min, 2 min, 3 min, 4 min
lane Pods :: 0-0.5 notice:warm; 0.5-1 start:warm; 1-4 more pods work:ok
lane Machines :: 0-1 no room:hot; 1-2.6 new machine:warm; 2.6-4 more pods work:ok
::

So for a sale at 12 o'clock, prepare the pods **before**.

## How much may a pod use?
::stack Two numbers for each pod
cols: Number | Meaning | If missing
{tcp} *Request* | "I need this." The scheduler reserves it | The machine gets too full, and growing by processor does not work
{hot} *Limit* | "Never more than this." Too much processor: slower. Too much memory: **killed** | One wild pod disturbs all others
::

When a machine runs out of memory, those without any numbers go first. Those with request = limit go last. A namespace can get a total limit, so one team cannot take everything.

## Disks
A pod asks for a disk ("50 GB, fast"), and Kubernetes gets one from the cloud.

::flow The disk belongs to the wish, not to the pod
Pod db-0:s@0,0 | Claim 50 GB:p@1,0 | Disk in the cloud:db@2,0 | Machine 1:x@0,1 | Machine 2:ok@1,1
Pod db-0 > Claim 50 GB
Claim 50 GB > Disk in the cloud
Machine 1 ~> Machine 2: db-0 moves
::

After the move, the pod gets the **same** disk again.

Most cloud disks can be used by one machine at a time. And a disk is not a database: copies, backups and "who is the leader now" are still your work. So take a database run by the cloud if you can.

## Settings and passwords
- **ConfigMap**: normal settings. So the same image runs in test and in real life.
- **Secret**: passwords. Careful: they are only written differently (*base64*), **not encrypted**. Switch on encryption, allow few people to read them, or keep them in a [safe outside](secrets.html). Never in Git.
- As variables they are read at the start only. As files they change by themselves after about a minute.

## In real life
- Let the cloud run the head: EKS, GKE or AKS.
- Spread the copies over machines and buildings (*zones*), and say "at least 2 must stay" (*PodDisruptionBudget*), so repairs of machines never take all of them.
- Give each person and program only the needed rights ([RBAC](rbac.html)). Do not run as root.
- *GitOps*: a helper (Argo CD, Flux) compares the cluster with Git. A change = a merged pull request.
- Measure with [Prometheus](prometheus.html), collect [logs](log-aggregation.html) and [traces](tracing.html).

::stack Do you need it?
cols: You have | Take
{plain} One program and a database | Cloud Run, ECS with Fargate, or two servers behind a balancer
{plain} A small team without experience | The same. Kubernetes takes much time to learn
{good} 15 or more services, several teams, many releases a day | Kubernetes
::

**What it does not do:** it does not repair bad code or a bad database change, it does not make backups, and it is not safe by itself.

!! I would take Kubernetes here because we have many services from several teams that grow differently. For one API I would take Cloud Run or Fargate.
!! I declare the desired state, and controllers keep moving the cluster towards it. That is why a dead pod is replaced without anybody waking up.
!! Zero downtime needs both: readiness for pods that come, and graceful shutdown for pods that go.

?? A pod crashes. What happens?
The kubelet starts the container again. If the whole pod or machine is gone, a controller sees "2 of 3" and creates a new pod, and the scheduler finds a place.
?? Why not use the address of a pod directly?
A new pod gets a new address. The service keeps one name and sends only to pods that are ready.
?? Readiness or liveness: what is the difference?
Not ready: no visitors for a moment. Not alive: killed and started again.
?? 5 pods run at 80%, the wish is 50%. How many will there be?
5 × 80 / 50 = 8.
?? New pods stay in "Pending". Why?
No machine has enough free room for what they ask. The machine counter must add one, or you ask for less.
