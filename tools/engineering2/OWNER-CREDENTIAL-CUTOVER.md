# Engineering 2.0 — owner-controlled credential cutover (HOLD)
 
Status: BLOCKED pending owner configuration. Do not resume A–D or change #1805. No merge/deploy.
 
## Recommended identity
Create a private GitHub App dedicated to the dispatcher, install it on Closet-Current only. Repository permissions: Contents read/write, Metadata read (mandatory); Actions read and Pull requests read only if the same identity must obtain CI evidence. Prefer a separate read-only verifier. No Administration, Workflows, Deployments, Secrets or Actions write. No webhook is required for the initial manually initiated pilot. Store the app private key in an owner-controlled credential store; mint short-lived installation tokens only inside the trusted dispatcher. Never commit, paste in chat, or give these credentials to worker sessions. Do not reuse the existing general ChatGPT installation. App permissions are repository-wide, not branch-scoped.
 
## Branch enforcement
In repository Settings > Rules > Rulesets, create a branch ruleset targeting only research/engineering2-controller-HOLD. Restrict updates and permit only the dedicated app as bypass actor; do not allow general admin/role or existing ChatGPT app bypass. Use a separate no-bypass ruleset to prohibit force pushes and deletions, because bypass can otherwise apply to every rule in a ruleset. Do not target main, #1805 or existing mission branches in this pilot. Keep an owner-controlled rollback route through settings, not a permanent broad bypass. Confirm effective policy with real negative tests. This is proposed configuration, not evidence of existing enforcement.
 
## Trust separation
Worker runtime must not have repository-write tokens, GitHub connector write actions, inherited credential helpers, dispatcher key or access to its process/files. Environment stripping alone is insufficient. Only vetted dispatcher code may receive the app installation token; its allowlist must restrict branch and files. Independently authenticate worker envelopes with enrolled public keys. Keep private signing keys in their respective worker/controller trust boundaries. The existing public repository ledger is not a secret store; never record reusable credentials or private payloads. Existing application owners retain scope; a protected pilot branch cannot enforce isolation on unrelated branches.
 
## Acceptance sequence
1. Owner records nonsecret app ID, installation ID, ruleset IDs and approved dispatcher code SHA. Confirm installation limited to repository 1416163088 and permitted permissions. Do not expose private keys or access tokens.
2. Independently read effective rules. Prove ordinary worker identity cannot update pilot ref and cannot invoke dispatcher write credentials. Test direct update denial, not merely an application error.
3. Dedicated app performs signed synthetic claim and atomic publish of ledger + pilot-output via expectedHeadOid. Prove stale sibling rejected with exact error and unchanged head. Inspect author/app identity and both paths at exact commit. No application file writes.
4. Simulate lost response, recreate dispatcher, recover receipt with fresh worker envelope, verify no second commit; quarantine expired owner. No task acceptance until strict independent CI verifies exact current head.
5. Preserve ledger v6 history, HOLD #255 and #1805. Stop on unexpected identity, unknown ref, permission mismatch or absent evidence. Do not enable A–D until owner reviews these receipts and separately approves scope.
 
## References
https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app
https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository
