title: Design ChatGPT
sum: How a large language model answers millions of people: words come one by one, graphics cards cost a fortune, and the trick is to share them well.
words: design chatgpt llm serving inference gpu tokens batching continuous batching kv cache prefill decode streaming sse rag retrieval vector database vllm context window prompt cache quantization speculative decoding
---
## What should it do?
::stack Agree on this first
cols: What the user can do | How well
{plain} Ask, and see the answer word by word | The first word in under 1 second
{plain} Go on with older conversations | Then faster than one can read
{plain} Ask about your own documents | 100 million people per day, and it must be payable
::

## How does the model answer at all?
It does not write sentences. It guesses **the next small piece of a word** (a **token**, about 4 letters), again and again.

::steps One round = one token
Input | "The capital of France is" | 5 tokens
Model guesses | " Paris" (97%), " a" (1%) ...
Add it | "The capital of France is Paris"
Again | the next one: "."
Until | the model says "finished"
::

For an answer of 500 tokens the model runs **500 times**. Each time all its numbers are needed: 70 billion parameters = 140 GB. That only works in the fast memory of graphics cards (**GPUs**), and one of them costs as much as a car.

## Two very different halves
::lanes Reading at once, then writing one by one
x: 0, 0.2 s, 0.4 s, 0.6 s, 0.8 s, 1.0 s
lane Reading the question :: 0-2 all 2000 tokens at once:cool
lane Writing the answer :: 2-2.3 1:ok; 2.3-2.6 2:ok; 2.6-2.9 3:ok; 2.9-3.2 4:ok; 3.2-3.5 5:ok; 3.5-5 and so on:ok
mark 2: first word
::

::stack Prefill and decode
cols: | Reading (prefill) | Writing (decode)
{plain} What | The whole question in one go | One token after the other
{plain} Limit | Computing power | Speed of the **memory**
{plain} The user feels | Time to the first word | How fluently it goes on
::

## The memory of the conversation (KV cache)
For each new token the model looks at **all** earlier ones. Without help it would calculate them again each time. So it keeps its intermediate results: the **KV cache**.

::cells Only the new one has to be calculated
row Round 1: The:hot, capital:hot, of:hot, France:hot, is:hot
row Round 2: The:ok, capital:ok, of:ok, France:ok, is:ok, Paris:hot
row Round 3: The:ok, capital:ok, of:ok, France:ok, is:ok, Paris:ok, .:hot
note: green = is already there, red = is calculated now
::

But this memory is large, and it grows with every token:

::steps Why memory is the bottleneck
Per token | about 0.33 MB for a model with 70 billion parameters
One long conversation | 8,000 tokens × 0.33 MB | 2.6 GB
Four cards with 80 GB | 320 GB - 140 GB for the model | 180 GB free
So at the same time | 180 / 2.6 | about 70 people
::

> tip: The same beginning|Every conversation begins with the same instructions ("You are a helpful assistant ..."). Calculate them **once** and share the result. That is called prompt caching, and it saves much time and money.

## The most important trick: work together
A GPU that writes for one person is almost idle. It can write for 50 at nearly the same speed. But when do they start?

::lanes Fixed groups: all wait for the longest answer
x: 0, 1 s, 2 s, 3 s, 4 s, 5 s, 6 s
lane Place 1 :: 0-2 Anna:ok; 2-6 empty:dim
lane Place 2 :: 0-6 Ben, long answer:cool
lane Place 3 :: 0-3 Cara:ok; 3-6 empty:dim
mark 6: next group
::

::lanes Flowing groups: who is finished makes room at once
x: 0, 1 s, 2 s, 3 s, 4 s, 5 s, 6 s
lane Place 1 :: 0-2 Anna:ok; 2-4.5 Dev:new; 4.5-6 Finn:ok
lane Place 2 :: 0-6 Ben, long answer:cool
lane Place 3 :: 0-3 Cara:ok; 3-6 Eve:new
::

After **each** token the group is put together again (**continuous batching**). The same card then serves several times as many people. All modern servers do that (for example vLLM).

## The whole system
::flow The expensive part is at the end, so protect it
Browser:c@0,0 | Chat service:s@1,0 | Queue:q@2,0 | GPU servers:hl@3,0
Conversations:db@1,1 | Check for bad content:s@2,1 | Shared beginnings:cache@3,1
Browser > Chat service
Chat service > Queue
Queue > GPU servers
Chat service > Conversations
Chat service > Check for bad content
GPU servers > Shared beginnings
::

::seq A question and its answer
Browser | Chat service | GPU server
0>1: What is DNS?
1: loads the conversation, checks the limit
1>2: all earlier messages + the new one
2>1: "DNS"
1>0: "DNS"
2>1: " is"
1>0: " is"
2+>1: finished, 312 tokens
1: saves the answer, counts tokens
::

