# Admin guide

Admins do everything members do (see the [member guide](member-guide.md)), and also manage
people, competitions, days, entries and anyone's bets. The words in **bold** are what you see
on screen. **Users**, **Competitions** and **Audit log** appear in the menu for admins only.

## The first admin

A new installation has no users. The first admin is created from two settings when the server
starts: see the [settings table](../../README.md#settings). Every other account is created on
the site.

## Setting up a competition

1. **Competitions**, then **New competition**. Give it a **Name** and **Budget each** (£500 is
   suggested), then **Create**.
2. Under **Days**, choose a **Date**, add a **Label** if you like, and **Add day**. Repeat for
   each race day.
3. Under **Who is in**, tick everyone who is playing.

**Details** on the same page changes the name or budget. A new budget applies at once: anyone
now over it is flagged without being asked. **Show this competition everywhere** switches your
own screens to it.

### Removing days and entries

- A day cannot be edited. Remove it and add it again.
- A day cannot be removed while anything uses it: a bet or a horse on that day (void bets
  included), or a bet sheet.
- Someone cannot be removed from a competition while they have bets (void ones included) or
  bet sheets in it.
- A competition cannot be deleted.

## Users

### Adding someone

1. **Users**, then **Add a person**.
2. Fill in **Username** (what they type to sign in; it cannot be changed later) and **Name**
   (shown on the leaderboard).
3. Keep the suggested **Password**, press **Suggest** for another, or type one of at least 8
   characters.
4. Choose the **Role**, **Member** or **Admin**.
5. To put them straight into the current competition, leave **Enter them in …** on.
6. **Add**.

The password is then shown once. Pass it to them privately and press **Done**. They can change
it under **My account**.

### Changing someone

**Edit** lets you change their **Name** and **Role**, set a **New password**, or switch off
**Can sign in**.

- A new password signs them out everywhere, including you if it is your own.
- Deactivating stops them signing in and signs them out. Their bets stay, and they stay on the
  leaderboard of competitions they are in.
- People cannot be deleted.
- The last active admin cannot be demoted or deactivated.

## Acting for someone else

| Task           | How                                                 |
|----------------|-----------------------------------------------------|
| Add their bet  | **Add a bet**, choose them in **Whose bet**         |
| Upload a sheet | **Bet sheets**, choose them in **Whose sheet**      |
| Enter returns  | **Enter returns**, choose them in **Whose returns** |
| Edit or void   | Open the bet from **All bets**                      |

They must be entered in the competition. A bet entered for someone shows **Entered by** with
your name. A bet cannot be moved to another person: void it and enter it again.

## Audit log

**Audit log** lists changes newest first: **When**, **Who**, **What**, **On** and **Details**.
Filter with **What** (bets, sheets, users, competitions, days or entries) and **Who**. **Load
older** fetches earlier rows.

It records sign-ins, password changes, and every change to users, competitions, days, entries,
bets and sheets, including the old and new values of edits. It does not record sign-outs or
failed sign-ins. The site offers no way to edit or delete an entry. **System** means the server
did it, such as creating the first admin.

Each bet's own **History** shows its part of the log to any signed-in member.
