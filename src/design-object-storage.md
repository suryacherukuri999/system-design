title: Design an object store (like S3)
sum: 150 petabytes, 100 billion files, and not one may be lost although a disk dies nearly every day. The trick: small facts in one place, large bytes in another, and repair faster than things break.
words: design object storage s3 blob store bucket metadata data plane placement chunks packing small files erasure coding durability eleven nines multipart scrubber garbage collection versioning lifecycle storage class
---
You know already [how to use an object store](object-storage.html). Now we build one: a place where programs put files with a name, and get them back years later, bit for bit the same.

> ex: A warehouse for a whole country|In the office there is a book: "Box of Anna: hall 7, shelf 12, and a second one in hall 3". The boxes themselves stand in the halls. The book is small and is asked all the time. The halls are huge and only move boxes. Nobody would keep the boxes in the office.

## What should it do?
::stack Agree on this first
cols: It should | It should not
{good} Put, get, delete a file by its name | Change three bytes in the middle of a file
{good} List all names that begin with `2026/` | Search inside the files
{good} Keep old versions if wanted | Be a disk for a database
{good} Take files up to 5 TB | Answer in a microsecond
::

And the hard promise: **99.999999999%** of the files are still there after a year. These are eleven nines. With 100 billion files, that means one lost file per year.

## Rough numbers
::steps How big is it?
Files | 100 billion, on average 1.5 MB | 150 PB
Facts about them | name, size, time, places: 500 bytes × 100 billion | 50 TB
Uploads | 120 million per day, three times as many at the peak | 4,200 per second
Downloads | ten times as many | 42,000 per second
Bytes going out | 42,000 × 1.5 MB | about 63 GB per second
Disks | 150 PB and half of it again for safety, 20 TB each | about 11,000 disks
::

If 3 of 100 disks die in a year, then with 11,000 disks **nearly one dies every day**. That is not an accident here. That is Tuesday.

## Two very different things
::stack Facts and bytes
cols: | The facts | The bytes
{good} Size | 50 TB | 150,000 TB
{good} One piece | 500 bytes | up to 5 TB
{good} Asked how? | "Where is it?", "List names from A to B" | "Give me all of it"
{good} Changes | often | never, a new version is a new file
{good} So we take | a database that is always exact | plain disks, many of them
::

::flow The question goes up, the bytes go straight
Program:c@0,1 | Door:lb@1,1
Facts service:s@2,0 | Facts:db@3,0
Byte service:hl@2,1 | Disks:st@3,1
Program <> Door
Door > Facts service: where is it?
Facts service <> Facts
Door <> Byte service
Byte service <> Disks
::

## Putting a file
::seq First the bytes, then the name
Program | Door | Disks | Facts
0>1: PUT cat.jpg
1>2: write in three buildings || at the same time
2+>1: two of three have it
1>3: cat.jpg = these places
3+>1: written
1+>0: 200 OK
2: the third one follows
::

The order is important. If we crash after the bytes, there are some bytes without a name. A cleaner finds them later, and nobody was hurt. The other way round there would be a **name without bytes**: Anna sees her file in the list and cannot open it.

And because the facts live in a database that is always exact, everybody sees the new file at once after the "OK".

## Where do the three go?
Three copies on three disks of the same machine are worth nothing if the machine burns.

::tree Copies must not share anything that can fail
Region
  Building 1
    Rack A
      Disk 7: copy *
    Rack B ~
  Building 2
    Rack C ~
    Rack D
      Disk 3: copy *
  Building 3
    Rack E
      Disk 9: copy *
::

A **placement service** knows all disks, how full they are and where they stand. It picks places so that one fire, one power cut or one broken network box can take away only one copy.

## Small files are packed, large files are cut
A disk full of billions of tiny files is a nightmare: each one needs its own entry in the table of the disk, and each one takes at least 4 KB, even for 100 bytes. So we never give the disk one file per object.

::cells One large file of 1 GB on the disk, filled from left to right
row Volume 17: cat.jpg, a.txt, dog.png:ok, bill.pdf, logo.svg, free:gap, free:gap
ptr 2: starts at 2,100,300
brace 2-2: 80,000 bytes
note: The facts say: dog.png = volume 17, start 2,100,300, length 80,000
::

One jump on the disk, one read, done. And new files are always written at the end, which is what a disk does best.

Large files go the other way: a film of 5 GB is **cut into pieces of 64 MB**. The pieces lie on different disks, so many disks can read at the same time. And if one disk dies, only its pieces must be made again.

## Three copies are expensive
Three copies of 150 PB are 450 PB. There is a cheaper way: cut a piece into 8 parts and calculate 4 extra parts. **Any 8 of the 12 are enough** to get everything back. How this works is shown in [erasure coding](erasure-coding.html).

::stack Which one for what?
cols: | Three copies | 8 parts + 4 extra
{plain} Space for 100 PB | 300 PB | 150 PB
{plain} May be lost | any 2 | any 4
{plain} In each building | 1 copy | 4 parts
{plain} Reading | one disk | eight disks
{plain} Repair of 8 MB | copy 8 MB | read 64 MB and calculate
{good} Good for | new files, asked often | files older than some days
::

Look at the third line: a whole building can be gone, and in both cases everything can still be read.

New files get three copies, because it is fast. A worker turns them into 8 + 4 later, when nobody is waiting.

## Repair faster than things break
The number of copies is only half of the story. The other half is **how fast a lost one is replaced**.

