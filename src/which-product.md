title: Which product for what? The names on one page
sum: Nginx, Redis, Kafka, Kubernetes, Prometheus ... What each name stands for, and how to choose between two that look alike.
words: nginx haproxy redis memcached kafka rabbitmq sqs kubernetes docker prometheus grafana spark flink lambda serverless s3 elasticsearch cassandra mongodb snowflake bigquery etcd zookeeper terraform aws gcp technology choices comparison
---
In every design talk names are flying around. This page sorts them. For each kind of part: what it does, and which names you should have heard.

::flow Every part and its usual names
Browser:c@0,0 | Cloudflare, CloudFront:cache@1,0 | Nginx, ALB:lb@2,0
PostgreSQL, MySQL:db@0,1 | Your services in Docker:hl@1,1 | Redis:cache@2,1
S3:st@0,2 | Kafka, SQS:q@1,2 | Elasticsearch:db@2,2
Browser > Cloudflare, CloudFront
Cloudflare, CloudFront > Nginx, ALB
Nginx, ALB > Your services in Docker
Your services in Docker > Redis
Your services in Docker > PostgreSQL, MySQL
Your services in Docker > Kafka, SQS
Your services in Docker > S3
Your services in Docker > Elasticsearch
::

## At the entrance
| Name | What it is |
| **Nginx**, HAProxy, Envoy | Programs that take requests and pass them on: [proxy and load balancer](load-balancers.html) |
| **ALB, NLB** (AWS) | The same, but rented: ALB understands HTTP, NLB only TCP |
| **Cloudflare**, CloudFront, Akamai | [CDN](cdn.html): copies near the users, and a shield against attacks |
| **Kong**, API Gateway (AWS) | [API gateway](proxies.html): login, limits, sending on |

## Where programs run
::stack Three steps, from much work to little work
cols: | Your own servers (EC2) | Containers (Kubernetes) | Functions (Lambda)
{plain} You care for | Operating system, everything | Only your container | Only your code
{plain} You pay | By the hour, also when nobody comes | By the hour | Per call
{plain} Start | Minutes | Seconds | Under a second, the first call is slower
{plain} Limit | None | None | 15 minutes per call, no memory between calls
{good} Good for | Databases, special things | Most services | Rare or very uneven work, small helpers
::

**Docker** packs a program into a container. **Kubernetes** is the manager for thousands of them:

::flow What Kubernetes does all day
"3 copies, please":c@0,0 | Kubernetes:hl@1,0 | Copy 1:ok@2,0
Its memory (etcd):db@1,1 | Copy 2:ok@2,1
Copy 3, died:bad@2,2
"3 copies, please" > Kubernetes
Kubernetes > Its memory (etcd)
Kubernetes +> Copy 1
Kubernetes +> Copy 2
Kubernetes => Copy 3, died: start a new one
::

You say what you want ("3 copies"), and it compares all the time: is it so? If not, it repairs.

## Databases
| Name | Kind | Take it for |
| [PostgreSQL](postgres.html), MySQL | SQL | Nearly everything at the beginning |
| [Cassandra, DynamoDB](cassandra-dynamo.html) | Wide-column, key-value | Very many writes, questions along one key |
| MongoDB | Documents (JSON) | Data without a fixed form |
| [Redis](redis.html), Memcached | Memory | Cache, counters, leaderboards |
| [Elasticsearch](search.html), OpenSearch | Search index | Text search, logs |
| Neo4j | Graph | "Friends of friends", fraud rings |
| InfluxDB, TimescaleDB | Time series | Measurements every second |
| Snowflake, BigQuery, ClickHouse | Column store | Reports over billions of rows |
| Pinecone, pgvector | Vectors | "Similar meaning", AI search |
| Spanner, CockroachDB | SQL over many machines | SQL, worldwide, with exact transactions |

## Queues
::stack Three queues that look alike
cols: | Kafka | RabbitMQ | SQS (AWS)
{plain} Is really | A log on disk that is read | A post office that sorts letters | A simple queue, rented
{plain} After reading | The message stays (days) | It is gone | It is gone
{plain} Order | Per partition | Per queue | Only with "FIFO"
{plain} How much | Millions per second | Tens of thousands | Practically without limit
{plain} Work for you | Much | Medium | None
{good} Take it for | Streams of events, several readers | Clever sorting, tasks | Simple tasks on AWS
::

More: [queues](queues.html), [Kafka](kafka.html).

## Big data
| Name | In one sentence |
| **Spark** | Calculates a whole heap of data at once, on many machines |
| **Flink** | Calculates on endless streams, with [windows](batch-stream.html) |
| **Airflow** | A timetable: "first job A, then B and C, every night" |
| **Debezium** | Reads the log of a database and tells others about changes |

## Watching
| Name | In one sentence |
| **Prometheus** | Collects numbers from all servers every few seconds |
| **Grafana** | Draws pictures from them |
| **ELK** (Elasticsearch, Logstash, Kibana), Loki | Collects and searches logs |
| **Jaeger**, OpenTelemetry | Follows one request through all services |
| **PagerDuty** | Calls the person who is on duty |

More: [monitoring](monitoring.html).

## Agreeing and settings
**etcd**, **ZooKeeper**, Consul: small, very safe memories for "who is the leader?" and "who is alive?" ([how it works](consensus.html)).

## How do I choose between two?
::steps Five questions, in this order
How do I ask? | By one key, freely, by text, by place?
How much? | Reads and writes per second, how many TB
How exact? | May it be a moment old? May something get lost?
What do we know already? | The product the team knows is often the best one
Who runs it at 3 in the morning? | Rented is dearer, but lets you sleep
::

> warn: Do not collect products|Each new one must be learned, watched, updated and repaired. If PostgreSQL can also do the small queue and the small search, then let it. Take a special product when you can say which limit you have hit.

::steps How to say it
The need | "We read 100,000 times per second, always by one key." | first
The kind | "So I want a cache in memory." | then
The name | "For example Redis." | only at the end
::

First the need, then the kind, then the name. So nobody can catch you on a detail of a product you do not know.

## The official words
| They say | It means |
| **Managed service** | The cloud runs it for you |
| **Vendor lock in** | It is hard to move away |
| **Open source** | The code is free to read and to use |
| **Terraform** | The servers written down like a program |

!! I name the kind of part first and the product only as an example.
!! I prefer few, well known products. A special one needs a reason.
!! If the team is small, I rent the database and the queue instead of running them.

?? What is the difference between Docker and Kubernetes?
Docker packs and runs one container. Kubernetes manages very many of them on many machines.
?? Kafka or SQS for "resize this picture"?
SQS (or another simple queue). One worker does it once, and nobody has to read it again.
?? When is a function (Lambda) a bad idea?
When there is constant high traffic, long work, or something must stay in memory between two calls.
?? What do Prometheus and Grafana do?
Prometheus collects and stores the numbers, Grafana shows them as pictures.
?? How do you name products in an interview without falling into a trap?
Need, kind of part, then "for example" and the name.
