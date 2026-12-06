# Curfy — App Store submission preparation

## 2026-12-03 — Owner's definitive Premium-at-launch decision

The owner **reaffirmed the approved first-release model**: Free shields one chosen individual app; $5.99 non-consumable Curfy Premium shields multiple chosen individual apps, each with its own 120-second hold. **Do not implement the previously proposed free-only launch fallback.** The draft free-only alternative elsewhere in this file is historical, unapproved and superseded. Continue to verify App Review eligibility (including Guideline 4.10), purchase configuration, signed sandbox transaction/restore/refund, territory details, and truthful product claims without assuming either approval or rejection. Do not change the first-release commercial scope without a new owner decision.

[Draft PR #7](https://github.com/alvinkwak01/curfy/pull/7) improves clear tier limits, Apple app-selection workflow, saved vs unsaved choices, and native-save confirmation. All material changes require TestFlight acceptance before screenshots and public submission. Nothing has been sent to App Review from this work.

Updated 2026-11-24. Draft package, NOT approved/submitted/published.

## Confirmed inputs
- Name/brand: Curfy; “Bedtime. For real.”; iPhone first.
- Bundle ID `com.alvinkwak.curfy`, Team `H735Q3WW8K`, App Group `group.com.alvinkwak.curfy`.
- Extensions: `com.alvinkwak.curfy.ShieldConfiguration`, `com.alvinkwak.curfy.ShieldAction`, `com.alvinkwak.curfy.ActivityMonitor`.
- Source version 1.0.0. Production build number is remotely managed in EAS; actual next build number UNKNOWN.
- Premium: non-consumable; product ID `com.alvinkwak.curfy.premium`; US price $5.99 once; localized StoreKit pricing elsewhere. Product 6838811684 created Nov 24 with matching ID, approved US price and English metadata; availability saved for 175 current storefronts; review screenshot/sandbox acceptance pending. Paid Apps, banking, tax and DSA verified Active; owner reports accepting updated Developer Program agreement.

## Listing draft (owner approval and actual screenshots still required)
Name: Curfy: Bedtime. For real. (owner approved; Apple accepted app record 6838811413 on Nov 24)
Subtitle: Bedtime. For real.

Description draft:
Curfy helps you keep a boundary with distracting apps. Choose the iPhone app you want to protect and set your protection start and end times. Curfy uses Apple's Screen Time controls to shield your selection during that window.

Need temporary access? Open Curfy and complete an uninterrupted 120-second hold. Releasing early resets the timer. A completed hold gives the chosen app up to 15 minutes of access, ending sooner when your protection window finishes.

Protect one app free. Curfy Premium adds multiple individually selected apps through a one-time purchase. Every app still requires its own hold, and your other protected apps stay shielded.

An optional public leaderboard lets you share your display name and streaks after you agree to join. You can leave from Settings. Curfy does not measure sleep or lock your whole phone.

Do not use this text to imply exact-second iOS callback guarantees. Review final claims against signed-device observations.

## Review Notes draft
Curfy requests individual Family Controls authorization to shield only applications selected by the user. Onboarding selects one individual app. Schedule times are configurable. On iOS 26.5+, the native shield offers Open Curfy using Apple’s supported controlling-app response. On older supported iOS, follow the shield’s instruction to open Curfy manually from the Home Screen. In Curfy, use Home and tap the protected app’s row to access its hold screen. Opening Curfy alone never unlocks the protected app. This journey requires signed-device verification before these review notes are finalized.

The uninterrupted 120-second hold is intentional. Releasing or backgrounding before completion resets it. For Premium, tap the individual app's Home row; the hold releases only that application, up to 15 minutes and no later than the selected window end. Other apps remain restricted. Settings offers a one-time non-consumable purchase and Restore purchases.

Leaderboard participation requires a disclosure/confirmation after setup and can be withdrawn in Settings. App protection and Premium do not require a Curfy cloud account. Delete Everything is available in Settings; backend deletion recovery passed 18 live checks; signed-app integration still requires acceptance before submitting these notes.

Supply review instructions with exact test window and current build; do not provide fabricated account credentials or claim unverified entitlement approval.

## External items still required
- Distribution capability verified enabled for main app AND all three extensions; actual signed archive entitlement/provisioning inspection remains.
- App Store Connect app record, product type/ID/localized name/description/$5.99 US tier, agreements/tax/banking, sandbox tester.
- Public privacy-policy URL, in-app accessible link, support URL and real contact. None supplied or verified; no placeholder URL should ship.
- Supabase deployment/RLS/cascade/deletion verified, including 18 live checks. Finish provider retention/processors and least-privilege review. Public profiles expose start time and ID as well as displayed name/streaks.
- App Privacy answers based on final binary/backend. No advertising/tracking SDK found in focused source review, but reviewed SDK reason inventory and data mapping are in docs/release-evidence/app-privacy-mapping.md; signed archive validation and provider retention remain required.
- Age rating, territorial availability, branding clearance, accessible hold accommodation, real iPhone screenshots and metadata review.
- Consolidated signed iPhone acceptance PASS, sandbox purchase/restore/refund evidence, TestFlight acceptance and Apple review outcome.

## References checked 2026-11-07
- Apple privacy/consent/account rules: https://developer.apple.com/app-store/review/guidelines/#privacy
- StoreKit current verified entitlements: https://developer.apple.com/documentation/storekit/transaction/currententitlements
- DeviceActivity activity enumeration: https://developer.apple.com/documentation/deviceactivity/deviceactivitycenter/activities
- DeviceActivity callbacks: https://developer.apple.com/documentation/deviceactivity/deviceactivitymonitor/intervaldidend(for:)
- Expo module linking: https://docs.expo.dev/modules/autolinking/

No EAS build, store upload, paid action or publication was performed by this preparation.

## November 11 preflight evidence
Full unsigned simulator app + three extensions compiled; required-reason manifests and linked/nontracking data disclosures inspected in built bundles. Client profile privileges narrowed in deployed backend without data or RLS changes. These do not pass physical-iPhone, StoreKit or App Store validation gates. Apple session now requires owner sign-in. Public support/privacy contact is sleepingcurfy@gmail.com (owner authorized Nov 11); operator confirmation and published URLs remain pending.

## November 24 App Store setup
App record 6838811413 and Non-Consumable product 6838811684 exist in Prepare for Submission. No build uploaded or review submitted. English IAP description: “Protect multiple apps. One-time purchase.” United States base price $5.99 saved with Apple comparable international prices; pricing does not select sale territories. Family Sharing remains off. Exact App Group assignments now inspected for all four targets; updated agreement acceptance verified. Signed archive/profiles and physical acceptance still open.

## November 24 follow-up
Owner approved worldwide launch and legal-only operator identification. Free download ($0.00), all 175 current storefronts and manual release configured; Mac/Vision Pro disabled. Premium availability saved for the same 175. Automatic future-country opt-in disabled. China mainland compliance still requires assessment; no filings invented. Leaderboard public-name moderation is an open App Review 1.2 gate. Backend restored from pause to ACTIVE_HEALTHY; ongoing free-plan pausing remains a release operations consideration. Public website prepared locally, not published; resolve personal-name-containing default hostname and final retention details before inserting URLs. Local app verification now 383 tests, TypeScript and production JS export PASS.

## Public URLs — November 24
Support: https://curfy-support.pages.dev/support/
Privacy: https://curfy-support.pages.dev/privacy/
Both published publicly and checked with unauthenticated HTTPS and browser rendering. Owner approves temporary hostname and legal-only identification as Alvin Kwak, operating Curfy. App Store privacy URL saved; Settings links implemented. Policy uses retention criteria, not invented fixed provider erasure periods; final operational/territorial review and signed runtime validation remain.


## 2026-12-02 — Screen Time monetization question for App Review (DRAFT, not sent)

**Official requirement:** Apple App Review Guideline 4.10 at https://developer.apple.com/app-store/review/guidelines/ says built-in capabilities and Apple services/technologies, explicitly including **Screen Time APIs**, cannot be monetized. This is a high-confidence policy conflict risk for Curfy's configured $5.99 non-consumable `com.alvinkwak.curfy.premium` because the paid advantage is shielding **multiple** selected apps, while the free tier shields one.

**Precise question to ask Apple during the pre-submission App Review appointment:** “We are preparing Curfy (Apple app ID 6838811413), an iPhone self-control app using the Family Controls, Managed Settings, and Device Activity Screen Time APIs. All users can authorize Screen Time and shield one personally selected app for free; the 120-second continuous hold and 15-minute exception are free. We have configured an optional $5.99 one-time non-consumable upgrade that increases the number of individually selected apps a user can shield, without bypassing the hold. Because Guideline 4.10 explicitly refers to Screen Time APIs, would gating additional selected-app shielding behind that purchase violate the guideline? If so, is a free-only version with no paid Screen Time functionality the appropriate submission scope? We are asking for policy guidance, not advance approval.”

**Not requested or obtained:** No Apple response, exception, guideline interpretation, or App Store approval. An App Review appointment cannot preapprove functionality. Do not submit the currently paid feature on the assumption it complies. Owner approval required before any premium paywall change.

**Reversible fallback proposal (NOT IMPLEMENTED):** first App Store release protects **one app for free** with the existing signature 120s hold; defer Premium offering and multi-app shielding until policy is clarified. Preserve all Premium code and StoreKit product records without advertising/selling the non-compliant entitlement in this release. This materially changes the agreed commercial scope and needs owner's explicit decision. If approved, fully gate the paid UI and associated claims in the binary, check existing Premium owners/testers' states, revise screenshots/store copy/privacy, verify Free device flow and conduct a new signed build/test; don't merely hide the price text.

Official request path: https://developer.apple.com/help/app-review/before-submitting-for-review/app-review-appointment/

