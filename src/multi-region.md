title: One system in many countries
sum: Why it is slow far away, how people find the nearest building, and the hard part, the data. Five setups from simple to difficult, homes for people, and what happens when a whole region fails.
words: multi-region region availability zone latency speed of light geodns latency based routing anycast global load balancer ttl active-passive active-active standby replication lag rpo rto read your own writes local reads central writes write conflict last write wins crdt home region geo-partitioning spanner cockroachdb consensus quorum failover fencing split brain spare capacity data residency gdpr
---
A language app has its servers in Virginia, on the east coast of the USA. Anna sits in Mumbai. Each question travels half around the world and back.

::bars There and back, only for the way
Inside one region | 2 ms | 2 | good
Frankfurt to Virginia | 90 ms | 90 |
Frankfurt to Mumbai | 120 ms | 120 |
Virginia to Mumbai | 200 ms | 200 | hot
::

Light in a glass cable is not faster, and no money changes that. If opening a lesson needs five trips one after another, Anna waits a **full second** before anything has been calculated.

::stack Three good reasons for a second region
cols: Reason | Ask yourself
{good} People are far away | Where do they live? Does half a second matter?
{hot} A whole region can fail | It is rare, but it has happened to every large cloud. May you be gone for hours?
{ip} The law, or a customer | Must the data of Europeans stay in Europe? (Ask people who know the law)
::

It is expensive and difficult. Most products live well in **one** region with three separate buildings ([zones](availability.html)) and good backups. So ask for the reason first.

## The easy part: servers
Servers without memory can stand anywhere. Only one question: how does Anna get to Mumbai and not to Virginia?

::flow Two ways to the nearest
Anna:c@0,0 | DNS:s@1,0 | Mumbai:ok@2,0 | Ben:c@0,1 | The internet's own routes:s@1,1 | Frankfurt:ok@2,1
Anna > DNS: where is it?
DNS +> Mumbai: address of Mumbai
Ben > The internet's own routes: 1.2.3.4
The internet's own routes +> Frankfurt: nearest one
::

::stack Three signposts
cols: Way | How | When a region fails
{warm} [DNS with places](dns-load-balancing.html) | Everybody gets another address | Phones remember the old one, often for minutes. So let it be valid only shortly
{good} [Anycast](anycast.html), or a worldwide balancer | The same address everywhere, the net takes the shortest way | Quick, nothing is remembered
{plain} Your own door | It looks up where Anna's data lives and sends her there | Flexible, but one more stop
::

## The hard part: the data
Copies in one building follow within a thousandth of a second. To the other side of the world it takes a tenth or more. So there is always this choice:

::seq Wait for the far copy?
Anna | Mumbai | Virginia
--- safe but slow
0>1: save
1>2: copy
2+>1: I have it
1+>0: saved, 210 ms
--- quick but risky
0>1: save
1+>0: saved, 10 ms
1~>2: copy, some time later
::

If you do not wait and Mumbai burns down in this moment, the last few seconds are gone. A good middle way: wait for a copy in the **building next door**, and let the far regions follow.

Now five setups, from simple to difficult.

## Setup 1: one works, one waits
::flow Virginia works, Frankfurt is ready
All people:c@0,0 | Virginia:s@1,0 | Leader:db@2,0 | Frankfurt:s@1,1 | Copy:db@2,1
All people > Virginia
All people ~> Frankfurt: only if needed
Virginia > Leader
Leader ~> Copy: follows
Frankfurt -- Copy
::

Two words belong to it, and people like to ask for them:

::lanes How much is lost, and how long are you gone?
x: 11:59:57, 12:00:00, 12:01, 12:03, 12:04
lane What happens :: 0-1 not copied yet:hot; 1-2 noticing; 2-3 new leader, new signposts:warm; 3-4 works again:ok
lane Name :: 0-1 RPO: lost data:hot; 1-3 RTO: time without service:warm
::

- **RPO**: how much data may be lost? Here about 3 seconds.
- **RTO**: how long may it take until it works again? Here 3 minutes.

Simple, and never a conflict. But Frankfurt costs money and does nothing, Anna's way is still long, and a change that nobody has practised may not work when you need it.

## Setup 2: read near, write far
Most apps are read much more than written. So every region has a copy for reading, but **writing goes to one place**.

::flow Reading is near, writing is far
Anna:c@0,0 | Mumbai:s@1,0 | Copy:db@2,0 | Virginia:s@1,1 | Leader:db@2,1
Anna > Mumbai
Mumbai +> Copy: read, 2 ms
Mumbai => Virginia: write, 200 ms
Virginia > Leader
Leader ~> Copy: follows
::

The old problem comes back: Anna saves a new word, opens her list, and **it is not there**. The copy in Mumbai does not know it yet. Cures: for a minute after writing, let her read from the leader too, or simply show what her phone already knows ([more](replication.html)).

## Setup 3: all may write
The quickest for everybody. And when Frankfurt is down, Ohio simply goes on. But:

::seq Two changes in the same second
Mumbai | Virginia
0: name = Anna K.
1: name = Anna Kumar
0~>1: Anna K.
1~>0: Anna Kumar
0!: which one is right?
1!: which one is right?
::

::stack How do you decide?
cols: Way | How | The catch
{warm} The last one wins | Compare the times | Clocks are never exactly the same, and the other change is lost **silently**
{good} [Data that can be merged](crdts.html) | Counters, sets: each region's part is added | Works only for some kinds of data
{ip} The app decides | Keep both and mix them, for example two shopping baskets | You must write it yourself
::

