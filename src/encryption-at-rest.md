title: Locking data that lies on a disk
sum: What encryption at rest is, the three places where you can do it, where the key lives, and what it does not help against.
words: encryption at rest aes gcm symmetric key disk encryption volume tde transparent data encryption field level application level envelope encryption dek kek data key kms hsm key rotation blind index deterministic encryption crypto shredding backup
---
Your database has a login, a [firewall](security.html) and good rules. All of that only helps against people who come through the front door.

> ex: A safe and a photocopy|The bank has guards at the entrance. But somebody found last month's paper copies in the rubbish behind the building. Nobody had to pass the guards. If the copies had been written in a secret code, the rubbish would be worthless.

::flow Two ways to the same data
Thief A:c@0,0 | Login, rules:hl@1,0 | Database:db@2,0
Thief B:c@0,1 | Old disk, backup file:bad@1,1 | All rows:x@2,1
Thief A => Login, rules: stopped
Login, rules > Database
Thief B > Old disk, backup file
Old disk, backup file => All rows: just read it
::

Thief B never logs in. They read the raw file: an old disk that was thrown away, or a backup in a [storage bucket](file-storage.html) that was open to everybody by mistake.

## At rest, on the way, in use
::stack Data is in one of three places
cols: State | Where | Who protects it
{tcp} **On the way** (in transit) | In a cable, on wifi | [TLS](https-tls.html)
{good} **At rest** | On a disk, in a backup, in a bucket | This lesson
{plain} **In use** | In the memory of a running program | Rights, a clean server
::

**Encryption at rest** means: the data is locked before it is written, and unlocked only when an allowed program reads it.

::note The same row, on the disk
Anna Berg, 12 Lake Street, Oslo || without encryption: everybody with the file can read it
9f 3c e1 07 b2 5a 44 d8 1e 90 c3 6b || with encryption: noise, unless you have the key
::

## How it is done
One key locks and unlocks. That is called **symmetric**. The usual method is **AES** with a key of 256 bits. Processors have special commands for it, so a server can lock gigabytes every second, and you hardly notice it.

The usual way to use AES is **GCM**. It also adds a small seal. If one byte was changed on the disk, the seal does not fit any more.

::cells Changed by a stranger? It is noticed
row Written: 9f, 3c, e1, 07, seal 5d:ok
row Changed on the disk: 9f, 3c, 00:hot, 07, seal 5d:hot
note: Unlocking gives an error, not a wrong value that looks right.
::

## The hard part is the key
Locking is easy. But where does the key lie?

::flow The key under the doormat
Locked rows:db@0,0 | Settings file with the key:bad@0,1
Thief copies the server:c@1,0 | Readable rows:x@2,0
Locked rows => Thief copies the server
Settings file with the key => Thief copies the server
Thief copies the server => Readable rows
zone One server@0,0,0,1
::

If the key is in a file on the same server, or in the code, the lock is worth nothing. So the whole question is: **where is the key, and who may use it?**

## Three places to lock
::cells Where can it still be read?
row Place: In the app, In the database, Files, Backups
row 1. Disk: open, open, locked:ok, open:hot
row 2. Database: open, open, locked:ok, locked:ok
row 3. App: open, locked:ok, locked:ok, locked:ok
note: The higher the place, the safer, and the more work for you.
::

### 1. The whole disk
Every block is locked when it is written. You switch it on once in the cloud (or with LUKS, BitLocker). The database does not notice.
- **Helps:** a stolen or thrown away disk.
- **Does not help:** somebody who gets into the running server. There the disk is open, and every file can be read. And a backup that is copied somewhere else is a new, open file.

### 2. The database locks its own files
This is called **TDE** (transparent data encryption). The database locks its files, its [log](storage-engines.html) and usually its backups. Your SQL stays the same.
- **Helps:** a copied data file or backup.
- **Does not help:** a stolen database password or [SQL injection](security.html). They come through the front door, and the database unlocks everything for them.

### 3. The app locks single fields
The app locks the passport number **before** it sends it to the database. The database only ever sees noise. Even the people who run the database cannot read it.
- **Helps:** against almost everything above.
- **Costs:** your code must do it right, and the database can no longer search or sort this field.

> tip: What most teams do|Disk or database encryption for **everything** (one switch), and the app locks only the few very private fields: passport, card, health.

## Two keys: envelope encryption
A **key service** (KMS) keeps the **main key** and never gives it away. For the data there are small **data keys**. The data key locks the row, and the main key locks the data key.

::flow A box in a box
Row:db@0,0 | Data key:hl@1,0 | Main key:ok@2,0
Data key > Row: locks
Main key > Data key: locks
zone Your database@0,0,1,0
zone Key service (KMS)@2,0,2,0
::

::seq Writing: get a new key, lock, forget the key
App | Key service | Database
0>1: a new data key, please
1+>0: the key, open AND locked
0: locks the row with the open key
0>2: locked row + locked key
0: throws the open key away
::

