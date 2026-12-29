# KonoPlay UI pass (`konoplay.com`)

Step-by-step runbook from `ui_konoplay_com.md` (rhythm, live signals, guest polish).

---

## Step 1 — Rhythm, air, glass (cards / Match Center / Tournaments / Live Arena)

**Goals:** `8–12px` corners on list cards, filters, and buttons; `16–24px` padding and comfortable gaps; thin gold borders; glass panels on Match Center header/deck, Leaderboard, Live Arena (dense create/modals stay sharp).

- [x] Global tokens: `--radius-sm/md`, `--radius-strict`, `--border-gold-soft`, card spacing
- [x] Home Match Center: glass header strip + deck, larger gaps
- [x] Tournaments list + filter bar: padding/gap/border polish
- [x] Live Arena match rows (already glass; gap tune)
- [x] Modals / add-tournament shell: `--radius-strict` (2px)

**Verify:** Home Match Center, `/tournaments/homm3`, `/live` — rounded cards, readable glass, create-tournament modal still square.

---

## Step 2 — Live signals (home / Match Center)

- [x] LIVE pulse only when stream or game is actually live (`isPairOnAir` + `sessionActive` / `streamLive`)
- [x] Empty air → “next cup / open registration” CTA card (`MatchCenterNextCupPromo`)
- [x] List cards: single metadata row `Status · Format · Slots · Prize` (`cardMetaRibbon`)
- [ ] Optional compact activity strip (skipped for now)

---

## Step 3 — Guest / LIVE vitrine

- [x] No `(demo)` in default LIVE — `DemoViewModeProvider` (`includeDemo` only in admin **ДЕМО**); filters on home, Match Center, leaderboard, supporters, prize pools, Gazette
- [x] Safer default — `fetchMatchCenterMatches({ includeDemo: false })` unless admin demo mode
- [x] One language per screen — `LiveAudienceEmptyState` + Match Center strings in `messages.js` (RU/EN); castles via `formatCastleDisplayName`
- [x] Admin controls — Leaderboard Sync/Snapshot behind `authCtx.isAdmin`; Gazette Delete / newsroom admin-only; `snapshotLeaderboardRanks` optional `siteAdminOnly` guard
- [x] Glass readability — Match Center subtitle contrast on parchment backdrop; prize `Collected` label kept high-contrast (earlier pass)

---

## Step 4 — Full verification

Source: `ui_konoplay_com.md` verification block + steps 1–3 above.

### Automated (CI-local)

- [x] `npm run build` — exit 0
- [x] `src/__tests__/uiKonoplayPassVerification.test.js` — radius, on-air LIVE, meta ribbon, demo Gazette filter, castle i18n
- [x] `matchCenterData`, `tournamentDemo`, `gazetteDemoFilter`, `tournamentListCardMeta`, `matchCenterNextCup`, `liveArenaPage` tests

```powershell
npm test -- --watchAll=false --testPathPattern="uiKonoplayPassVerification"
npm test -- --watchAll=false --testPathPattern="matchCenter"
npm test -- --watchAll=false --testPathPattern="liveArenaPage"
```

### Checklist (`ui_konoplay_com.md`)

| Check | Result |
|-------|--------|
| Cards/buttons in Match Center, Tournaments, Live Arena use **8–12px** radius and **~16–24px** padding/gaps | **Pass** — `--radius-sm/md`, `--space-card-inner`, `--gap-card-grid`; glass on Match Center deck, filter bar, Live Arena header/rows |
| Create-tournament / report modals stay **strict (2px)** | **Pass** — `ModalAddTournament.shell`, `ReportGameModal.modal` |
| **LIVE** pulse only when map/session or Twitch live; empty air → next cup / empty state | **Pass** — `isPairOnAir`, `onAir` badge, `MatchCenterNextCupPromo` |
| List cups: **Status · Format · Slots · Prize** readable | **Pass** — `cardMetaRibbon` |
| Text readable on glass **RU + EN** | **Pass** (code) — subtitle contrast tweak; `liveAudience.*` RU strings; manual spot-check on `/` recommended |
| Guest **LIVE**: no `(demo)`, no Sync/Snapshot/Delete, no mixed-language castles on vitrine | **Pass** (code) — `includeDemo` false by default; admin toolbar gated; `formatCastleDisplayName` on public stats/log rows |

### Manual smoke (logged out, ~5 min)

- [ ] `/` — Match Center glass, RU toggle → «Матч-центр», no demo tags, empty live → promo or newspaper empty state
- [ ] `/tournaments/homm3` — meta ribbon on cup cards, rounded panels
- [ ] `/live` — parchment backdrop, upcoming empty copy localized
- [ ] `/leaderboard` — no Sync/Snapshot buttons; table readable on scene
- [ ] Admin only: **ДЕМО** toggle shows smoke/demo content; Gazette desk Delete visible on `/gazette`

### Known deferrals

- Activity strip (optional) — not built
- `ReportGameModal` castle picker still uses legacy bilingual option labels (host-only modal, not guest vitrine)