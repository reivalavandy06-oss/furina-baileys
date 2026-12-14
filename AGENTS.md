# AGENTS.md — `@vanzzz/furina-baileys`

This file is the canonical engineering guide for coding agents working in this repository. Read it before making any change. `CLAUDE.md` points here; `CODE_OF_CONDUCT.md` and `SECURITY.md` remain authoritative for conduct and vulnerability reporting.

## A. Project Identity

- **Package:** `@vanzzz/furina-baileys`
- **Upstream:** fork of `@whiskeysockets/baileys` (current upstream base `v7.0.0-rc.14` as documented in `README.md`)
- **Type:** TypeScript WhatsApp Web protocol library (dual CommonJS and ESM)
- **Runtime:** Node.js `>= 22.0.0` (`package.json` `engines.node`)
- **Package manager:** Yarn 4.18.1 (`.yarnrc.yml`, `.yarn/releases/yarn-4.18.1.cjs`)
- **Primary consumers:** downstream WhatsApp bot/application developers

This repository is **not** the FURINA-CHAN bot application. It is the protocol library that such bots depend on. Changes here affect every downstream consumer, so backward compatibility, data integrity, and predictable behavior are critical.

The library exposes upstream Baileys functionality plus Furina-specific systems:

- Multi-backend Auth Store (`file`, `SQLite`, `MongoDB`, `Redis`, `PostgreSQL`, `NekoDB`)
- Auth backup/restore and cross-backend migration
- Crash-safe file auth state and corrupted-record recovery
- Signal PreKey lifecycle and transactional key stores
- Connection stability and anti-ban utilities
- Interactive messaging, button builders, AI rich messages
- LID/PN identity resolution
- CRM/broadcast helpers

## B. Mandatory Agent Workflow

Every coding agent must:

1. Read `AGENTS.md`.
2. Read `CODE_OF_CONDUCT.md` (especially the AI policy) and `SECURITY.md` when the change is security-sensitive.
3. Inspect relevant source code before editing.
4. Inspect corresponding tests.
5. Check current Git status and branch.
6. Verify public API impact.
7. Prepare a minimal implementation plan for non-trivial changes.
8. Implement only the requested scope.
9. Run appropriate validation.
10. Report actual results, including failures and blockers.

Rules:

- Never invent source behavior or infer an API solely from its name.
- Never assume a prior report, chat message, or phase label is still accurate. Inspect the current repository.
- Do not hardcode volatile values such as the current HEAD commit hash, branch-specific assumptions, or test counts into this document. Verify them at runtime when needed.
- Preserve unrelated user changes. Never reset, stash, rebase, or force-push unless explicitly authorized.
- Do not create commits, tags, or releases unless explicitly authorized.

### Impact analysis before any change

Applies to code, tests, dependencies, schemas, wire formats, storage records,
configuration, and documentation.

1. Establish facts first. Read the current source, tests, logs, or primary
   sources. Label each claim VERIFIED, INFERRED, or UNKNOWN. Never treat a
   package name, an AI-generated summary, a comment, or another project's
   implementation as proof.
2. State the exact scope before editing: files, public APIs, wire fields,
   stored records, consumers, generated artifacts, and workflows that can be
   affected.
3. For anything replaced or removed, document:
   - current behavior,
   - internal and external consumers,
   - what changes for each consumer,
   - compatibility with old data and already-sent/received messages,
   - how a bad change is detected and rolled back.
4. Prefer additive, backward-compatible changes. Treat public API, auth state,
   Signal keys, and WhatsApp wire payloads as compatibility-sensitive.
5. Reimplement independently. Do not copy code verbatim from another fork or
   reference implementation, and do not add that project as a dependency or
   required component.
6. Verify with the narrowest relevant test first, then the broader gate.
   Report NOT RUN honestly; never infer a pass from a partial run.
7. Every completion report must state: what changed, what did not change,
   impact, evidence, remaining risks, and what was NOT RUN.

## C. Repository Architecture

Top-level layout:

