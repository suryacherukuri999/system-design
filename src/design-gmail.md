title: Design a mail service (like Gmail)
sum: A mail must reach a computer that belongs to somebody else, even if that computer is asleep today. How servers talk to each other, how rubbish is stopped, and how years of mail are found in a second.
words: design gmail email service outlook mail smtp imap mx record spf dkim dmarc spam filter bounce retry inbox attachment deduplication conversation thread labels search sync
---
In a [messenger](design-chat.html) all people use our service. Mail is different: Anna is with us, Ben is with another company, and we do not control his server.

::stack Agree on this first
cols: | Our choice
{plain} Send and receive | Also to and from every other mail service
{plain} Files | Up to 25 MB per mail
{plain} Lists | Inbox, sent, labels, conversations
{plain} Search | All mails of many years, in a second
{hot} The iron rule | A mail we have accepted is never lost
::

> ex: The post office|You put a letter into the box and walk away. The post office drives to another town. If nobody is at home, they come back tomorrow. After a few days the letter returns to you with a note.

## Rough numbers
::steps Five times more comes in than goes out
Sent | 500 million people × 8 a day | 46,000 per second
Received | × 40 a day, much of it newsletters | 230,000 per second
Space | 75 KB each with files | 1.5 PB per day
Only the list rows | 500 bytes each | 10 TB per day
::

## How does a mail find Ben's server?
Every domain says in the [DNS](dns.html) which server takes its mail (**MX record**).

::flow Two companies, one road between them
Anna:c@0,0 | Our mail service:hl@1,0
DNS:db@1,1 | Ben's mail server:s@2,0
Ben:c@3,0
Anna > Our mail service
Our mail service > DNS: who takes mail for b.org?
Our mail service > Ben's mail server: SMTP
Ben's mail server > Ben
::

The two servers then talk in a very old, very simple language: **SMTP**. Each answer starts with a number.

::seq A polite talk between two servers
Our server | Ben's mail server
0>1: EHLO mail.a.com || "Hello, I am mail.a.com"
1+>0: 250 || "Fine, go on"
0>1: MAIL FROM anna@a.com
0>1: RCPT TO ben@b.org
1+>0: 250 || "Yes, Ben lives here"
0>1: DATA, then the whole mail
1: stores it safely
1+>0: 250 queued as 7F3A || "I have it. Now it is my job"
::

That last "250" is a promise. From now on the other server is responsible, and we may forget the mail.

## Sending: nobody waits
::flow Anna is finished after step 2
App:c@0,0 | Mail service:s@1,0 | Sent box:db@2,0
Sender:hl@1,1 | Line:q@2,1
Other server:s@0,1 | Later:q@1,2
App > Mail service: send
Mail service > Sent box: 1. store
Sent box > Line: 2. job
Line > Sender
Sender > Other server
Sender ~> Later: "not now"
Later ~> Line
::

::stack What the other server may answer
cols: Number | Meaning | We
{good} 250 | Taken | mark it as delivered
{warm} 4xx | Not now: too busy, box full | try again later
{hot} 5xx | Never: nobody with this name | write to Anna that it failed
::

::cells Each wait is longer than the one before
row Try: 1, 2, 3, 4, 5, 6, 7
row Wait: 0, 5 min, 30 min, 2 h, 8 h, 24 h, 48 h
note: After about three and a half days we give up and tell Anna
::

> tip: Our good name|Other services judge us by our addresses. If somebody sends rubbish through us, soon **all** our mails land in the rubbish. So we limit how much a new account may send, and newsletters go out from other addresses than private mails.

## Receiving: look first, then open the door
More than half of all mail in the world is rubbish. We stop it step by step, the cheapest check first.

::flow Every step throws some away
Other server:c@0,0 | Receiver:s@1,0 | Is the sender real?:p@2,0
Refused at once:x@1,1 | Virus, points:hl@2,1
Spam folder:bad@1,2 | Anna's inbox:ok@2,2
Other server > Receiver
Receiver > Refused at once: known bad address
Receiver > Is the sender real?
Is the sender real? > Virus, points
Virus, points > Spam folder: many points
Virus, points > Anna's inbox: few
::

### Is it really from the bank?
Anybody can write "bank.com" on an envelope. So the real bank puts three things into its DNS, and we look them up.

::stack Three checks
cols: Name | Question | Like
{plain} SPF | May this server send for bank.com? | a list of allowed postmen
{plain} DKIM | Is the signature right? | a seal that breaks if the letter was changed
{plain} DMARC | What if not? | "throw it away", or "put it into spam"
::

### Points for the rest
::tables Is this rubbish? From 8 points on, yes
[signs] what we see, points
First mail ever from this sender, +2
A link that shows one address and opens another, +4
Many people marked the same text as spam, +5 !hot
Anna has written to this person before, -6 !ok
::

In reality a learning program sets the points. It learns every time somebody presses "this is spam" or "this is not spam".

