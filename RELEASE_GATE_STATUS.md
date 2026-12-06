# Curfy — current release gates

## 2026-12-06 — Exact blocked-app → Curfy hold: SOURCE IMPLEMENTED, DEVICE OPEN

**Why:** Owner's non-negotiable shield UX is **one shield tap → controlling Curfy app → the exact tapped app's 120-second hold**, not one shield tap → Curfy Home → choose app → hold. Earlier shield code had the supported open-app action but **did not convey which app triggered it**, so prior signed build 6 and old CI green were not acceptance proof. Re-reviewed Apple's `ShieldActionDelegate.handle(action:for:completionHandler:)` and `ShieldActionResponse.openParentalControlsApp` documentation; action gives an opaque ApplicationToken, not an application identity, and opens the controlling app on supported iOS. No extension deep-link was invented.

**Implemented:** Extension records single-use 90s private App Group metadata (revision/index/nonce) after native application-token membership and canonical order verification. App native module consumes only once and checks active monitor, window, revision and row. Root React Native navigation routes to `/escape` for that exact app; existing 120s hold and Native StoreKit exception safeguards remain. Earlier iOS **Go Home** manually opens Curfy and can still take the user directly to that app's hold after the button; iOS 26.5+ uses official Open Curfy button. Any stale/invalid marker falls back to normal app Home, never unblocks or picks arbitrary app.

**No EAS build / App Store submission / main merge.** Source unit tests and macOS unsigned Swift compile must pass on **latest** PR #7 HEAD before requesting a single signed test candidate, and signed iPhone A/B per-app cold/warm handoff plus 15-minute reblock must pass before closing this hard blocker. iOS version and user-installed build 6 are distinct from new PR code. User acceptance cannot be established by Xcode simulator alone. Apple's monetization Guideline 4.10 remains a separate public-release blocker.


## 2026-12-03 — Final source preflight for deferred protected-app editing

