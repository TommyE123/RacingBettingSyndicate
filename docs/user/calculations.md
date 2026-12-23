# How money, budgets and standings are calculated

This page explains every figure the site works out. The rules come from `app/bets.py`,
`app/ledger.py` and `app/routers/bets.py`. All names and figures here are made up.

The site keeps money as whole pence. Standings and statistics are worked out afresh from the
bets each time you look, and are never stored.

## What a bet costs

A bet type decides how many separate bets (the site calls them "bets", the code calls them
"lines") a slip contains.

```text
Cost = stake per bet × number of bets × 2 if each way
```

| Bet type    | Horses  | Bets                       |
|-------------|---------|----------------------------|
| Single      | 1       | 1                          |
| Double      | 2       | 1                          |
| Treble      | 3       | 1                          |
| Accumulator | 2 to 20 | 1                          |
| Trixie      | 3       | 4                          |
| Patent      | 3       | 7                          |
| Yankee      | 4       | 11                         |
| Lucky 15    | 4       | 15                         |
| Canadian    | 5       | 26                         |
| Lucky 31    | 5       | 31                         |
| Heinz       | 6       | 57                         |
| Lucky 63    | 6       | 63                         |
| Super Heinz | 7       | 120                        |
| Goliath     | 8       | 247                        |
| Perm        | 1 to 20 | Every combination one size |

Examples:

- A £1 each-way Lucky 15 is 15 bets × £1 × 2 = **£30.00**.
- A 50p perm of doubles from 5 horses is 10 bets × 50p = **£5.00**.

### Entering a total instead

You can type the total written on your sheet. The site divides it by the number of bets
(twice that for each way), and it must come out in whole pence. It never rounds.

- £10.00 total on an each-way Trixie is 8 parts, so £1.25 per bet.
- £10.00 total on a win-only Yankee does not split into 11 whole-pence bets, so it is refused.

### Limits

These catch typing mistakes. They are not rules of the syndicate.

| Figure             | Largest allowed |
|--------------------|-----------------|
| Stake per bet      | £100,000        |
| Total for one bet  | £1,000,000      |
| Return for one bet | £10,000,000     |
| Budget             | £1,000,000      |

## Returns and profit

The site never works out what a bet paid. You enter what your bookie paid back, **including
your stake**, or 0 if it lost. Odds, each-way place terms and non-runners are all reflected only
in the figure you enter.

- **Profit on a bet** = return − cost. A £5.00 bet that paid back £12.50 made £7.50.
- A bet with no return entered is **due**. In your totals its cost already counts against you
  and its return counts as nothing until you enter it.

Changing what was bet clears the return, so you enter it again. That means changing the day
placed, bet type, perm size, each way, stake, the number of horses or any horse's day.
Correcting a horse's name, a race time or a note keeps the return.

### Which day money counts on

- A bet's **cost** counts on the day it was placed.
- Its **return** counts on the day of its last horse.

So a £5.00 double placed on day 1, with its second horse on day 2, that pays back £30.00 shows
−£5.00 on day 1 and +£30.00 on day 2.

A horse's race cannot be on a day before the day the bet was placed.

## Budget

Each competition has one budget, the same for everyone, covering the whole competition. It
starts at £500 unless the admin sets another figure.

```text
Left to bet = budget − the cost of all your bets that are not void
```

Returns are not added back: winnings do not give you more to bet.

With a £500.00 budget:

| Staked  | Left to bet | Shown as      |
|---------|-------------|---------------|
| £499.99 | £0.01       | £0.01 left    |
| £500.00 | £0.00       | All staked    |
| £500.01 | −£0.01      | Over by £0.01 |

- Saving, editing or restoring a bet that leaves you over budget asks you to confirm.
- While you are over, every one of your bets is marked **Over budget** for everyone to see.
- The budget is not enforced any further than that. Nothing is deducted or disqualified, and
  nothing happens if you stake less than the budget.
