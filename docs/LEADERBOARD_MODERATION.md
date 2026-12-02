# Public-profile moderation

Owner: Curfy operator. Contact: sleepingcurfy@gmail.com.

Before public launch, establish a daily operator review of the Supabase `profile_reports` queue and support mailbox. This is an operating requirement, NOT an installed automation or promise that the agent monitors reports. The owner must confirm someone will handle this before public release.

In Supabase's authenticated dashboard, inspect unreviewed reports (`reviewed_at IS NULL`). Review the reported profile, hide abusive profiles by setting `profiles.is_hidden = true`, and record the review timestamp. Client roles cannot change this field or read reports. Do not disclose reporter identifiers. Undo a mistaken suspension by setting the same flag false after review. Do not delete auth users as a moderation shortcut.

Filtering screens obvious profanity, common obfuscations, links, controls, and oversized names; it cannot understand every language/context. Client rendering adds defense for legacy names. Reports and human review remain necessary. Existing unsafe profile rows are excluded by the public SELECT policy until repaired by a later write; no legacy rows were rewritten by the migration.

Users can block profiles locally without joining the leaderboard. The app refuses to show the board if the stored block list cannot be read. Blocks persist across restarts and are cleared by Delete Everything. Reports from participants contain only reporter/target IDs, a fixed category, and timestamps. They cascade away on deletion of either account; email reports use normal support retention. Duplicate reports do not create duplicate rows. Reporting never enrolls a nonparticipant.

Verification: rollback-only database tests in `supabase/preflight/leaderboard-safety-test.sql` exercised filtering, hidden-profile visibility, legitimate client upsert, report insertion, spoof rejection, private report access, and admin-only moderation. Run after migration inside BEGIN/ROLLBACK; synthetic users must not persist. Client storage/filter tests cover failure/restart handling. Signed-device UI/mail-composer tests remain outstanding.
