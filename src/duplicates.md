title: The same thing twice: duplicates
sum: Why everything arrives twice sooner or later, and six ways to make the second time harmless. From one bus ticket to billions of web pages and identical files.
words: deduplication duplicates idempotent idempotency key unique constraint upsert at-least-once at-most-once processed messages table redis set nx expiry bloom filter content hash sha-256 chunk content-defined chunking rolling hash reference count normalisation canonical url simhash near duplicates kafka idempotent producer exactly once
---
Ben buys a bus ticket with the phone. He presses "Buy". The circle turns and turns. Then: "No connection". Did it work? He does not know. He presses again.

::seq Two tickets, although nobody made a mistake
Ben | Ticket server | Database
0>1: buy
1>2: new ticket 501
1x>0: here is your ticket || the answer gets lost
wait 0: no connection
0>1: buy
1=>2: new ticket 502
1+>0: here is your ticket
::

The phone cannot know if the **question** or the **answer** was lost. So trying again is right. And that means:

> tip: The most important sentence|You cannot stop things from arriving twice. You can only make sure that the **second time does nothing**.

::stack Where do the doubles come from?
cols: From | How
{hot} The network | The answer is lost, the app asks again
{warm} A [queue](delivery-semantics.html) | The worker dies after the work, but before saying "done". So the queue gives it out again
{plain} People | Double click, page loaded again, the back button
::

A queue could promise "at most once" instead. Then there are no doubles, but sometimes something is **lost**. Nearly always that is worse.

## Way 1: say it so that twice does no harm
::stack Do it twice: is the result the same?
cols: Order to the database | Twice? | Why
{good} Set the state to "sent" | Fine | It is "sent" afterwards, however often
{good} Delete ticket 501 | Fine | Gone is gone
{hot} Add 10 euros | Bad | Then there are 20 more
{hot} Put in a new row | Bad | Then there are two rows
::

Often you can say it in another way: not "add 10", but "the balance is now 60". Not "put in", but "put in, or change it if it is there" (*upsert*). More in [idempotency](idempotency.html).

## Way 2: a key for each wish
The app invents a random number as soon as Ben presses "Buy", and sends **the same one** when it tries again.

::seq The second time, only the old answer comes
Ben | Ticket server
0>1: buy, key 7f3a
1: 7f3a is new. Sell ticket 501
1x>0: here is 501
0>1: buy, key 7f3a
1+: 7f3a is known. Do nothing
1+>0: here is 501
::

::stack What the server finds under the key
cols: It finds | It does
{good} Nothing | Write the key down as "in work" and begin
{warm} "In work" | Somebody is already doing it. Wait, or say 409: come back soon
{ip} "Done", same content | Send the stored answer again
{hot} "Done", but other content | A mistake in the app. Refuse it
::

- **New wish, new key.** Two tickets for two people need two keys.
- Keep the keys for a day or so. Nobody tries again after a week.

## Way 3: the database says no
Two clicks reach two servers in the same thousandth of a second. Looking first and then writing does not help, because **both look before one of them writes**:

::seq Both see nothing
Server A | Database | Server B
0>1: is there a ticket for order 88?
2>1: is there a ticket for order 88?
1>0: no
1>2: no
0=>1: put it in
2=>1: put it in
1!: two tickets
::

So give the rule to the database. It lets only one in, always:

```
CREATE TABLE tickets (
  id        BIGINT PRIMARY KEY,
  order_id  BIGINT UNIQUE,
  person    TEXT
);
```

::seq With the rule UNIQUE
Server A | Database | Server B
0>1: put in, order 88
2>1: put in, order 88
1+>0: done
1=>2: refused, 88 exists
2: fine, it is sold already
::

A rule may also cover two columns: `UNIQUE (person, concert)` means one registration per person and concert. Or only some rows: one *active* account per mail address.

### Both in one go
The key and the ticket must be written in **one** [transaction](transactions.html):

::cells What if the server dies in between?
row Two steps: ticket saved:ok, dies here:hot, key missing:hot
row One transaction: ticket and key:ok, dies here:hot, both are there:ok
note: Above, the next try finds no key and sells a second ticket.
::

## Way 4: messages from a queue
Every message has a number. The worker keeps a list of the numbers that it has done, and writes the number **together with** the result.

::seq The worker dies, and it does not matter
Queue | Worker | Database
0>1: message 640
1>2: balance 60 + number 640 || one transaction
1!: dies before "done"
0>1: message 640 again
1>2: balance 60 + number 640
2=>1: 640 is there already
1+>0: done
::

Kafka removes some doubles by itself: those that come from sending twice. But as soon as your worker writes **into another system**, you need your own list.

## Things outside your house
A card payment or a mail cannot be part of your transaction.

- **Payment company:** give it your own key, for example the order number. It then knows your second try by itself.
- **Mail:** most mail services know no keys. So you must choose:

::stack Which mistake is smaller?
cols: Order of steps | If it dies in between | So
{warm} Write "sent", then send | Nobody gets a mail | A mail is **missing**
{good} Send, then write "sent" | Next time it is sent again | A mail comes **twice**
::

For most mails, twice is better than never.

## Way 5: billions of things
A list of all numbers forever? Too large. Two ways out:

**Only remember for a while.** Doubles come within minutes or hours, not after months. Redis can do it in **one** command, "only if it is not there":

```
SET seen:640 1 NX EX 86400
```

`NX` = only if it is new, `EX 86400` = forget it after a day. Do not split this into "look" and "write", or two workers get through together. And if a worker can die: first remember for 5 minutes only, and make it a day when the work is done.

**A small table with a little uncertainty.** A [Bloom filter](bloom-filter.html) says either "surely new" or "probably seen".

::bars Remember 2 billion web addresses
Full list, 60 bytes each | 120 GB | 120 | hot
Bloom filter, 10 bits each | 2.5 GB | 2.5 | good
::

About 1 of 100 new pages is wrongly called "seen" and is left out. For a [web crawler](design-web-crawler.html) that is fine. For money it is not. But you can put it **in front of** the exact list: only "probably seen" has to be looked up.

## Way 6: the same content, another name
Anna uploads `beach.mp4`. Ben uploads `holiday.mp4`. It is the same film. The numbers are different, so look at the **content**:

::flow One film, stored once
beach.mp4:p@0,0 | holiday.mp4:p@0,1 | SHA-256:hl@1,0 | a91c...:db@2,0
beach.mp4 > SHA-256
holiday.mp4 > SHA-256
SHA-256 > a91c...: same result
::

::tables Two kinds of rows
[content] hash, size, used by
a91c, 80 MB, 2
[files] owner, name, hash
Anna, beach.mp4, a91c
Ben, holiday.mp4, a91c
op delete the content only at "used by" 0
::

### Also for parts of files
You add one word on page 1 of a long document. What must be sent again?

::cells A new word (red) at the beginning
row Before: AAAA, BBBB, CCCC, DDDD
row Always 4 long: xAAA:hot, ABBB:hot, BCCC:hot, CDDD:hot, D:hot
row Cut by content: xAAAA:hot, BBBB:ok, CCCC:ok, DDDD:ok
note: With fixed lengths everything moves by one. If the content decides where to cut, only one part is new.
::

> warn: Locked with everybody's own key?|Then the same film looks different for each person, and nothing can be shared. Either your own key, or stored once. Not both.

### Written in another way
These are the same page. Before you compare, bring all into **one form**:

::flow Three addresses, one page
Shop.com/Shoes/:p@0,0 | shop.com/shoes?utm=mail:p@0,1 | shop.com/shoes:p@0,2 | Make it one form:hl@1,1 | shop.com/shoes#1:ok@2,1
Shop.com/Shoes/ > Make it one form
shop.com/shoes?utm=mail > Make it one form
shop.com/shoes > Make it one form
Make it one form > shop.com/shoes#1
::

And pages that are only **nearly** the same (one other date at the top)? SHA-256 gives a totally different number. For this there are special fingerprints, SimHash and [MinHash](minhash.html), which stay similar when the text is similar.

## The official words
| They say | It means |
| **Deduplication window** | How long the seen numbers are remembered |
| **Content defined chunking (rolling hash)** | Cuts a file where its content says so, not every 4 MB |
| **Reference count** | How many still use this piece |
| **Canonical URL (normalisation)** | Many ways to write one address become one |
| **Near duplicate** | Almost the same. SimHash or MinHash finds it |
| **Effectively once** | It may come twice, but it counts once |

## In the interview
::steps Say it in this order
Where from? | Network, queue, people
How bad? | A double payment is serious, a double view is not
The wish | A key from the app
The safety net | A UNIQUE rule, all in one transaction
Messages | Numbers that are done
Very many | Remember for a day, Bloom filter, hash of the content
::

!! Retries and at-least-once delivery mean duplicates are normal, so I make the handlers idempotent instead of trying to prevent duplicates.
!! The client sends an idempotency key, and I store the key and the order in the same transaction, with a unique constraint as the final guard.
!! For payments I pass my own key on to the provider. For emails I accept a rare duplicate rather than a missing one.

?? Why does "first look, then put in" not stop two tickets?
Two servers can both look before one of them writes. Only a rule in the database is safe.
?? When does the app make a new key, and when does it use the old one?
A new wish gets a new key. Trying the same wish again uses the same key.
?? Why must the message number be written in the same transaction as the result?
Otherwise the worker can die in between, and then the number and the result do not fit together.
?? When is a Bloom filter not allowed?
When a wrong "seen" does harm, for example with payments.
?? Anna and Ben upload the same film with different names. How do you notice?
Calculate a hash of the content. The same content gives the same hash.
