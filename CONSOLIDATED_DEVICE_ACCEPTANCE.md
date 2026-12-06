# Curfy — one consolidated signed-device acceptance

## 2026-12-06 — EXACT shield → hold acceptance (hard gate; build 6 cannot pass this new patch)

**iOS >=26.5:** With Curfy terminated, protect Premium A and B. Open **B** (the blocked app), tap the Apple shield's **Open Curfy** once. **PASS only if** Curfy opens directly to the **B-specific 120-second hold**—no Home chooser, no tap Unlock, no A label, no accidental access. Abort at 20–30 seconds and verify ring resets; finish uninterrupted hold and verify B alone gets <=15 min while A stays shielded. Repeat A, Free single app, with Curfy backgrounded, changed/native queued selection and after phone restart. Tap "Not now" and verify no deferred Curfy navigation, grant or stale marker. Expired/invalid App Group marker must fall back to Home without unlocking or selecting a different app. Record video, device iOS, build/SHA.

**iOS below 26.5:** Official OS handoff unavailable. The shield must truthfully show **Go to Home Screen** and manual Curfy steps. Tap it, then open Curfy within 90s; expect the **correct app's hold**, not an additional picker. If Apple declines to run the action or marker is stale, Home remains usable. Never claim the shield can automatically open Curfy on unsupported iOS. Verify no handoff if only Not now is tapped on supported OS. The same 120s / per-app 15m logic applies.

This test is IN ADDITION to earlier protection hours, queued app selection, Premium IAP, entitlement, App Privacy, accessibility, account deletion, leaderboard and final App Review monetization gates. No public submission without their proof and authorization.


## Added 2026-12-03 — Queued protected-app edit acceptance (must run on a signed device)

Verify on the NEXT TestFlight build after the deferred-selection changes, not user-reported build 6. **Free:** at 5:45 a.m. (or a deliberately shortened window ending soon), select B to replace blocked A and tap Save. Expect a visible "Scheduled for next bedtime" confirmation; A stays shielded until the window ends and B is not unexpectedly shielded yet. Force-quit Curfy. After the actual cutoff, A must be available; at the next bedtime, **B** must be shielded with Curfy terminated and the standard hold must unlock only B. **Premium:** queue A+B→A+B+C and A+B→B; tonight A/B and any still-earned independent exceptions remain in place; at next bedtime only new chosen apps are shielded, and each has an independent 120s hold and up-to-15min reblock. No unshield-on-save or new orphan shield. Test pending cancellation, replacing a pending edit, permission revoke/re-authorize, a stopped monitor, app restart, device reboot, DST/time-zone changes and a callback delayed until the next start. Verify native opaque token data is not exposed to JS/backend and no queued change silently becomes a currently protected app in Settings. A recorded native callback delay is not a "6:00:00 exact" guarantee.

**Hard gate:** if any queued edit appears applied immediately, releases an app during the current window, fails to activate by the next supported system callback, or overrides a later separately approved selection, stop and fix before another signed build. Also verify the native iOS >=26.5 "Open Curfy" secondary shield action on this same new build (build 6 is not evidence). Collect exact iPhone model/iOS, build, SHA, timestamps and screen recordings.


## 2026-12-03 — Shield handoff is a hard blocker

A tester reported an installed shield with **only “Not now”** and no obvious way into Curfy. This does NOT pass. Record iPhone iOS version and TestFlight build number before attributing it to OS availability. In the next signed build containing the revised ShieldConfiguration extension: on **iOS 26.5+**, verify the shield shows “Open Curfy” as the secondary button (regardless of its previously persisted title), that the button launches Curfy from terminated/background states, and that it never unshields the protected app by itself. On **older iOS**, verify a clear “Go to Home Screen” action plus manual Curfy instructions; do not promise direct launch. On both, complete original 120s hold and independent re-shield and verify the correct selected app, including Curfy terminated. Screenshot both actions and record exact observed behavior. No unsigned compiler/test assertion closes this gate.

Updated 2026-11-24. ALL rows below are NOT TESTED on the new code. Source mocks and unsigned simulator compilation do not pass these gates.

## Before authorizing a signed build
After prebuild, run `node scripts/verify-ios-privacy.cjs` and inspect the signed archive privacy report. Run `node scripts/verify-ios-sdk.cjs` on the selected Xcode (SDK26.5+ required). This read-only check does not authorize a build. Record exact Git SHA, version/build, iPhone model/iOS, Apple Team, four approved distribution entitlements/profiles, App Group, configured non-consumable product, verified test backend, policy/support URL and tester. Keep PR #2 draft. No EAS request until code checks and external preflight are complete; explicit user approval required.

