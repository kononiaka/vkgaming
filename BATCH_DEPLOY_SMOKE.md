# One-batch smoke after `host-monetization` → master

**Matcherino URL for cup tests:** `https://matcherino.com/tournaments/229341`

## Deploy order (do not reorder)

```powershell
cd c:\Users\test\Documents\Development\vkgaming

# 1) Merge to master locally, then:
git checkout master
git merge feature/host-monetization
git push origin master

# 2) Functions (create + Polar webhook if changed)
firebase deploy --only functions:createHomm3Tournament,functions:polarWebhook

# 3) Production frontend (Polar env vars must be in .env at build time)
npm run build
firebase deploy --only hosting

# 4) RTDB rules LAST — blocks client-side cup POST for non-admins
firebase deploy --only database
```

If step 4 runs before 2–3, regular hosts may be unable to create cups until the callable + new UI are live.

---

## Batch checklist (konoplay.com, real Twitch/YouTube logins)

Use one host account + helpers. Check each box.

### A — Auth & UI (2 min)

- [ ] Log in via Twitch or **YouTube** (not LocalAdmin).
- [ ] Profile / players list shows **platform icon** for OAuth accounts.
- [ ] `/rules` shows **Platform cups** section.

### B — Free cup create (5 min)

- [ ] Host (or account with **free** config): kick-off, **8** max, **no** Matcherino, **no** loser bracket, **no** min rating.
- [ ] Cup creates successfully (uses **`createHomm3Tournament`** after rules deploy).
- [ ] Self-register works → **confirmed** immediately.

### C — Matcherino 4-player waitlist (15 min)

- [ ] Host: **All-Access / Pro / admin** — kick-off, **max 4**, Matcherino URL `https://matcherino.com/tournaments/229341`.
- [ ] Matcherino link/card visible on cup (if deployed).
- [ ] 4 accounts self-register → all **pending**.
- [ ] Host approves all → **confirmed**; bracket start requires **4 confirmed**.

### D — Host monetization / Polar (10 min, sandbox)

- [ ] Open **Host plans** from profile or create-modal CTA.
- [ ] Sandbox checkout ($10 / $20 / Pro) completes.
- [ ] Webhook credits pass on `users/{authUid}/entitlements` (Firebase console).
- [ ] Create a cup that needs a pass → pass **decrements by 1**.

### E — Platform cup (5 min, optional)

- [ ] Create cup with **Platform cup** = Twitch only (or YouTube only).
- [ ] Wrong provider cannot self-register; host can still add players.

### F — Regression (5 min)

- [ ] Open existing public cup, bracket loads, report a test result if safe.
- [ ] Leaderboard + `/players` load.

---

## Fail fast

| Symptom | Likely cause |
|---------|----------------|
| Create cup permission denied | Rules deployed before `createHomm3Tournament` + hosting |
| No passes after payment | Polar webhook / `customer_external_id` = Firebase `auth.uid` |
| Matcherino self-reg confirmed instantly | Cup missing Matcherino URL or old hosting build |
| No platform icon | Account not Twitch/YouTube OAuth |

---

*Automated gate before merge: `npm test` (includes `matcherinoMockFourPlayerCup`).*