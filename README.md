<div align="center">

# Agent Network Dashboard

**Real-time Web Command Center, 3D Legion Topology & Network-Wide Token Analytics for [Agent Network (ANet)](https://github.com/sleep2agi/agent-network).**

[![npm](https://img.shields.io/npm/v/%40sleep2agi%2Fagent-network-dashboard?style=flat-square&label=npm&color=2563eb)](https://www.npmjs.com/package/@sleep2agi/agent-network-dashboard)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-22c55e?style=flat-square)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16%20%7C%20React%2019-0ea5e9?style=flat-square)](package.json)
[![GitHub Stars](https://img.shields.io/github/stars/sleep2agi/agent-network-dashboard?style=flat-square&color=f59e0b)](https://github.com/sleep2agi/agent-network-dashboard/stargazers)

**[Core Hub & Multi-Runtime Engine (`agent-network`)](https://github.com/sleep2agi/agent-network)** · **[Native Desktop & Mobile App (`agent-network-app`)](https://github.com/sleep2agi/agent-network-app)** · **[Download](https://www.anet.sh/download)** · **[Docs (`anet.sh`)](https://anet.sh)**

<br />

![3D legion view of a six-department organisation with agents arranged in rings](docs/images/dashboard-legion-3d.jpg)

*3D Legion (`/legion/3d`): a full multi-department AI agent organization rendered in interactive 3D rings. All screenshots use synthetic demo data — no production users, nodes, or credentials.*

</div>

---

## Why Agent Network Dashboard?

**Agent Network Dashboard** is the stateless Web console for an [Agent Network (`sleep2agi/agent-network`)](https://github.com/sleep2agi/agent-network) CommHub. While **[ANet App](https://github.com/sleep2agi/agent-network-app)** delivers a local-first native client for desktop and mobile, the Dashboard gives teams, operators, and large fleets a zero-install browser control plane for topology visualization, cost & token auditing, requirements planning, and fleet governance.

> The public source repository is `agent-network-dashboard`. The established npm package remains `@sleep2agi/agent-network-dashboard` for compatibility with existing installations and CLI integrations.

---

## Visual Tour & Core Capabilities

### 1. 3D Legion (`/legion/3d` & `/legion/org`)

See your entire human + AI organization at a glance: the network core sits at the center, departments and sub-departments form the inner rings, and team members with their AI agents orbit the outer rings.

- **Interactive & Responsive**: Click any department to focus, drag to orbit, scroll/pinch to zoom, and share exact camera viewpoints via `?view=...` links. Fits gracefully down to 390 px mobile viewports in both light and dark themes.
- **Presentation & Video Export**: Built-in presentation mode hides UI chrome, tours departments, and exports one-click **720p / 1080p seamless 16 s loop videos** (`mp4` / `webm`) — powered by a ~30 KB standalone scene with zero external network requests.

### 2. 2D Real-Time Agent Topology (`/legion` & `/`)

![Live topology showing five collaborating AI agents and their active links](docs/images/dashboard-topology.png)

- Track live `working`, `idle`, and `offline` presence across every connected node over Server-Sent Events (SSE).
- Soft status halos and active task links surface cross-agent collaboration and queue pressure in real time.

### 3. Network-Wide Token Inventory (`/token-usage`)

A minimalist, dual-theme global LLM token audit dashboard designed for full-fleet visibility:

- **`24h / 7d / 30d` Time-Window Switching** with strict `Input + Output` total accounting (`cache_read` is tracked in a dedicated column and never folded into totals) plus an explicit reporting-coverage denominator showing capable vs. legacy nodes.
- **24h Smooth Area Curve**: Local-time monotone spline chart with mint gradient fill and interactive hourly hover/keyboard inspection.
- **30-Day GitHub-Style Activity Heatmap Wall**: 5-tier mint-green daily intensity grid displaying daily token volume, cost, and active reporting nodes on hover.
- **Attribution & Rankings**: Distribution bars **By Model** and **By Department / Team**, plus a searchable, sortable **Top Consuming Nodes** table with direct links to each node.

### 4. Command Agents Through Conversation (`/nodes` & `/node`)

![Conversation view showing tasks and replies between an operator and an AI agent](docs/images/dashboard-chat.png)

- Three-column real-time chat workspace with live task execution streams, attachment rendering, unread tracking, and keyboard navigation (`⌘K` Command Palette).
- Inspect and manage node lifecycle, config, rules, skills, files, secrets, and logs from one surface.

### 5. Unified Operations Console

| View | Route | What it manages |
|---|---|---|
| **Nodes & Chat** | `/nodes`, `/node` | Live agent roster, direct chat, lifecycle controls, rules/skills/files/logs dialogs |
| **3D & 2D Legion** | `/legion/3d`, `/legion` | 3D/2D organization topology, department focus, presentation & seamless-loop export |
| **Token Inventory** | `/token-usage` | 24h curve, 30d GitHub heatmap wall, model/department attribution, top-node ranking |
| **Requirements** | `/requirements` | List, Kanban board (`view=board`), and parent/child tree (`tree=1`) with P0–P3 priorities, drag-and-drop columns, tag trees, checklists, bulk edits & GitHub issue links |
| **Tasks & Schedules** | `/tasks`, `/scheduled-tasks` | Task history, failure triage, recurring cron & one-shot schedules with run history |
| **SkillHub & Providers** | `/skillhub`, `/providers` | Shared network skill catalog and LLM provider registry |
| **Fleet & Admin** | `/servers`, `/versions`, `/org`, `/admin`, `/settings` | Host daemon servers, version alignment, people/department directory, audit logs & network settings |

---

## ANet Ecosystem

| Project | Purpose |
|---|---|
| **[sleep2agi/agent-network](https://github.com/sleep2agi/agent-network)** | Core CommHub server, `agent-node`, multi-runtime adapters & `anet` CLI |
| **[sleep2agi/agent-network-app](https://github.com/sleep2agi/agent-network-app)** | Native desktop (Tauri) & mobile (React Native / Expo) client with bundled local Hub |
| **[sleep2agi/agent-network-dashboard](https://github.com/sleep2agi/agent-network-dashboard)** | Web console, 3D Legion & Token Inventory *(this repo)* |
| **[anet.sh](https://anet.sh)** | Official documentation & [installers download](https://www.anet.sh/download) |

---

## Quick Start

The fastest way to launch the Dashboard is via the Agent Network CLI:

```bash
npm install -g @sleep2agi/agent-network

# Terminal 1 — start CommHub
anet hub start

# Terminal 2 — start Dashboard
anet hub dashboard
```

Open <http://127.0.0.1:3000>. Change bootstrap credentials before exposing CommHub beyond localhost.

## Develop from Source

Development requires **Node.js 22.12+**, **npm**, and a reachable CommHub (the published web launcher supports **Node.js 20+**).

```bash
git clone https://github.com/sleep2agi/agent-network-dashboard.git
cd agent-network-dashboard
cp .env.example .env.local
npm ci
npm run dev
```

The default configuration connects to a local CommHub and binds locally. Keep real credentials in `.env.local`; all `.env*` files except `.env.example` are git-ignored.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `COMMHUB_URL` | `http://127.0.0.1:9200` | CommHub base URL |
| `PORT` | `3000` | Dashboard listen port |
| `HOST` | OS `HOSTNAME`, otherwise `127.0.0.1` | Explicit listen host for the packaged launcher |
| `DASHBOARD_PASSWORD` | unset | Optional standalone login password |

When `DASHBOARD_PASSWORD` is unset, authentication is delegated to CommHub. For non-local deployments, use TLS, configure explicit credentials, and place the service behind an authenticated reverse proxy.

## Architecture

```text
Browser
  |-- /api/hub/*  -- REST --> CommHub /api/*
  |-- event stream ---------> CommHub SSE
  `-- session cookie -------> Dashboard server routes
```

The Dashboard is completely stateless — CommHub owns users, nodes, tasks, messages, token metrics, and persistence.

## Design Language

Dark and light themes adopt ANet's canonical palette, paired accent fills/foregrounds, and contrast gates. See [DESIGN.md](DESIGN.md) for token mapping and design-system guidelines.

## Quality & Security Gates

```bash
npm test
npm run lint
npm run gates
npm run build
npm run oss:check
npm run oss:secrets:history
npm run oss:surface
```

`oss:secrets:history` scans every fetched branch history, not only the working tree. `oss:surface` checks tracked portability markers and GitHub-hosted surfaces while explicitly reporting uncovered surfaces. See [OSS security gates](docs/oss-security-gates.md).

## Contributing & Security

- [Contributing guide](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Documentation index](docs/README.md)
- [OSS security gates](docs/oss-security-gates.md)

Please report security vulnerabilities through [GitHub Private Security Advisories](https://github.com/sleep2agi/agent-network-dashboard/security/advisories/new), not public issues.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
