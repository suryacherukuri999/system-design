title: Checksums: has the data changed on the way?
sum: A small number travels with the data. If it no longer fits, something was damaged. How it works, from adding numbers to SHA-256.
words: checksum crc crc32 crc32c parity internet checksum sha-256 hash cryptographic integrity corruption bit rot end to end scrubbing hmac digital signature content addressed git merkle tree
---
> ex: Twelve books|You send a box to a friend and write on it: "12 books inside". Your friend counts. 11? Something got lost, please send again. 12? Then it is most likely fine. The number on the box is a **checksum**: a short summary that travels with the content.

## How can data change by itself?
More often than one thinks, and without any error message:

::stack Four quiet ways to damage data
cols: Where | What happens
{tcp} On the wire | Electric noise turns a 0 into a 1
{ip} In memory | A broken memory chip in a server or router changes one bit
{app} On the disk | Over months and years, bits fade ("bit rot")
{eth} By a bug | The disk writes the right data to the wrong place
::

::cells One flipped bit makes 97 out of 65
row Sent: 0, 1, 0, 0, 0, 0, 0, 1
row Arrived: 0, 1, 1:hot, 0, 0, 0, 0, 1
note: As a letter, "A" became "a". As money, 65 became 97.
::

## The idea
Calculate a small number from the data, send both, and calculate again on the other side.

::seq Calculate, send, compare
Sender | Network | Receiver
0: checksum of "pay 100" is 58
0>1: "pay 100", 58
1!: noise: one bit flips
1>2: "pay 500", 58
2: checksum of "pay 500" is 62
2!: 62 is not 58: damaged!
2=>0: please send it again
::

(The 58 and 62 are only for show.) Two things to remember:

- **Not equal: damaged for sure.** Equal: most likely fine. How likely depends on how good the calculation is.
- A checksum **finds** the damage. It does not **repair** it. For repair you need a second copy, or [extra pieces](erasure-coding.html).

## Step 1: just add the numbers
::stack Three numbers and their sum. Two mistakes go unnoticed
cols: Arrived | Sum | Noticed?
{plain} 7, 3, 5 (the original) | 15 |
{good} 7, **4**, 5 | 16 | Yes
{hot} **3, 7**, 5 (swapped) | 15 | No!
{hot} **8, 2**, 5 (two mistakes) | 15 | No!
::

Adding does not see the order, and two mistakes can cancel each other. The old internet checksum in [IP, TCP and UDP](tcp-reliable.html) works like this: it adds up pieces of 16 bits. It is very cheap, and rather weak.

## Step 2: let the place count
What if each number is multiplied by its place?

| Arrived | 1 × first + 2 × second + 3 × third | Noticed? |
| 7, 3, 5 | 7 + 6 + 15 = 28 | |
| 3, 7, 5 | 3 + 14 + 15 = 32 | Yes, now the swap is seen |

The real method goes further. A **CRC** (cyclic redundancy check) reads the whole message as one gigantic number, divides it in a special way, and keeps the rest. With 32 bits (CRC-32) it finds every single wrong bit and every damaged stretch up to 32 bits long. And processors have a command for it, so it costs almost nothing.

You find it everywhere: in every Ethernet and Wi-Fi packet, in ZIP and PNG files, in the log files of Kafka and of many databases.

## But the network checks already. Why check again?
Because each cable only checks **its own piece** of the way:

::flow Each cable is checked. The time in between is not
Disk:db@0,0 | Router:lb@1,0 | Program:s@2,0
Its memory:bad@1,1
Disk +> Router: checked
Router +> Program: checked
Router => Its memory: not checked
::

A router takes the packet apart, keeps it in its own memory and builds a **new** checksum for the next cable. If its memory is broken, the new checksum fits the damaged data perfectly.

So for important files check **from end to end**: the one who made the file calculates, the one who uses it compares. Everything in between no longer matters.

