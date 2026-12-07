# Decathlon Canvas

A local-first desktop canvas where designers shape a real codebase. The app runs your project live in frames on an infinite canvas, and **GitHub Copilot** does the design work in the code through Project Chat.

Decathlon Canvas is built on the open-source [Onlook](https://github.com/onlook-dev/onlook) editor (Apache 2.0) and adapted for Decathlon: Decathlon branding and font, and GitHub Copilot as the only agent.

## What you can do

- **Design on your real repo.** Open any Git repository on your machine, or import one from GitHub. Decathlon Canvas starts your own dev server and shows the running app on the canvas.
- **See many states at once.** Mobile, tablet and desktop frames side by side, across Pages, and several Projects open as tabs.
- **Design with Copilot.** Describe a change in Project Chat, select a frame or double-click an element to give Copilot precise context, and let it edit the files. Choose how it behaves with the mode menu: Ask, Interactive, Plan or Autopilot.
- **Stay safe.** Every Project is a Git worktree created by the app, so the folder you connected is never modified.
- **Sketch and share.** Artifacts are quick HTML sketches kept outside your repo. Export them as HTML, PNG, JPEG or PDF.

## Getting started

Prerequisites: macOS, Git, Node.js 24 and Bun 1.4.2 or newer. [SOURCE_BUILD.md](SOURCE_BUILD.md) has the full list, including Xcode Command Line Tools and packaging.

```sh
git clone https://github.com/dktunited/decathlon-canvas.git
cd decathlon-canvas
bun install --frozen-lockfile --cpu='*'
bun dev
```

No account, cloud key or `.env` file is needed to run the app.

### Connect GitHub Copilot

1. Install the [GitHub Copilot CLI](https://docs.github.com/copilot/concepts/agents/about-copilot-cli).
2. Run `copilot login` in a terminal.
3. Open a Project. Copilot is the default and only agent.

### Projects that use the Vitamin Play private registry

A Project that depends on `@vtmn-play/*` installs from a private Google Artifact Registry.

1. Authenticate with `gcloud auth login`.
2. Make sure pnpm gets a fresh token on each install. In `~/.npmrc`, point `tokenHelper` at a script that prints the complete header value, `Bearer <token>`:

```sh
#!/bin/sh
printf 'Bearer %s\n' "$(gcloud auth print-access-token)"
```

pnpm sends the helper's output as the whole `Authorization` header, so a bare token is rejected with a 403. Bun ignores `tokenHelper` and needs a static `_authToken` that expires after about an hour.

On a network that intercepts TLS, run Node tools with `NODE_OPTIONS=--use-system-ca`.

## Develop

| Command | What it does |
|---|---|
| `bun dev` | Dev server and Electron window with hot reload for the renderer. |
| `bun run verify` | Every check a change must pass: typecheck, tests, lint, imports, strings and the production build. |
| `bun test <path>` | One unit test file or directory. |
| `bun run build:dmg` | Packages the macOS app and installers. |

Read [AGENTS.md](AGENTS.md) first: it points to the conventions in [CODING.md](CODING.md), [WRITING.md](WRITING.md), [ANTIPATTERNS.md](ANTIPATTERNS.md) and [GLOSSARY.md](GLOSSARY.md). A change that users can see adds a changeset with `bun run changeset`; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Stack

[Electron](https://www.electronjs.org/), [React 19](https://react.dev/), [React Flow](https://reactflow.dev/), [Astryx](https://astryx.atmeta.com/) and StyleX in a TypeScript monorepo on [Turborepo](https://turbo.build/), with [Bun](https://bun.sh/) as package manager. The agent runs behind one `AgentBackend` interface; this fork offers only the GitHub Copilot SDK.

## Security

To report a security issue, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

The source code is distributed under the Apache 2.0 License. See [LICENSE](LICENSE) and [NOTICE](NOTICE). The license covers source code, not every asset in this repository: see [ASSETS.md](ASSETS.md) for what is covered and what to replace.
