title: Design a calendar (Google Calendar)
sum: Meetings, invitations, reminders. It all looks simple, until a meeting repeats every week, the clocks change in spring, and one guest sits in Tokyo.
words: design calendar google outlook event meeting recurring rrule repeating series time zone utc daylight saving summer time free busy slot merge intervals invite rsvp guest reminder conflict overlap room booking sync token offline
---
> ex: The timetable on the classroom wall|It says "Monday, 9 o'clock: maths". One line, not 40 lines for 40 Mondays. If one lesson is cancelled, somebody sticks a small note on it for that day. We build exactly this: **one rule, and a few notes**.

## What should it do?

::stack Agree on this first
cols: What is needed | How well
{plain} Enter a meeting, show my week | Within 200 ms
{hot} Repeat it: "every Monday at 9" | Still at 9 when the clocks change
{plain} Invite people, they say yes or no | All see a change within seconds
{plain} Remind me 10 minutes before | On time, and only once
{plain} Find a time when all four are free | Within one second
::

## Rough numbers

::steps The numbers are not the problem
New meetings | 80 million people × 8 a week | 1,100 per second
Looks at the week | 80 million × 6 a day | 5,600 per second
Monday morning | 4 times more | 22,000 per second
Text | 1 KB for each meeting | 91 GB a day, 33 TB a year
::

A few machines can do that. The difficult part of this question is **time itself**.

## 1. Which meetings belong to this week?
Not only those that begin in it. A trip that started last Friday belongs to it, too.

::lanes Each begins before the other ends: then they overlap
x: Fri, Sat, Sun, Mon, Tue, Wed, Thu, Fri, Sat, Sun, Mon, Tue
lane This week :: 3-10 on the screen:cool
lane Party :: 1-2 no:dim
lane Trip :: 0-5 yes:ok
lane Dentist :: 6-7 yes:ok
lane Course :: 9-11 yes:ok
::

```sql
SELECT * FROM meetings
WHERE calendar = 7
  AND starts < '2026-01-19'   -- before the week ends
  AND ends   > '2026-01-12';  -- after the week begins
```

The same question tells us whether a new meeting collides with an old one.

## 2. Every Monday at 9

::stack Two ways to store it
cols: | One row for each date | One rule
{plain} "Each working day", ten years | 2,600 rows | 1 row
{plain} Move the whole series to 10:00 | Change all rows | Change 1 row
{plain} It never ends | Not possible | No problem
{plain} Show one week | A simple question | Must be worked out
::

We take the rule, and work it out only for the days on the screen.

::tables One rule becomes the meetings of the week you look at
[series] what, first day, time, repeats
Team talk, Mon 5 Jan, 9:00, weekly
op look at 14 Sep
[on the screen] what, when
Team talk, Mon 14 Sep 9:00 !ok
::

We do not walk through all Mondays. We **jump**: from 5 January to 14 September there are 252 days, and 252 / 7 = 36 with no rest. So there is a talk on that day.

The common way to write such a rule is **RRULE**, for example `FREQ=WEEKLY;BYDAY=MO`. All calendar programs understand it.

## 3. But on that one Monday...

::cells The rule stays. Two notes are stuck on it
row The rule: 5 Jan, 12 Jan, 19 Jan, 26 Jan
row Notes: none:dim, at 10 h:hot, cancelled:hot, none:dim
row On the screen: 9 h:ok, 10 h:ok, nothing:dim, 9 h:ok
::

A note says: series, **the day on which it would have been**, and what is different. So we find the right place, even if the talk was moved to Wednesday.

::stack The app asks: what do you want to change?
cols: Answer | What is written
{plain} Only this one | A note for this day
{plain} This one and all later ones | The old rule gets an end, a new rule begins
{plain} All of them | The rule itself
::

> tip: And if working it out is too slow?|To find a free hour for ten people, we need all their meetings. So a job in the background also writes the next three months as finished rows. "Soon" is read from the rows, "next year" is worked out from the rule.

## 4. What time is it?

::stack One moment, four clocks
cols: Place | The clock on the wall
{plain} New York | Wednesday, 10:00
{plain} London | Wednesday, 15:00
{plain} Tokyo | **Thursday**, 0:00
{good} In the database (UTC) | Wednesday, 15:00
::

**UTC** is the common clock of the world. It has no summer time. A single meeting is stored in UTC, and each phone translates it for its owner.

A series is different:

::tables In Chicago it is always 9 o'clock, in UTC it is not
[team talk] day, in Chicago, in UTC
Mon 12 Jan, 9:00, 15:00
Mon 13 Jul, 9:00, 14:00 !hot
::

If we had stored "every Monday 15:00 UTC", the talk would be at 10 o'clock in July. So a series is stored the way people say it: **9:00, America/Chicago**.

::flow How do I store this time?
Whole day?:p@0,0 | Only the date:ok@1,0
Does it repeat?:p@0,1 | Clock time and place:ok@1,1
UTC and place:ok@0,2
Whole day? > Only the date: yes
Whole day? > Does it repeat?: no
Does it repeat? > Clock time and place: yes
Does it repeat? > UTC and place: no
::

- A birthday is only a date. It stays on 3 May, also when Anna flies to Tokyo.
- Store the **name of the place**, not "minus 6 hours". Governments change their rules for summer time, sometimes only weeks before.

## 5. Anna invites Ben

