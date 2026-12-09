# MIGRATION_TODO.md — Safe Payment & Compliance Refactor (konoplay.com)

## Agent Rules (STRICT — Token & Quota Saver)
1. **One Step Per Turn:** Execute ONLY the `[STEP X]` requested by the user, then STOP and wait for confirmation.
2. **Minimal Diffs:** Edit ONLY files directly related to the current step. Do NOT refactor unrelated components, formatting, or styles.
3. **No Guesswork:** If a file path, DB schema, or API endpoint is ambiguous, inspect it first before writing code.
4. **Update Checkboxes:** Mark `[x]` in this file at the end of each completed step.

---

## [STEP 1] Audit & Map Stripe Touchpoints
- [x] Search the codebase for `stripe`, `checkout`, `payment`, `webhook`, `donate`, `donation`, `seed`, and `supporters`.
- [ ] Output a concise bullet list of affected files (frontend components, backend routes/functions, DB models, env vars).
- [ ] **STOP** and ask the user to confirm before deleting or modifying any code.

## [STEP 2] Remove Stripe Integration (Backend & Env)
- [x] Remove Stripe SDK packages from `package.json` (do not run `npm install` unless asked).
- [x] Remove or disable Stripe checkout creation endpoints and Stripe webhook handlers.
- [x] Remove Stripe keys from `.env.example` / config templates (keep a comment listing removed keys).
- [ ] **STOP** and verify the project builds without missing import errors.

## [STEP 3] Clean Up Public Transaction Logs & Legacy Stripe UI
- [x] Remove raw payment gateway details from the UI (e.g., `"Stripe · CondorAwful · paid $5.0"`, `"Host seed"`, `"90% of every donation goes to active cup prize pools"`).
- [x] Replace any custom card/payment forms or Stripe redirect buttons on tournament registration pages with standard free/manual registration flow.
- [x] Frame Buy Me a Coffee / Donation Alerts as personal creator support; detach from prize pool updates (UI + DA/BMC webhook/poll processing).
- [ ] **STOP** and show the diff.

## [STEP 4] Wire External Prize Pool (Matcherino) & Creator Support
- [x] Add `matcherinoUrl` (string, nullable) to the Tournament / Cup schema or config.
- [x] In Tournament / Prize Pool components, add an external CTA button `"Contribute to Prize Pool"` (`target="_blank" rel="noopener noreferrer"`) linking to `matcherinoUrl`.
- [x] In the Support / Header / Footer sections, add external links for creator tips (`Buy Me a Coffee` / `DonationAlerts`) clearly separated from tournament prize pools.
- [ ] **STOP** and show the diff.

## [STEP 5] Keep Prize Pool Bar & Supporters Wall (Matcherino API + Fallback)
- [x] Keep the existing `Prize pool` progress bar and `Supporters / Legends` UI blocks intact.
- [x] Fetch prize pool balance and contributor list from Matcherino's public tournament endpoint (`https://api.matcherino.com/__api/bounties/findById?id=<MATCHERINO_ID>`) OR fall back to manual tournament fields (`prizePoolAmount`, `supporters[]`) if no Matcherino ID is set.
- [x] Display only clean public fields: supporter nickname, contribution amount, and message (no payment processor metadata).
- [x] **STOP** and test with a mock/live Matcherino ID.

## [STEP 6] Google Safe Browsing & Compliance Fixes
- [x] Audit `index.html` and public scripts to ensure zero suspicious third-party scripts or mixed `http://` asset URLs.
- [x] Add lightweight static pages/routes for `/terms` (Terms of Service / Tournament Rules) and `/privacy` (Privacy Policy / GDPR).
- [x] Link `/terms` and `/privacy` in the global site footer alongside creator/organizer contact info.
- [x] **STOP** and run a final production build check (`npm run build`).

---

## How to Run in Cursor
Copy and paste this exact prompt for each step:
> `Follow @MIGRATION_TODO.md strictly. Execute [STEP 1] only.`