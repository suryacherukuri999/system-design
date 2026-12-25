title: MinHash: which texts are nearly the same?
sum: Finding copies among a million articles without comparing each with each. Shingles, the smallest hash, short signatures, and bands.
words: minhash jaccard similarity shingles near duplicate detection signature locality sensitive hashing lsh bands rows candidate pairs deduplication plagiarism recommendation training data s-curve set similarity simhash
---
A news page collects a million articles a day. Many are the **same** story with another headline, one sentence more, or a small correction. The readers should see it only once. How do you find "nearly the same"?

A normal [hash](consistent-hashing.html) does not help: change one comma and everything is different.

## How similar are two sets?
Take two shopping baskets. Count what is in **both**, and divide by what there is **altogether**:

::cells 3 things in both, 5 altogether: 3 / 5 = 60%
row Basket A: tea:ok, bread:ok, milk:ok, eggs:cool, :gap
row Basket B: tea:ok, bread:ok, milk:ok, :gap, rice:warm
::

Nothing in common is 0%, exactly the same is 100%. This number is called **Jaccard similarity**.

### A text becomes a set
Cut the text into small overlapping pieces of, for example, 3 words (*shingles*):

::cells "the cat sat on the red mat"
row Piece 1: the:ok, cat:ok, sat:ok, on, the, red, mat
row Piece 2: the, cat:ok, sat:ok, on:ok, the, red, mat
row Piece 3: the, cat, sat:ok, on:ok, the:ok, red, mat
row Piece 4: the, cat, sat, on:ok, the:ok, red:ok, mat
row Piece 5: the, cat, sat, on, the:ok, red:ok, mat:ok
::

Two texts with many equal pieces are nearly the same text. Single words would not be enough: "dog bites man" and "man bites dog" have the same words.

## Two problems
::stack It works, but not for a million texts
cols: Problem | Number
{hot} The sets are large | 5,000 pieces per article, about 40 KB. For a million: 40 GB
{hot} There are far too many pairs | A million texts make 500 **billion** pairs
::

MinHash solves the first one, bands solve the second one.

## The trick: only the smallest
Give every thing a random number (a hash). Then keep only the **smallest** number of each basket.

::tables Hash function 1
[numbers] thing, number, in A, in B
bread, 3, yes, yes !ok
eggs, 5, yes, no
tea, 7, yes, yes
rice, 8, no, yes
milk, 9, yes, yes
::

Smallest of A: 3 (bread). Smallest of B: 3 (bread). **Equal!**

Now the surprise: the chance that both smallest numbers are equal is **exactly** the similarity, 60%.

> ex: Why?|Put all 5 things into one bag and draw one blindly: that is the smallest number. If it is bread, tea or milk, both baskets have it, so both have the same smallest. If it is eggs or rice, only one of them has it. 3 good cases out of 5: 60%.

### Once is only yes or no. So do it 100 times
Take 100 different hash functions. Each one gives one smallest number. These 100 numbers are the **signature** of the text.

::cells Five of the hundred numbers
row Text A: 3:ok, 2:hot, 14:ok, 7:ok, 21:hot
row Text B: 3:ok, 4:hot, 14:ok, 7:ok, 9:hot
note: 3 of 5 are equal, so about 60% similar
::

::bars What must be stored for one article
All pieces | 40 KB | 40 | hot
Signature with 100 numbers | 0.4 KB | 0.4 | good
::

With 100 numbers the guess is off by about 5 points: 60% may be shown as 55% or 65%. With 400 numbers it is only half of that.

## Not each with each
500 billion comparisons are still too many, even short ones. So cut each signature into **bands**, for example 20 bands with 5 numbers each. For each band there is a shelf, and texts with the **same five numbers** go into the same box.

::flow If they meet in one box, they are looked at more closely
Text A:c@0,0 | Text B:c@0,1 | Text C:c@0,2
Band 1, box 3-2-14-7-21:x@1,0 | Band 2, box 8-1-6-6-30:ok@1,1 | Band 3, box 5-5-2-9-11:x@1,2
Candidate pair A and B:hl@2,1
Text A > Band 1, box 3-2-14-7-21
Text A > Band 2, box 8-1-6-6-30
Text B > Band 2, box 8-1-6-6-30
Text C > Band 3, box 5-5-2-9-11
Band 2, box 8-1-6-6-30 +> Candidate pair A and B
::

One common box in one of 20 bands is enough to become a **candidate**. All others are never compared. This is called *locality-sensitive hashing*: similar things fall into the same box on purpose.

### Why this works so well
For very similar texts it is nearly sure that at least one band is completely equal. For different ones it is nearly impossible.

::plot Chance to become a candidate (20 bands with 5 numbers)
x: how similar the texts are, in %
y: chance in %
xt: 0, 20, 40, 60, 80, 100
yt: 0, 25, 50, 75, 100
line Chance: 0 0, 10 0.02, 20 0.6, 30 4.7, 40 18.6, 50 47, 60 80, 70 97.5, 80 99.96, 100 100
mark 80 99.96 b: copies are found
mark 20 0.6 a: others are not
::

::stack Turn the two knobs
cols: Bands × numbers | The curve | Result
{plain} 10 × 10 | Moves to the right | Only very similar pairs, some are missed
{good} 20 × 5 | The middle is at about 50% | A good start
{plain} 50 × 2 | Moves to the left | Finds everything, but many false candidates
::

Rather take a few candidates too many: they are checked exactly in the next step anyway.

## All together
::flow From a million texts to a few real copies
Texts:st@0,0 | Pieces of 3 words:s@1,0 | Signatures:s@2,0
Boxes per band:hl@2,1 | Check candidates:s@1,1 | Copies:ok@0,1
Texts > Pieces of 3 words
Pieces of 3 words > Signatures: 100 numbers
Signatures > Boxes per band: 20 bands
Boxes per band > Check candidates: few pairs
Check candidates +> Copies: over 80%
::

Each text goes through on its own, so this can easily be spread over many machines ([MapReduce](mapreduce.html)).

## Where it is used
- **Search engines and news pages:** show the same story only once.
- **Training data for AI:** throw out pages that occur a thousand times.
- **Copied homework:** find the source, then let a person look.
- **Shops:** people whose baskets are similar like similar things.

## What it cannot do
- **Other words, same meaning.** "The car is quick" and "the automobile is fast" have nothing in common. For meaning take [vectors](vector-databases.html).
- **How often.** In a set, "very very very" is the same as "very".
- **Very short texts.** Three words give one piece: all or nothing.
- **Small amounts.** With 1,000 texts simply compare each with each.

## The official words
| They say | It means |
| **LSH (locality sensitive hashing)** | Puts similar ones into the same box |
| **Near duplicate detection** | Finding texts that are almost the same |
| **SimHash** | Another way: similar texts differ in only a few bits |

!! I cut texts into small pieces, and similarity is how many pieces both have, divided by all pieces.
!! MinHash keeps only the smallest hash for 100 hash functions. The share of equal numbers is the similarity.
!! With bands I only compare texts that share a box, not half a trillion pairs.

?? Why does a normal hash not find similar texts?
One changed letter gives a completely different hash.
?? What is the chance that two sets have the same smallest hash?
Exactly their similarity: the part of all things that is in both.
?? Why 100 hash functions?
One gives only yes or no. The share of equal ones among 100 is a good guess of the similarity.
?? What are the bands for?
Only texts that agree in a whole band land in the same box and are compared. All other pairs are never looked at.
?? Two texts say the same with different words. Does MinHash find them?
No. It looks at equal pieces. For meaning you need vectors.
