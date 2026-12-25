title: Design a system for likes
sum: A heart, and next to it a number. It looks like the smallest feature in the world. But 2 billion hearts a day, and a star with 5 million in an hour, make it a real design question.
words: design likes counting system like button heart reaction counter unlike toggle hot post celebrity sharded counter aggregation kafka cassandra dedupe idempotent optimistic ui eventually consistent did i like this
---
How to count quickly, and why one row is too slow for a star, is in the lesson about [counting](counting.html). Here we build the whole feature: tapping, taking it back, the number, and the question "is **my** heart red?".

> ex: A guest book and a clicker|At the door of a museum lies a guest book, and next to it somebody clicks a little counter for each guest. If you want to know how many came, look at the counter. If you want to know whether **you** were there, look into the book. We need both, and the book is the truth.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Tap the heart, and tap again to take it back | Seen at once
{hot} Each person counts only once | Also if the phone sends it twice
{plain} Show the number | A few seconds old is fine
{hot} Show whether **my** heart is red | Always right
{plain} A star posts something | 20,000 hearts per second for one post
::

## Rough numbers

::steps Everybody looks, some tap
Hearts | 2 billion a day | 23,000 per second
In the evening | 3 times more | 70,000 per second
Numbers shown | 300 million people × 150 posts | 520,000 per second
Asked in packs of 20 posts | | 26,000 per second
The guest book | 2 billion × 40 bytes | 80 GB a day, 29 TB a year
::

## 1. Two questions that look alike

::stack The number and the red heart are different things
cols: | "How many?" | "Did I?"
{plain} The answer is | the same for everybody | different for each person
{plain} May it be old? | Yes, some seconds | No. Otherwise Anna taps again and again
{plain} Where from? | One number per post, in the cache | The guest book, or Anna's own list
::

Many people mix them up in the interview. Say early that you separate them, and the rest gets easy.

## 2. The guest book
One row for each heart. The key is **post and person together**, so there can never be two.

::tables The same hearts, sorted in two ways
[hearts by post] post, person, state
9, Anna, on
9, Ben, on
12, Anna, on
op copied
[hearts by person] person, time, post
Anna, 10:15, 12
Anna, 10:02, 9
Ben, 10:07, 9
::

- The first table answers "did Anna like post 9?" and "who liked post 9?".
- The second one answers "what did Anna like lately?".

These are only simple questions with a key, but very many writes. That fits [Cassandra or DynamoDB](cassandra-dynamo.html).

The phone does not say "one more". It says "**my heart on post 9 is on**". If the message comes twice, nothing changes the second time. That is [idempotent](idempotency.html).

## 3. On, off, on
Anna taps three times in one second. The messages take different ways, and the second one arrives last. Is the heart red at the end?

::cells Each tap has a number. An older one never wins
row Arrives: on (1), on (3), off (2):dim
row The row says: on (1), on (3), on (3):ok
row Count: +1:ok, 0, 0
note: off (2) is older than on (3), so it is ignored
::

The number comes from the phone and only goes up. We count **only when the state really changes**: from off to on is +1, from on to off is -1, everything else is 0.

## 4. From hearts to a number

::stack Three ways to get the number
cols: | Good | Not so good
{plain} Count the rows each time | Always exact | 5 million rows for one look
{plain} One number per post, +1 at each tap | Quick to read | 20,000 want to change the same number at once
{good} Write the heart now, add up a moment later | Quick to read **and** to write | The number is some seconds old
::

We take the third way. The heart is safe as soon as its row is written. The counting happens behind it.

::flow The tap does not wait for the counting
Tap:c@0,0 | Like service:s@1,0 | Guest book:db@2,0
Number in Redis:cache@0,1 | Adders:w@1,1 | List of changes:q@2,1
Tap > Like service
Like service > Guest book
Guest book > List of changes
List of changes > Adders
Adders > Number in Redis: each second
::

The list of changes comes out of the database itself ([change data capture](change-data-capture.html)). So no heart can be in the book and missing in the list.

::tables One second of a star's post
[list of changes] post, change, how often
9, +1, 20,300 times
9, -1, 300 times
op add up
[one message] post, change
9, +20,000 !ok
::

::bars Changes of this one number, per second
Every tap by itself | 20,000 | 20000 | hot
Added up, 10 adders | 10 | 10 | good
::

The ten adders share the work: each takes a part of the people, and each sends one sum per second. The normal posts need nothing special, they go the same way.

## 5. A page with 20 posts
The phone does not ask 20 times. It asks once.

