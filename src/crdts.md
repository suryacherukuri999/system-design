title: CRDTs: data that merge by themselves
sum: Two people change the same thing in two places, without asking each other, and in the end it is still equal everywhere. Counters, sets and texts that are built for this.
words: crdt conflict free replicated data type g-counter pn-counter lww register mv register g-set 2p-set or-set tombstone strong eventual consistency state based operation based delta commutative associative idempotent yjs automerge riak redis enterprise offline first
---
A like button runs in Dallas and in Paris. Both have 10 likes. In the same second two people in Dallas and one in Paris press it. Dallas has 12, Paris has 11. Now they exchange their numbers. Is the truth 12? 11? 23? It is 13, but **nobody can see that from the two numbers**.

::flow Two copies, both take writes
Dallas, 12:s@0,0 | Paris, 11:s@2,0
What is right?:bad@1,1
Dallas, 12 <> Paris, 11: line between continents
Dallas, 12 => What is right?
Paris, 11 => What is right?
::

> ex: Two shopping lists on the fridge|If each writes on their own sheet and at the end you simply take everything from both sheets, it never matters whose sheet you read first. The trick is not better reading. The trick is **how you write it down**.

A **CRDT** is a form of writing things down so that merging always works. No leader, no question, no lost change.

## What must a good merge be able to do?
::stack Three properties
cols: Property | In simple words | Example with "the larger one"
{tcp} Commutative | It does not matter who starts | max(3, 5) = max(5, 3)
{ip} Associative | It does not matter in which groups | max(max(1, 3), 5) = max(1, max(3, 5))
{app} Idempotent | Twice does no harm | max(5, 5) = 5
::

Then messages may come late, in the wrong order or twice. In the end all have the same. "Plus" is not enough: if the same message comes twice, you count twice.

## A counter that only grows
Each place has its **own** number and only changes that one. The total is the sum. Merging: take the larger one in each place.

::tables From 10 to 13
[Dallas] place, count
Dallas, 8 !ok
Paris, 4
[Paris] place, count
Dallas, 6
Paris, 5 !ok
op larger one in each line
[both] place, count
Dallas, 8 !ok
Paris, 5 !ok
::

At first both had Dallas 6 and Paris 4, together 10. Now 8 + 5 = 13. Right! And if the message comes a second time, nothing changes.

### And taking a like back?
If you simply made the number smaller, "the larger one wins" would undo it. So use **two** counters: one for plus, one for minus. Both only grow.

::cells Likes = everything in plus, less everything in minus
row Plus: Dallas 8:ok, Paris 5:ok
row Minus: Dallas 1:hot, Paris 0:hot
note: 13 minus 1 = 12
::

## One value: a name, a colour
- **The later one wins** (LWW): each change has a time stamp. Simple, but one change is lost without a word. Fine for "the background colour".
- **Keep both:** if two changes did not know of each other, both stay, and a person chooses. It works with [vector clocks](vector-clocks.html).

## A set: a shopping list
### Only adding
Merge = everything from both. Simple.

### Adding and removing
Paris removes "milk". Dallas still has it. When merging, "everything from both" brings the milk back. So you need to **remember that it was removed**:

::cells A list of things, and a list of removed things (tombstones)
row Added: milk, bread, eggs
row Removed: milk:hot
row You see: bread:ok, eggs:ok
::

But now you can never buy milk again. "Removed" wins for ever. The better form gives each adding its **own ticket**:

::seq Each "milk" has its own number (OR-set)
Dallas | Paris
--- both have milk #a1
1: remove milk, that is #a1
0: add milk again, #b7
0>1: there is #b7
1>0: #a1 is removed
0+>1: both have: milk #b7 || the new one stays
::

You can only remove what you have **seen**. Paris did not know of #b7, so it stays. That is what people expect.

## Text
Each letter gets its own name that never changes, and says behind which other letter it stands. So "position 5" is never wrong, no matter what others type in front.

::cells Each letter has a name
row Letter: H:cool, A:cool, T:cool, S:ok
row Name: a1, a2, a3, b1
row Stands behind: start, a1, a2, a3
::

This is how **Yjs** and **Automerge** work, the two best-known libraries. The other way for texts is [operational transformation](operational-transformation.html).

## What is sent?
::stack Three forms
cols: | What goes over the line | Needs
{tcp} State | Everything, each time | Nothing. Lost or double messages do no harm
{ip} Operation | Only "plus 1", "add milk #b7" | Each one must arrive **exactly once**
{good} Delta | Only the changed part of the state | The best of both. Used most
::

## What they cannot do
::flow Two correct changes, one wrong result
Dallas, sells 1:ok@0,0 | Paris, sells 1:ok@0,1
Stock was 1:db@1,0 | After merging: stock is -1:bad@2,0
Dallas, sells 1 > Stock was 1
Paris, sells 1 > Stock was 1
Stock was 1 => After merging: stock is -1
::

- **Rules over everything** ("never below 0", "this name only once") need somebody who asks the others **before**. A CRDT never asks.
- **Rubbish:** removed things leave a mark behind. A text of 10 pages can have a history of 100.
- **All equal is not the same as right:** two people correct the same sentence, and both corrections stand there, one behind the other. All see the same nonsense.

## When?
**Yes:** apps that work without a network, common texts and drawings, counters, carts, several regions that all accept writes.
**No:** money, stock, seats, unique names. There you need [one place that decides](consistency-models.html).

Ready to use: Redis Enterprise and Riak (databases), Yjs and Automerge (for web apps).

## The official words
| They say | It means |
| **Strong eventual consistency** | Same changes seen, same state, in any order |
| **G counter, PN counter** | Only up, or up and down |
| **LWW register, MV register** | The last one wins, or both are kept |
| **G set, 2P set, OR set** | Only add, remove for ever, or add again after removing |
| **State based, operation based** | Send everything, or only the change |

!! A CRDT is a data type whose merge gives the same result in any order, even if messages arrive twice.
!! For a counter each replica counts for itself, and merging takes the larger number per replica.
!! They cannot protect rules like "stock never below zero", because no replica asks the others first.
?? Dallas has (D 5, P 2), Paris has (D 3, P 6). What is the count after merging?
D 5 and P 6, so 11.
?? Why is adding the two totals wrong?
The common part would be counted twice.
?? Why does a removed thing need a mark?
Otherwise the other copy, which still has it, would bring it back.
?? What is special about the OR-set?
Each adding has its own ticket. Removing hits only the tickets you have seen, so a new adding at the same time survives.
?? Would you use a CRDT for seats in a cinema?
No. Two copies could sell the same seat. That needs one place that decides.
