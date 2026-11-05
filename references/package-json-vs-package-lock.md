# Node.js Package Management: `package.json` vs. `package-lock.json`

In any Node.js / TypeScript project, [`package.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/package.json) and [`package-lock.json`](file:///C:/Users/maxyo/OneDrive/Documents/shopify-ai/package-lock.json) work together to manage dependencies, scripts, and build environments.

---

## 1. `package.json`: The Project Blueprint & Manifest

`package.json` is a human-edited configuration file that acts as the project’s identity and high-level specification.

* **Project Metadata:** Sets the project name (`shopify-equipment-ai`), version (`0.1.0`), license, and module standard (`"type": "module"` for ES Modules).
* **CLI & Tooling Scripts:** Defines the shortcuts you run in the terminal under `"scripts"`, such as:
  * `npm run audit` (`tsx engine/cli/audit.ts`)
  * `npm run test:schema` (`tsx shared/schema/test.ts`)
  * `npm run typecheck` (`tsc --noEmit`)
* **Declared Dependencies (Version Ranges):** Lists the libraries the project needs, typically using semantic versioning ranges (e.g. `^` or `~`):
  * `"dependencies"`: Runtime packages required in production (e.g., `@google/genai`, `zod`, `commander`, `dotenv`, `@prisma/client`).
  * `"devDependencies"`: Development-only tools (e.g., `typescript`, `tsx`, `@types/node`).

> [!NOTE]
> The caret (`^`) in `package.json` (such as `"zod": "^3.23.8"`) allows npm to install newer minor or patch versions automatically (e.g., `3.23.9`). This is where `package-lock.json` comes in.

---

## 2. `package-lock.json`: The Exact State Freeze

`package-lock.json` is an **automatically generated, machine-managed record** of the exact dependency tree installed in `node_modules`.

* **Exact Version Pinning:** While `package.json` allows flexible version ranges, `package-lock.json` locks the *precise* version of every package installed (e.g., exactly `zod@3.23.8`).
* **Deep Dependency Tree:** Packages you install depend on other packages (transitive dependencies). `package-lock.json` maps out the entire nested tree so every sub-dependency is identical.
* **Integrity & Security:** Contains cryptographic SHA-512 hashes (`integrity`) for every downloaded tarball, ensuring nobody can tamper with packages in transit.
* **Deterministic Builds Across the Team:** When your co-developer Rakshitha runs `npm install` or `npm ci` on her machine, `package-lock.json` guarantees she installs the exact same packages and versions as you, eliminating *"it works on my machine"* bugs.

---

## 3. Key Comparison

| Feature | `package.json` | `package-lock.json` |
| :--- | :--- | :--- |
| **Primary Role** | Declares project intent, scripts, and high-level ranges | Locks the exact installed dependency snapshot |
| **Edited By** | Developers (Max, Rakshitha) | NPM automatically (`npm install`, `npm update`) |
| **Contains Scripts?** | Yes (`npm run audit`, `npm test`) | No |
| **Version Format** | Ranges allowed (e.g. `^2.32.0`) | Exact versions only (e.g. `2.32.0`) + integrity hashes |
| **Should be in Git?** | **Yes** | **Yes** (ensures reproducible team builds) |
