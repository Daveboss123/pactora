# Pactora — explicitly not completed; after the frontend

These operations and release controls remain incomplete. The hosted product now has a Vercel/Neon/SMTP setup with smoke evidence in [DEPLOYMENT.md](DEPLOYMENT.md), but no production customer data or real commercial operations should be introduced before the applicable checks are finished. Gates 5 and 6 are recorded as passed in the [acceptance report](BACKEND_ACCEPTANCE_REPORT.md); checked rows are partially complete as noted below.

- [ ] **Hosted SMTP (partially checked):** sign-up verification and resend were exercised; confirm the messages arrive in the recipient inbox, verify password recovery and optional invitation/transaction notifications, monitor bounces and failures, and rotate the pre-demo SMTP app password. Keep credentials and private content out of logs.
- [ ] **Hosted private object storage (partially checked):** private PNG upload/list/download and SHA-256 roundtrip passed. Still verify provider access policies, encryption configuration and real storage failure handling.
- [ ] Production PostgreSQL and object backups; rehearse restore, projection recovery and replay against the hosted deployment.
- [ ] **Hosted operations (partially checked):** server-side secrets, HTTPS at Vercel, redacted error logging and guarded cron are configured. Still establish migration/runtime credential separation, shared ingress limits, operational alerts and documented secret rotation.
- [ ] Privacy and retention: account-deletion workflow, bilateral record retention policy, private-data deletion/backup expiry, disclosure of non-erasable on-chain records, and legal/security review.
- [ ] File safety for external/customer evidence: threat review, quarantine/scanning and photo metadata stripping policy.
- [ ] **Release operations (partially checked):** public links and one hosted deployment were verified, and the repository is public. Still add repeatable CI/automated deployment checks, verify independent-account hosted signing, complete competition submission/video handoff with owner approval.

Local implementation/tests of a provider adapter, an email outbox, upload access, auditor/diagnostics endpoints or a projection repair do not complete the corresponding hosted checklist item. The Onyx realm is a synthetic competition acceptance deployment, not a production service.
