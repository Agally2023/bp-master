# BP Master security review (19 Dec 2026)

Checked against the 10-point pre-launch list.

| # | Check | Result |
|---|-------|--------|
| 1 | API keys | No secrets in the code or git history. The only key in the web app is Supabase's *publishable* key (meant to be public). The report service's signing seeds live only in Render's dashboard. `.env*`, data and reports are git-ignored. |
| 2 | Admin routes | Users, Settings, KPIs, Contribution, Statistics and AQUALAB are hidden from non-admins in the app. The report service re-checks the admin role on the server for decks, the signing ledger and monthly reports. |
| 3 | Authentication | Supabase Auth, 15-minute idle sign-out, failed and successful sign-ins logged. **Two-step verification is currently OFF** (`MFA_REQUIRED: false` in `web/config.js`). |
| 4 | Users see only their data | Row level security is on for every table. Everyone signed in can read the shared hatchery data (by design); only writers can insert; only admins can edit, delete, read profiles, the audit log and the sign-in log. Storage buckets are private. |
| 5 | Database | All tables RLS-protected, restrictive MFA policy ready, sign-in log time and IP are stamped by the server and the failed-login function throttles itself. |
| 6 | Rate limiting | Added in this review to the report service: 40 POSTs and 240 GETs per minute per address (HTTP 429). Sign-in attempts are rate-limited by Supabase Auth itself. |
| 7 | Input validation | Added in this review: bad, negative or oversize `Content-Length` is rejected before reading. Weeks/years, slide counts, text lengths and roles were already validated. The web app builds pages with `textContent`, no data goes through `innerHTML`. Content-Security-Policy blocks inline scripts. |
| 8 | Git secrets | None found in the tree or history. See the keystore note below. |
| 9 | Dependencies | Weekly Dependabot checks added (`.github/dependabot.yml`). Turn on *Dependabot alerts* in the repository's Security settings. Electron 33 is old: raise it to the current supported release when you next rebuild the Windows app. |
| 10 | Full audit | This file. |

## Needs a decision from the owner
* **The repository is public and contains the Android signing key** (`mobile/debug.keystore`). Anyone could sign an APK that installs over the app. Make the repository private (the Cloudflare and GitHub builds keep working), or move the key into GitHub Actions secrets and generate a new one (staff would then reinstall the Android app once).
* **Turn two-step verification on** (set `MFA_REQUIRED: true` and run `supabase/mfa_on.sql`) once staff are enrolled.
* The admin-only tabs are hidden in the app; the data behind them is readable by any signed-in staff through the database, by design. If the KPI and contribution figures must be hidden from staff, that needs separate database policies.
