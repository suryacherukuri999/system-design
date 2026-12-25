title: Cuckoo filter: a Bloom filter that can forget
sum: It stores tiny fingerprints instead of lamps, throws others out of the nest to make room, and can delete. How it works, and the one rule you must keep.
words: cuckoo filter fingerprint bucket two positions xor partial key cuckoo hashing kick eviction load factor delete false positive counting bloom filter comparison insertion failure
---
A [Bloom filter](bloom-filter.html) answers "surely not" or "maybe". But you cannot take anything out again. What if usernames become free again, sessions end, or products disappear? The filter gets fuller and fuller, and lies more and more often.

The usual ways out are clumsy: build the whole filter again each night, or take counters instead of bits and pay four times the memory. The **cuckoo filter** can delete, and it is often even smaller.

> ex: Coat numbers|The cloakroom does not remember your face. It hangs up a small ticket "42" on one of two hooks. When you leave, ticket 42 is taken down. Somebody else might also have had 42, but that is rare.

## Fingerprints instead of lamps
From each word a small number is calculated, for example with 8 or 12 bits: its **fingerprint**. Only this is stored, not the word.

::note From a word to a fingerprint
"anna@mail.com" || the word itself: 13 letters
fingerprint: 42 || 1 byte is stored
::

## A table with small nests
The table has many rows (**buckets**), and each one has room for 4 fingerprints. Each word may live in exactly **two** rows. Grey places are free:

::cells "anna" (42) is at home in row 1. The blue place in row 6 is also allowed
row Row 0: 17, 90, :dim, :dim
row Row 1: 42:ok, 8, 63, :dim
row Row 2: 5, :dim, :dim, :dim
row Row 3: 77, 31, 12, 50
row Row 4: :dim, :dim, :dim, :dim
row Row 5: 23, 9, :dim, :dim
row Row 6: 66, :cool, :dim, :dim
row Row 7: 70, 14, 2, :dim
::

- First row: calculated from the word.
- Second row: calculated from the first row **and the fingerprint**.

### Why from the fingerprint?
Later a fingerprint may have to move to its other row. But then the word is no longer known! Only the 42 is there. So the way to the other row must be possible with the 42 alone. A small trick does it (XOR, "either or"):

::flow The same calculation leads there and back
row 1:s@0,0 | row 6:s@2,0
row 1 <> row 6: XOR with hash of 42
::

`1 XOR 7 = 6`, and `6 XOR 7 = 1`. One formula for both directions.

## Adding: and the cuckoo
::steps Add a word
Is there room in the first row? | put the fingerprint there | finished
No. In the second row? | put it there | finished
Both full? | throw one out and take its place | the cuckoo
The one thrown out | goes to its own other row | perhaps throws out another one
::

The cuckoo is a bird that lays its egg into another bird's nest and pushes out what is there.

::seq "9" needs room, and two others move
New: 9 | Row 3 (full) | Row 5 | Row 0
0>1: I want to stay here
1: takes 9, throws out 31
1>2: 31 goes to its other row
2: is full too: takes 31, throws out 23
2+>3: 23 goes to its other row
3+: has room. All are at home
::

Usually that takes a few moves. But if the table is about **95%** full, it can go on and on. So after for example 500 moves it gives up: "I am full."

> note: The difference to Bloom|A Bloom filter always says yes and slowly gets worse. A cuckoo filter stays good, and then says honestly: no more room. So plan its size, or build a larger one.

## Asking
Calculate the fingerprint and both rows. Is it in one of them?

::flow At most two rows are looked at
"anna":c@0,0 | fingerprint 42:hl@1,0
row 1:s@2,0 | row 6:s@2,1
"anna" > fingerprint 42
fingerprint 42 > row 1
fingerprint 42 > row 6
::

- Not in both rows: **surely not there**.
- Found: **maybe**. Another word can have the same fingerprint and the same rows.

Always two rows, always 8 comparisons, no matter how full it is. That is quicker than a Bloom filter that looks at 7 different places in memory.

## How often is it wrong?
::stack A longer fingerprint, fewer false alarms
cols: Fingerprint | False alarms | Bits per thing
{plain} 8 bits | about 3% | 8.4
{good} 12 bits | about 0.2% | 12.6
{plain} 16 bits | about 0.01% | 16.8
::

::plot Bits per thing: where the lines cross
x: how good (bits)
y: bits per thing
xt: 0=10%, 1=1%, 2=0.1%, 3=0.01%
yt: 0, 5, 10, 15, 20
line Bloom [hot]: 0 4.8, 1 9.6, 2 14.4, 3 19.2
line Cuckoo [good]: 0 6.7, 1 10.2, 2 13.6, 3 17.1
::

So: if about 3% or more false alarms are fine, a Bloom filter is smaller. If you want it exact, the cuckoo filter is smaller.

## Taking out
Look into both rows. Is there a 42? Take **one** away. Done.

### The rule you must never break
Only take out what was really put in!

::seq What happens if you delete something that was never there
"zoe" (also 42) | Filter | "anna" (42)
2>1: add
0=>1: delete, but zoe was never added
1!: removes the 42 of anna
2>1: is anna there?
1=>2: surely not
--- Now "surely not" is wrong. The most important promise is broken
::

So first ask the real database whether the thing exists, and delete it from the filter only then.

And the same word added many times takes up a place each time. Two rows with 4 places: after 8 times they are full.

## Which one do I take?
::stack Side by side
cols: | [Bloom](bloom-filter.html) | Counting Bloom | Cuckoo
{plain} Delete | No | Yes | Yes
{plain} Memory at 1% | 10 bits | 40 bits | 10 bits
{plain} When it is full | Gets worse | Gets worse | Refuses
{plain} Looks at | 7 places | 7 places | 2 rows
{plain} Two filters into one | Very easy | Easy | Not simply
{good} Take it if | Things only come | Rarely | Things come **and go**
::

Good examples: usernames that become free again, entries of a [cache](caching.html) that run out, blocked addresses that are released after an hour.

Not good: when you need a list of the content, when "maybe" is not enough, or when you cannot be sure that only real things are deleted.

## The official words
| They say | It means |
| **Two buckets** | Each word has two possible places |
| **Kick (eviction)** | The one who sits there must move to its other place |
| **Load factor** | How full it is. It works up to about 95% |
| **Insertion failure** | Too full: after many moves there is still no place |
| **False positive** | Another word with the same few bits |

!! A cuckoo filter stores a small fingerprint in one of two rows. So it can also delete.
!! If both rows are full, it throws one out, and that one moves to its other row.
!! I only delete what was surely added, otherwise the promise "surely not" is broken.

?? What is a fingerprint?
A short number calculated from the word, for example 8 or 12 bits. Only this is stored.
?? How can a fingerprint find its other row without the word?
The other row is calculated from the present row and the fingerprint, and the formula works in both directions.
?? What happens when the table is 95% full?
Adding needs more and more moves and may fail. Then it says that it is full.
?? Why is deleting something unknown dangerous?
You may remove the fingerprint of another word, and then the filter says "surely not" about something that is there.
?? When is a Bloom filter the better choice?
When nothing is ever deleted, when 3% false alarms are fine, or when many filters must be put together.
