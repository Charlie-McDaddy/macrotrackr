# Contributing

Thanks for helping improve MacroTrackr.

## Development setup

Follow the [pnpm, Supabase and Netlify Dev setup](README.md#quick-start-local-development).

## Runtime profiles

The Netlify build uses `VITE_AUTH_MODE=supabase`. The following profiles apply to the standalone API.

- Managed profile: `APP_MODE=managed`, `AUTH_MODE=clerk`, `BILLING_MODE=managed`
- Self-hosted profile: `APP_MODE=self-hosted`, `AUTH_MODE=local`, `BILLING_MODE=disabled`

Please keep profile behavior consistent with the documented environment contracts in `README.md`, `backend/.env.example`, and `frontend/.env.example` when changing auth, billing, or config contracts.

## Before opening a PR

Run checks locally:

```bash
pnpm --dir backend run typecheck
pnpm --dir backend run lint
pnpm --dir backend run test
pnpm --dir frontend run typecheck
pnpm --dir frontend run lint
pnpm --dir frontend run test
```

## Pull request guidelines

- Keep changes focused and include tests for behavior changes.
- Update docs when public interfaces or environment contracts change.
- Do not commit secrets, production credentials, or generated database artifacts.
