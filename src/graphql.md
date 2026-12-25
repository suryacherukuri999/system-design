title: GraphQL: ask for exactly what you need
sum: One address, one question that lists the fields, one answer in the same shape. No more, no less.
words: graphql query mutation subscription schema resolver n+1 dataloader over fetching under fetching depth limit
---
With REST the server decides what an answer contains. With **GraphQL** the **client** decides. It sends a list of fields, and gets back exactly those fields.

> ex: Set menu or buffet|REST is a set menu: you order number 7 and get everything that belongs to it, also the salad you do not eat. GraphQL is a list you hand to the kitchen: "rice, no salad, two pieces of fish".

## The two problems it solves
A phone wants to show a user's name and the titles of their last posts.

::seq With REST: too much, and too many trips
Phone | REST API
0>1: GET /users/7
1>0: name, email, birthday, address, 20 more fields || I only needed the name: **over-fetching**
0>1: GET /users/7/posts
1>0: title, full text, tags, likes of every post || I only needed titles
::

::seq With GraphQL: one trip, only what was asked
Phone | GraphQL API
0>1: { user(id: 7) { name posts(last: 2) { title } } }
1+>0: {"user": {"name": "Anna", "posts": [{"title": "Rome"}, {"title": "Snow"}]}}
::

- **Over-fetching:** you get fields you do not need.
- **Under-fetching:** one answer is not enough, so you must ask again.

## Question and answer have the same shape
::stack What you write and what you get
cols: The question | The answer
{plain} `{` | `{`
{plain} `user(id: 7) {` | `"user": {`
{plain} `name` | `"name": "Anna",`
{plain} `posts(last: 2) { title }` | `"posts": [{"title": "Rome"}, {"title": "Snow"}]`
{plain} `} }` | `} }`
::

## The schema: what can be asked
The server publishes a **schema**: all types, their fields and how they are connected. Tools read it and help you write questions, with suggestions while you type.

```graphql
type User {
  id: ID!            # ! means: never empty
  name: String!
  posts(last: Int): [Post!]!
}
type Post { id: ID!  title: String!  author: User! }

type Query        { user(id: ID!): User }          # read
type Mutation     { addPost(title: String!): Post } # change
type Subscription { newPost(userId: ID!): Post }    # news
```

::flow The data is a net of connected things. That is the "graph"
User:hl@0,0 | Post:s@1,0 | Comment:s@2,0
Like:s@1,1
User <> Post: posts, author
Post <> Comment: comments, post
Post > Like: likes
Comment ~> User: author
::

## Three kinds of operations
| Kind | For | Like in REST |
| **Query** | Reading | GET |
| **Mutation** | Changing | POST, PATCH, DELETE |
| **Subscription** | News by itself, usually over a WebSocket | (nothing) |

All of them go to **one** address, `POST /graphql`.

## Behind the scenes: resolvers
For every field the server has a small function that knows how to get it. It is called a **resolver**. The server walks through your question and calls one resolver after the other.

::flow One question, answered by several systems
Query: user, name, posts, title:t@0,1
GraphQL server:hl@1,1
Users database:db@2,0 | Posts service:s@2,1 | Old REST API:x@2,2
Query: user, name, posts, title > GraphQL server
GraphQL server > Users database: resolver for user
GraphQL server > Posts service: resolver for posts
GraphQL server > Old REST API: resolver for likes
::

So GraphQL is often a thin layer in front of what you already have.

## The famous trap: N+1 questions
You ask for 3 posts and the author of each. The simple way: one question for the posts, then **one more for every post**.

::seq The slow way: 1 + 3 questions to the database
GraphQL server | Database
0>1: SELECT * FROM posts LIMIT 3
1>0: 3 posts
0=>1: SELECT * FROM users WHERE id = 7
0=>1: SELECT * FROM users WHERE id = 4
0=>1: SELECT * FROM users WHERE id = 7
::

With 100 posts it is 101 questions. The fix is a **DataLoader**: it waits a tiny moment, collects all the ids, and asks once.

::seq The quick way: 2 questions
GraphQL server | Database
0>1: SELECT * FROM posts LIMIT 3
1>0: 3 posts
0: collect the ids: 7, 4, 7
0+>1: SELECT * FROM users WHERE id IN (7, 4)
1>0: both users at once
::

## Dangerous questions
The client can ask for anything, also for this:

`{ user { posts { author { posts { author { posts ... } } } } } }`

A few nested levels can mean millions of rows. Protection:

::stack How to keep it under control
cols: Rule | Example
{good} Depth limit | At most 7 levels
{good} Cost limit | Every field costs points, a question may cost 1,000
{good} Pages for every list | At most 100 posts at a time
{good} Known questions only | Your own apps register their questions, all others are refused
{good} Time limit | Stop after 5 seconds
::

## Errors look different
GraphQL often answers **200 OK** even if one field failed. The rest of the data still comes. So always look into `errors`.

::note Part of the data, and one error
HTTP/1.1 200 OK ||
{"data": {"user": {"name": "Anna", "posts": null}}, || the name worked
 "errors": [{"path": ["user", "posts"], || which field failed
   "message": "Posts service did not answer"}]} || why
::

## Caching is harder
A REST answer has its own address, so a CDN can keep `/users/7`. GraphQL questions all go to the same address with POST, and each one is different. Ways out: a client library that keeps single things by id (Apollo, Relay), or **persisted queries**, where a question gets a short id and can be fetched with GET.

## REST or GraphQL?
::stack Side by side
cols: | REST | GraphQL
{plain} Addresses | Many, one per thing | One
{plain} Who decides the fields | The server | The client
{plain} Trips for one screen | Often several | One
{plain} Caching in a CDN | Easy | Extra work
{plain} Status codes | Useful | Mostly 200
{plain} Danger | Many trips | Huge questions, N+1
{good} Best for | Public, simple APIs | Many different screens and clients
::

!! GraphQL helps when many clients need different parts of the same data. For a simple API, REST is easier to cache and run.
!! I use a DataLoader against N+1, and limits on depth and cost against very expensive questions.
!! GraphQL can sit in front of existing REST and gRPC services, one resolver per field.

?? What are over-fetching and under-fetching?
Over: the answer has more than you need. Under: it has too little, so you must ask again.
?? What is a resolver?
The function on the server that knows how to get the value of one field.
?? You ask for 50 posts with their authors and the database gets 51 questions. What is this called and how do you fix it?
The N+1 problem. Collect the author ids and load them in one question, for example with a DataLoader.
?? Why is caching harder than with REST?
All questions go to one address with POST and each may be different, so a CDN has no fixed address to keep.