## One mail, three pieces
Most of the time Anna only looks at the **list**. So the list must be small and quick, and the heavy things lie elsewhere.

::flow Small things in the database, large ones in the store
New mail:c@0,1
Row, 0.5 KB:db@1,0 | Text, 25 KB:st@1,1 | File, 2 MB:st@1,2
Opening the inbox:c@2,0 | Opening one mail:c@2,1 | Pressing the file:c@2,2
New mail > Row, 0.5 KB
New mail > Text, 25 KB
New mail > File, 2 MB
Opening the inbox > Row, 0.5 KB
Opening one mail > Text, 25 KB
Pressing the file > File, 2 MB
::

::tables The key is person + time, newest first. One quick look gives the first page
[box] person, time, from, subject, read, text lies at
Anna, 10:42, Ben, Dinner on Friday?, no, t/7f3a !ok
Anna, 09:15, Shop, Your order is on its way, yes, t/11c0
Anna, 08:03, Cara, Photos, yes, t/90be
::

Somebody sends a file of 5 MB to 300 colleagues. We store it **once**, under the fingerprint ([hash](object-storage.html)) of its content.

::bars The same file for 300 people
A copy for each | 1,500 MB | 1500 | hot
One, and 300 pointers | 5 MB | 5 | good
::

A mail is not **in** a folder, it **has** labels: "inbox", "work", "holiday". "Archive" only takes the label "inbox" away. And a conversation? Every answer carries the number of the mail it answers, so we can hang them together.

## Phone and laptop agree
Anna reads a mail on the phone. The laptop should know it at once. So every box has a **diary** with counted lines.

::seq "What is new since line 815?"
Phone | Mail service | Laptop
0>1: mail 7f3a is read
1: line 816: 7f3a read
1>2: something is new
2>1: I know up to 815
1+>2: 816: 7f3a is read
wait 2: asleep for two days
2>1: I know up to 816
1+>2: 817 to 860
::

If a laptop was away for a year and the old lines are gone, it simply loads the lists again.

## Finding a mail from years ago
Everybody only searches in the **own** mails. So we do not build one giant index, but keep everything of one person together.

::flow One question goes to one machine. Shard 13 is not even asked
Anna:c@0,0 | Search service:s@1,0 | Shard 12, Anna's words:hl@2,0
New mail:c@0,1 | Indexer:w@1,1 | Shard 13:db@2,1
Anna > Search service: from Ben, "ticket"
Search service > Shard 12, Anna's words
New mail > Indexer
Indexer > Shard 12, Anna's words
::

Inside, it is a normal [inverted index](search.html): the word "ticket" points to mails 11, 90 and 407. New mails are in the index after a few seconds.

## The whole picture
::flow Above, mails come in. Below, they go out
Other servers#1:c@0,0 | Receiver, checks:hl@1,0 | Line (Kafka):q@2,0 | Indexer:w@3,0
Apps:c@0,1 | Mail service:s@1,1 | Rows:db@2,1 | Search index:db@3,1
Other servers#2:c@0,2 | Sender:w@1,2 | Texts, files:st@2,2
Other servers#1 > Receiver, checks
Receiver, checks > Line (Kafka)
Line (Kafka) > Rows
Line (Kafka) > Indexer
Indexer > Search index
Apps <> Mail service
Mail service > Rows
Mail service > Texts, files
Mail service > Sender
Sender > Other servers#2
::

## When something fails
| What breaks | What happens |
|---|---|
| Our receiver is down | The other servers keep the mail and try again for days. Nothing is lost |
| Between "stored" and "250" | The other server sends the mail again. Each mail has its own number, so the second one is recognised |
| The search | Reading and sending go on. The indexer catches up later |
| A whole data centre | Rows and texts have copies in another city, which takes over |

## The official words
| They say | It means |
| **SMTP, IMAP** | How mail is sent on, and how it is read |
| **Attachment deduplication** | A file sent to a hundred people is stored once |

!! "Sending is asynchronous: store in Sent, queue a job, retry 4xx answers with growing waits for days, and return a bounce on 5xx."
!! "Before I answer 250 the mail is stored on several machines, because from then on it is my responsibility."
!! "Metadata rows are partitioned by user and sorted by time, bodies and attachments are in the object store, attachments once per content hash."

?? What does "250" at the end of the SMTP talk mean?
The other server has stored the mail safely and is now responsible for it.
?? Ben's server is switched off. What happens to Anna's mail?
It waits in our line and is tried again after 5 minutes, 30 minutes, 2 hours and so on, for about three days. Then Anna gets a note.
?? How do we see that a mail from "bank.com" is false?
The bank's DNS says which servers may send (SPF) and holds the key for its signature (DKIM). DMARC says what to do if this does not fit.
?? Why are the texts not in the same table as the inbox list?
The list is opened all the time and must be small. The heavy texts are only needed when a mail is opened.
?? Why is the search quick, although there are billions of mails?
All words of one person lie on one machine. Only this small part is searched.