**Verified at code SHA `fd5e9b293fd99d97ab435f2190db964f573a4484`:** [GitHub Actions 47216621376](https://github.com/alvinkwak01/curfy/actions/runs/47216621376) completed SUCCESS in `typescript-and-unit` with **418/418 tests passed**, TypeScript, release-mode iOS JS export, Expo Doctor **18/18**, module autolinking, generated 4-target native entitlements and privacy checks. The macOS native Swift compilation was SKIPPED for this run, intentionally avoiding repetitive macOS builds during implementation. One **final unsigned native compile** is opt-in via `[native-ci]` on the next PR push; it must pass before a signed TestFlight build is proposed. Current/previous TestFlight build 6 does not include these commits. CI is NOT signed real-iPhone validation. No EAS credits spent, main merge or public submission.


## 2026-12-03 — Settings hold restriction redesign, source implemented; native QA open

**Original UX problem confirmed in live code:** `allowProtectionReconfiguration` disallowed every native protection change during bedtime unless a Free exception or *all* Premium app exceptions were active. This was intended as an anti-bypass, but required hours of accumulated holds simply to edit a list. User explicitly requested a high-quality fix without wasting additional paid builds.

**New behavior in draft PR #7:** A protected-app-only picker edit can be queued for NEXT bedtime without any hold. The current shield, saved selection, schedule and earned exceptions are unchanged. The native ActivityMonitor extension commits the queued opaque tokens at the current daily end or before the next interval start if the end callback was missed. Native/JS readback, recovery, explicit cancellation and conflicting-save guard added. App changes (both additions and removals) are deferred, because immediate new shields would lack independently verified per-app hold tickets. Other protection schedule edits still retain their existing no-bypass restriction; profile edits do not reschedule. No removal is applied immediately without existing escape behavior.

**Status:** SOURCE IMPLEMENTED; **NOT SIGNED-DEVICE VERIFIED / NOT RELEASE READY**. Require PASS on latest full TypeScript/unit/export/native Swift app + extensions CI, then ONE consolidated signed TestFlight preview with app closed for deferred boundary test and shield-to-Curfy handoff test. Document build number/SHA, iOS version, videos and results. Previous build 6 lacks these new edits. Public review remains blocked by physical behavior, billing acceptance and guideline 4.10 policy risk. No EAS build initiated; no main merge.


**User update (Dec 3): installed TestFlight build 6.** This build number is user-reported, not independently confirmed against its signed binary/Git SHA. The newly committed shield changes (PR #7 head `7345e94a4c0d3d3b99f0bca5e60b0e188c3798b1`) were made **after** the user's build-6 report, so build 6 cannot be treated as verification of the fix. Do not repeat the earlier claim that they are on builds 4 or 5.


## 2026-12-03 — Shield-to-Curfy still FAILED on installed device

**Physical report:** the protected-app shield offers only “Not now”; no direct Curfy action. Exact iOS version / TestFlight build number are currently unverified. This remains an OPEN/BLOCKING acceptance row even though prior unsigned Swift compilation passed. Earlier shield configuration showed the supported secondary “Open Curfy” only when iOS >=26.5 **and** persisted title matched exactly; the title check has now been removed. Native shield now always exposes the supported action on iOS >=26.5, and provides truthful “Go to Home Screen” and manual steps on older iOS. See [draft PR #7](https://github.com/alvinkwak01/curfy/pull/7); the fix has not reached a signed build. iOS 26.5+ button visibility and handoff must be demonstrated with screen recording. All commercial decisions (Free 1 app, Premium $5.99 once for multiple apps, 120s hold/15m exception) unchanged.


## 2026-12-03 — Premium-first owner decision and app-selection UX

**Premium is confirmed in the first release.** Owner explicitly declined the free-only recommendation. Keep the existing $5.99 one-time purchase and multi-app tier, Free one app. The Apple Guideline 4.10 interpretation is an App Review risk requiring review, not permission to silently remove Premium. Signed StoreKit purchase/restore/refund and per-app native hold/reblock still need physical proof.

**App-selection UX:** [draft PR #7](https://github.com/alvinkwak01/curfy/pull/7) makes saved selections distinct from Apple picker drafts, shows Free/Premium limits, offers a discoverable Change protected apps flow, warns on unsaved exits, and confirms only after native save. [PR #6 unsigned native compile](https://github.com/alvinkwak01/curfy/actions/runs/46983549017) **PASS** on modern Xcode (app + 3 extensions). First PR #7 CI at commit `a26f0f1` passed 395/395 tests; rerun after subsequent commits before marking latest source green. Neither PR has entered TestFlight; do not claim real-device acceptance. No EAS build or public submission authorized.

## 2026-12-02 — Release gate summary (newer than the November 24 table below)

| Gate | Status | Actual evidence / next requirement |
|---|---|---|
| Reproducible code / build | **PASS for build 4** | Mac 392 tests/TypeScript/EAS archive preflight; EAS production iOS build 1.0.0 (4) and App Store Connect automatic upload succeeded |
| Installed OS shield | **PARTIAL physical PASS** | Owner installed via TestFlight and photographed Curfy's shield over one selected iPhone app. This proves the visible shield, not its timing, exact entitlement profile, or independent background reliability |
| Shield-to-hold UX | **OPEN** | Screenshot has only “Not now”. Native “Open Curfy” action is iOS 26.5+ only; device OS unrecorded. Proposed copy correction in draft PR #6 not present in build 4, not Swift-compiled or device-verified |
| Full escape and automatic reblock | **BLOCKER / NOT TESTED** | Physical uninterrupted 120-second hold, early-release reset, chosen-app 15-minute access, re-shield while Curfy is closed, cutoff at 6am |
| Premium / App Review policy | **BLOCKER / DECISION REQUIRED** | $5.99 one-time multi-app shield purchase is in source and App Store Connect. Apple's current Guideline 4.10 expressly prohibits monetizing Screen Time APIs. Apple interpretation or owner-approved non-monetized release scope required before public submission |
| Signed StoreKit / multi-app isolation | **BLOCKER / NOT TESTED** | TestFlight sandbox purchase/pending/cancel/restore/refund; multiple chosen apps and independent native reblocks |
| Consent, deletion and public leaderboard | **PARTIAL** | Historical backend migrations/live deletion tests + client/CI tests; device consent/leave/report/block and operator handling must pass |
| Metadata, privacy, legal, accessibility | **OPEN** | Real screenshots, age rating, IAP screenshot if used, policy/site/device links, region compliance, final App Privacy; small-device/VoiceOver/accessibility accommodation |
| CI for PR #6 | **PASS source-level, NOT native-device** | GitHub Actions run 46974491353 SUCCESS: 392/392 tests, TypeScript, iOS export, Expo Doctor 18/18, autolinking, iOS prebuild, generated entitlements and privacy checks; macOS Swift compile job was intentionally skipped |
| Public App Store submission | **NOT AUTHORIZED** | App Store Connect/TestFlight upload is not a public submission; manual release is configured |

Primary gate: **do not submit until the hold/reblock is demonstrated on a physical device and Screen Time monetization approach is resolved.** A new EAS build requires owner's explicit approval. Previous Apple portal capability checkbox, provisioning setup, 392 tests, dependency clean install and archive checks should not be re-requested without a code change justifying them.

Updated 2026-11-24. Draft PR #2, `feat/ios-shield-from-august` → `backup/local-curfy-august`. Read CURRENT_HANDOFF.md first. Historical checkpoints remain in Git and the handoff; this register describes current evidence only.

**NOT App Store-ready. No signed candidate has been requested.**

| Gate | Verified evidence | Remaining work |
|---|---|---|
| Code checks | 383/383 tests, TypeScript, iOS production export PASS locally Nov 24; prior CI 43071652613 SUCCESS on 120518d | Recheck changes as needed; mocks do not prove iPhone behavior |
| Settings persistence | Recovery journal, native commit/abort receipt, verified local writes and restart tests | Real storage/process-kill/reboot/permission recovery |
| Native configuration | Prebuild/autolinking, four-target entitlement configuration PASS | Signed matching profiles and installed binary |
| Native compilation | 2026-11-11 full unsigned Debug simulator app + three extensions BUILD SUCCEEDED; all four built manifests inspected | Current signed archive/device proof; SDK26.5+ is required and now has a read-only preflight script |
| Shield → Curfy → hold | Open Curfy uses official API on iOS26.5+; older iOS retains explicit manual-open route; no shield mutation on handoff | Physical modern/older-iOS journey, foreground/background/terminated app, chosen-app hold, reblocking; existing download does not contain native changes |
| Free/Premium protection | One individual app in onboarding; StoreKit one-time purchase/restore; multiple private app rows and independent holds/monitor recovery in source | Signed sandbox purchase/pending/cancel/restore/refund/offline and per-app protection matrix |
| Backend deletion | Recovery v1 and legacy safeguards v3 deployed; source match; 18 live checks PASS on two disposable identities, both cleaned up | Signed app integration; exceptional lost anonymous session/fully revoked verification material; live rotation operating procedure |
| Backend uptime | Restored paused project Nov 24; ACTIVE_HEALTHY, both deletion functions ACTIVE | Free-plan low-activity pausing remains an operational risk; no paid upgrade or synthetic keepalive |
| Leaderboard reliability/moderation | Failed loads now show Retry; timeout/race and tied-rank fixes covered by nine new tests | Public-name filtering, reporting/blocking and response procedure before submission (Apple 1.2) |
| Store availability | Free app price, 175 current storefronts, manual release, Mac/Vision Pro disabled; Premium 175 | China AIGC and Security Assessment show Active/No; ICP applicability remains open; selecting countries is not regulatory clearance |
| Leaderboard consent | Disclosure before uploads, leave/retry preserves local protection/history, provider tests PASS | Actual signed app consent/leave/rejoin and legacy-state matrix |
| Public profile privacy | Deployed RLS and own-write predicates, full-profile public SELECT, auth→profile cascade verified | Live client privileges narrowed and verified: anon SELECT; authenticated SELECT/INSERT/UPDATE. Final retention/App Privacy and signed-app acceptance remain |
| Family Controls distribution | Apple portal shows Distribution ENABLED for main, ShieldAction, ShieldConfiguration and ActivityMonitor under team H735Q3WW8K | Portal has Ad Hoc profiles for four targets; main active through 2027/01/07 with capability. No Curfy App Store profile visible. Verify all signed entitlements/App Group and prepare correct distribution profiles |
| App Store record/name | Owner-approved Curfy: Bedtime. For real. accepted; app ID 6838811413 created Nov 24, Prepare for Submission | Name setup gate closed; app branding/bundle unchanged. Final metadata and release checks remain |
| Apple agreements | Developer portal explicitly shows updated agreement accepted Nov 9, verified Nov 24; Paid Apps/banking/tax/DSA previously Active | Recheck commercial status at final submission; no legal acceptance by agent |
| StoreKit setup | Non-Consumable product 6838811684 created; source ID com.alvinkwak.curfy.premium matches; $5.99 US base price and English name/description saved | Availability saved for all 175 current storefronts; actual review screenshot, app-version submission and signed sandbox acceptance still required |
| Privacy manifests | App-group defaults reason added to all four targets; generated resource checks PASS; all three unsigned Release simulator extension bundles contain manifest | Ten SDK manifests reviewed/aggregated and linked nontracking data disclosures added; all four built simulator bundle manifests checked. Signed archive report/provider retention/App Store validation remain |
| Privacy/support | Public support/privacy pages deployed; Apple URLs saved, Settings links implemented | Owner supplied sleepingcurfy@gmail.com and approved legal operator identification. Public support/privacy pages deployed at curfy-support.pages.dev on Cloudflare Pages; previous name-containing Sites address is now owner-only; legal operator identified only in policy. Settings links added; unauthenticated HTTPS and browser checks passed. Remaining: final retention/territorial privacy review, mailbox delivery and signed-device link acceptance |
| Accessibility/design | Existing Welcome + nine steps, ring, branding and 120-second hold preserved | VoiceOver, large text, Reduce Motion, small iPhone; explicit hold accommodation decision |
| Submission | Draft package and consolidated device matrix maintained | Final screenshots, age rating and regional compliance, actual acceptance, TestFlight/App Review |

## Controls
No EAS development builds, paid action, main merge or submission without the required explicit authorization. Complete applicable code and external preflight first, then propose ONE consolidated signed candidate. No unsigned/mocked result passes a signed-device gate.

Team H735Q3WW8K. App `com.alvinkwak.curfy`; extensions `.ShieldConfiguration`, `.ShieldAction`, `.ActivityMonitor`. App Group `group.com.alvinkwak.curfy` (exact assignment observed for main and ActivityMonitor previously, and ShieldAction/ShieldConfiguration on Nov 24; all four verified).

Evidence: `docs/release-evidence/deletion-live-2026-11-09.json`, `RELEASE_PREFLIGHT_EVIDENCE.md`, current `CURRENT_HANDOFF.md`. Device test package: `CONSOLIDATED_DEVICE_ACCEPTANCE.md`; submission draft: `APP_STORE_SUBMISSION_PACKAGE.md`.
