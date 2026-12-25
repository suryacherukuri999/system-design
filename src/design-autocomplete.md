title: Design search suggestions
sum: You type "sys" and at once ten good suggestions appear. How that works in under 100 ms, for billions of searches.
words: design autocomplete typeahead search suggestions trie prefix tree top k ranking cache debounce google search box
---
## What should it do?
::stack Agree on this first
cols: What it does | How well
{plain} 10 suggestions for each letter you type | In under 100 ms, otherwise you are already further
{plain} The most frequent searches first | New trends visible within an hour
{plain} No insults, nothing forbidden | 5 billion searches per day
::

## Rough numbers
::steps More questions than searches
Searches per day | 5 billion | 50,000 per second
Letters typed for each | about 6 questions | 300,000 per second
At the peak | times 2 (somewhere it is always day) | 600,000 per second
Different searches that matter | 100 million × 30 bytes | 3 GB
::

Very many questions, but only **3 GB** of texts. That fits into the memory of one machine. Good news.

## Why not simply SQL?
`WHERE text LIKE 'sys%' ORDER BY count DESC LIMIT 10` works with an index. But for the letter "s" it would have to sort 11 million entries. For 600,000 questions per second that is hopeless.

## The tree of letters (trie)
Each step down is one letter. Who types "s", "y", "s" walks three steps.

::tree All searches that begin with s
[s]*
  [sy]*
    [sys]*
      [system design]
      [system]
    [syrup]
  [sh]
    [shoes]
    [shop near me]
::

But to find the 10 most frequent below "s", you would have to look at the whole tree below it. So the trick is: **write the ten best at each place beforehand.**

::tables Each place already knows its answer
[prefix] typed, ten_best (ready)
s, shoes / system design / shop near me ... !ok
sy, system design / syrup / system ... !ok
sys, system design / system / system of a down ... !ok
::

Then an answer is only: find the place, read the list. Actually you do not even need a tree: a plain [key-value store](redis.html) with the typed letters as key does the same.

::stack Why it is still not too large
cols: Trick | Effect
{good} Only up to 20 letters | Nobody needs suggestions for longer ones
{tcp} Only searches with more than 10 per week | Most of the different texts disappear, because they were typed only once
{eth} Store numbers of texts, not the texts | 4 bytes instead of 30
::

The sum: about 500 million different beginnings × 10 numbers × 4 bytes = **20 GB** of ready lists, and the 3 GB of texts. Together this still fits into one machine.

## The two halves
::flow Answering is quick, learning is slow
Browser:c@0,0 | CDN and cache:cache@1,0 | Suggestion servers:hl@2,0 | Ready lists:cache@3,0
What people search:s@0,1 | Kafka:q@1,1 | Counting (Spark):s@2,1 | New lists:st@3,1
Browser > CDN and cache
CDN and cache > Suggestion servers
Suggestion servers > Ready lists
What people search > Kafka
Kafka > Counting (Spark)
Counting (Spark) > New lists
New lists > Ready lists: every hour
::

The two halves never disturb each other. If the counting stands still, the suggestions are only a little old.

### Learning
::steps Every hour
Count | How often was each text searched?
Weigh | This week counts more than last year
Throw out | Insults, private things, forbidden words | very important
For each beginning | "s", "sy", "sys" ... write down the ten best
Bring out | Build new lists beside the old ones, then switch over
::

### Trends within minutes
An earthquake: in 5 minutes everybody searches for it, but the hourly lists do not know it. So a small [stream job](batch-stream.html) also counts the last 15 minutes and mixes strong risers in.

::plot The hourly job alone would be too late
x: minutes after the event
y: searches for "earthquake"
xt: 0, 15, 30, 45, 60, 75
yt: 0, 50000, 100000
line [hot]: 0 200, 5 20000, 10 70000, 15 95000, 30 100000, 45 97000, 60 95000, 75 92000
mark 5 20000 r: the stream sees it here
mark 60 95000 b: the hourly list only here
::

## Asking less often
The cheapest question is the one you never ask.

::seq What the browser does
You | Browser | Server
0>1: s
1: waits 100 ms
0>1: y
0>1: s || you type quickly
1: 100 ms of silence
1>2: sys? || one question instead of three
2+>1: 10 suggestions
1: keeps them
0>1: t
1+: filters the old list first
::

- Wait until the fingers rest for a moment (**debounce**).
- "s" and "sy" are the same for millions of people: let the [CDN](cdn.html) keep the answers for some minutes. It answers perhaps 80% of all questions.
- If an older answer arrives **after** a newer one, throw it away. Otherwise the list jumps back.

## Growing
23 GB fit into the memory of every server, so each one has the whole list, and for more questions we only add servers. If it becomes 300 GB (many languages), cut by the first letters. But not simply 26 parts:

::bars Not all letters are equally popular
s | 11% | 11 | hot
c | 9% | 9
p | 8% | 8
q | 0.5% | 0.5 | good
x | 0.1% | 0.1 | good
::

So: "s" gets several machines, and "q, x, y, z" together one. Or cut by a [hash](sharding.html) of the typed text.

## More than counting
Real suggestions also look at you: your language, your place ("weather london"), your last searches. The general ten come from the ready list, and a small second step puts yours in front.

Typing mistakes ("sytsem"): for those take a [search index](search.html) that allows one wrong letter. But only if the normal way finds nothing, because it is slower.

## When something fails
| What happens? | What do we do? |
| Suggestion servers are down | Show nothing. The search itself works anyway |
| New lists are bad | Switch back to the last ones |
| A bad word appears | A block list that is checked on answering, works at once |

## The official words
| They say | It means |
| **Typeahead** | Another name for suggestions while typing |
| **Trie (prefix tree)** | A tree of letters |
| **Top k** | The best few for each beginning |
| **Ranking** | Which suggestion stands on top |
| **Precomputation** | The answers are ready before anybody types |

!! I calculate the ten best for every beginning beforehand. Then an answer is only one look-up in memory.
!! Learning runs separately every hour, and a small stream adds sudden trends.
!! The browser waits 100 ms, and the CDN keeps the answers for the short beginnings.

?? Why is LIKE 's%' with sorting too slow?
Millions of entries begin with s, and all of them would have to be sorted for each question.
?? What is a trie?
A tree in which each step is one letter. All words with the same beginning share a path.
?? What is stored at each place of the tree?
The ready list of the ten best suggestions for this beginning.
?? How do sudden trends get in?
A stream counts the last minutes and mixes strong risers into the ready lists.
?? What does "debounce" mean?
Wait for a short pause in typing before asking, so that not each letter causes a question.
