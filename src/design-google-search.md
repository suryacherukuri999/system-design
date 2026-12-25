title: Design Google Search
sum: 50 billion pages, and the ten best ones appear in a fifth of a second. How the web becomes one huge word list, how links decide who is on top, and why the slowest machine sets the speed.
words: design google search engine web index inverted index pagerank ranking bm25 crawler shards tail latency spelling query spam snippets freshness
---
When you press Enter, Google does not run through the web. That would take months. It looks into a **word list that was made beforehand**. So there are two very different jobs: making the list, slowly, day and night, and answering, very quickly.

> ex: The last pages of a thick book|You look for "elephant" in a book of 900 pages. Nobody reads all of them. You open the list at the end: "elephant: 12, 340, 671". Somebody did the hard work before you came.

## What should it do?

::stack Agree on this first
cols: What people can do | How well
{plain} Type some words, get the ten best pages | In about 200 ms
{plain} Make typing mistakes | "Did you mean ...?"
{plain} See two lines of text for each page | With their words in it
{plain} Find today's news | After minutes, not after weeks
{plain} Always get an answer | Better 99% of the pages than no answer
::

We leave out pictures, maps and advertising.

## Rough numbers

::steps Too much for one machine, in every line
Pages | 50 billion × 50 KB of text | 2.5 PB
Word list | about a quarter of the text | 600 TB
Pieces of the list | 1 TB on each machine | 600 pieces
Questions | 7 billion per day | 80,000 per second
Regions | 20 around the world | 4,000 per second in each
::

Each piece has 5 copies, so that they share the work and one may die: 600 × 5 = **3,000 machines in each region**, only for the word list.

## Three machines in one

::flow The upper two work all the time, the lower one only when you ask
The web:x@0,0 | 1 Collect:s@1,0 | Page store:db@2,0
2 Prepare:s@1,1 | Word list:hl@2,1
You:c@0,2 | 3 Answer:s@1,2
The web > 1 Collect
1 Collect > Page store
Page store > 2 Prepare
2 Prepare > Word list
You <> 3 Answer
Word list > 3 Answer
::

They only share the stores between them. If collecting stops for an hour, nobody who searches will notice.

**Collecting** has its own lesson: [design a web crawler](design-web-crawler.html). It shows how the robot finds new pages, how it stays polite, and how often it comes back: news every 15 minutes, quiet pages once a month.

## Preparing the word list

For each word the list knows on which pages it stands. How a text becomes words, and how two lists are cut together, is shown in [search](search.html). Here we look at what is special when the list is enormous.

### One entry

::stack What the list keeps for the word "lamp"
cols: Page | How often | At which places | Where
{plain} 1000017 | 3 | 4, 90, 212 | title, text
{plain} 1000020 | 1 | 55 | text
{plain} 1000024 | 2 | 1, 8 | name of a link
{plain} 1000051 | 7 | 3, 9, 14 ... | title, text
::

The places are needed for "red lamp" in this order. And a word in the title counts more than a word at the bottom.

::cells Only the steps are stored: 7 digits become one or two
row Page number: 1000017, 1000020, 1000024, 1000051
row Stored: 1000017, +3:ok, +4:ok, +27:ok
::

The numbers are sorted, so the steps are small, and small numbers need little space. This makes the list several times smaller.

### How do we cut it into 600 pieces?

::stack Cut by page or by word?
cols: Question | By page (this is usual) | By word
{plain} What one piece holds | all words of its own pages | some words, for the whole web
{plain} Who is asked | all 600 | one piece per word
{plain} What travels | 10 best pages from each | lists with millions of numbers
{plain} A piece is gone | 1 page of 600 is missing | a word is missing completely
{plain} Popular words | shared by all pieces | one piece is overrun
::

We cut by page. Asking everybody sounds wasteful, but each one has little to do, and they all work at the same time.

### Not all pieces of the list are equally popular

::stack Most questions never touch a slow disk
cols: Where it lies | How much of the list | What it is
{good} Memory | about 5% | common words, and the best known pages
{plain} Fast disk (SSD) | about 20% | words that are asked now and then
{plain} Slow disk | about 75% | rare words
::

