title: Design Google Drive or Dropbox
sum: A file changes on the laptop and a moment later it is on the phone. How only the changed part travels, and what happens when two people change the same file.
words: design google drive dropbox file sync storage chunk block dedup deduplication delta sync metadata version conflict notification long polling content hash cloud storage
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} Put files in, get them on all devices | Never lose a file
{plain} Work without internet, sync later | A small change to a large file must be quick
{plain} Share, and see old versions | 100 million people, 15 GB each
::

100 million × 10 GB really used = **1 EB** (a million TB). So the files go into [object storage](file-storage.html), nothing else is large enough.

## The main idea: cut files into blocks
You change one sentence in a 1 GB file. Shall the whole gigabyte travel? No. Each file is cut into blocks of 4 MB, and each block gets a name calculated from its content (**hash**).

::cells Only block 3 has changed
row Before: a81f, 9c22, 77b0:dim, e5d1
row After: a81f:ok, 9c22:ok, 41aa:hot, e5d1:ok
brace 2: only this one is sent: 4 MB, not 1 GB
::

This brings three gifts at once:

::stack Same content = same name
cols: Gift | Why
{good} **Small changes are quick** | Only new blocks travel
{tcp} **Going on after a break** | Blocks that have arrived are done
{eth} **Every content only once** | 10,000 people store the same film: the blocks exist only once (deduplication)
::

A file is then only a **list of names**:

::tables The file knows its blocks, and every version is a new list
[versions] file, version, blocks, when
plan.pdf, 1, a81f 9c22 77b0 e5d1, Monday
plan.pdf, 2, a81f 9c22 41aa e5d1, Tuesday !ok
::

Old versions cost nearly nothing: only the one changed block is extra.

> note: Fixed or clever cuts?|If you add one letter at the beginning, all fixed 4 MB blocks move and all names change. So better tools cut at places that depend on the **content**. Then only the block with the new letter changes.

## The parts
::flow Small facts on top, large blocks below
Laptop with sync program:c@0,1 | File service:s@1,0 | Facts, SQL:db@2,0
News service:s@1,1 | Queue:q@2,1
Object storage, blocks:st@1,2
Laptop with sync program > File service: lists
Laptop with sync program <> News service: open line
Laptop with sync program +> Object storage, blocks: 4 MB blocks
File service > Facts, SQL
File service > Queue
Queue > News service
::

The large blocks go **directly** to the storage, with [signed links](file-storage.html). Our servers only see small lists.

## Uploading a change
::seq First ask which blocks are missing
Laptop | File service | Storage | Phone
0: file changed, make hashes
0>1: version 2 = a81f 9c22 41aa e5d1
1>0: I only miss 41aa, here is a link
0>2: block 41aa
0>1: done
1: saves version 2
1~>3: "plan.pdf is new"
3>1: list of version 2?
1>3: a81f 9c22 41aa e5d1
3>2: only 41aa, I have the others
::

The order matters: **first the blocks, then the list**. If something breaks in between, only an unused block lies around (it is cleaned up later). The other way round there would be a file with a hole.

## How do the other devices hear about it?
Each device keeps an [open line](realtime.html) to the news service. The message is only "something is new". Then the device asks for the changes since its last number:

::note A diary for every user
GET /changes?since=1041 || I have everything up to number 1041
{ 1042: plan.pdf, version 2 } || one file changed
{ 1043: old.txt, deleted } || one was deleted
::

If the phone was off for a week, it asks in the same way and gets everything. Nothing depends on whether a message arrived.

## Two people change the same file
Anna and Ben are both offline and change version 2. Both come back.

::seq The second one gets a "no"
Anna | File service | Ben
0>1: new version, based on 2
1+>0: OK, this is version 3
2>1: new version, based on 2
1=>2: no, we are already at 3
2: keeps both
2>1: "plan (Ben's copy).pdf"
::

We cannot merge a PDF or a photo by ourselves. So nobody's work is thrown away: both versions stay, and a human decides. (For text that several people write **at the same time** you need something else: [design Google Docs](design-google-docs.html).)

## The facts need exactness
Files, folders, versions, rights: small, but they must be exactly right. If a folder is moved, everything in it must move or nothing. So a SQL database with [transactions](transactions.html), cut into shards by user.

::bars How large is the small part?
scale: log
All blocks | 1,000,000 TB | 1000000 | hot
All facts | about 100 TB | 100 | good
::

## Never lose a file
- The storage keeps each block in several buildings, for example in 14 parts of which any 10 are enough ([erasure coding](file-storage.html)).
- Deleted files stay in the bin for 30 days.
- A block may be deleted only when **no** version of any file uses it any more. A nightly job checks that.
- After each download the hash is calculated again: if it does not match the name, the block is broken, and another copy is taken.

## Saving money
| What | How much |
| Every content only once | Often a third less |
| Blocks nobody has read for 90 days into cold storage | A quarter of the price or less |
| Keep only some old versions | "All of the last 30 days, then one per week" |

## The official words
| They say | It means |
| **Chunking** | Cutting a file into pieces |
| **Delta sync** | Only the changed pieces are sent |
| **Metadata service** | Knows which pieces make which file |
| **Conflict copy** | Two changed it at once, so both are kept |
| **Long polling, push notification** | How the other devices hear of a change |

!! I cut files into blocks and name each block by its content. So only changed blocks travel, and the same content is stored once.
!! Blocks first, then the list of blocks. So there is never a file with a hole.
!! If two people changed the same version, I keep both and let them decide.

?? You change one word in a 1 GB file. How much is sent?
One block of about 4 MB, and the new list.
?? How does the service know which blocks are missing?
The laptop sends the list of hashes first. The service answers which of them it does not have.
?? Why are large blocks not sent through your own servers?
They would only be a bottleneck. With signed links the devices talk directly to the storage.
?? What does a phone do that was off for a week?
It asks for all changes after its last number.
?? Why a SQL database for the facts?
Moving folders, versions and rights must be all or nothing.