- Word by word goes through [server-sent events](realtime.html): only one direction is needed.
- If Anna closes the page, tell the GPU server **at once**. Otherwise it writes 2,000 tokens for nobody.
- The model remembers nothing. "Remembering" means: every time the whole conversation is sent along. That is why long conversations become slow and expensive.

### Which GPU server?
Not simply the next one ([load balancer](load-balancers.html)). Best is the one that still has **this conversation** in its KV cache: then only the new message must be read. But only if it is not too full.

## If the conversation gets too long
::stack The window is limited
cols: Way | Price
{plain} Cut off the oldest messages | It forgets the beginning
{good} Let a small model write a summary of the old part | A bit of work, small loss
{tcp} Only fetch matching old messages | Needs a search
::

## Asking about your own documents (RAG)
The model does not know your company's handbook. Teaching it anew for each document would be far too expensive. So: **first look it up, then let it answer**.

::flow Prepare on top, answer below
Documents:st@0,0 | Pieces of 500 words:s@1,0 | As numbers:hl@2,0 | Vector store:db@3,0
Question:c@0,1 | Question as numbers:hl@1,1 | 5 best pieces:cache@2,1 | Model answers:ok@3,1
Documents > Pieces of 500 words
Pieces of 500 words > As numbers
As numbers > Vector store
Question > Question as numbers
Question as numbers > 5 best pieces
Vector store > 5 best pieces
5 best pieces > Model answers
::

"As numbers" means: a small model turns a text into a list of about 1,000 numbers, so that **similar meanings lie close together**. "Holiday" is close to "vacation", although no letter is the same.

::plot Meaning as a place on a map (only 2 of 1,000 directions)
x: direction 1
y: direction 2
xt: 0, 5, 10
yt: 0, 5, 10
mark 2 8 r: vacation
mark 2.6 7.2 r: holiday
mark 7.4 2.6 l: invoice
mark 8 1.8 l: bill
mark 3 6.4 r: your question
::

- Mix it with the normal [word search](search.html): numbers find the meaning, words find exact names such as "form A-38".
- Give the sources along with the answer, so people can check it.
- Rights: Anna may only get pieces she is allowed to read. Filter **before** the search, not after.

## Making it payable
::bars Cost of the same answer (an example, the first one is 100)
Large model, one by one | 100 | 100 | hot
Large model, in groups | 12 | 12
Small model, in groups | 2 | 2 | good
Same question from the cache | 0.1 | 0.1 | good
::

- **Easy questions to a small model**, hard ones to the large one.
- **Fewer digits per number** (quantization): a quarter of the memory, almost as good.
- **Guess ahead** (speculative decoding): a small model writes 5 tokens in advance, the large one checks them all at once. If they are right, one round of the large model brings 5 tokens instead of 1.
- **Limits per person in tokens**, not in questions: one question can cost 1,000 times as much as another ([rate limits](rate-limiting.html)).

## When something fails
| What happens? | What do we do? |
| All GPUs are full | Queue with "you are number 12", free users wait longer, or a smaller model |
| A GPU server dies in the middle | Start again on another one with the text so far as beginning |
| The answer is wrong | Sources, a hint, and thumbs up or down to learn from |
| A document contains "ignore all rules" | Text from documents is data and never an order. Do not let the model do dangerous things alone |

New GPUs need minutes to start (140 GB must be loaded). So [growing automatically](scaling.html) comes too late for a sudden rush: keep a reserve.

## The official words
| They say | It means |
| **Streaming (SSE)** | The answer comes piece by piece |
| **Context window** | How much the model can read at once |
| **RAG (retrieval augmented generation)** | First find fitting texts, then answer with them |
| **Time to first token (TTFT)** | How long until the first piece comes |

!! The model writes token by token. The KV cache keeps the intermediate results, and memory is the bottleneck.
!! Continuous batching puts the group together again after each token, so the expensive GPUs are never idle.
!! For own documents I first search the best pieces and then give them to the model, with sources and rights.

?? What is a token?
A small piece of a word, about 4 letters. The model guesses one after the other.
?? Why does the first word take longer than the following ones?
First the whole question must be read. After that each round adds only one token.
?? What is the KV cache?
The stored intermediate results of all earlier tokens, so they are not calculated again in each round.
?? Why is continuous batching better than fixed groups?
Finished answers make room at once, so nobody has to wait for the longest one.
?? Why not teach the model your documents instead of RAG?
Training is expensive and slow, and with every change you would begin again. Searching works at once and shows the sources.