::tables The meeting exists once. Ben gets a pointer with a copy of the time
[Anna's machine] id, when, version
51, 14 Jan 15:00, 6
op message
[Ben's machine] id, when, version, answer
51, 14 Jan 15:00, 6, yes
::

All data of one person lies on one machine ([sharding](sharding.html) by person). So "show my week" asks only one machine. That is why Ben's machine has its own small copy.

::seq Saved at once, Ben hears it a moment later
Anna | Calendar service | Queue | Ben's side
0>1: meeting 51, with Ben
1: save it and the message together
1+>0: saved
1>2: 51, version 6, for Ben
2>3: entry, push, mail
3~>1: Ben says yes
::

If Anna moves the meeting, the message goes out again with version 7. If version 6 arrives later than 7, it is ignored.

## 6. When are all four free?

::lanes One hour is left
x: 9 h, 10, 11, 12, 13, 14, 15, 16, 17
lane Anna :: 0-2 busy; 5-6 busy
lane Ben :: 1-3 busy; 7-8 busy
lane Cara :: 3-4 busy; 5-7 busy
lane Dev :: 0-1 busy
lane Together :: 0-4 busy:hot; 4-5 free:ok; 5-8 busy:hot
::

::steps Three steps
Collect | the busy times of all four, sorted by their beginning
Join | what overlaps or touches becomes one block | 9 to 13, 14 to 17
Look at the gaps | is one of them long enough? | 13 to 14
::

The service gives out only "busy from 9 to 11", never the title. Nobody has to know about Ben's visit to the doctor.

## 7. A meeting room is stricter than a person
A person may have two meetings at the same time. The app only warns. A room may not. And if two people book it in the same second, both look, and both see "free" ([double booking](double-booking.html)). So the database itself must say no:

```sql
-- PostgreSQL, with the extension btree_gist
ALTER TABLE room_times ADD CONSTRAINT only_one
EXCLUDE USING gist (room WITH =, during WITH &&);
```

In words: same room **and** overlapping time is refused.

## 8. The reminder

::flow Once a minute somebody looks ahead
Meetings:db@0,0 | Looker:w@1,0 | Queue:q@2,0
Phone:c@1,1 | Push service:s@2,1
Meetings > Looker: starts in 10 min?
Looker > Queue
Queue > Push service
Push service > Phone
::

- The same question is asked for "in one hour" and "in one day".
- Each reminder has a key: meeting, day, distance. So it is sent only once, even if two lookers find it.
- Was the meeting moved? Just before sending, we look once more. If it does not begin then, the reminder is thrown away.
- Nearly all meetings begin at a full or half hour. So most reminders come in the same minute, ten before. The queue takes this wave ([job scheduler](design-job-scheduler.html)).

## 9. Show my week, quickly

::cells One drawer for each week
row Week: 1, 2, 3, 4, 5
row Cache: full:ok, full:ok, emptied:hot, full:ok, full:ok
note: Anna moves a meeting in week 3. Only this drawer is emptied
::

The key is "Anna, 2026, week 3". With keys like "10 to 17 January" and "11 to 18 January" nobody would know which ones to empty.

## 10. Phone, laptop, aeroplane

::seq What is new since number 4711?
Phone | Calendar service
0>1: new since 4711?
1+>0: 2 changes, now 4713
--- in the aeroplane
0: Anna moves meeting 51
--- landed
0>1: my change, made on version 7
1=>0: no, it is version 8 by now
0: join both, or ask Anna
::

Each change in a calendar gets the next number. A device only has to remember the last one it knows. When something is new, a tiny push message tells the device to ask.

## The whole picture

::flow Reading is short, telling others happens behind it
Phone:c@0,0 | Calendar service:s@1,0 | Weeks:cache@2,0
Meetings, rules:db@1,1 | Looker:w@2,1
Push, mail:s@0,2 | Queue:q@1,2
Phone <> Calendar service
Calendar service <> Weeks
Calendar service <> Meetings, rules
Meetings, rules > Looker
Meetings, rules > Queue: invitations
Looker > Queue: reminders
Queue > Push, mail
Push, mail > Phone
::

## When something fails
| What breaks | What happens |
|---|---|
| The looker stops for 5 minutes | It remembers its last finished minute and goes on from there |
| The cache | The database answers, a little slower |
| The mail service | The meeting is saved, the mail waits in the queue |
| One database machine | Its copy takes over. Only the people on it wait some seconds |

## The official words
| They say | It means |
| **Recurrence rule (RRULE)** | "Every Monday" as one line instead of a thousand rows |
| **Exception (override)** | Only this one Monday is different |
| **Time zone, DST** | Keep the local time and the zone, not only UTC |
| **Free busy query** | When has everybody time |
| **Interval overlap** | Two meetings touch if each begins before the other ends |
| **RSVP** | Yes, no or perhaps |
| **Sync token** | "Give me what changed since this" |

!! "A series is one rule plus exceptions. I expand it only for the range on the screen, and precompute the next months."
!! "Single events are stored in UTC. A series keeps local time and the zone name, so 9 o'clock stays 9 o'clock when the clocks change."
!! "I shard by user, so a week view hits one shard. Each guest gets a small copy through a queue, with a version number."

?? How do you find out whether two meetings overlap?
They overlap if each one begins before the other one ends.
?? One Monday of a series is cancelled. What do you write?
Only a note: this series, this day, cancelled. The rule stays as it is.
?? Why is "every Monday 15:00 UTC" wrong for a talk in Chicago?
In summer 15:00 UTC is 10 o'clock there, not 9. The local time must be stored.
?? How do you find a free hour for four people?
Collect all busy times, sort them, join the overlapping ones, and look at the gaps.
?? Why does the app only check people, but the database must protect rooms?
People may have two meetings at once. A room may not, and two checks at the same time both say "free".