- If an admin changes the budget, the flags follow the new figure at once.

## Void bets

A void bet counts for nothing: not its cost, its return, the standings or the statistics. It is
kept, and can be restored with the return it had.

## Standings

Everyone entered in the competition is ranked, including people with no bets.

```text
Profit = all returns entered − the cost of all bets
```

Highest profit is first. Equal profits share a position and the next position is skipped
(1, 2, 2, 4). People sharing a position are listed by name.

### A worked example

Alex, Billie and Casey are entered in a two-day competition.

| Who    | Bet                               | Cost   | Return |
|--------|-----------------------------------|--------|--------|
| Alex   | Day 1 single                      | £10.00 | £25.00 |
| Alex   | Day 1 double, last horse on day 2 | £5.00  | Due    |
| Billie | Day 1 single                      | £20.00 | £0.00  |
| Casey  | No bets                           |        |        |

| # | Name   | Staked | Returned | Profit  |
|---|--------|--------|----------|---------|
| 1 | Alex   | £15.00 | £25.00   | +£10.00 |
| 2 | Casey  | £0.00  | £0.00    | £0.00   |
| 3 | Billie | £20.00 | £0.00    | −£20.00 |

Casey has not bet, yet is above Billie, because £0.00 is better than a loss.

If Alex's double then pays back £30.00, Alex has £55.00 returned and £40.00 profit. The £30.00
counts on day 2.

### Winner each day and "Days won"

A day's profit is the returns counting on that day minus the cost of bets placed that day.

- Only people who placed a bet that day, or had money back that day, can win it. Someone who
  did nothing cannot win with £0.00.
- The best day's profit wins, even if it is a loss. Ties share the day, and each gets a day won.
- A day nobody is in the running for has no winner.
- **Days are provisional until every return is in.** A day appears as soon as someone bets on
  it. Until returns are entered, the leader is whoever has lost least so far.

### Trophies

| Trophy                    | Goes to        |
|---------------------------|----------------|
| Bob Addis Memorial Trophy | Highest profit |
| JFK Blowout Trophy        | Lowest profit  |

Ties are shared. Everyone entered counts, so someone with no bets can be heading for either.
The holders shown are "if it all ended now". In the leaderboard table, someone holding both
(when everyone is level) shows only the Bob Addis icon.

### Totals and the chart

The **Leaderboard** page adds up everyone's staked, returned and syndicate profit. The **Through
the week** chart shows, after each day, profit to date, position on that profit, or amount
staked to date.

## Statistics

| Figure               | Meaning                                                                    |
|----------------------|----------------------------------------------------------------------------|
| Strike rate          | Bets that returned more than £0 out of bets with a return entered          |
| Sharpshooter         | Best strike rate among people with at least 3 such bets                    |
| Best run, Worst run  | Most bets in a row that returned something, or nothing                     |
| Favourite bet        | The bet type used most                                                     |
| Average stake        | Total cost ÷ number of bets, rounded down to a penny                       |
| Each way (profile)   | Share of the money staked that went each way                               |
| Biggest bet          | Your largest single bet as a share of the budget                           |
| Bet of the festival  | Highest return ÷ cost                                                      |
| The donation         | Largest cost of a bet that returned £0                                     |
| Best and worst day   | One person's best and worst profit on a single day                         |
| Comeback of the week | Most places climbed from your lowest position at the end of an earlier day |

- Runs are counted in the order of the day each return counts, then the order bets were entered.
- "Do Lucky 15s pay?" uses only bets with a return entered for its profit column.
- "Each way or win only?" counts returns not yet entered as nothing.
- Horse names are matched ignoring capitals, spaces and punctuation, so "Example Star" and
  "EXAMPLESTAR" are one horse.

## Race times

Times are saved as 24-hour times. Hours 1 to 9 are read as afternoon or evening: "1:30" is
13:30 and "5.30" is 17:30. "10:30" and "12:30" stay as written.