::seq Reading: only the key service can open the small box
App | Key service | Database
0>2: the row of Anna
2>0: locked row + locked key
0>1: please open this key
1: may this app do that? yes
1+>0: the open key
0: opens the row
::

**Why two keys and not one?**
- **Speed:** only a tiny key travels to the key service. The big data is locked and unlocked at home.
- **Control:** the main key is in one place. There you decide who may open something, and there you see who did.

## The key service
Examples: AWS KMS, Google Cloud KMS, Azure Key Vault, HashiCorp Vault. Inside there is often an **HSM**: a special device that never lets a key out, and that destroys it if somebody opens the case.

::tables What it knows
[rules] service, may open
payment, yes
search, no
[diary] time, service, key, result
09:14, payment, cards, opened
09:20, search, cards, refused !hot
03:12, payment, cards, opened !warm
op Why does "payment" open cards at 03:12 in the night? Now somebody can ask.
::

## New keys from time to time (rotation)
A key that was used for years opens a lot of data if somebody steals it. With one key you would have to unlock and lock again billions of rows. With two keys you do not touch the rows at all.

::cells Only the small boxes are locked again
row Row: Anna, Ben, Cara, Dev
row Data: same, same, same, same
row Its key is locked by: main key 2:ok, main key 2:ok, main key 1:warm, main key 1:warm
note: Old main keys may still open. New boxes are always locked with the newest.
::

> warn: If a key was really stolen|Then this is not enough. The thief may already have the data keys. Lock the **data** again with new keys, and switch the old one off.

## How do you search in locked data?
Anna logs in with her email. But the email column is noise, and good encryption even gives **different** noise each time. `WHERE email = ...` finds nothing.

The way out is a **blind index**: a second column with a [hash](checksums.html) of the email, made with a secret key. The same email always gives the same hash.

::tables Search by the hash, then unlock
[users] id, email (locked), email_hash
1, 5e b0 71.., 167ea057 !ok
2, c4 09 fd.., 22cb6e4d
op hash("anna@mail.com") = 167ea057, so it is row 1
::

This finds exact matches only. "All emails that begin with an" or "sort by email" does not work. One more reason to lock only the fields that need it.

## Lock every copy
::flow The thief takes the weakest copy (green: locked, red: open)
Cache:cache@0,0 | Database:db@1,0 | Log files:st@2,0
Replica:db@0,1 | Backup:bad@1,1 | Reports:w@2,1
Thief:c@1,2
Database +> Cache
Database +> Log files
Database +> Replica
Database => Backup
Database +> Reports
Backup => Thief
::

Backups are the usual weak point: they are kept for years, and other teams handle them. [Logs](logging.html) are the second: one line with a whole request in it, and the card number is there.

## Deleting by throwing away the key
Anna wants all her data deleted. But she is also in 30 old backups, and nobody can edit those. If every customer has an **own key**, you delete only the key.

::cells Anna's key is gone, so all copies are noise
row Customer: Anna, Ben, Cara
row Database: noise:hot, can be read:ok, can be read:ok
row Backup Monday: noise:hot, can be read:ok, can be read:ok
row Backup Tuesday: noise:hot, can be read:ok, can be read:ok
note: This is called crypto-shredding. It also works for a whole company as a customer: one key per company.
::

## What it does not help against
::stack The front door is still the front door
cols: What happens | Does it help?
{good} Disk stolen, backup lost, bucket open | Yes
{hot} Thief sits on a server that may unlock | No, the server unlocks for them
{hot} Stolen password | No, they look like a real user
{hot} A bug in the [API](rest.html) shows foreign data | No, it leaves the house already unlocked
::

So it never replaces rights, login and alarms. Rights decide who may ask. Encryption makes sure that whoever goes around the question gets nothing.

## The official words
| They say | It means |
| **AES 256** | The usual lock |
| **KMS (key management service)** | The strong box for keys |
| **DEK, KEK** | The key for the data, and the key that locks this key |
| **Key rotation** | New keys from time to time |
| **Disk, database, field level** | Lock the whole disk, the files of the database, or single columns |
| **Deterministic encryption** | The same text always looks the same, so it can be searched |

!! Everything at rest is encrypted, that is one switch. For passport and card numbers the app also encrypts the field, so the database never sees them.
!! I use envelope encryption: a data key per record or customer, locked by a main key that never leaves the KMS.
!! Encryption at rest helps against stolen disks and backups. It does not help against a stolen login or a hacked server.

?? Why does disk encryption not stop somebody who hacked the server?
On a running server the disk is unlocked. Every program there reads normal files.
?? What are the two keys in envelope encryption?
The data key locks the data. The main key locks the data key and stays in the key service.
?? Why is changing the main key cheap?
Only the small data keys have to be locked again, not the rows.
?? The email column is encrypted. How do you find a user by email?
With a blind index: in a second column stands the hash of the email, made with a secret key.
?? A customer wants to be deleted, also from old backups. How?
Give each customer an own key and delete the key. Then every copy is unreadable.
