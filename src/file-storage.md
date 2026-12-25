title: Photos, videos and other large files
sum: Large files go into object storage, not into the database. How uploads work, how big files are cut, and why nothing gets lost.
words: object storage s3 blob block storage file storage bucket presigned url multipart upload chunk erasure coding replication deduplication hash thumbnail transcode pipeline metadata range request storage class glacier dropbox sync
---
A user uploads a photo of 5 MB. Where does it go? Not into a table. Databases are made for many small facts. A few million photos would make them huge, slow and expensive.

## Three kinds of storage
::stack Block, file and object
cols: Kind | It is like | Good for
{tcp} **Block storage** | A plain hard disk, only one computer uses it | The disk of a database
{ip} **File storage** | A shared drive with folders | An office, old programs
{good} **Object storage** | A cloakroom: you give a thing and get a number | Photos, videos, backups, logs
::

For large systems the answer is nearly always **object storage** (Amazon S3, Google Cloud Storage, Azure Blob).

- Each file is an **object** with a name (key), for example `photos/7/81f3.jpg`, inside a **bucket**.
- There are no real folders. The slashes are only part of the name.
- You can write, read and delete an object, but not change a piece in the middle. A change means a new object.
- It grows without end, is cheap, and hardly ever loses anything.

The database keeps only the facts **about** the photo:

::tables Facts in the database, bytes in the storage
[photos] id, user_id, key, size, status
81, 7, photos/7/81f3.jpg, 5 MB, ready !cool
82, 7, photos/7/9ab0.jpg, 3 MB, uploading
op the key leads to the file
[object storage] key, bytes
photos/7/81f3.jpg, FF D8 FF E0 ... !cool
::

## Why are large files a problem at all?
::bars One request, as your server sees it
A normal question | 2 KB, 50 ms | 2 | good
A photo | 5 MB, some seconds | 5000
A video from the phone | 2 GB, 20 minutes | 2000000 | hot
scale: log
::

- A worker is busy for 20 minutes with one person.
- Many gateways and load balancers refuse everything above a certain size (often 10 MB) and close lines that stay open too long.
- If the line breaks after 19 minutes, everything begins again.

## Uploading: not through your server
The simple way sends every byte through your own servers. They are then busy with carrying boxes.

::seq The simple way: each byte travels twice
Phone | Your server | Storage
0=>1: photo, 5 MB
1=>2: photo, 5 MB
2>1: saved
1>0: done
::

Better: the server only gives **permission**, and the phone uploads directly. The permission is a **presigned link**, which works for a few minutes and only for this one file.

::seq The good way: a presigned link
Phone | Your server | Storage
0>1: I want to upload a photo, 5 MB
1: allowed? write a row "uploading"
1>0: link for photos/7/81f3.jpg, 10 minutes
0+>2: photo, 5 MB || directly
2>1: new object photos/7/81f3.jpg
1: set the row to "ready"
::

The link is like a ticket with small print. **You** decide what is on it:

::note What a presigned link allows
PUT || only uploading, not reading or deleting
photos/7/81f3.jpg || only this one name. The server chooses it, not the user
5 MB, image/jpeg || only this size and this kind of file
until 14:10 || after ten minutes it is worthless
signature || if anybody changes one letter, it is refused
::

> warn: Never trust the file itself|A file called `photo.jpg` can be anything. Check after the upload what is really inside, before anybody else can see it. Until then the row stays on "checking".

## Very large files: cut them
A video of 2 GB over a phone line. After 95% the train enters a tunnel. Start again? No: cut it into parts (**multipart upload**).

::cells Only the lost part is sent again
row First try: part 1:ok, part 2:ok, part 3:hot, part 4:ok, part 5:ok
row Second try: part 1:dim, part 2:dim, part 3:ok, part 4:dim, part 5:dim
ptr 2: only this one
::

1. Tell the storage: a large file is coming.
2. Send the parts, several at the same time. For each one you get a receipt.
3. Say "finished" with the list of receipts. The storage puts the parts together.

::seq After the tunnel: go on where you stopped
Phone | Your server | Storage
0>2: parts 1, 2, 4
0x>2: part 3 || the line is gone
--- 10 minutes later
0>1: which parts are there?
1>0: 1, 2 and 4
0+>2: parts 3 and 5
0>1: finished
1>2: put them together
::

### Did every byte arrive?
With each part the phone sends a **checksum**, a short number calculated from the bytes. The storage calculates it again. If the two are different, the part is thrown away and sent once more. The same part sent twice does no harm: it simply lies in the same place.

### Somebody has to sweep
Many people begin an upload and never finish it. The parts lie there, nobody sees them, and you pay for them every month. So set a rule: "delete unfinished uploads after 7 days". And a small job looks for rows that have stood on "uploading" for a day.

