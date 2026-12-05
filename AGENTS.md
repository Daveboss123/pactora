# Pactora project instructions

Read [the complete product and engineering blueprint](docs/PRODUCT_BLUEPRINT.md) before making changes. It is the source of truth for product scope, decisions, security, workflows, design direction and acceptance gates. The original attachment is preserved byte for byte. See [DECISIONS](docs/DECISIONS.md) for the two owner-approved overrides: the project is Pactora, and the first backend build proceeds without a second approval after audit.

- Inspect the workspace and preserve existing work; do not overwrite, rename or delete user work without explaining the conflict and obtaining approval.
- No frontend or visual work until Gate 6 passes explicitly. Work in bounded, documented steps, recording changed files, reasons and gate outcomes.
- Verify Gno interfaces against maintained official docs and pinned source. Use Gno tooling rather than Go as a substitute for contract tests.
- Run relevant format, lint and tests and record actual results, including skipped tests. Never present a synthetic, local or merely submitted transaction as confirmed testnet activity.
- Keep secrets and private business data out of logs, version control and the chain. Never accept a caller-supplied role, wallet, tenant or tx status as authority. Pactora never holds customer wallet keys.
- Update documentation and [decisions](docs/DECISIONS.md) alongside implementation. Keep the backend and competition acceptance gates separate from feature implementation.
