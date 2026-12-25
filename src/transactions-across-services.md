title: All or nothing, across several services
sum: When one action needs three services with three databases, and the third says no. How to avoid it, how to undo it, how to reserve first, and how nothing gets forgotten.
words: distributed transaction across services partial failure atomic two-phase commit 2pc coordinator prepare saga compensating action compensation choreography orchestration orchestrator temporal step functions pending confirmed try confirm cancel tcc reservation hold expiry dual write transactional outbox cdc debezium idempotency key dead letter shard key local transaction
---
Anna and Ben want to get married on 12 June. Through one website they book a hall, a band and a cake. Three firms, three databases.

::flow Half a wedding
Website:s@0,1 | Hall:ok@1,0 | Band:ok@1,1 | Cake:bad@1,2
Website +> Hall: booked
Website +> Band: booked
Website => Cake: 12 June is full
::

In **one** database this would be easy: a [transaction](transactions.html), all or nothing. Here nobody is above the three. So some steps have worked and others have not. That is called a *partial failure*.

And sometimes it is even less clear:

::stack The cake firm does not answer. What does that mean?
cols: Perhaps | Then
{plain} The question got lost | Nothing is booked
{hot} The **answer** got lost | The cake is booked, and we do not know it
{warm} It is just slow | It will be booked in ten seconds
::

You cannot tell these three apart. All that follows is about living with this.

## First question: must it be several places?
The best solution is not to have the problem. What always changes together should live **together**:

- An order and its lines belong in one service, not in two.
- Many [shards](sharding.html)? Split by customer. Then all rows of a customer lie on the same machine, and a normal transaction is enough.

::cells Split by customer
row Shard 1: Anna:ok, Anna's order 1:ok, Anna's order 2:ok
row Shard 2: Cara:cool, Cara's order 1:cool
note: Nearly everything stays inside one row. Only "Anna sends money to Cara" touches both.
::

## Way 1: one leader asks all (2PC)
::seq First ask, then decide
Leader | Hall | Cake
0>1: can you do it?
0>2: can you do it?
1: locks 12 June
2: locks 12 June
1+>0: yes, I promise
2+>0: yes, I promise
0>1: do it
0>2: do it
::

Really all or nothing. But look at the price:

::stack What it costs
cols: The catch | Because
{hot} Everybody holds locks | Until all have answered, nobody else can book 12 June
{hot} The leader dies after "yes" | Those who promised may not go back and may not go on. They **wait**
{warm} All must be there | One missing, and nothing works
{warm} All must know the method | A payment company or a baker does not
::

So it lives mostly **inside** databases. Between firms or services it is rare. Details: [two-phase commit](two-phase-commit.html).

## Way 2: go step by step, and undo (saga)
Each step is a small, finished booking. And for each step you know from the beginning how to **take it back**.

::flow The cake says no, so go back
Book hall:ok@0,0 | Book band:ok@1,0 | Book cake:bad@2,0 | Cancel band:s@1,1 | Cancel hall:s@0,1
Book hall > Book band
Book band > Book cake
Book cake => Cancel band: full
Cancel band > Cancel hall
::

- Undo in the **opposite order**.
- Undo does not mean "it never happened". If money was taken, it is **paid back**. Both lines stay in the books.

### Who gives the orders?
::stack Dance or conductor?
cols: Point | Dance: each listens to the one before | Conductor: one gives the orders
{plain} Where is the plan? | A bit in each service | In one place
{good} Good for | Two or three simple steps | Many steps, many "what if"
{warm} Where does it stand now? | Hard to see | One look into the notes
{plain} If it stops in the middle | Each one must notice it itself | The conductor reads its notes and goes on
::

The conductor writes down each finished step. Ready made programs for this are Temporal and AWS Step Functions. Pictures of both: [saga](saga.html).

## Three traps
### Trap 1: others see the half
After step 1 the hall is really booked, although the wedding may still fail. So give it an honest name:

::flow The state says what you may rely on
pending:q@0,0 | confirmed:ok@2,0 | cancelled:bad@2,1
pending +> confirmed: all three said yes
pending => cancelled: one said no, all undone
::