### New pages without a new list

Building the whole list takes many hours. Today's news cannot wait for that.

::flow A small list for today, a large one for everything else
New pages:x@0,0 | Small list:hl@1,0 | Large list:db@2,0
Question:c@1,1
New pages > Small list: minutes
Small list ~> Large list: merged at night
Question > Small list
Question > Large list: both are asked
::

A page that was deleted gets a mark: "do not show". It really disappears with the next merge.

## Which ten come first?

"Red lamp" stands on 2 million pages. The order is the real work. Two questions decide.

### Question 1: does the page fit these words?

A page with "lamp" ten times fits better than a page with it once. Ten times better? No:

::plot The tenth "lamp" hardly counts any more
x: how often the word stands on the page
y: points
xt: 1, 5, 10, 15, 20
yt: 1, 2
line points [good]: 0 0, 1 1, 2 1.38, 3 1.57, 5 1.77, 10 1.96, 15 2.04, 20 2.08
::

This rule is called **BM25**. It has two more ideas: rare words count more than common ones ("saffron" more than "the"), and in a very long text a word counts a little less.

### Question 2: is the page good at all?

The founders of Google had a simple idea: **a link is a recommendation**. And a recommendation from an important page counts more. This is **PageRank**.

::flow Who recommends whom?
A:s@0,0 | C:hl@1,0 | D:s@2,0
B:s@0,1
A <> C: each to the other
D > C
A > B
B > C
::

All pages begin with 25 points. In each round every page gives its points away, in equal parts, to the pages it links to. A small part, 15%, goes into a common pot that is shared by everyone. After some rounds the numbers stand still:

::stack C wins, and A profits from it
cols: Round | A | B | C | D
{plain} Start | 25 | 25 | 25 | 25
{plain} 1 | 25 | 14 | 57 | 4
{plain} 2 | 52 | 14 | 30 | 4
{plain} 3 | 29 | 26 | 41 | 4
{good} After 50 | 37 | 20 | 39 | 4
::

Look at A: only one page links to it. But it is C, the most important one. Nobody links to D, so it only gets its part of the pot.

```python
links = {"A": ["B", "C"], "B": ["C"], "C": ["A"], "D": ["C"]}
score = {page: 25 for page in links}

for _ in range(50):
    new = {page: 0.15 * 25 for page in links}
    for page, goals in links.items():
        for goal in goals:
            new[goal] += 0.85 * score[page] / len(goals)
    score = new

print({p: round(s) for p, s in score.items()})
# {'A': 37, 'B': 20, 'C': 39, 'D': 4}
```

For 50 billion pages this runs on thousands of machines, once in a while. The points do not depend on the question, so they are ready long before you ask.

### First roughly, then exactly

::steps Fewer pages in each step, more thinking for each one
All words are on the page | from the word lists | 2 million pages
Quick points | words + PageRank, in every piece | the best 500
Exact points | a trained model with hundreds of signals | the best 10
::

The signals of the last step: do the words stand close together? How fresh is the page? Do people come straight back after clicking? A model has learned from many examples, judged by people, what a good order looks like.

## One question on its way

First the question itself is cleaned:

::steps "cheep flihgts to Rome"
Small letters, single words | cheep, flihgts, to, rome
Spelling | cheap, flights, to, rome
Same stem | flight, flights
Same meaning | flight or plane ticket
What do you want? | to buy: show prices and dates
::

Then it goes to all pieces at once:

::lanes 220 ms from Enter to the answer
x: 0 ms, 40, 80, 120, 160, 200, 240
lane Network :: 0-0.75 there; 4.75-5.5 back
lane Question :: 0.75-1.25 clean:cool
lane 600 pieces :: 1.25-3.25 each one finds its best:ok
lane Order :: 3.25-4.25 exact points:warm
lane Texts :: 4.25-4.75 lines:cool
::

At the end, the two lines of text are taken from the page store, for ten pages only.

### The slowest one sets the speed

