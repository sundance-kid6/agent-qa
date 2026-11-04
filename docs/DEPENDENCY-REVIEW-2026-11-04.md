# Dependency review and fixes

Reviewed 4 November 2026. Branch: dev2-app-foundation. This is dependency/compatibility evidence, not a production security guarantee.

## Findings and actions

The original seven npm findings represented three underlying advisories plus affected parent packages.

| Chain | Change | Compatibility evidence |
| --- | --- | --- |
| Zod 3.25.76 | Upgrade direct dependency to ^4.6.7 | Existing engine schemas, scoring examples and app validation tests pass without modifying shared schema code; engine and app type checks pass |
| fs-routes → minimatch 9 | Remove filesystem-route package and use React Router's explicit route configuration | Build/type generation passes with the same home, auth, app, preview and webhook paths declared explicitly |
| Prisma config → deepmerge-ts 7.1.5 | Scope an override to deepmerge-ts 8.0.0 under @prisma/config | Prisma config-file loading and schema validation, client generation, disposable SQLite schema initialization and a session CRUD round-trip pass |

The scoped override crosses the dependency's declared major version and needs reviewer awareness. Prisma/client remain on the template's 6.19.x line. Revisit the override when upstream publishes a compatible fix. Zod 4 changes some validation error formats, so downstream callers that inspect old error internals need review when the engine expands.

References: [deepmerge advisory](https://github.com/advisories/GHSA-ggr8-5vv4-36mx), [minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249), [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), [Zod migration guide](https://zod.dev/v4/changelog).

## Verification

- npm audit: 0 findings after the changes, compared with 7 before.
- npm test: 3 schema checks, 3 scoring checks and 11 app tests passed.
- npm run typecheck: passed.
- npm run build: passed.
- Prisma config loading/schema validation, generation and disposable database checks: passed.
- Fresh SQLite test files needed to exist before Prisma's db-push step in this environment. CI explicitly creates its own empty file before initializing it.
- Existing React Router future-version warnings and Prisma 7 configuration deprecation warning remain. They are not failed checks.

## Automated checks

The added GitHub workflow runs locked installation, Prisma schema validation/client generation, disposable database initialization, engine/app tests, type checks, build and npm audit. It uses Node 22 and pinned official checkout/setup-node action revisions with read-only repository permissions. It uses placeholder app values and requires no production credentials.

GitHub's actual run status must be checked after pushing. Local success alone is not reported as GitHub CI success.
