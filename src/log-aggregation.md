title: Collecting logs: thousands of servers, one search box
sum: How log lines travel from every server into one place, why a queue stands in between, two ways to store them, and what it costs.
words: log aggregation centralized logging agent collector fluent bit fluentd vector logstash filebeat daemonset sidecar kafka buffer backpressure elasticsearch elk loki label index full text parsing normalization enrichment redaction hot warm cold tier retention access control
---
20 services on 200 machines. Every one writes its own log lines. A payment has failed. On which machine is the line? And the machine was replaced this morning, together with its disk.

So all lines must **leave their server at once** and come together in one place where you can search.

::flow The way of a log line
Program:s@0,0 | Agent on the server:hl@1,0 | Kafka:q@2,0
You:c@0,1 | Search store:db@1,1 | Processing:s@2,1
Program > Agent on the server: writes
Agent on the server > Kafka
Kafka > Processing
Processing > Search store
You > Search store: trace = 9f2c
::

> ex: Letter boxes|Nobody carries a letter to its reader. It goes into the box at the corner, the postman collects, the centre sorts, and it lies in the right shelf.

## 1. The agent
On each server runs a small program (Fluent Bit, Vector, Filebeat). It reads what the programs write, packs some hundred lines together, presses them small and sends them on.

::stack Where does it run?
cols: Way | Good | Bad
{good} One per machine | One agent for all programs on it. In Kubernetes the normal way (*DaemonSet*) | All programs share its settings
{plain} One beside each program (*sidecar*) | Each program has its own rules | Many agents, more memory
{plain} None, the program sends itself | Nothing additional to install | If the log system is dead, your program has the problem
::

It also remembers how far it has read. If it is started again, it goes on from there.

## 2. The queue in the middle
Logs do not come evenly. When something breaks, every service writes ten times as much. Exactly then the store must not fall over.

::plot An incident at 14:00
x: time
y: thousand lines per second
xt: 0=13:50, 10=14:00, 20=14:10, 30=14:20, 40=14:30
yt: 0, 200, 400, 600
line Coming in [hot]: 0 60, 9 60, 10 550, 16 600, 22 300, 28 80, 40 60
line Store can take [good]: 0 200, 40 200
::

What does not fit waits in [Kafka](kafka.html) and is stored some minutes later. Without a queue it would be lost, or the agents would fill the disks of the servers.

## 3. Clean and sort
::tables Three lines, three styles, one form
[as they come] service, line
java shop, 2026-12-24 14:03:07 ERROR timeout
python, [14:03] error: Timeout card=4242424242424242 !hot
nginx, 504 POST /pay 3.001
op bring into one form
[as they are stored] time, service, level, message, country
14:03:07, shop, error, timeout, US !ok
14:03:00, pay, error, timeout card=xxxx4242, US !ok
14:03:07, nginx, error, 504 POST /pay, US !ok
::

- **Take apart** old text lines into fields (with JSON that is not needed).
- **Same names, same time zone.**
- **Add** what the program does not know: machine, place, version.
- **Throw away** what nobody needs, such as "health check OK", ten times a minute from 200 machines.
- **Cover** secret things. Here is the last chance.

## 4. Store: two opposite ideas
::stack Elasticsearch or Loki
cols: | Every word gets an index | Only a few labels get an index
{plain} Known tool | Elasticsearch, OpenSearch | Grafana Loki
{plain} How | Like the index of a [search engine](elasticsearch.html): each word points to its lines | Lines lie packed in cheap storage, sorted by service and place
{plain} Search "timeout" in all services | Very quick | Slow, it must read through everything
{plain} Search in one service, last hour | Quick | Quick
{plain} Space | Often more than the lines themselves | A small part of it
{good} Take it | You often search freely in everything | You know service and time, and want to pay little
::

::cells Loki: label first, then read through
row service = pay: block 1:dim, block 2:dim, block 3:ok, block 4:dim
row service = shop: block 1:dim, block 2:dim, block 3:dim, block 4:dim
note: only one block is opened: service pay, 14:00 to 15:00
::

## 5. What does it cost?
200 machines, each 500 lines per second, 500 bytes a line:

::note The calculation
200 × 500 × 500 bytes = 50 MB per second || all together
50 MB × 86,400 s = 4.3 TB a day || that is a lot
× 30 days × 2 copies = 260 TB || without pressing it small and without an index
::

So nobody keeps everything in the quick store:

::stack The older, the cheaper
cols: Age | Where | Search
{hot} 0 to 7 days | Quick disks | Under a second
{warm} 7 to 30 days | Slower disks | Some seconds
{tcp} 30 days to 1 year | [Object storage](object-storage.html) | Minutes, must be loaded first
{plain} Older | Deleted by itself | Never
::

Before that comes the better question: which lines has nobody read in the last three months? Mostly those are half of all.

## If the log system itself is ill
- Your **shop must go on**. A log is never worth losing an order for. So the agent has a limit: if its disk space is full, it throws away DEBUG first, then INFO, and errors last.
- Watch how old the newest line in the store is. If it is 20 minutes old, you search in the past.

## Who may read it?
Everything lies in one place now, which is also nice for thieves. So: log in with your own name, each team sees its own services, sensitive parts only for a few, and it is written down who has searched for what. Lines for the auditors go to a store where nobody can change them.

## The official words
| They say | It means |
| **Centralized logging** | All lines of all servers in one place |
| **Shipper (agent), collector** | Reads the lines on each server, and gathers them |
| **Fluent Bit, Logstash** | Two well known tools for that |
| **Parsing, enrichment** | Cutting into fields, and adding facts like the region |
| **ELK stack, Loki** | Elasticsearch, Logstash and Kibana, or the cheaper one from Grafana |
| **Buffer (Kafka)** | Holds the lines when the store is slow |
| **Hot tier, cold tier** | New and quick, or old and cheap |

!! An agent on each machine reads the lines and sends them on, a queue catches the wave, then they are cleaned and stored.
!! Elasticsearch indexes every word: quick but big. Loki indexes only labels: cheap, but you must know the service and the time.
!! New lines lie on quick disks, old ones in cheap storage. And the shop never waits for the log system.

?? Why not leave the logs on the servers?
Servers are replaced and their disks disappear. And nobody can search on 200 machines.
?? What is the queue for?
In a failure ten times as many lines come. They wait in the queue instead of being lost.
?? What does the agent do if it cannot send?
It keeps the lines on its disk up to a limit, and then throws away the least important ones.
?? Why is Loki cheaper than Elasticsearch?
It does not index every word, only a few labels, and keeps the lines packed in cheap storage.
?? Where are card numbers covered?
Best in the program itself, and once more in the processing as a last chance.