## Single candidate test order
| Area | Required observed result |
|---|---|
| Existing design | Welcome + nine steps in approved order; Step 8 original ring/exact line; Step 9 separate name with both Skip/Finish; clocks scroll correctly; no redesigned hold. |
| Free selection | Exactly one individual app accepted/persisted. Multiple/category/site rejected. Immediate picker Done→Continue works. |
| Permission | Deny, allow, revoke, reauthorize; no false protected status or lost recovery; unrelated/emergency apps unaffected. |
| Closed-app schedule | Configure short realistic window ≥15m; chosen app shielded with Curfy terminated; end releases when app is opened after cutoff. Record actual callback timing. |
| Shield → Curfy → app | iOS26.5+: Not now closes; Open Curfy opens Curfy with it foregrounded/backgrounded/terminated, without unshielding any app. Navigate Home → correct native app row → original hold. Earlier iOS: no misleading direct-open button; subtitle clearly directs manual Home Screen → Curfy → app row. Verify Free Instagram and Premium A/B; early release stays shielded, full uninterrupted 120s releases only chosen app, deadline reblocks while Curfy closed. Record iOS/build and video. API availability/compilation is not a pass. |
| Hold | Release at 119s resets. Background, incoming call, screen lock, navigation cancel reset. Continuous 120s grants only chosen app. Preview never unlocks. |
| Exception | Up to 15m logical access, capped at cutoff; reblock with Curfy closed. Measure actual delay, including fractional seconds and a hold within 15m of cutoff. |
| Premium purchase | Apple's correct localized one-time product; $5.99 in US storefront; purchase, cancel, pending, approve later, failure, restore, restart, another Apple Account, refund/revocation. No subscription or Curfy account prerequisite. |
| Premium selection | Two/three individual apps persist and shield; category promotion rejected. Names/icons remain native/private. |
| Independent holds | Unlock A; B/C stay shielded. Later unlock B; C stays shielded. A/B expire independently while Curfy is killed. Already-open app row shows its own cutoff; no second hold for active app. |
| Stale choice | Change saved selection between Home and hold: old route/ticket refuses. Long-lived ticket expiry cannot unlock a different app. |
| Foreground repair | Expired A reblocks without interrupting active B. Missing daily monitor does not create indefinite shields. Missing singleton monitor surfaces recovery and never silently extends access. |
| Editing/stop | One app hold cannot edit every protected app. All per-app holds or outside-window edit permitted. Monitor-stop refusal retains daily cutoff/recovery. Failed edit restores old selection/hours and original earned deadlines. |
| Settings recovery | Inject storage failures and terminate before native completion, after native commit receipt, between preference writes and before journal cleanup. Restart/Retry shows one consistent schedule; committed-native replay preserves exceptions and never reconfigures twice. Native rejection retains previous settings; unresolved recovery never exposes stale Home or starts fresh onboarding. Revoke permission during pending recovery, restore in iOS Settings, then Retry. Record disk durability and callback behavior. |
| Time/device | Midnight, cutoff, repeated day, reboot, force-quit, offline, time-zone/manual-clock change, DST. No unbounded restriction or stale next-day reblock. |
| Consent | Fresh/legacy session uploads nothing before disclosure. Not now preserves local protection/history. Join creates one profile and syncs automatically. New onboarding appearance remains intact. |
| Leave/rejoin | Leave pauses uploads, removes cloud profile/auth, preserves local history/journal/native protection/Premium. Offline failure says pending removal and can retry across restart. Withdrawal during signup cannot orphan a new identity. |
| Deletion interruptions | Recovery is implemented and backend-tested; signed-device proof remains required. Drop a successful server response; terminate before saving the receipt; retry with invalidated/expired session; reject forged recovery proof. Fail `leaving`, receipt-removal and `declined` writes independently; restart must not recreate a profile. Failed final cleanup retains a visible retry. |
| Delete Everything | Authenticated backend removes only caller; cascade verified. Remote failure retains local state. Native stop/clear failure preserves recovery. Retry after server success/local signout failure works. |
| Accessibility | Small iPhone and largest Dynamic Type; new disclosure scrolls; native app names distinguish rows with VoiceOver; controls reachable; Reduce Motion; approved hold accommodation verified. |
| Public metadata | Actual privacy/support links, App Privacy responses, screenshots and Review Notes match signed build. No health or whole-phone-locking claims. |

For every row record PASS/FAIL, exact timestamps, affected app(s), reproduction/video/log, build SHA and resolution. A failed critical row blocks submission; do not repeatedly request incremental paid previews.
