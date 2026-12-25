title: Design a text sharing page (like Pastebin)
sum: Paste a text, get a link, send it to a friend. A small system with nice questions: where the text lives, how it disappears again, and how to show something exactly once.
words: design pastebin paste text sharing gist expire ttl burn after read object storage cdn redis lifecycle conditional write tombstone link preview xss unguessable key
---
Ben's program shows an error of 300 lines. He pastes it into a page, gets a short link, and sends the link to Anna. She opens it and reads. No account, no file, no mail attachment.

It looks like the [link shortener](design-url-shortener.html), but the shortener stores 100 letters and we store up to **10 MB**. And we make a new promise: the text can disappear again.

> ex: A row of lockers at the station|You put a letter into a locker and get a number. Whoever knows the number can read the letter. After a week the locker is emptied. And there is one special locker that burns the letter as soon as it was read once.

## What should it do?
::stack Agree on this first
cols: It should | It should not
{good} Store a text, give back a link | Accounts and folders
{good} End after 10 minutes, a day, a month or never | Change a text later
{good} "Show it only once" if wanted | Search in all texts
{good} Show it to everybody who has the link | Show it to people who only **guess** links
::

## Rough numbers
::steps Small, but it grows
New texts | 3 million per day, 8 KB on average | 35 per second, 175 at the peak
Reading | 12 times each | 420 per second, 2,100 at the peak
The texts | 3 million × 8 KB | 9 TB per year
The facts | 3 million × 200 bytes | 0.2 TB per year
::

::bars After ten years, in TB
Texts | 88 | 88 | warm
Facts about them | 2 | 2 | ok
::

Nearly everything is text that nobody searches in. We only give it back as it is. An [object store](object-storage.html) does this for a tenth of the price of a database. The small facts go into a [key-value database](key-value-stores.html).

::tables One line of facts
[pastes] link, where is the text, ends, once, state
aZ3k9QxP2m, 1-day/7f3c.., Dec 26 10:15, no, there
Tq81LmW0vB, 1-week/90ab.., Dec 31 08:00, yes, there
p0Xc77RnEe, never/12de.., none, no, removed !hot
::

## Making one
::seq First the text, then the facts
Ben | Paste service | Object store | Facts
0>1: text, "one day"
1: not empty? below 10 MB?
1>2: store under a random name
2+>1: stored
1>3: aZ3k9QxP2m, if it is still free
3+>1: written
1+>0: here is your link
::

Why this order? If we stop in the middle, there is a text without facts. Nobody sees it, and a cleaner removes it. The other way round, Ben would have a link that leads to nothing.

And why has the text its own random name? If the link name is already taken, we only roll a new one. The text does not have to be sent again.

## Can a stranger guess a link?
The link is the only lock on the door. With numbers like 1001, 1002, 1003, everybody could read everything. So the link has **random** letters from a good source of luck. But how many?

::bars How many guesses until you hit a real text? (after 10 years, 11 billion texts)
scale: log
6 letters | 5 | 5 | hot
8 letters | 20,000 | 20000 | warm
10 letters | 77 million | 77000000 | ok
::

Ten letters or digits. And whoever asks for 100 wrong links per minute is [slowed down](design-rate-limiter.html).

## Reading one
A text never changes. That is a gift: every copy is right, as long as the text may be seen at all.

::flow Three places in front of the store
Anna:c@0,0 | Copy near Anna (CDN):cache@1,0
Paste service:hl@1,1 | Shared cache:cache@2,1
Facts:db@1,2 | Object store:st@2,2
Anna > Copy near Anna (CDN)
Copy near Anna (CDN) > Paste service: not here?
Paste service > Shared cache
Paste service > Facts: not here?
Paste service > Object store
::

Only texts below 1 MB go into the shared cache. One text of 10 MB would push out more than a thousand small ones.

::stack How long may a copy live?
cols: Text | Copy near the reader | Shared cache
{good} Ends in a month | 1 hour | 1 hour
{warm} Ends in 7 minutes | 7 minutes | 7 minutes
{hot} "Only once" | never | never
::

The rule: one hour, or until its end, whichever comes first.

## Showing strange text
Anybody can paste anything, for example a small program that steals passwords.

::stack The same text, two ways to show it
cols: What Ben pasted | What happens
{hot} `<script>steal()</script>` put into the page as it is | The browser of Anna **runs** it
{good} The same with `&lt;` instead of `<` | The browser **shows** the letters
::

