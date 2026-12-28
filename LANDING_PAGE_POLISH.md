# Landing Page Polish (`konoplay.com`)

Step-by-step runbook for pre-tournament homepage fixes. Source checklist: `landing_page_polish_checklist.md`.

---

## Step 1 — Remove duplicate Match Center empty state

**Problem:** With no live or upcoming fixtures, the homepage showed two identical “No fixtures on the slate” cards (live block + Upcoming matches).

**What we did**

- [x] Added `matchCenterFullyEmpty` when both `previewLive` and `upcomingMatches` are empty.
- [x] Kept a single `LiveAudienceEmptyState` in the “Live now” branch when empty.
- [x] Hide the entire **Upcoming matches** block when fully empty.
- [x] When live exists but upcoming does not, show a short line (`emptyUpcoming`) instead of a second parchment card.

**Files:** `src/components/StartingPage/StartingPageContent.js`

---

## Step 2 — Fix clipped “Supporters” label

**Problem:** Top supporters strip showed `PPORTERS` (left side of **Supporters** clipped).

**What we did**

- [x] Stop clipping the label: `overflow: visible` on `.donatorsBar` (marquee stays clipped in `.donatorsScroll` only).
- [x] `flex-shrink: 0` and slightly more left padding on `.donatorsLabel`.
- [x] `isolation: isolate` on the scroll column so the marquee does not paint over the label.

**Files:** `src/components/DonatorsBar/DonatorsBar.module.css`

**Manual check:** Desktop 1280px–1920px, logged out — full word **Supporters** visible under the header.

---

## Step 3 — Player-friendly empty-state copy

**Problem:** Public UI mentioned smoke-test / staging / admin-only wording.

**What we did**

- [x] **Match center** body → *Live maps and upcoming pairs will appear here once the next cup kicks off. Register for an open tournament to join the bracket.*
- [x] **Prize pool** body → *When a public cup opens registration or links a Matcherino pool, live totals will appear here.*

**Files:** `src/components/LiveAudience/LiveAudienceEmptyState.js`

**Note:** Admin-only demo toggle tooltip still mentions smoke-test (intentional, not public empty-state copy).

---

## Step 4 — Verification

- [ ] `/` logged out: one Match Center empty card when no fixtures.
- [ ] `/` logged out: **Supporters** not clipped.
- [x] No `smoke-test`, `staging`, or `admin only` in `LiveAudienceEmptyState` copy (admin demo toggle tooltip is separate).
- [x] `npm run build` completed successfully (exit 0; existing ESLint prettier warnings elsewhere).
- [x] `liveArenaPage` tests passed.

```bash
npm run build
npm test -- --testPathPattern="liveArenaPage|prizePoolPanel" --watchAll=false
```

---

## Change log

| Date       | Step   | Status |
|------------|--------|--------|
| 2026-12-28 | 1–3    | Done (code) |
| 2026-12-28 | 4      | Build + tests done; manual `/` visual check still open |