## Setup 4: everybody has a home
The trick that is used most: do not solve conflicts, **avoid them**. Each person gets one home region. All their writing goes there, and nowhere else.

::flow One home for each person
Anna:c@0,0 | Mumbai:s@1,0 | Anna's data:db@2,0 | Ben:c@0,1 | Frankfurt:s@1,1 | Ben's data:db@2,1
Anna > Mumbai: writes
Mumbai > Anna's data
Ben > Frankfurt: writes
Frankfurt > Ben's data
Anna's data <> Ben's data: copies for reading
::

- Most people stay where they are, so nearly all writes are near. If somebody moves for good, move the data too.
- **Things that belong to several people**, like a group with members in both places: the **group** gets one home, for example where it was founded.
- The price: if Mumbai fails, Anna cannot write until somebody else takes over her data.

## Setup 5: ask the majority
For money and stock there must be no conflict and nothing old. There are databases for this (Spanner, CockroachDB): a write counts only when **more than half** of the regions have it ([consensus](consensus.html)).

::seq Two of three are enough
Virginia | Frankfurt | Mumbai
0>1: balance 40?
0>2: balance 40?
1+>0: yes, after 90 ms
0+: two of three have it. Saved
2+>0: yes, after 200 ms
::

Always right, but every write waits for the second region.

## Mix them
You need not decide once for all. Decide **for each kind of data**:

::stack What goes where in the language app
cols: Data | Setup | Because
{hot} Payments, licences | 5, majority | Nothing may be wrong or old
{good} Profile, learned words | 4, home | Quick, and only one place writes
{ip} Lessons, texts, pictures | 2, read near | Read all the time, changed once a week
{plain} "How many people learn today?" | 3, count in each region and add | A little late is fine
::

## A region fails
::steps What has to happen
Be sure | Ask from several places. Otherwise you switch because of **one** broken cable
Turn the signposts | DNS or anycast send people elsewhere
New leader | A copy in another region takes over
Stop the old one | If it wakes up, it must not write. A [rising number](split-brain.html) takes care of that
Go back slowly | Its data and caches must first catch up
::

### Is there enough room?
::cells Three regions, each can carry 100
row Normal day: 67:ok, 67:ok, 67:ok
row One fails: 100:hot, 100:hot, gone:dim
note: 200 in total. With more than 67 each, the other two would fall over too.
::

So each one may be full only up to **two thirds**. With two regions: half. With four: three quarters.

And practise it, for example every three months. A plan that was never tried has surprises in it.

## If the data must stay in Europe
This fits well with homes. But think of **all** places where a name can stand:

::flow The border goes around everything
Frankfurt:s@0,0 | Copy in Dublin:db@1,0 | Logs, backups, caches:db@0,1 | Statistics:s@1,1 | Worldwide search:x@2,1
zone Only in Europe@0,0,1,1
Frankfurt > Copy in Dublin
Frankfurt > Logs, backups, caches
Logs, backups, caches > Statistics
Statistics > Worldwide search: no names
::

## All five side by side
::stack From simple to difficult
cols: Setup | Who writes | A write takes | Lost if a region fails | Difficult?
{plain} 1 One works, one waits | One region | Long for far people | Some seconds | A little
{plain} 2 Read near, write far | One region | Long for far people | Some seconds | A little more
{hot} 3 All may write | All | Short | Depends | Very
{good} 4 Homes | The home | Short for most | Some seconds of this home | Medium
{ip} 5 Majority | More than half | 100 ms and more | Nothing | Buy it ready made
::

Grow in this order: one region with good backups, then copies for reading, then a second region that is ready, and only then writing everywhere.

## The official words
| They say | It means |
| **Active passive, active active** | One region waits, or all of them work |
| **GeoDNS, latency based routing** | Each user is sent to the quickest region |
| **Warm standby, pilot light** | A small copy runs, or only the data is there |
| **Conflict resolution (last write wins, CRDT)** | What to do when both regions changed it |
| **Geo partitioning, data residency** | People's data stays in their own region, as the law wants (GDPR) |
| **Split brain, fencing** | Two regions both think they lead, and how to stop one |

## In the interview
::steps Say it in this order
Why? | Far people, whole region, or the law
The way | DNS or anycast, and what happens when a region fails
The data | One of the five setups, and what it costs
Conflicts | Avoid them with homes, or say how you solve them
The strict data | Which data needs the majority?
Failure | Room for the others, RPO and RTO, practice
::

!! Stateless servers are easy to run everywhere. The data is hard, because a synchronous copy across regions adds 100 milliseconds or more to every write.
!! I give each user a home region that takes all their writes, so there are no write conflicts, and other regions keep read copies.
!! RPO is how much data I can lose, RTO is how long I can be down. With asynchronous replication the RPO is roughly the replication lag.

?? What do RPO and RTO mean?
RPO: how much data may be lost. RTO: how long it may take until the service works again.
?? Why does DNS switch slowly when a region fails?
Phones and providers remember the old address until its time runs out.
?? Anna saves a word and does not see it. Which setup is this, and what helps?
Read near, write far. Let her read from the leader for a short time after writing, or show what the phone knows.
?? How do homes avoid conflicts?
Each person's data is written in one region only, so two regions never change the same thing.
?? You have three regions. How full may each one be on a normal day?
Two thirds. Then the other two can carry the load of the third.
