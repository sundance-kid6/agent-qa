### Pattern 1: GitHub Flow (`main` is default base) — Recommended for You

- **Default branch**: `main`
- **How it works**:
1. You create short-lived feature branches directly off `main` (e.g. `feat/policy-runner`, `fix/grader-prompt`).
2. You open a PR against `main`.
3. You review, merge into `main`, and delete the branch.
- **Why it's best practice here**:
    - **Zero branch drift**: You never have to deal with `dev` falling behind `main` or having to do "sync merges" between two long-lived branches.
    - **Simplicity**: Fewer branches to track for a 1–2 person team.
    - **Continuous Deployment**: Modern hosting platforms (Vercel, Fly.io, Railway) and Shopify dev previews naturally deploy directly from `main`.