- `src/Socket/` — socket lifecycle, query handling, groups, chats, communities, newsletter, messages
- `src/Signal/` — Signal protocol repositories, prekeys, sessions
- `src/WABinary/` — WhatsApp binary node encoding/decoding
- `src/WAUSync/` — USync query protocol
- `src/Types/` — public and internal TypeScript types
- `src/Utils/` — auth stores, crypto, media, messaging, stability, CRM, helpers
- `src/__tests__/` — Jest unit tests and integration harnesses
- `WAProto/` — generated protobuf definitions and runtime
- `docs/` — user and architecture documentation
- `Example/` — example usage
- `.github/workflows/` — CI and release workflows

Module sensitivity:

- Protocol-sensitive: `src/Socket/`, `src/Signal/`, `src/WABinary/`, `src/WAUSync/`, `WAProto/`
- Storage-sensitive: `src/Utils/auth/`, `src/Utils/auth-store.ts`, `src/Utils/use-multi-file-auth-state.ts`
- Public API-sensitive: `src/index.ts`, `src/Types/`, `src/Defaults/`, package exports
- Security-sensitive: auth state, Signal keys, media handling, subprocess execution, migrations

Do not hand-edit generated protobuf files in `WAProto/`. Use the repository generator (`yarn gen:protobuf`) when protocol definitions change.

## D. Setup and Package Manager

- Node.js: `>= 22.0.0`
- Yarn: `4.18.1` (use `.yarn/releases/yarn-4.18.1.cjs` / `yarn`)
- Canonical install: `yarn install`
- TypeScript check: `yarn tsc --noEmit` or `npx tsc --noEmit`
- Lint: `yarn lint` (runs `tsc && eslint src/`)
- Tests: `yarn test` (`node --experimental-vm-modules node_modules/jest/bin/jest.js --testMatch '**/*.test.ts'`)
- Build: `yarn build` (`yarn clean && yarn build:cjs && yarn build:esm && yarn build:proto`)
- Documentation sync: `npm run check:docs`
- Security scan: `npm run security:check`
- Low-RAM validation: `NODE_OPTIONS="--max-old-space-size=512" yarn test --runInBand`

Do not replace Yarn with npm installation instructions. `npm pack --dry-run` and isolated consumer installs are permitted for packaging validation. Do not introduce a second lockfile. Do not change the root `package.json` `type` field.

## E. Coding Standards

Preserve project conventions:

- Strict TypeScript (`tsconfig.json`)
- Tabs for indentation
- Single quotes
- No semicolons
- No new `any` usage; use precise types or documented casts
- Proper type-only imports (`import type`)
- Named exports where appropriate
- Minimal, focused changes
- No mass formatting or unrelated refactors
- Structured Pino-style logging
- Existing Boom error conventions for protocol/HTTP-style errors
- Plain `Error` for ordinary internal failures
- Existing JID helper functions
- Typed BinaryNode accessors

Preserve existing conventions when modifying legacy modules. Do not refactor unrelated code.

## F. Public API and Compatibility Rules

`src/Types/**`, `src/index.ts`, package exports, and generated declarations define the public surface. Treat all public API changes as compatibility-sensitive.

Before changing an API, inspect:

- Existing consumers and runtime exports
- TypeScript declarations
- CJS and ESM output
- Documentation examples
- Custom adapter implementations

Rules:

- Prefer additive changes.
- Do not break existing consumers merely to simplify internal code.
- Optional capabilities must remain optional.
- Do not force existing custom `AuthStore` implementations to add methods that were not previously required.
- Document any unavoidable breaking change explicitly.

Current entry points include `src/index.ts` re-exporting `./Utils`, `./Types`, `./Defaults`, `./WABinary`, `./WAM`, `./WAUSync`, `./Utils/furina-resolver`, and `./Utils/antiban`, plus `makeWASocket`. Privacy settings such as `updateLastSeenPrivacy`, `updateOnlinePrivacy`, `updateReadReceiptsPrivacy`, and `fetchPrivacySettings` are socket-instance methods, not package-level exports. Resolver, anti-ban/stability, message builder, CRM, VoIP, commerce, and auth store APIs are exposed through `./Utils`.

## G. Auth Store Architecture

Auth Store implementations live in `src/Utils/auth-store.ts` and `src/Utils/auth/`. The public contract is `AuthStore` in `src/Types/Auth.ts`.

Convenience wrappers and factories include:

- `useSQLiteAuthState()` / `createSQLiteAuthStore()`
- `useRedisAuthState()` / `createRedisAuthStore()`
- `useMongoDBAuthState()` / `createMongoAuthStore()`
- `useNekoDBAuth()` / `createNekoDBAuthStore()`
- `usePostgreSQLAuthState()` / `createPostgreSQLAuthStore()`
- `useMultiFileAuthState()` / `createFileAuthStore()`
- `makeAuthStateFromStore()`
- `closeAuthState()`
- `migrateAuthState()`
- Backup/restore helpers in `src/Utils/auth/backup-manager.ts`

Ownership rules:

- `use*AuthState()` wrappers may own their connection and close it through `closeAuthState()`.
- `create*AuthStore()` factories for borrowed clients must not close user-owned resources.
- Never close a shared/user-owned connection unexpectedly.
- Cleanup must be idempotent and observable.

Storage reliability invariants:

- Missing data must remain distinguishable from storage read failures.
- Corrupted credentials must never silently initialize a replacement session.
- `BufferJSON` serialization must remain compatible.
- Signal keys and credentials must remain associated with the correct session.
- Failed writes must not leave unpersisted values presented as confirmed cache state.
- Migration failures must never be reported as success.
- Destination partial state must be reported honestly.
- Source authentication state must not be destructively modified by failed migration.
- Rollback is best-effort recovery unless the backend implementation guarantees stronger semantics.
- Do not describe generic cross-backend migration as atomic.
- Crash recovery is not automatic merely because in-memory rollback exists.

## H. Socket and Signal Lifecycle

Important invariants:

- `creds.update` events must be persisted through `saveCreds()` or `closeAuthState()`.
- Signal key store writes must remain consistent with the cache.
- PreKey upload and pending operations must be tracked correctly.
- Reconnection, disposal, and cleanup must not leave dangling resources.
- `sock.end()` does not wait for application-owned persistence.
- A timeout does not cancel the underlying asynchronous operation.
- A process-local mutex does not protect multiple processes.
- A pending PreKey operation is not complete merely because its caller timed out.

Do not change Signal cryptographic algorithms, session formats, or WhatsApp protocol behavior without specific evidence and explicit scope.

## I. Database and Resource Lifecycle

Document and preserve:

- Resource ownership
- Borrowed versus owned clients
- Idempotent cleanup
- Error propagation
- Disposal ordering
- Pending asynchronous operations
- Timeout limitations

Never claim a resource is closed while its underlying disposal Promise is still pending.

## J. Testing Standards

Test categories:

1. Unit tests
2. Deterministic fault-injection tests
3. Subprocess crash-recovery tests
4. Optional real-backend integration tests
5. Protocol regression tests
6. CJS/ESM smoke tests
7. TypeScript declaration tests
8. Packaging tests

Use the Jest configuration in `jest.config.ts`. `*.integration.ts` files are excluded from normal unit tests by that configuration. Real integration tests require explicitly isolated backend infrastructure and must report `NOT RUN` for unavailable backends, never `PASS`.

Never automatically install Redis, SQLite drivers, PostgreSQL drivers, MongoDB, NekoDB, or other services without authorization.

Low-RAM serial validation:

```sh
NODE_OPTIONS="--max-old-space-size=512" yarn test --runInBand
```

Existing lint warnings from the baseline are not automatically new errors.

## K. Security Rules

Never:

- Read or print `.env`
- Expose credentials or Signal keys
- Commit authentication sessions
- Log private message content unnecessarily
- Access production databases during testing
- Run destructive database cleanup against user resources
- Disable TLS or authentication to make tests easier
- Modify generated protobuf files manually
- Introduce `child_process.exec`, `execSync`, `shell: true`, `eval()`, `new Function()`, or `vm.runIn*` in `src/`
- Contribute features whose primary purpose is spam, scraping, stalking, or evading WhatsApp anti-abuse systems

Protect:

- `auth_info/`
- `auth_info_business/`
- Session files
- Database files
- SQLite WAL/SHM files
- User backups
- Temporary authentication data

External binaries must use `child_process.execFile` with explicit argument arrays, strict input validation, and bounded timeouts.

## L. Protocol and Generated Code

Rules:

