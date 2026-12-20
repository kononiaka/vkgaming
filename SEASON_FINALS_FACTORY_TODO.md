# SEASON_FINALS_FACTORY_TODO — Road to Championship

Create a **season finals cup** from `seasonStandings/heroes3/{seasonId}` (builds on season cup points, `SEASON_FINALS_QUALIFY_COUNT = 8`, Leaderboard season view).

---

## 0. Product decisions (lock before coding)

- [ ] **Invite count:** keep Top **8** (`SEASON_FINALS_QUALIFY_COUNT`) or make configurable per season (8 vs HH-style 12)?
- [ ] **Finals format:** default **16-player kick-off** (only 8 filled + BYEs?) vs **8-player** bracket vs **double-elim** with `loserBracket`?
- [ ] **Seeding rule:**
  - [ ] **Simple:** 1 vs 8, 2 vs 7, … (standard seeding)
  - [ ] **Asymmetric (original season TODO):** top 4/8 start in **upper** bracket; rest in lower — confirm exact rule
- [ ] **Season points on finals cup:** `awardsSeasonPoints: false` for the finals event so you don’t double-feed the same season ladder?
- [ ] **Who can create:** site admin only vs season host vs any Pro host?
- [ ] **One finals per season:** block a second “season finals” cup for the same `seasonId` (metadata flag) or allow remakes?

---

## 1. Data model & constants

- [ ] Add tournament metadata, e.g. `isSeasonFinals: true`, `seasonFinalsSourceSeasonId`, optional `seasonFinalsInviteCount`
- [ ] Document fields in `createHomm3TournamentCore.js` allowlist / sanitization (if you restrict unknown keys)
- [ ] Optional: `seasons/heroes3/{seasonId}/finalsTournamentId` to link season ↔ finals cup

---

## 2. Pure logic (`src/utils/`)

- [ ] **`seasonFinalsFactory.js`** (or extend `seasonCupPoints.js`):
  - [ ] `getSeasonFinalists(standings, count)` — top N by `rank`, stable tie-break (already in aggregate order)
  - [ ] `buildFinalsSeedingOrder(finalists, mode)` — seed list for bracket generation
  - [ ] `buildSeasonFinalsTournamentDraft({ seasonId, seasonName, standings, options })` — name, `type`, `maxPlayers`, `seasonId`, `awardsSeasonPoints`, player slots / confirmed roster shape your create flow expects
- [ ] Integrate with existing **`generateKnockoutBracketStages`** / kick-off start if you auto-start bracket, or only pre-register players and let host run live draw
- [ ] Unit tests: `src/__tests__/seasonFinalsFactory.test.js` (ties, N < field size, BYEs)

---

## 3. API layer

- [ ] **`fetchSeasonCupStandings`** already exists — reuse
- [ ] Optional **`createSeasonFinalsTournament(seasonId, options)`** client helper that calls existing `createHomm3Tournament` with the draft payload + bulk player seeding (if create API only accepts empty roster today, plan RTDB writes after create)

---

## 4. Player roster seeding

- [ ] Map `standings[].nickname` → site users (`lookForUserId` / lobby nickname); handle **unregistered** finalists (block with list vs manual placeholder + host fixup)
- [ ] Use same **confirmed participant** shape as normal registration (`tournamentParticipantStatus` / `players` object)
- [ ] If bracket size > invite count: explicit **BYE** handling per your kick-off rules (`tournament_api` opening slots)

---

## 5. UI — entry points

- [ ] **Leaderboard** (season cup view): admin button **“Create season finals cup”** when season selected and standings non-empty
  - Preview: top N names + format + seeding
  - Confirm → create → navigate to `/#/tournaments/homm3/:id`
- [ ] Optional: **ModalAddTournament** — preset **“Season finals”** when `seasonId` chosen (read-only invite list from standings)
- [ ] Copy: tie to existing **“Road to Championship”** / **Top N qualify** strings in `Leaderboard.js` / `ModalAddTournament.js`

---

## 6. Bracket / seeding (if asymmetric double-elim)

- [ ] Extend start-bracket path or **`manualKickoffBracket`** to accept **preset seed order** from factory (no random wheel for finals)
- [ ] If upper/lower split: document in cup description + optionally set `loserBracket: true` and initial placement rules in `loserBracketUtils` (may be a sub-phase — spike first)

---

## 7. Edge cases & ops

- [ ] Standings stale: prompt **“Rebuild season standings”** (`rebuildSeasonCupStandings`) before create
- [ ] Demo season / demo players: respect `tournamentDemo` / live vs demo view
- [ ] Finals cup finished: optional **badge** on season row (“2026 S1 finalist”) — later; not blocking v1

---

## 8. Verification

- [ ] Manual: create season → finish 2+ cups with points → rebuild standings → create finals → verify 8 names, bracket, `awardsSeasonPoints` off
- [ ] `npm test` + `npm run build`
- [ ] One line in `HEROESHUB_VS_KONOPLAY_AUDIT.md` or `LAUNCH_PLAN.md`: “Season finals factory — shipped” (when done)

---

## Suggested v1 scope (smallest lovable)

1. Admin button on Leaderboard season view
2. Top 8 from standings → **8-player single-elim kick-off**, fixed seeding 1v8…4v5
3. `isSeasonFinals` + `awardsSeasonPoints: false` + same `seasonId` for marketing only
4. Tests for seeding + draft payload only

Defer asymmetric double-elim and configurable N until v2.

---

## Related code

| Area | Path |
|------|------|
| Qualify count | `src/utils/seasonCupPoints.js` (`SEASON_FINALS_QUALIFY_COUNT`) |
| Standings API | `src/api/seasonCupPoints.js` |
| Leaderboard season UI | `src/components/Leaderboard/Leaderboard.js` |
| Create cup | `src/UI/modalAddTournament/ModalAddTournament.js`, `functions/createHomm3TournamentCore.js` |