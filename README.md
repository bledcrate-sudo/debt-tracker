# Debty

Next.js + React app for tracking income, bills, purchases, and debt payoff — with a
month-by-month ledger, an avalanche/snowball payoff planner, and an iOS build via Capacitor.

## Setup

```bash
cd debt-tracker
npm install
cp .env.example .env   # fill in a real DATABASE_URL and NEXTAUTH_SECRET
npx prisma db push
npm run dev
```

Open http://localhost:5000 — register, log in, add entries.

### Connecting a bank (Plaid)

Optional — the app works fully without it. To auto-track credit cards/loans (balance, APR,
minimum payment, due date) and import recent checking-account transactions instead of entering
them by hand:

1. Create a free developer account at [dashboard.plaid.com](https://dashboard.plaid.com/signup)
   and grab your `client_id` and Sandbox `secret` from Team Settings → Keys.
2. Fill in the `PLAID_*` variables in `.env` (see `.env.example`) — `PLAID_TOKEN_ENCRYPTION_KEY`
   is your own random key (`openssl rand -hex 32`), not something from Plaid.
3. In the app, open Settings → Bank → "Connect a bank". In Sandbox, use username `user_good` /
   password `pass_good` for any test institution.
4. Connect as many banks as you like — each one is a separate item you can sync or unlink
   independently. Credit/loan accounts sync automatically; a checking/savings balance is shown
   for you to apply manually so it doesn't clash with balance history you've already entered.

Liabilities (card APR, minimum payment, due date) is requested as an optional product, since
only some banks — especially in Canada — support it. Any bank with transactions can link; where
Liabilities isn't available, cards and loans still sync their balance and you fill in the rest.

Sandbox is free and unlimited. Moving to real accounts needs Plaid's Trial plan (also free, up to
10 linked accounts) — swap `PLAID_ENV` to `production`, use your production `secret`, and set
`PLAID_ALLOWED_EMAILS` to your login email. Live mode refuses to link banks without it: sign-up is
open, and every Item a stranger linked would count permanently against the 10-Item cap.

### Connecting a bank (SimpleFIN)

For banks Plaid doesn't cover, [SimpleFIN Bridge](https://beta-bridge.simplefin.org) (~$15/year,
US and Canada) works alongside it — no developer account needed:

1. Sign up at SimpleFIN Bridge, connect your bank there, then create a new connection to get a
   one-time **setup token**.
2. In the app: Settings → Bank → paste the token → "Connect with SimpleFIN".
3. SimpleFIN doesn't report account types, so each account starts as a guess (negative balance
   or a card/loan name → Debt, otherwise Cash). Change any account to Cash, Debt, or Ignore in
   the Bank tab.

Debt accounts sync their balance (APR, minimum payment and due date aren't provided — enter them
once). Cash accounts make up your Balance.

With any chequing/savings account connected, **Balance is the real total in those accounts**
(as of their last sync), not a figure computed from entries; past months are worked backwards
from it through the recorded flows. Without a bank connected, Balance is computed as before.

