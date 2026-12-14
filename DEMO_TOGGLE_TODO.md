# DEMO_TOGGLE_TODO.md — Admin LIVE | DEMO view

## Step 1: Demo cup flag, name helpers & database rules

- [x] `src/utils/tournamentDemo.js` — `isDemoCup`, suffix helpers, demo detection
- [x] `database.rules.json` — only `meta/admins` may write `isDemoCup`
- [x] `src/__tests__/tournamentDemo.test.js`

## Step 2: Admin create UI & server enforcement

- [x] `ModalAddTournament.js` — admin-only **Demo cup** checkbox
- [x] `functions/createHomm3TournamentCore.js` — strip `isDemoCup` unless meta admin
- [x] `Tournaments.js` — admin roster fill applies `(demo)` suffix on demo cups

## Step 3: LIVE | DEMO header toggle (admin)

- [x] `src/context/demo-view-mode-context.js` — default **LIVE**, `localStorage` key `konoplay_admin_demo_view_mode`
- [x] `AdminDemoViewToggle` in `MainHeader` (right side, before nickname / PROFILE)

## Step 4: Hide demo content in LIVE (and for all non-admin users)

- [x] Tournaments list, match center, homepage, Live Arena, prize pools
- [x] Gazette facts/issues, Top supporters (`DonatorsBar`, `DonationLeaderboard`)
- [x] `(demo)` players on leaderboard, **Players** directory, match log; castle stats (recomputed without demo games when LIVE)
- [x] Legacy smoke titles: **Pre-release tournament**, **Matcherino Test Cup**; `isDemoCup` flag

## Step 5: LIVE empty-state placeholders (gazette styling)

- [x] `LiveAudienceEmptyState` on homepage match center, Gazette home, Live Arena, Leaderboard (empty table), prize pool sidebar

## Tests

- [x] `tournamentDemo.test.js`, `gazetteDemoFilter.test.js`