::seq One question, one answer
Phone of Anna | Like service | Redis
0>1: 20 posts, I am Anna
1>2: the 20 numbers, and Anna's list
2+>1: numbers, list
1: which of the 20 are in the list?
1+>0: 20 numbers, 3 red hearts
::

**Anna's list** holds the posts she liked last, 1,000 numbers of 8 bytes. That is only 8 KB. But what about a post that is not in it? Was it never liked, or only long ago?

::flow Nearly always the answer is clear without the book
In Anna's list?:p@0,0 | Red:ok@1,0
Post newer than the oldest entry of the list?:p@0,1 | White:s@1,1
Look into the guest book:db@0,2
In Anna's list? +> Red: yes
In Anna's list? > Post newer than the oldest entry of the list?: no
Post newer than the oldest entry of the list? > White: yes
Post newer than the oldest entry of the list? > Look into the guest book: no
::

The second step is clever. The list goes back to March. The post is from May. If Anna had liked it, that was in May or later, so it **would** be in the list. So it is certainly white. Only very old posts need a look into the book.

## 6. "Liked by Ben and 12,400 others"
We do not search 12,400 people for Anna's friends. We do it the other way round: take her 20 closest friends and ask for each "did you like post 9?". These are 20 quick questions with a key.

::cells Start with the short list, not with the long one
row Friends of Anna: Ben:ok, Cara, Dev:ok, Eve, Finn, Gil
row Liked post 9?: yes:ok, no, yes:ok, no, no, no
::

## 7. My own tap must count at once
Anna taps. The number in Redis is one or two seconds behind. If it still says 12,400, she thinks it did not work.

::seq The phone does not wait
Anna | Phone | Like service
0>1: taps the heart
1+>0: red, 12,401, at once
1>2: my heart on post 9 is on
2+>1: written
---! only if there is no answer
1!: try again, later take the red away
::

The phone paints first and asks afterwards. That is called **optimistic UI**. And if she loads the page again? The service sees: Anna's heart is younger than the number. So it adds 1 for her.

For the others it does not matter. Above ten thousand we show "12.4K" anyway.

## 8. Every night: is it true?
Numbers that are only added up drift away: a worker dies, a message comes twice. So every night we count the rows of all posts that changed that day, and correct the number. The book is the truth, the number is only a copy. How the adders avoid most mistakes is in the lesson about [ad clicks](design-ad-clicks.html).

The same way helps against cheaters. If 5,000 fake accounts are found, their rows are deleted, and the list of changes brings 5,000 times -1. Nobody has to repair a number by hand.

## The whole picture

::flow The book above, the numbers below
Phone:c@0,0 | Like service:s@1,0 | Guest book:db@2,0 | Changes:q@3,0
Night check:w@2,1 | Adders:w@3,1
Numbers, last hearts:cache@2,2
Phone <> Like service
Like service <> Guest book
Guest book > Changes
Changes > Adders
Guest book > Night check
Night check ~> Adders
Adders > Numbers, last hearts
Like service <> Numbers, last hearts
::

## When something fails
| What breaks | What happens |
|---|---|
| The adders | Hearts are still written. The numbers stand still for a while, then they catch up |
| Redis | Numbers are read from the last saved copy, red hearts from the book. Slower, but right |
| One star, one machine too hot | The servers keep this one number in their own memory for 5 seconds ([hot keys](hot-keys.html)) |
| The guest book | The phone keeps the tap and sends it again later |

## The official words
| They say | It means |
| **Idempotent toggle** | Twice "like" is still one |
| **Sharded counter** | Ten small counters instead of one |
| **Write behind (aggregation)** | Collect for a second, then save the sum |
| **Eventual consistency** | The number may be a little old |
| **Denormalized count** | The sum stands ready in the post |

!! "I separate two questions. The count may be a few seconds old, but the user's own like must always be right."
!! "The primary key is post plus user, and the client sends the wanted state, not plus one. So retries and double taps do no harm."
!! "The count is built from the change stream and added up for one second. So 20,000 likes per second become ten updates."

?? Why does the phone send "my heart is on" and not "one more"?
A message can arrive twice. "On" twice is still on, but "one more" twice would be a wrong number.
?? "Off" was tapped second, but it arrives third. What happens?
Each tap has a number. The row already has number 3, so the older number 2 is ignored.
?? Why is the number allowed to be old, but not my red heart?
Nobody notices 12,400 instead of 12,430. But if my heart is white after a tap, I tap again.
?? How do you know without the guest book that Anna never liked a new post?
Her list reaches back further than the post is old. If she had liked it, it would be in the list.
?? Why count every night, if all is added up all day?
Adding up can lose or double something when a machine dies. The rows in the book are the truth.
