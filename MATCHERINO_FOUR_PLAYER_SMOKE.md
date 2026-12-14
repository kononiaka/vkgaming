# Matcherino 4-player smoke (before merging host-monetization PR)

Automated mock (no Matcherino API): `npm test -- matcherinoMockFourPlayerCup`

## Do not merge the PR until this manual run passes

Use **real** Twitch or YouTube logins (not localhost `LocalAdmin`). Prefer **konoplay.com** after a **hosting-only** deploy, or staging with the PR build. **Do not** deploy RTDB create rules until this passes.

### Setup

1. On Matcherino, create a **test** tournament (can be $0 / minimal) → copy public URL (`https://matcherino.com/t/...` or `/tournaments/...`).
2. Host account: **All-Access pass**, **Pro**, or **site admin**.
3. Create Konoplay cup: **kick-off**, **max players 4**, paste **Matcherino URL**, public registration.

### Flow (4 players)

| Step | Who | Expected |
|------|-----|----------|
| 1 | Host | Cup shows Matcherino link / card (if UI deployed). |
| 2 | Player A–D (4 accounts) | Self-register → **pending / waitlist**, not on bracket seed. |
| 3 | Host | Approve all four → **confirmed** roster. |
| 4 | Host | Start bracket / registration finished → **4-player** kick-off valid. |

### Fail criteria (do not merge)

- Self-register goes **straight to confirmed** with Matcherino URL set.
- Bracket starts with only **pending** players counted.
- Host cannot approve waitlist entries.
- Create cup with Matcherino fails for entitled host (before blaming Matcherino, check passes / `createHomm3Tournament` deploy).

### After green manual smoke

Deploy order: `createHomm3Tournament` → hosting → **database rules last** → quick free kick-off (no Matcherino) → merge PR.