While it says "pending", nobody prints invitations.

### Trap 2: undoing can fail too
::seq Try until it works, with the same key
Conductor | Band | People in the office
0x>1: cancel, key wed-12-band
wait 0: 1 minute
0>1: cancel, key wed-12-band
1+>0: cancelled
--- and if it never works
0=>2: please look at this one || a list for people, not silence
::

The **same key** each time, so that a second try does not pay back twice ([duplicates](duplicates.html)).

### Trap 3: some things cannot be undone
A mail that is sent stays sent. So sort the steps:

::cells First what is easy to undo, last what is impossible
row Step: 1 reserve hall, 2 reserve band, 3 take money, 4 send mail
row Undo: easy:ok, easy:ok, pay back:warm, impossible:hot
::

## Better still: reserve first
Do not book at once. Ask for a **reservation with an end time**:

::lanes Everything is held until it is sure
x: 12:00, 12:05, 12:10, 12:15
lane Hall :: 0-2 reserved until 12:15:warm; 2-3 booked:ok
lane Band :: 0-2 reserved until 12:15:warm; 2-3 booked:ok
lane Cake :: 0-1 asking; 1-2 reserved:warm; 2-3 booked:ok
::

- All said yes? Confirm all.
- One said no, or your program has died? You need do **nothing**. At 12:15 everything is free again by itself.

This is called *try, confirm, cancel*. You know it from tickets that are held for ten minutes, and from hotels that only block an amount on your card.

## The little hole: save AND tell
After each step a service wants to do two things: save it in its database, **and** tell the others.

::cells Dies in between
row Save, then tell: saved:ok, dies:hot, nobody hears of it:hot
row Tell, then save: told:ok, dies:hot, a booking that is not there:hot
row Together: saved + note:ok, dies:hot, note is sent later:ok
::

The third row is the [outbox](outbox.html): the message is written into a table of the **same database**, in the same transaction. A small helper reads the table and sends the messages. After a crash it may send one twice, so the receivers remember the numbers that they already know.

## Which one?
::stack Compare
cols: Point | Leader asks all (2PC) | Step by step (saga)
{plain} All or nothing? | Really, at every moment | In the end. In between you see halves
{plain} Locks | The whole time | Only inside each small step
{plain} Somebody dies | The others may be stuck | Read the notes, go on
{plain} Other firms | Hardly possible | Yes, if they can cancel
{good} Where? | Inside databases | Between services
::

## The official words
| They say | It means |
| **Coordinator, prepare phase** | The one who asks all, and the first question |
| **Choreography, orchestration** | Each reacts to the news, or one conductor tells them |
| **Compensating transaction** | The step that undoes an earlier one |
| **TCC (try, confirm, cancel)** | Reserve, then take it, or let it go |
| **Transactional outbox** | The change and the news in one transaction |
| **Dual write problem** | Saving in two places, and only one of them works |
| **CDC (Debezium)** | Reads the log of the database and sends the news |

## In the interview
::steps Say it in this order
Avoid | Could these data live in one database?
What can go wrong? | Step 3 fails after step 1 and 2
Choose | Between services: a saga. Say how each step is undone
Order | What cannot be undone comes last
Scarce things | Reserve with an end time
Nothing forgotten | Outbox, and keys against doubles
::

!! There is no transaction across these three services, so I use a saga: each step commits locally and has a compensating action.
!! I put steps that cannot be undone, like sending the email, at the very end, and mark the booking as pending until then.
!! An orchestrator stores the progress, so after a crash it resumes where it stopped, and every step carries an idempotency key.

?? The cake firm does not answer. Why may you not simply say "it failed"?
Perhaps it has booked the cake and only the answer was lost. Ask again with the same key.
?? What does a compensating action do after a payment?
It pays the money back. The payment itself stays in the books.
?? Why is two-phase commit rarely used between services?
All hold locks and must be there. If the leader dies, those who promised are stuck. Other firms do not support it.
?? What is good about a reservation with an end time?
If something breaks in the middle, it is free again by itself. Nobody has to undo anything.
?? Which hole does the outbox close?
Saved but not told, or told but not saved. Both are written in one transaction.