Each machine is quick 99 times out of 100. Once in 100 times it is slow, for example because it is cleaning up its memory. That sounds harmless. But you ask **600** of them:

::bars How many questions meet at least one slow machine?
1 machine asked | 1% | 1 | good
600 asked | 99.8% | 99.8 | hot
600, with a second try | 6% | 5.8 | good
::

Two tricks help. **Ask a copy too:** if a piece has not answered after a short wait, its copy gets the same question, and the first answer counts. **Do not wait for the last one:** after 100 ms we take what is there. If 3 of 600 are missing, nobody will notice.

### Many people ask the same

A few questions come again and again. About 40% of all answers come straight from a [cache](caching.html), without asking one single piece.

::stack How long may an answer be kept?
cols: Question | Kept for | Why
{plain} "weather rome" | 15 minutes | it changes
{plain} "how high is Mount Everest" | a day | it stays the same
{hot} "earthquake" | seconds, while something is happening | old news would be bad
::

## People who cheat

Being on top is worth money, so some try tricks:

::stack Four tricks and how we notice them
cols: Trick | What helps
{plain} The same word 200 times | the points hardly grow after ten times
{plain} Thousands of bought links | links that jump up in one night, from pages that are bad themselves
{plain} White words on a white ground | look at the page like a person, not only at its text
{plain} Another page for the robot | come again, dressed as a normal browser
::

Clear cases leave the list. Doubtful ones lose points.

## The whole picture

::flow Above the slow side, below the quick side
The web:x@0,0 | Crawler:s@1,0 | Page store:db@2,0 | PageRank:s@3,0
Addresses:q@1,1 | List maker:s@2,1 | Page points:db@3,1
You:c@0,2 | Questions:hl@1,2 | 600 pieces:s@2,2 | Exact order:s@3,2
Cache:cache@1,3
The web > Crawler
Crawler > Page store
Crawler <> Addresses
Page store > PageRank: links
Page store > List maker
PageRank > Page points
List maker > 600 pieces
You > Questions
Questions > 600 pieces
600 pieces > Exact order
Page points > Exact order
Questions <> Cache
::

## When something fails

| What happens? | What do we do? |
| One machine with a piece dies | Four copies have the same piece |
| A whole piece does not answer | We answer without it: 1 page of 600 is missing |
| Crawling stands still | Searching goes on, the list only gets older |
| The new list is broken | Go back to the list of yesterday, it is still there |
| A region is down | [DNS](dns.html) and load balancers send people to the next one |
| A sudden rush for one question | The cache answers, and only one request makes the new answer |

## The official words
| They say | It means |
| **Inverted index** | The list from each word to the pages that hold it |
| **Posting list** | The pages of one word |
| **Scatter gather** | Ask all parts of the index, then put the best together |
| **Snippet** | The short piece of text under the title |
| **Freshness** | How new the index is |
| **Tail latency** | The slowest of many parts decides |

!! I separate three systems: crawling, building the index, and serving. They share only storage, so each one can fail or grow alone.
!! The index is cut by document: every query goes to all shards, each returns its top results, and a second, expensive ranking step looks only at the best 500.
!! With 600 shards the slowest one sets the latency, so I send a second request to a replica after a short wait and accept partial results.

?? Why is the word list cut by page and not by word?
Cut by page, each piece has a small job and sends only its ten best pages. Cut by word, lists with millions of numbers would travel through the network, and the piece with a popular word would be overrun.

?? What is the idea of PageRank?
A link is a recommendation. Pages give their points to the pages they link to, round after round. So one link from a well-known page counts more than a hundred from unknown ones.

?? Why two steps for the order?
Exact points with hundreds of signals are too slow for 2 million pages. So quick points choose 500, and only these are looked at closely.

?? Each machine is slow in only 1% of the cases. Why is that a problem?
Because we ask 600 at once and need all of them. The chance that none of them is slow is almost zero. So we ask a copy after a short wait and go on without the last ones.

?? How does a new page get into the results within minutes?
It goes into a small, fresh list. Each question asks the small and the large list. At night the small one is merged into the large one.
