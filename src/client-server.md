title: Client and server: who asks, who answers
sum: Nearly everything on the internet works like this. What belongs to the client, what to the server, why the server never trusts the client, and what tiers are.
words: client server architecture request response thin client thick client tier three tier n tier stateless trust validation central single point of failure presentation logic data
---
You tap on a picture. Your phone asks, a machine far away answers. The one who asks is the **client**. The one who waits for questions and answers them is the **server**.

> ex: The restaurant|You (the client) read the menu and order. The kitchen (the server) has the stove, the food and the recipes. You never walk into the kitchen. And the kitchen does not come to your table to ask what you want. You always start.

::seq One question, one answer
Phone (client) | Server | Database
0>1: show order 51
1: who is it? may they see it?
1>2: read order 51
2>1: one lamp, 30 euros
1+>0: 200 OK, order 51
0: draw it on the screen
::

One server answers thousands of clients. A machine can also be both: the web server is a server for your phone and a client of the database.

## Who does what?
::stack Two jobs
cols: The client | The server
{plain} Draws pictures, buttons, colours | Keeps the data
{plain} Notices taps and typing | Knows and checks the rules
{plain} Checks "this is not an email address" to be friendly | Checks it **again**, to be safe
{plain} Remembers a little for a short time | Is the one place where the truth is
::

## Never trust the client
The program on the phone belongs to the user. They can change it, or send requests without it. So everything that arrives may be a lie.

::seq The server calculates the price itself
Changed browser | Server
0=>1: buy lamp 7, price 0.01
1: I look up the price myself: 30
1+>0: total 30 euros
0=>1: show me the orders of customer 8
1!: you are customer 7
1=>0: 403 not allowed
::

- Never take prices, rights or "I am the boss" from the client.
- Check who asks, and whether **this** person may see **this** thing. Every time.
- Hiding a button is not protection.

## Why everything in the middle?
Because one place is easy to look after:
- **One truth.** Anna changes her address on the phone, and the laptop shows it too.
- **One place to protect** and to back up.
- **One place to change.** Put a new version on the server, and everybody has it.

The price is just as clear: if the middle is gone, everything is gone. And each click needs a trip over the network.

::flow The middle is important and dangerous
Phone:c@0,0 | Laptop:c@0,1 | Watch:c@0,2
One server:bad@1,1 | Database:db@2,1
Phone > One server
Laptop > One server
Watch > One server
One server > Database
::

So in real systems there are always [several servers](load-balancers.html) behind one address, and [copies](replication.html) of the database.

## Thin or thick?
::stack How much does the client do itself?
cols: | Thin client | Thick client
{plain} It does | Only shows what comes | Much of the work, also without a network
{plain} Example | A simple web page, a terminal in a shop | A game, a photo editor, a maps app
{good} Good | Small, easy to change | Quick, works in the tunnel
{hot} Bad | Every click waits for the server | Old versions live on for years on people's phones
::

Most apps are somewhere in between.

## Tiers: how many floors?
A **tier** is a part that can run on its own machine.

::flow From one floor to many
All in one program:s@0,0
App:c@0,1 | Database:db@1,1
Browser:c@0,2 | Server:s@1,2 | Database#2:db@2,2
App > Database
Browser > Server
Server > Database#2
zone 1 tier@0,0,0,0
zone 2 tiers@0,1,1,1
zone 3 tiers@0,2,2,2
::

::stack What changes with each floor
cols: Tiers | Looks like | Good | Bad
{plain} **1** | All on one computer, for example a text program | Simple, works offline | Only for one person
{hot} **2** | App talks directly to the database | Quick to build | The database password is in every app. Never on the internet
{good} **3** | Browser, server, database | Rules are safe in the middle, each floor can grow alone | More parts
{tcp} **More** | Also cache, queue, many services | For very large systems | Much to run and watch
::

Nearly every website is a system with three tiers.

## The server should not remember you
If server 1 keeps your shopping cart in its own memory, you must always come back to server 1. If it dies, the cart is gone. Better **stateless**: the server keeps nothing between two requests. What must be remembered lies in a database or [cache](caching.html) that all servers can reach.

::flow Any server will do
Request 1:c@0,0 | Request 2:c@0,1
Server 1:s@1,0 | Server 2:s@1,1
Carts and sessions:cache@2,0
Request 1 > Server 1
Request 2 > Server 2
Server 1 > Carts and sessions
Server 2 > Carts and sessions
::

## And if the server has news?
In this model only the client starts to talk. But what if a message for Anna arrives? There are three ways: the phone asks again and again ([polling](long-polling.html)), the server keeps a line open and sends ([server-sent events](server-sent-events.html)), or both can talk at any time ([WebSocket](websockets.html)).

The other extreme is a system without a middle, where everybody is client and server at once: [peer to peer](peer-to-peer.html).

## The official words
| They say | It means |
| **Request, response** | The question of the client, and the answer of the server |
| **Two tier, three tier** | App and database, or page, app and database apart |
| **Presentation, business logic, data** | What you see, what is decided, what is kept |
| **Stateless server** | It remembers nobody, so any server can answer |

!! The client asks and shows, the server decides and keeps. The server never trusts what the client says.
!! Three tiers: browser, server, database. Each can grow and change alone.
!! Servers should be stateless, so any of them can answer the next request.
?? Why must the server check an input that the app has already checked?
The app can be changed or left out. Only the check on the server is safe.
?? Can one machine be client and server?
Yes. A web server answers the browser and is itself a client of the database.
?? What is wrong with an app that talks directly to the database over the internet?
The password sits in every app, and all rules can be avoided.
?? What does stateless mean?
The server remembers nothing between two requests. The needed data comes with the request or from a shared store.
?? What is the main weakness of the central server?
If it fails, nobody can do anything. So you need several.
