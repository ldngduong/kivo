# Contributing

This repository is currently a personal portfolio project: the backend (`api/`)
was implemented with AI assistance, the frontend (`web/`) is written by the
owner. The conventions below keep both sides coordinated.

## Ground rules

- Do not import backend source into the frontend. Share the contract through the
  generated OpenAPI types (`openapi-typescript`).
- Keep `api/` and `web/` as independent npm projects: no workspaces, no shared
  build system.
- Never commit secrets. `.env` files are gitignored; `.env.example` documents
  every variable.
- Contract changes are additive and documented in `docs/api-contract.md` first;
  announce them before implementation.

## Backend workflow

```bash
cd api
npm ci
npx prisma generate
npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run build
```

Definition of done for a backend change:

1. Controllers stay thin; business rules live in services, queries in
   repositories, ownership rules in policies.
2. DTOs are validated; requests are scoped to the authenticated workspace.
3. New endpoints/bodies are annotated for OpenAPI (they are the frontend's types).
4. A migration accompanies every schema change (`prisma migrate dev`), and it is
   applied with `migrate deploy` in CI/deployments.
5. Tests cover the happy path, an error path and cross-workspace access.
6. Lint, typecheck, unit, E2E and build all pass locally.

## Frontend workflow (owner)

- Generate types from `/api/v1/openapi.json` into
  `src/lib/api/generated/schema.d.ts`.
- Follow the feature layout and rules in `MyWorkspace_REQUIREMENTS.md`;
  `docs/api-contract.md` has the endpoint reference and integration notes.
- Use the Vite `/api` proxy in development so cookies stay same-origin.

## Commit style

Conventional, imperative subject lines (`feat(api): …`, `fix(api): …`,
`docs: …`), a body that explains the why, and no unrelated changes in the same
commit.

## Code style

Prettier (`npm run format`) and oxlint (`npm run lint`) are authoritative for the
backend. TypeScript is strict; avoid `any` in new code.