## After the upload: a pipeline
The original is too large for a small phone screen. So [workers](queues.html) make smaller versions in the background.

::flow From the upload to the user
Upload:c@0,0 | Storage, originals:st@1,0 | Queue:q@2,0
Ready files:st@0,1 | Small sizes:s@1,1 | Virus check:s@2,1
CDN:cache@0,2 | All users:c@1,2
Upload > Storage, originals
Storage, originals > Queue: new file
Queue > Virus check
Virus check > Small sizes: clean
Small sizes > Ready files
Ready files > CDN
CDN +> All users
::

For a video this step is called **transcoding**: cut it into pieces of a few seconds, and make each piece in several qualities. All pieces can be worked on side by side, so a film is ready in minutes.

The user gets the file from the [CDN](cdn.html), never from your server.

### Private files
Holiday photos must not be open to everybody. The storage itself is closed for the world. Only the CDN may read it, and the CDN lets in only people with a **signed link**.

::seq A private photo
Anna's phone | Your server | CDN | Storage
0>1: show me photo 81
1: is it Anna's, or shared with Anna?
1+>0: link, good for 1 hour
0>2: photo 81 with the link
2: signature and time are fine
2>3: only the first time
2+>0: the photo
::

If Anna sends the link to somebody, it works for them too, until the hour is over. That is why the time is short.

## How it is kept safe
Disks die every day in a large data centre. Two ways to survive that:

::cells Three full copies: any two may die
row Machines: photo:ok, photo:hot, photo:hot
brace 0: still there
brace 1-2: dead
::

::cells Erasure coding: 4 pieces of the photo and 2 calculated ones. Any 2 may die
row Machines: piece 1:cool, piece 2:hot, piece 3:cool, piece 4:hot, check 1:ok, check 2:ok
brace 0-3: the photo in four pieces
brace 4-5: calculated from the pieces
::

From **any four** of the six, the whole photo can be calculated again. A tiny example of the idea: you store 5, 3 and their sum 8. If the 3 gets lost, you still know it: 8 - 5.

::bars Space needed for 1 GB, when any two machines may die
Three copies | 3 GB | 3 | hot
Erasure coding 4 + 2 | 1.5 GB | 1.5 | good
::

Copies are simple and quick to read, so they are used for data in daily use. Erasure coding saves a lot of money for the rest.

## The same file twice
A thousand people upload the same funny video. Calculate a **fingerprint** (hash) of the bytes. Same fingerprint means same file, so store it once.

Programs that keep folders equal on several computers (such as Dropbox) go further: they cut each file into blocks and compare the fingerprints of the blocks.

::cells You changed one sentence: only one block is sent
row Old file: a81:dim, 7fc:dim, 03e:dim, d92:dim, 5b1:dim
row New file: a81:dim, 7fc:dim, 9c4:hot, d92:dim, 5b1:dim
ptr 2: new fingerprint: upload this block
::

## Reading only a part
You jump to minute 40 of a film. The player asks only for those bytes:

::seq A range request
Player | Storage or CDN
0>1: GET film.mp4, Range: bytes 800000000 to 800999999
1+>0: 206 Partial Content, 1 MB
::

The same trick helps with **downloads**: go on after a break ("from byte 700,000,000, please"), or fetch four pieces at the same time.

## Cheap places for old things
::steps The colder, the cheaper, and the slower to get back
Hot | Photos of this month. You get them at once | normal price
Cool | Rarely looked at. You get them at once, but reading costs a fee | half the price
Archive | Must be kept by law. It takes minutes to hours to get them back | a tenth
::

A rule can move files by itself: "after 90 days to cool, after a year to the archive, after seven years delete".

## The official words
| They say | It means |
| **Chunk** | One piece of a large file |
| **Metadata** | The facts about a file: name, size, owner, place |
| **Deduplication** | The same content is stored only once |
| **Presigned URL** | A link that allows one upload or download for a few minutes |
| **Thumbnail** | The small version of a picture |
| **Storage class** | Warm and dear, or cold and cheap, like Glacier |

!! Files go into object storage, facts about them into the database, and the CDN delivers them.
!! The phone uploads directly with a presigned link, so my servers never carry the bytes.
!! Large files are sent in parts, so after a break only the missing part is sent again.

?? Why not store photos in the database?
They make it huge: backups, copies and memory all suffer. Object storage is cheaper and made for it.
?? What is a presigned link?
A link with a signature and an end time that allows exactly one action, for example uploading this one file within 10 minutes.
?? How does the server know that the upload has finished?
The storage sends an event, or the phone tells the server, who then checks it.
?? What is the advantage of erasure coding over three copies?
The same safety with half of the space. The price is more calculating when something is broken.
?? A user changes one page of a 200 MB file. What does a good sync program send?
Only the blocks whose fingerprint has changed.
