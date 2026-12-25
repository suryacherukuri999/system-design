title: Merkle tree: where do two copies differ?
sum: Hashes of hashes, up to a single one. How two machines find one different row among a billion with a few hundred bytes, and how a proof works.
words: merkle tree hash tree root hash leaf anti-entropy repair cassandra dynamo replica synchronisation merkle proof audit path git commit bitcoin certificate transparency ipfs sibling hash integrity checksum odd node
---
Two machines each hold a copy of the same billion rows. One was switched off for an hour. Are the copies still equal? If not, **which** rows are different?

::stack Two simple ideas, both bad
cols: Idea | Problem
{hot} Send all rows and compare | 100 GB over the network, for perhaps 5 different rows
{hot} One [hash](checksums.html) over everything | 32 bytes, but it only says "not equal". Where?
{good} Something in between | A tree of hashes
::

> ex: Two long books|Two people have the same thick book, but one page may be printed wrongly. They compare: "Is the check number of part 1 equal? Yes. Of part 2? No. Chapter 5? Equal. Chapter 6? No." After a few questions they know the page.

## How it is built
::steps From below to the top
Cut the data into blocks | for example 1,000 rows each | 4 blocks here
Hash each block | the leaves | h1, h2, h3, h4
Put two together and hash again | hash(h1 + h2), hash(h3 + h4) | h12, h34
Until one is left | hash(h12 + h34) | the root
::

::tree Every node is the hash of its two children
[root]
  [h12]
    [h1: rows 1 to 1000]
    [h2: rows 1001 to 2000]
  [h34]
    [h3: rows 2001 to 3000]
    [h4: rows 3001 to 4000]
::

If the number of blocks is odd, the last one is simply taken twice, or carried up one floor alone. All must do it the same way.

### One small change is seen at the top
Somebody changes one letter in row 2500. Then h3 changes, so h34 changes, so the root changes. All others stay the same.

::tree Only the way from the leaf to the top changes
[root]*
  [h12]
    [h1]
    [h2]
  [h34]*
    [h3]*
    [h4]
::

So **one** number, the root, stands for all the data. Equal roots: everything is equal, down to the last letter.

## Comparing two copies
::seq From the top down, only where it differs
Machine A | Machine B
0>1: my root is 7f3a
1=>0: mine is 91c2, so not equal
0>1: left is b04e, right is 5d11
1: left is equal: done with it. Right is not
0>1: under the right: h3 = 88aa, h4 = 20fe
1: h4 is equal, h3 is not
1>0: please send me block 3
0+>1: 1,000 rows
::

::bars To find one different block of a million (1 GB of data)
Send everything | 1 GB | 1000 | hot
Send all block hashes | 32 MB | 32
Merkle tree | about 1.3 KB | 0.5 | good
::

A million blocks make a tree with 20 floors. Two hashes per floor are 40 hashes. That is all.

If many blocks differ, more branches must be followed. If **everything** differs, the tree brings nothing.

## Keeping it up to date
When a row changes, its block must be hashed again, and then one hash on each floor: 20 for a million blocks. For very many writes per second that is still too much work. So many systems build the tree only when they want to compare, or freshen it up in the background.

## In databases with many copies
Cassandra and similar ones keep each row on three machines. Sometimes one misses a write. Every few days they compare:

::flow Repair in Cassandra
Copy A: builds its tree:db@0,0 | Compare:hl@1,0 | Copy B: builds its tree:db@2,0
Send only different rows:ok@1,1
Copy A: builds its tree > Compare
Copy B: builds its tree > Compare
Compare +> Send only different rows
::

There is not one tree for all data but one for each **range** of keys ([ring](consistent-hashing.html)), so that a new machine does not change all trees. This quiet repairing is called *anti-entropy* ([more](replication.html)).

### How large is a leaf?
::stack A choice
cols: Leaf | Good | Bad
{plain} 1 row | You find exactly the row | The tree is as large as the data
{good} 1,000 rows | A small tree | For one wrong row 1,000 are sent
{plain} 1 million rows | A tiny tree | Much is sent for nothing
::

And building a tree means **reading everything once**. On a database with 5 TB that takes hours, so it is done at night and piece by piece.

## A proof with very few numbers
The second great use: "Is my payment really in this list of 4,000?" You only know the root, from somebody you trust. You do **not** have to download the list.

::tree To prove h3 you only need the two green ones
[root]*
  [h12]
    [h1]~
    [h2]~
  [h34]*
    [h3]*
    [h4]
::

::steps The check
I calculate h3 | from my own payment | mine
I get h4 | together: hash(h3 + h4) = h34 | 1 hash received
I get h12 | together: hash(h12 + h34) = root? | 1 hash received
Equal to the root I trust? | then my payment is in the list | proven
::

For 4,000 payments that is 12 hashes, about 400 bytes. And nobody can cheat: for a false payment they would have to find other data with the same hash, which nobody can.

## Who uses it?
- **Git:** each commit is a hash over a tree of folders and files. Two folders with the same hash are equal, so Git does not even open them.
- **Bitcoin:** each block has the root of all its payments. A phone checks a payment without storing the whole chain.
- **The list of all [certificates](https-tls.html)** in the world: browsers can check that a certificate was really made public.
- **File systems and file sharing** (ZFS, BitTorrent, IPFS): which piece arrived damaged?

::stack Which tool for the check?
cols: Tool | Answers
{plain} One checksum | "Is it equal?" Yes or no
{plain} A list of block checksums | "Which block differs?", but the whole list must be sent
{good} Merkle tree | "Which block differs?" with few messages, and short proofs
{tcp} [Bloom filter](bloom-filter.html) | "Is it perhaps in there?" No proof, sometimes wrong
::

## The official words
| They say | It means |
| **Root hash** | One short number for everything below |
| **Merkle proof (audit path)** | The few neighbours that prove a block belongs to it |
| **Data synchronisation** | Sending only the blocks that differ |
| **Data integrity** | Nothing was changed |
| **Git, Dynamo, Bitcoin** | Three that use it |

!! A Merkle tree hashes the blocks, then the hashes, up to one root. Equal roots mean equal data.
!! To find a difference I go down only where the hashes differ. For a million blocks that is about 40 hashes.
!! It also gives short proofs: with a few hashes beside the path I can show that something belongs to the root.

?? Why is one hash over all data not enough?
It only tells you that something is different, not where.
?? One row changes. How many hashes change in a tree with a million leaves?
Only those on the way to the top, about 20.
?? When does a Merkle tree bring nothing?
When nearly everything is different. Then all branches must be followed.
?? What decides how large a leaf should be?
Small leaves find differences exactly but make a large tree. Large leaves make a small tree but send more rows for one difference.
?? What do you need to prove that a payment is in a list?
The payment, the hashes beside its way to the top, and a root you trust.
