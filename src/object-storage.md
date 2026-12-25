title: Object storage: a cloakroom without end
sum: Put a file in under a name, get it back by that name. How S3 works inside, why it almost never loses anything, and what it cannot do.
words: object storage s3 bucket key prefix metadata immutable multipart upload presigned url versioning lifecycle storage class glacier durability eleven nines consistency list conditional write azure blob gcs
---
A normal disk gets full, must be attached to a server, and somebody has to care for it. **Object storage** has no end: you give it a file with a name, and you get it back with that name, over the web, from anywhere. Amazon S3 alone holds hundreds of trillions of objects.

> ex: The cloakroom|You hand in your coat and get a number. You do not know on which hook it hangs, and you do not care. You cannot tell them "please change the third button". You can only give the coat, take the coat, or bring another one.

## An object has three parts
::note One object
Key: photos/7/81f3.jpg || the **name**. Unique in its bucket
Data: 5 MB of bytes || the file itself. The storage does not look inside
Metadata: type image/jpeg, uploaded May 2 || facts **about** the file
::

Objects live in a **bucket**, a large container with a name. In it there are **no real folders**. The slash is just a letter in the name:

::tables It looks like folders, but it is one long list
[bucket my-app] key, size
backups/2026-12-24.sql, 40 GB
photos/7/81f3.jpg, 5 MB !cool
photos/7/9ab0.jpg, 3 MB !cool
photos/8/11aa.jpg, 2 MB
op "show me photos/7/" means: all names that begin with these letters
::

So "rename the folder" does not exist. It would mean: copy every single object to a new name.

## You talk to it by web requests
| You want | Request |
| Store it | `PUT /photos/7/81f3.jpg` |
| Get it | `GET /photos/7/81f3.jpg` |
| Get only the facts | `HEAD /photos/7/81f3.jpg` |
| Delete it | `DELETE /photos/7/81f3.jpg` |
| Names that begin with ... | `GET /?prefix=photos/7/` |

No disk to attach, no server to run. A browser can load directly from it.

## Never changed, only replaced
You cannot change one byte in the middle. You put a new object in its place. This sounds like a weakness, but it makes everything else simple: copies can never be half new and half old, and a [cache](cdn.html) can keep them for a year.

> tip: New content, new name|Do not overwrite `logo.png`. Store `logo-81f3.png` and point to that. Then no cache in the world shows the old one.

## What is inside?
::flow Three layers
Name list:db@1,0
Your app:c@0,1 | Front servers:lb@1,1
Disk 1:s@2,0 | Disk 2:s@2,1 | Disk 3:s@2,2
Your app > Front servers: PUT photo
Front servers > Name list: which disks?
Front servers > Disk 1
Front servers > Disk 2
Front servers > Disk 3
::

- **Front servers** check who you are and what you may do.
- The **name list** is a huge [key-value store](key-value-stores.html): for each name, on which disks the pieces are.
- The **disks** hold the pieces, in several buildings.

::seq An upload: first the bytes, then the name
App | Front server | Disks in 3 buildings | Name list
0>1: PUT photos/7/81f3.jpg
1>2: pieces, spread over the buildings
2+>1: safely stored
1>3: this name now points to these pieces
3+>1: noted
1+>0: 200 OK
::

The order matters. The name is written **last**. So nobody can ever see a half finished photo: either the name points to everything, or there is no name yet.

## It almost never loses anything
The promise is 99.999999999% per year, "eleven nines".

> tip: What that means|If you store 10 million objects, you may lose **one**, about once in 10,000 years.

How? By spreading each object over several buildings, as full copies or, much cheaper, with [erasure coding](erasure-coding.html). And by reading everything again from time to time and comparing it with its [checksum](checksums.html).

::stack Two promises, not to mix up
cols: | Means | Typical value
{good} **Durability** | It is not lost | 99.999999999%
{tcp} **Availability** | I can reach it right now | 99.99%, so perhaps 50 minutes per year not
::

And neither helps if **you** delete it. For that there is **versioning**: an old version is kept when you overwrite or delete.

::cells With versioning, "deleted" is just another version
row report.pdf: version 1:dim, version 2:ok, deleted:hot
ptr 1: take the mark away, and version 2 is back
::

## Do I see my own change at once?
Yes. After a successful PUT everybody reads the new object, also in the list of names. (In the early years this was different, and old articles still warn about it.)

But if two people overwrite the same name at the same time, the last one wins, without any warning. If that matters, send a condition: "write only if it does not exist yet" or "only if it is still version 2".

## Large files in parts
An object may have several terabytes, but nobody wants to send that in one go. So it is cut into parts, these are sent side by side, and at the end you say "put them together" (**multipart upload**).

::lanes A file of 5 parts, three at a time
x: 0, 1 min, 2 min, 3 min
lane Line 1 :: 0-1 part 1:ok; 1-2 part 4:ok
lane Line 2 :: 0-1 part 2:ok; 1-2 part 5:ok
lane Line 3 :: 0-1 part 3, broken:hot; 1-2 part 3 again:ok
lane At the end :: 2-3 "put them together":cool
::

Do not forget to clean up: parts of uploads that were never finished still cost money. How the phone uploads directly, with a signed link, is in [large files](file-storage.html).

## Cheaper places for old things
::stack You pay for storing or for taking out
cols: Class | Store 1 TB for a month | Getting it back | For
{hot} Standard | About $23 | At once | Used every day
{eth} Rarely used | About $12 | At once, but each access costs | Last year's photos
{tcp} Archive | About $1 to $4 | Minutes to 12 hours | Papers that the law wants
::

A **lifecycle rule** moves things by itself: "after 30 days to rarely used, after a year to the archive, after 7 years delete".

## What it cannot do
- **Not quick for tiny things.** The first byte takes about 20 to 200 ms. A disk needs less than 1.
- No change in the middle, no adding at the end.
- No "either both objects or none".
- Every request costs a little. A million tiny files are dear, not because of their size but because of the million requests.

## Where it stands in a system
::flow Facts here, bytes there
App:c@0,0 | Server:s@1,0 | Database^name, owner, key:db@2,0
CDN:cache@0,1 | Object storage^the bytes:hl@1,1 | Backups, logs,^data for reports:s@2,1
App > Server
Server > Database^name, owner, key
App > CDN: load photo
CDN > Object storage^the bytes
Backups, logs,^data for reports > Object storage^the bytes
::

## The official words
| They say | It means |
| **Immutable** | An object is never changed, only replaced as a whole |
| **Presigned URL** | A link that allows one thing for a few minutes |
| **Storage class** | Warm and dear, or cold and cheap, like Glacier |
| **Conditional write** | Save only if nobody was there before |
| **Strong consistency** | After the "ok" everybody sees the new object at once |
| **Azure Blob Storage, GCS** | The same thing at Microsoft and at Google |

!! An object is data plus facts under one name. It is never changed, only replaced, and reached by web requests.
!! The bytes are stored first and the name last, so nobody sees a half written object.
!! Durability means it is not lost, availability means I can reach it now. Against my own mistakes I need versioning.
?? Are there folders in object storage?
No. The slash is part of the name. "Listing a folder" means asking for all names with the same beginning.
?? Why is an object so easy to cache?
It never changes. A new content gets a new object, best with a new name.
?? What do eleven nines mean in plain words?
Of 10 million objects you may lose one in about 10,000 years.
?? Why not store the pages of a database there?
Each access takes tens of milliseconds, and you cannot change a small piece in the middle.
?? Two people write the same name at the same moment. What happens?
The last one wins. To avoid it, send the condition "only if it is unchanged".