So every text is shown as plain letters, never as part of the page ([more about such attacks](security.html)). The "raw text" view lives on a **different domain**, so even a mistake there cannot reach the login of the main page.

## The end of a text
Three things must happen, and they may happen at different times.

::lanes A text for one day
x: 0 h, 12 h, 24 h, 36 h, 48 h
lane Can be opened :: 0-2 yes:ok; 2-4 "This text is gone" (410):hot
lane Facts :: 0-2.9 stored; 2.9-4 deleted:hot
lane Text in the store :: 0-3.4 stored; 3.4-4 deleted:hot
mark 2: the end
::

The first line is the promise. At **every** reading the service looks at the end time. The other two are only cleaning, and cleaning may be late.

::steps Who cleans?
The facts | The database can delete lines by itself when their time is over
The text | The name begins with its lifetime: `1-day/`, `1-week/`, `1-month/`. The store has a rule for each beginning: "delete in `1-day/` what is older than 2 days"
Leftovers | Once a week a worker looks for texts without facts
::

No service of ours has to walk through billions of texts.

## Taking a text down
Somebody pasted a list of passwords. It must go **now**, also from the caches. Simply deleting the copy has a hole.

::seq A slow reader could bring it back
Reader | Shared cache | Facts | Admin
0>2: may I show aZ3k?
2>0: yes, it is there
3>2: state = removed
3>1: write "removed" for 2 hours || do not just delete it
0>1: put the text in, if nothing is there
1x>0: no, there is a sign "removed"
::

A sign in the cache is better than an empty place. After the sign is up, we also tell the CDN to throw away its copies.

## Only once
Two people press "open" in the same moment. Both read "still there". Both get the text. That is wrong.

::seq One of them must win
Anna | Paste service | Facts | Cara
0>1: open
3>1: open
1: load the text for both
1>2: Anna: set to "burned", if it is "there"
2+>1: done
1>2: Cara: set to "burned", if it is "there"
2x>1: no, already burned
1+>0: the text
1=>3: gone
::

The database does the check and the change in **one step**, so only one can win. The text is loaded **before** this step. If loading fails, nothing is burned.

> warn: The curious chat program|Ben sends the link in a chat. The chat program opens it by itself to show a little preview, and the text is burned before Anna has seen it. So the link only shows a page with a **button**: "Show the text. It can be seen only once." A preview program does not press buttons.

## The whole picture
::flow Reading comes through the CDN, new texts go directly to the service
Readers:c@0,0 | CDN:cache@1,0
Writers:c@0,1 | Paste service:hl@1,1 | Shared cache:cache@2,1
Object store:st@1,2 | Facts:db@2,2
Readers > CDN
CDN > Paste service
Writers > Paste service
Paste service > Shared cache
Paste service > Object store
Paste service > Facts
::

## When something fails
| What breaks | What happens |
|---|---|
| One paste service | The others go on, they remember nothing important |
| The shared cache | 2,100 questions per second go to the database and the store. They can take it |
| The object store | Popular texts still come from the copies. New ones must wait |
| The cleaner | Old texts cost money for some days, but nobody can open them |

## The official words
| They say | It means |
| **Presigned URL** | A link that allows one upload or download |
| **Expiry (TTL)** | The day after which it is gone |
| **Unguessable ID** | So long and random that nobody finds it by trying |
| **XSS (cross site scripting)** | Strange code in the text that runs in the page |
| **Tombstone** | A note "deleted", removed later |

!! "The text goes to object storage, the metadata to a key-value store. The text is written first, the metadata last."
!! "Expiry is checked on every read. The real deletion is done later by lifecycle rules."
!! "For burn after reading I use a conditional update, so exactly one reader wins, and a button protects against link previews."

?? Why not store the texts in the database?
They are 98% of all bytes and nobody searches in them. A database is about ten times more expensive per TB and gets slow backups. The store gives back bytes just as well.
?? A text ends at 10:15, but its bytes are deleted the next day. Is that a problem?
No. The service checks the end time at every reading and answers "gone" from 10:15 on. Deleting is only cleaning.
?? Why is a removed text marked in the cache and not just deleted?
A slow reader who asked before the removal could put the old text back into the empty place. The mark stops this.
?? Two people open an "only once" text at the same moment. How do you make sure that only one sees it?
The state is changed from "there" to "burned" with a condition, in one step in the database. Only one of the two changes succeeds.
?? Why does an "only once" link first show a button?
Chat programs and mail scanners open links by themselves. Without the button they would use up the only view.
