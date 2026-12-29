## Tests

- Run tests with `npm test`.

## Build
- Use npm and `package-lock.json`. Never re-add `bun.lock`: it breaks Cloudflare builds.

## Product decisions
- Foldables get the phone layout. The iOS app shows no keyboard hints.
- A moon card never shows its planet's review notes.
- More from prompts 62-71: `docs/ios/README.md`.

## Working rules
- Before coding, name the test or check that proves the task is done. Finish only when it passes.
- Never skip, slow down or retry a flaky test. Fix the cause, or delete the test with a one-line note.
- Don't trust old or copied tests blindly; check they still test the right thing.
- Turn every bug fix into a test that fails if the bug comes back.
- Ask me before anything hard to undo: deleting data, schema or key changes, force-push, merging.
- Changes to keys, payments, user data or security always get my review.
- Never read, print or commit .env files or other secrets.