- Read real source and test fixtures before changing protocol behavior.
- Do not invent WhatsApp binary-node structures.
- Use typed accessors.
- Do not hand-edit generated `WAProto` files.
- Regenerate protobufs using the repository's official generator.
- Document relevant protocol triggers and compatibility risks.

## M. Publishing and Release Safety

- GitHub Actions plus npm Trusted Publishing is the intended publishing path.
- Version, README, and CHANGELOG must remain synchronized.
- Use fresh-install smoke tests for CJS and ESM.
- `npm publish` runs build lifecycle scripts.
- Do not push `v*` tags while a hazardous tag-triggered publish workflow is active. The repository currently keeps `publish-release.yml.disabled`; active manual publishing is `publish.yml` (`workflow_dispatch`).
- Never publish or release without explicit user authorization.
- Do not change package exports or module layout casually.
- Do not modify dependency resolutions without security and compatibility review.

Verify actual workflow files and current publishing setup before relying on old descriptions.

## N. Git and Commit Rules

Use Conventional Commits. Never:

- Change Git identity
- Add automated Co-Authored-By trailers
- Push without authorization
- Publish without authorization
- Create release tags without authorization
- Include session files, `.env`, or database data

Preserve unrelated user changes. Never reset, stash, rebase, or force-push unless explicitly authorized.

The AI disclosure policy in `CODE_OF_CONDUCT.md` applies to PR descriptions where relevant.

## O. Documentation Policy

For user-facing changes, update:

- `README.md`
- Relevant long-form `docs/*.md`
- `docs/index.md` where appropriate
- `CHANGELOG.md` when required by release policy

Do not leave outdated API examples. Do not claim crash safety, atomicity, or backend verification without evidence. Avoid duplicating full historical phase reports in `AGENTS.md`; link to the relevant audit documents instead.

## P. Historical Engineering Milestones

Concise context from repository history (verify current state before relying on any milestone):

- Auth Store enhancement and multi-backend support
- Optional NekoDB integration
- Architecture audit (Fase 12)
- Fault injection and storage reliability work (Fase 13)
- Production fixes and integration harness (Fase 13.1–13.3)
- Storage safety and lifecycle remediation (Fase 13.4–13.6)
- API compatibility and consumer verification (Fase 13.7/13.9–13.21)
- Command-injection hardening for `extractVideoThumb`
- Node 22 minimum runtime policy
- Atomic file auth store, crash-safe credentials, quarantine, and cross-process session locks
- Pure-JS PostgreSQL auth store adapter
- NekoDB memory/cache and queue hardening
- Anti-folch newsletter follow guard

For details, inspect:

- `docs/architecture/api-compatibility-audit.md`
- `docs/architecture/phase-13-9-post-remediation-audit.md`
- `docs/architecture/phase-13-10-native-backend-integration.md`
- `docs/architecture/phase-13-11-node-compatibility-matrix.md`
- `docs/architecture/phase-13-17-ci-native-reliability.md`
- `docs/architecture/phase-13-18-security-data-integrity.md`
- `docs/architecture/phase-13-19-api-compatibility-documentation.md`
- `docs/architecture/phase-13-20-rc-preparation.md`
- `docs/architecture/phase-13-21-rc-verification-release-gate.md`
- `docs/auth-stores.md`
- `docs/testing/auth-store-integration.md`

## Q. Validation Expectations

Before reporting completion for a code change:

- Run the narrowest relevant tests first.
- Run `yarn build`.
- Run `npm run security:check`.
- Run `npm run check:docs` for documentation/version changes.
- Run `git diff --check`.
- Verify only intended files changed.

For low-RAM Termux/VPS environments, prefer `--runInBand` and `NODE_OPTIONS="--max-old-space-size=512"`.

## R. Security and Privacy Defaults

This project must not implement hidden auto-follow, auto-subscribe, spam, scraping, stalking, or anti-abuse evasion behavior. New features that affect remote state must be explicit and opt-in, with clear caller control. The newsletter anti-folch guard is an example of an opt-in safety control: `guardNewsletterFollow` defaults to `false` for backward compatibility, blocks programmatic follows when enabled, and reports blocked attempts through `onBlockedNewsletterFollow`.
