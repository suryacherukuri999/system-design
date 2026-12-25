title: Erasure coding: safe without three copies
sum: Add a few clever extra pieces, and a lost one can be calculated back. Half the disk space of three copies, and even safer. The idea explained with small sums.
words: erasure coding reed solomon parity xor k m data chunks parity chunks replication overhead durability repair cost degraded read lrc local reconstruction raid failure domain
---
Three copies of everything means: for 100 PB of photos you buy disks for 300 PB. That is a lot of money for photos that hardly anybody looks at. **Erasure coding** gives the same safety, or more, with half the space.

> ex: The forgotten number|You write down three numbers: 5, 9 and 4. And their sum: 18. Next week the paper is torn, and the 9 is gone. No problem: 18 − 5 − 4 = 9. You did not need a copy of every number. One **extra** number was enough.

## The simplest form: one extra piece
::cells One piece is lost and calculated back
row Stored: 5, 9, 4, sum 18:ok
row Lost: 5, ?:hot, 4, sum 18:ok
row Back: 5, 9:ok, 4, 18 - 5 - 4 = 9:warm
::

Computers use XOR instead of plus (it is quicker and the numbers do not grow), but the idea is the same. This is how a RAID 5 disk box works. And it survives **one** loss.

## Two losses: two extra pieces
With two unknown numbers one equation is not enough. So we store a second, different sum, in which each place counts differently: 1 × 5 + 2 × 9 + 3 × 4 = 35.

::steps The 9 and the 4 are both lost
From the first sum | ? + ? = 18 − 5 = 13
From the second sum | 2 × ? + 3 × ? = 35 − 5 = 30
Take away two times the first | 30 − 26 = 4. That is the last number
Put it back | 13 − 4 = 9. That is the other one
::

Two equations, two unknown numbers: school mathematics. The real method is called **Reed-Solomon**. It uses a special kind of counting where all numbers fit into one byte, but it does exactly this. It is also in QR codes and on DVDs: a scratched one can still be read.

## k and m
A file is cut into **k** pieces, and **m** extra pieces are calculated. **Any** k of all the pieces are enough to get the file back.

::flow 6 + 3: cut, calculate, spread
File, 6 MB:c@0,0 | 6 data pieces^1 MB each:s@1,0 | 9 pieces on^9 machines:ok@2,0
3 extra pieces^1 MB each:hl@1,1
File, 6 MB > 6 data pieces^1 MB each: cut
6 data pieces^1 MB each > 3 extra pieces^1 MB each: calculate
6 data pieces^1 MB each > 9 pieces on^9 machines
3 extra pieces^1 MB each > 9 pieces on^9 machines
::

::cells Any three may be lost
row Machines: D1:ok, D2:hot, D3:ok, D4:ok, D5:hot, D6:ok, P1:cool, P2:hot, P3:cool
note: red ones are dead. Six are left, and six are enough
::

## Compared with copies
::stack For 100 PB of data
cols: Way | Disk space | How many may die?
{hot} 3 copies | 300 PB | 2
{eth} 4 + 2 | 150 PB | 2
{good} **6 + 3** | **150 PB** | **3**
{tcp} 10 + 4 | 140 PB | 4
::

Half the space, and still one more loss is allowed. So why does not everybody do it?

## The price
### Repair is expensive
With copies, a lost piece is copied once from another machine. With 6 + 3, **six** pieces must be read and calculated, to get **one** back.

::bars Read over the network to repair a dead disk of 10 TB
From a copy | 10 TB | 10 | good
With 6 + 3 | 60 TB | 60 | hot
With 10 + 4 | 100 TB | 100 | hot
::

### Reading while a piece is missing
Normally reading is as cheap as always: the six data pieces are just the file, cut up. But if one is missing, five others and an extra piece are fetched and calculated. This takes longer.

### Small files
A file of 6 KB cut into nine pieces of 1 KB on nine disks: nine disk accesses for almost nothing. So small ones are first packed together into large blocks, or simply copied.

## A clever middle way: local groups
Most of the time only **one** piece is lost. So make small groups, each with its own extra piece, plus two for all.

::flow 12 data pieces in two groups
Group A^6 data pieces:s@0,0 | Extra A:ok@1,0
Group B^6 data pieces:s@0,1 | Extra B:ok@1,1
2 extra pieces^for all 12:hl@2,0
Group A^6 data pieces > Extra A
Group B^6 data pieces > Extra B
Extra A -- 2 extra pieces^for all 12
Extra B -- 2 extra pieces^for all 12
::

::bars Pieces to read when one is lost, 12 data pieces
One large group (12 + 4) | 12 | 12 | hot
Local groups (12 + 2 + 2) | 6 | 6 | good
::

Same space, half the repair work. In exchange, some very unlucky combinations of four lost pieces cannot be repaired. Large clouds use this.

## Where to put the pieces?
Nine pieces on nine disks **in one cupboard** do not help when the cupboard loses its power. Spread them over racks, and best over buildings:

::flow Three buildings, three pieces in each
D1 D2 D3:s@0,0 | D4 D5 D6:s@1,0 | P1 P2 P3:hl@2,0
zone Building 1@0,0,0,0
zone Building 2@1,0,1,0
zone Building 3@2,0,2,0
::

One whole building may burn: six pieces are left, exactly enough.

## Copies or coding?
| | Three copies | Erasure coding |
| New and often read | **Yes** | |
| Old, large, rarely read | | **Yes** |
| Tiny files | **Yes** | |
| Database files that change all the time | **Yes** | |
| Backups, films, photos | | **Yes** |

Many systems do both: new data gets three copies, and after some weeks a job in the night turns it into coded pieces.

## The official words
| They say | It means |
| **Data chunk, parity chunk** | A piece of the file, and a piece that was calculated |
| **Storage overhead** | How much space you need for each byte of the file |
| **Durability** | How sure it is that nothing gets lost |
| **Reconstruction** | Working out a lost piece from the others |
| **Degraded read** | Reading while a piece is missing. It takes longer |
| **LRC (local reconstruction code)** | Extra pieces for small groups, so that a repair reads less |
| **Failure domain** | Things that break together, like one rack |

!! Cut into k pieces, add m extra ones, and any k of them bring the file back.
!! 6 + 3 needs 1.5 times the space and survives three losses. Three copies need 3 times and survive two.
!! The price is repair: many pieces must be read to rebuild one. So it is for large, cold data.
?? What does "any 6 of 9" mean?
It does not matter which three are lost. Every six that are left are enough.
?? How much disk space does 10 + 4 need for 1 TB?
1.4 TB, because 14 pieces are stored for 10.
?? Why is repair cheaper with full copies?
One copy is read once. With coding you must read k pieces and calculate.
?? Why do small files not fit?
Each would be cut into many tiny pieces on many disks, with one access for each.
?? What do local groups improve?
If only one piece is lost, only its small group must be read.