::bars Lost per year, out of 10 trillion (disks die independently, 3% per year)
scale: log
Three copies, never repaired | 270,000,000 | 270000000 | hot
Three copies, repaired in a day | 12,000 | 12000 | warm
8 + 4, repaired in a day | 1 | 1 | ok
::

::steps What happens on Tuesday
Silence | Disk 4711 has not said "I am fine" for 10 minutes
List | Which parts were on it? The facts know: 2.5 million
Repair | They are made again on **hundreds** of other disks, all at the same time | 1 hour, not 1 day
Forget | The facts get the new places. Someone changes the disk next week
::

If one single new disk had to take everything, 20 TB at 200 MB per second would take more than a day. Many disks together need an hour.

> warn: Disks also lie|A disk can give back wrong bytes and say nothing. So a [checksum](checksums.html) is stored with every piece. It is checked at every reading, and a quiet worker reads **everything** once a month and repairs what is wrong.

## A list of names, sorted
"Show me all names that begin with `2026/`". There are no real folders, only long names. If the names are stored **sorted**, this is one walk along a row.

::cells The facts are cut into ranges of names, not mixed by a hash
row Machine 1: 2024/..:cool, 2025/..:cool
row Machine 2: 2026/01:ok, 2026/02:ok, 2026/03:ok
row Machine 3: logs/..:warm, users/..:warm
note: A question for 2026/ touches only machine 2. If it gets too busy, its range is cut in two
::

## Very large files come in parts
Nobody uploads 5 TB in one go. The program asks for an upload number, sends parts of 100 MB, several at a time, and repeats only those that failed.

::seq At the end nothing is copied
Program | Door | Facts
0>1: start film.mp4
1>0: upload number 88
0>1: part 1, part 2, part 3 || each may be repeated
0>1: done: parts 1, 2, 3 with their checksums
1>2: film.mp4 = part 1, part 2, part 3
1+>0: 200 OK
::

"Joining" the parts is only a new line in the facts. The bytes stay where they are. Parts of uploads that nobody finished are thrown away after 7 days.

## Deleting is slow on purpose
::lanes Anna deletes cat.jpg
x: now, 1 day, 2 days, 3 days
lane Name :: 0-0.35 there:ok; 0.35-3 hidden at once:hot
lane Bytes :: 0-2.35 still there:warm; 2.35-3 gone:hot
mark 2.35: the cleaner comes
::

Why wait? Someone may be reading the file right now. And if a mistake deletes a million files, there are two days to say "stop". With **versions** switched on, deleting only writes a line "deleted" on top, and the old ones stay below.

A volume that has too many holes is written again without them.

## Cheap places for old files
::stack Who pays for what
cols: Class | How it is stored | Reading | Price per TB and month (about)
{good} Often used | 3 copies, later 8 + 4 | at once | $23
{warm} Seldom used | 8 + 4 on slow disks | at once, with a fee | $12
{plain} Archive | tape or sleeping disks | after hours | $1
::

A rule like "after 30 days seldom, after 90 days archive, after 7 years delete" is checked by a worker once a day.

## The whole picture
::flow Above the facts, in the middle the bytes, below the quiet workers
Program:c@0,1 | Door:lb@1,1
Facts service:s@2,0 | Facts:db@3,0
Byte service:hl@2,1 | Disks in 3 buildings:st@3,1
Placement:s@2,2 | Repair, check, clean:w@3,2
Program > Door
Door > Facts service
Facts service > Facts
Door > Byte service
Byte service > Disks in 3 buildings
Byte service > Placement: where to?
Repair, check, clean > Disks in 3 buildings
::

## When something fails
| What breaks | What happens |
|---|---|
| A disk | Its pieces are made again elsewhere within an hour |
| A building | Two of three copies are left, or 8 of 12 parts. Everything can still be read |
| The byte service in the middle of an upload | Bytes without a name. The cleaner removes them |
| The facts database | Nothing can be found, although all bytes are there. So it gets the best care: copies in three buildings that [agree](consensus.html), and backups |

## The official words
| They say | It means |
| **Data plane, metadata plane** | Where the bytes lie, and where the names are |
| **Bucket, object, key** | The box, the file, its name |
| **Multipart upload** | Large files in pieces |
| **Scrubber** | A program that reads everything again and finds rotten bytes |
| **Garbage collection** | Takes away the pieces nobody needs |
| **Lifecycle rule** | Old files move to the cheap place by themselves |

!! "I separate metadata from data. Metadata needs a strongly consistent database, data needs cheap disks and bandwidth."
!! "I write the bytes first and the metadata last, so a crash leaves garbage, never a name that points to nothing."
!! "Durability is redundancy plus repair speed. That is why the pieces of one disk are spread over hundreds of others."

?? Why are the facts and the bytes stored in different systems?
The facts are small, change often and must be exact. The bytes are huge and never change. One system cannot be good at both.
?? We crash after the bytes were written, but before the name. What does the user see?
No "OK", and no file. The program tries again. The bytes without a name are removed by the cleaner later.
?? Why are small files packed into one large file?
One file per object would give billions of entries on every disk, and each takes at least 4 KB. In a large file it is one jump and one read.
?? With 8 + 4 parts, how many may be lost, and how much space is needed for 100 PB?
Any 4 of the 12, even a whole building of three. The space is 150 PB instead of 300 PB with three copies.
?? Why should the pieces of one disk be spread over hundreds of other disks?
Then hundreds of disks can help with the repair at the same time. It takes about an hour instead of more than a day, and during this hour a second loss is unlikely.