Both providers import chequing/savings and credit card transactions dated when they happened,
sorted by description (Plaid's own categories when available). Card spending shows as purchases
"On card" (not taken out of Balance, and not added to the card's debt twice — its balance sync
already counts it). Debit card purchases ("Interac purchase - …") are purchases; only
e-transfers and transfers are Circulation. Pending transactions wait until they post.

- **Income** — payroll and deposits
- **Purchases** — spending
- **Circulation** — money moving that's neither earned nor spent: e-transfers either way,
  refunds, credit card/loan payments (the spending already happened on the card, tracked as a
  debt). It moves the balance but stays out of income and spending totals.

Transfers between your own accounts — the same amount out of one and into another within 3 days —
are skipped on both sides. If you also track your pay as a manual income entry, remove it or it's
counted twice. Settings → Bank → "Fix imported transactions" deletes everything the importers
created and re-imports it with the current rules (debts are left alone) — run it once after
upgrading to fill the All transactions feed with history imported before the feed existed.
SimpleFIN refreshes about once a day and allows ~24 requests a day, so syncs within 10 minutes of
the last one are skipped. The Access URL is stored encrypted with `PLAID_TOKEN_ENCRYPTION_KEY`.

### Auto-sync

A daily cron job (`vercel.json` → `/api/cron/sync`) refreshes every connected bank on its own, so
Balance and the transactions feed stay current without opening the app first (SimpleFIN's own
cooldown still limits it to about once a day either way). Nothing to configure — deploying this
project to Vercel turns it on automatically, since the route trusts Vercel's own cron request
header. Setting `CRON_SECRET` adds a stronger check on top, but it's optional. "Sync banks now" in
Settings → Bank always still works on demand either way.

## Stack

- Next.js 14 (App Router) + React 18
- NextAuth (credentials) + bcrypt
- Prisma + PostgreSQL
- Tailwind CSS
- Vitest for unit tests (`npm test`)

## Features

- Email/password account, sessions persist via JWT
- Income, Bills, Purchases, and Debt entries — one-off or monthly recurring
- Per-month ledger with carry-forward balance and a "mark received/paid" flow
- Purchases and one-off bills can be paid from balance, off-balance, or charged to a card/loan
- Avalanche/snowball payoff planner with interest simulation, a payoff chart, and a
  "what if I paid more" calculator
- **Budget**: list your essentials (groceries, gas…) with monthly amounts. Each month's pay is
  split in order — bills, then debt minimums, then essentials — showing what's paid, set aside, or
  still short. What's left goes partly to an extra payment on the debt the payoff plan targets
  first (the "% to debt" slider, saved to your account) and the rest is free to spend. Give an
  essential store names (e.g. `costco, superstore`) to track spending against it.
- **Should I buy it?** — enter a price (and optionally what it is) and get Go for it / Wait / Don't
  buy now, with the reasons: whether it fits this month's free money, whether it would eat the
  extra debt payment or leave bills short, when you could afford it (from your usual free money
  and next payday, estimated from past pay dates), and what it costs your debt payoff.
- **Savings goals** — set a target amount and, optionally, a date (a trip, an emergency fund, a
  down payment). With a date, it works out the monthly amount that gets you there on time and
  flags whether that fits this month's actual free-to-spend money from the Budget section.
  Without one, it projects when you'll hit it at your current free-to-spend pace instead. Log
  money saved with one tap; progress and the required pace update immediately.
- **Debt-free challenge** (Debt tab) — set how much you owe yourself (and its interest rate) and log
  each payment as you make it, or use every debt from your accounts, bank-synced cards and loans
  included, which update as your banks sync. Either way it's paid down with a monthly amount you
  commit to on a day of the month you pick. Shows the countdown in days
  to your debt-free date, progress since you started, whether you're ahead or behind the date you
  started with, and each debt's payoff month (avalanche or snowball). The countdown only moves when
  a payment lands, so it drops by one every day in between.
- **Debt relief calculator** (Debt tab) — drag your debt amount and compare a consumer proposal
  (0% interest, 20% of the debt repaid by default), a 12% consolidation loan and doing nothing (your
  debts' average rate, or 19%), all over 5 years, as totals or monthly. Assumptions are editable;
  pure maths in `lib/relief.ts`, so it works offline.
- **Notifications (iPhone app)** — Settings → Alerts. Payday (8 am, with your usual take-home), debt
  payment day (9 am on the challenge's day) and bills due (9 am, two days before a debt minimum or
  monthly bill with a due day) are scheduled on the phone, so they arrive on time with the app
  closed; they're rescheduled each time the app opens. New bank transactions come through iOS
  background refresh, which wakes the app to ask `/api/notify/poll` what synced since the last
  check (the phone's own random key, registered by the signed-in app; only its hash is stored).
  iOS decides when background refresh runs — a few times a day, more with regular use, never after
  the app is swiped away or in Low Power Mode. A sideloaded app (free Apple ID) can't receive
  server push: that needs Apple's push entitlement, which only a paid developer account can sign.
  Native code: `ios-extras/App/BackgroundRefresh.swift` and `DebtyNotifyPlugin.swift`, plus
  `@capacitor/local-notifications`; the IPA workflow wires them in.
- **iPhone widget** — home-screen (small, medium) and lock-screen widgets showing the days left.
  The widget fetches the countdown from the server itself rather than through data shared with the
  app (an App Group, which re-signing a sideloaded app may drop): it shows a 6-digit code until you
  enter it in Debt-free challenge → Home screen widget. It checks back about every 15 minutes (iOS
  rations widget refreshes), and the app tells it to refresh immediately whenever you log a payment
  or change the challenge (a small native plugin, `ios-extras/App/`). Sources in `ios-extras/`; the
  IPA workflow adds them to the generated Xcode project.
- **Paycheck** — enter your hourly wage, overtime wage (blank = time-and-a-half) and the hours of
  each for the pay period (half and quarter hours with a dot or a comma — `7.5`, `7,5`, `,25`,
  `.75` — or as a clock time, `7:30`), and it estimates the take-home cheque for Yellowknife, NWT: federal and
  NWT income tax, CPP/CPP2, EI and the NWT 2% payroll tax, using the CRA's 2026 payroll formulas
  (T4127), shown against the next payday detected from your past pay deposits. Optional: year-to-
  date gross (so CPP/EI stop at their yearly maximums), after-tax deductions, and the northern
  residents deduction claimed on your TD1. **Vacation pay** is 4% of wages (overtime included) for
  your first five years and 6% after, per the NWT Employment Standards; it's taxed and counted for
  CPP and EI like wages. Untick "Paid on each cheque" to save it for your vacation instead, which
  takes it out of the cheque and shows it as saved. Inputs save to your account. Rates live in
  `lib/paycheck.ts`; update them each January.
  **Split your paycheck** divides the cheque (the take-home estimate, your last pay deposit, or
  any amount you type) into Must haves 50%, Retirement 15%, Emergency 5% and Could haves 30%, with
  every cent placed; change the percentages with Edit split (they must add up to 100%). Debt comes
  off the top first: the debt-free challenge's monthly amount (or, without one, your debts' minimum
  payments) spread over your cheques — $900/mo is $415.38 of a biweekly cheque — and flagged if the
  cheque can't cover it. Every line, debt included, shows its share of the whole cheque: the debt's
  percentage is worked out for you, and the other lines keep your mix of what's left (a 20% debt
  payment turns 50/15/5/30 into 40/12/4/24), always adding up to 100%.
- **All transactions** — one feed of every transaction from every connected bank and account
  (Plaid and SimpleFIN together), grouped by day, each tagged with its bank · account and whether
  it's Income, Spent, Moves or a Transfer between your own accounts, with a per-bank filter, a
  search box, and money in/out per bank. On phones it's Money → All.
- **Categories** — each purchase is auto-sorted into Groceries, Dining, Gas & Transport, Shopping,
  Bills & Utilities, Subscriptions, Health, Entertainment, Travel, or Other from its description,
  editable per transaction in the feed. A "Fix imported transactions" re-import recomputes it.
- **Subscriptions** — spots recurring charges (same merchant, ~monthly, similar amount — a small
  price bump still counts) from a year of purchase history and shows each one's amount, cadence,
  and the total per month, with no setup needed. "+ Add as Bill" turns one into a real monthly
  Bill entry (so the budget plans around it) with one tap instead of typing it in by hand.
- **Auto-sync** — every connected bank refreshes once a day on its own (see below); a manual
  "Sync banks now" is still there for right away.
- Search and a bank picker on Income, Purchases, and Circulation, as well as the merged feed
- Per-account currency setting
- Edit or delete any entry; per-user data isolation enforced at the API layer
- Optional bank sync via Plaid and/or SimpleFIN: link multiple banks, auto-sync credit card/loan
  balances, use the real account total as Balance, and sort transactions into Income,
  Purchases and Circulation — each row shows the bank account it came from, and the Income,
  Purchases and Circulation lists have a bank picker when more than one bank is connected

## Testing

```bash
npm test        # unit tests (payoff simulation, ledger date math, suggestions)
npx tsc --noEmit  # typecheck
```

## iOS build

See `IOS_BUILD.md` — a GitHub Actions workflow (`.github/workflows/build-ipa.yml`) builds an
unsigned IPA. The app carries its own copy of the UI (`mobile/`, a Vite build of the same
`Dashboard` component) and only talks to your deployed URL for data, so it opens and works
offline:

- Every read is kept on the phone; with no connection the app shows that saved data, and the
  calculators (paycheck, split, should-I-buy, payoff plan, challenge countdown) keep working.
- Anything that needs the server is greyed out and reads **Offline mode** (`.needs-net` /
  `.net-label` in `app/globals.css`). The app pings `/api/health` every 5 s and switches back
  on its own (`lib/net.ts`, `mobile/src/api.ts`).
- The app signs in with a bearer token (`/api/mobile/session`, `MobileSession` table,
  `lib/mobile-auth.ts`); `middleware.ts` allows CORS for `capacitor://localhost` only, without
  cookies. Changing your password signs out the app everywhere else.
- UI changes reach the iPhone only with a new IPA (data changes show up right away).

`npm run dev:mobile` serves the app UI on :5173 against `VITE_API_BASE` (default: the Vercel URL).
The workflow also adds the WidgetKit extension (`ios-extras/add-widget.rb`), which needs iOS 17+
on the phone; the app itself still runs on older iOS without the widget.

## Production notes

- Set `NEXTAUTH_SECRET` to a long random value (`openssl rand -base64 32`) — never commit `.env`
- `npm run build` runs `prisma db push` against `DATABASE_URL` before building; for a team
  workflow with reviewable schema history, switch to `prisma migrate deploy` with committed
  migrations instead
- If you use Plaid, keep `PLAID_TOKEN_ENCRYPTION_KEY` outside git the same way — access tokens
  are stored encrypted, but losing that key or having it leak means rotating it and re-linking
  every bank