::seq Uploading a film with an end to end check
Phone | Upload service | Storage
0: calculate the hash of the file
0>1: file, hash 9f2c...
1>2: write the file
1>2: read it once more || really read, do not assume
2+>1: here is what I have
1: calculate the hash again
1+>0: same hash: safe, you may delete yours
::

## Step 3: when somebody changes it on purpose
A CRC is made against **accidents**. An attacker can easily build another file with the same CRC. For that there are **cryptographic hashes**, for example SHA-256: 64 letters and digits, and nobody knows a way to build a second file that gives the same ones.

::cells One letter less, and everything is different (first 8 signs of SHA-256)
row Text: "pay 100", "pay 10"
row SHA-256: 00ee27a7:ok, 6342c1bb:hot
::

But a hash alone does not say **who** made the file. A thief can change the file **and** write a new hash next to it.

::stack Against whom do you protect?
cols: You are afraid of | Use | How it helps
{tcp} Noise, broken disks | CRC-32C | Very fast, finds accidents
{ip} A changed file, but you got the true hash from a safe place | SHA-256 | Any change shows
{app} Changes by somebody on the way | HMAC | Only who knows the shared secret can make the right number
{eth} Doubt about who made it | Digital signature | Only the maker can sign, everybody can check
::

HMAC is used in [webhooks](webhooks.html) and [JWT](jwt.html), signatures in [HTTPS certificates](https-tls.html).

## Checksums on disks
Databases and storage systems write a checksum next to every block, and check it at every reading:

::seq A damaged block repairs itself from a copy
Program | Storage | Disk 1 | Disk 2
0>1: block 7, please
1>2: read block 7
2=>1: here, but the checksum is wrong
1>3: read block 7
3+>1: here, and it fits
1+>0: block 7
1~>2: write the good one again
::

And blocks that nobody reads for years? A program walks slowly through all disks and checks everything, day after day. This is called **scrubbing**. It finds the damage while there is still a good copy.

## A hash is also a good name
If two files have the same SHA-256, they are the same file. So the hash can be used as a name:

- **Git** names each version of your code by a hash.
- A [file sync](design-file-sync.html) service compares hashes, and does not upload what is already there.
- Two copies of a database compare whole branches of data with a tree of hashes, the [Merkle tree](merkle-tree.html), and find one difference among millions of rows in some steps.

## Which one do I take?
| Need | Take | Not good for |
| Packets, blocks, log lines | CRC-32C | Attackers |
| A quick fingerprint of large files inside your own system | xxHash, or similar | Attackers |
| Files from outside, names for content | SHA-256 | Very high speed on small machines |
| "Is it really from them?" | HMAC or a signature | |

> warn: Decide what happens when it does not fit|Never go on quietly with damaged data. Ask again, read another copy, or say "not available", and write it down where a human sees it.

## The official words
| They say | It means |
| **Data corruption** | Bits were changed by accident |
| **Integrity** | The data is still exactly what it was |
| **CRC32** | A quick sum against accidents, not against attackers |
| **Parity** | One extra bit or block, from which a damaged one can be noticed |

!! A checksum finds damage, it does not repair it. For the repair you need a second copy.
!! CRC is for accidents, SHA-256 against changes on purpose, HMAC or a signature to know who made it.
!! I check from end to end, because each network hop only checks its own cable.
?? Why does adding up all bytes make a weak checksum?
It does not notice swapped bytes, and two mistakes can cancel each other.
?? The network already checks each packet. Why can the file still be damaged?
Each hop makes a new checksum. Damage inside a router's or server's memory happens in between and is not seen.
?? Why is CRC-32 no protection against an attacker?
One can easily make another file with the same CRC. It was built for accidents only.
?? What is scrubbing?
A program slowly reads all stored blocks and checks them, so damage is found while a good copy still exists.
?? You see the same SHA-256 for two files. What do you know?
That they have the same content, for all practical purposes.
