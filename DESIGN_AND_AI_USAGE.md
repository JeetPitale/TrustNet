# TRUSTNET: AGENTVERSE V1 — Design, Results, Limitations & AI Usage Report

## 1. Focused V1 Design & Architecture

TrustNet: Agentverse V1 merges an interactive 3D Three.js voxel world with a server-enforced multi-agent security kernel:

- **3D Voxel Engine (`frontend/src/components/VoxelCampusScene.tsx`)**: Built directly on `three` + `OrbitControls` rather than `@react-three/fiber` to avoid React 19 peer-dependency mismatches while maintaining deterministic `60fps` performance on standard laptops and mobile devices. Builds four low-poly voxel stations (`PARADOX HQ`, `RESEARCH LAB`, `ANALYTICS CENTER`, `SECURITY LAB`), terrain, water, trees, teleport portals, and articulated blocky characters (including Paradox's white anime hair, round black glasses, forest-green hoodie, white shirt, and charcoal trousers). Includes automatic WebGL fallback and a manual `2D MAP` toggle.
- **Event-Driven Paradox Orchestration (`paradoxService.ts`, `orchestrator.ts`)**: `POST /api/paradox/ask` parses natural-language goals deterministically into budget, capacity, dietary, and domain constraints, then runs a real multi-stage lifecycle (`analyzing` -> `summoning` -> `collaborating` -> `verifying` -> `completed`) persisted in `node:sqlite` and streamed via `/api/events` SSE (`agent:teleport`, `paradox:state`, `task:updated`, `message:created`, `security:event`).
- **Cryptographic Identity, Validation & Separation of Concerns**: Every agent holds an Ed25519 keypair and scoped permissions (`authService.ts`). `submitWorkReceipt()` enforces non-self-issuance, SHA-256 output digest matching, and duplicate replay prevention. `awardVerifiedXp()` and achievements unlock strictly from persisted verified receipts; high XP/rank (`Legend`) never bypasses missing permissions or quarantine rules. All Commander mutations require HMAC-SHA256 HTTP-only sessions (`401` otherwise).

- **Interactive Spotlight Guided Tour (`frontend/src/components/GuidedTour.tsx`)**: A 10-step coach-mark onboarding tour using `clip-path: polygon(evenodd, ...)` cutouts over a `backdrop-blur` scrim so only the spotlighted element remains razor-sharp. Includes smart directional tooltips with viewport collision avoidance, auto-scroll, tab navigation (`WORLD` ↔ `LOGS`), sample-only preview controls (`STOP MISSION`), keyboard/Escape support, reduced-motion respect, first-visit persistence (`trustnet_agentverse_tour_done_v1`), and replay via `TAKE A TOUR`.

## 2. Verification Results

Executed cleanly after UI refinements and docs updates (`rm -rf data/ && npm run typecheck && npm run build && npm test`):
- **Typecheck & Production Build**: `0` TypeScript errors across backend and frontend; Vite bundle built cleanly (`dist/index.html`, CSS, JS).
- **Automated Test Suites (`npm test`, 4 suites / 16 passing tests)**:
  - `tests/agentverse.test.ts` (4/4): Verified Paradox + 10 specialist/probe agents (`11` total), verified XP/achievement issuance, unverified XP rejection, `Legend` rank still blocked by `INSUFFICIENT_SCOPE`, `Resilient Squad` unlocked on automatic recovery in *Corrupted Mission* while `Mirage-Spec` stays at `0 XP`, and `Architect + Engineer + Guardian` squad execution.
  - `tests/collaboration.test.ts` (4/4): Verified 3-agent Campus Event Budget Planner, Cloud FinOps template, pause/resume/approval gate, and emergency stop.
  - `tests/security.test.ts` (5/5): Verified `401` enforcement on unauthenticated Commander endpoints, Security Lab Challenges 1–3, and SHA-256 audit hash-chain tamper detection.
  - `tests/e2e-api.test.ts` (3/3): Verified static UI serving, secret stripping, `/api/events` SSE stream, `POST /api/paradox/ask` natural-language mission completion, Commander permission updates, Cyber Arena HTTP runs, and `/api/audit/verify`.
- **Headless Chromium Playwright E2E & Visual Audit (`playwright-core`)**: Verified live WebGL rendering, all 10 Spotlight Tour steps (`Next`, `Back`, `Skip`, `Finish`, `Replay`, first-visit vs repeat persistence, sharp cutout + blur), live end-to-end 3-agent mission execution via **Ask Paradox**, collapsible floating Station Inspector, and responsive layouts with zero console/page errors and zero horizontal overflow at `1440×900`, `768×1024`, and `390×844`.

## 3. Known Limitations & V1 Boundaries

- **Single-Host Custody & Local Deterministic Mode**: Ed25519 keys reside in local SQLite for hackathon zero-setup convenience; default execution mode is clearly labeled `deterministic-local-adapter` rather than pretending deterministic logic is live cloud LLM execution.
- **Future Vision Deferred**: Persistent multi-user private HQs, free-roaming idle social routines, and cross-coordinator alliances are intentionally deferred beyond V1 per scope guidelines.

## 4. AI Usage Documentation (Accepted, Corrected & Rejected)

- **Accepted**: Retained `node:sqlite`, `node:crypto` Ed25519, SSE event bus, and SHA-256 hash-chained audit log; added `paradoxService.ts` deterministic NLP constraint extraction and Three.js `VoxelCampusScene.tsx` with `CanvasTexture` signage, multi-layer terrain/bridges/cherry-blossom foliage, custom bust portraits (`AgentAvatar.tsx`), and `GuidedTour.tsx`.
- **Corrected**: Replaced `overflow-x-hidden` with `overflow-x-clip` so sticky header and persistent **Ask Paradox** footer stay pinned; converted Station Inspector into a floating overlay so opening a building never pushes controls off-screen; hid verbose adapter badge below `xl` widths after Playwright visual inspection caught tablet tab squeeze at `768px`; added aspect-ratio responsive camera pullback in `VoxelCampusScene.tsx` after portrait mobile screenshots (`390px`) clipped side labs; fixed `canonicalJson()` key filtering, SQLite `ensureColumn` migrations, and excluded `agent-paradox` from `discoverQualifiedAgents()`.
- **Rejected**: Rejected `@react-three/fiber` v8 due to React 19 peer dependency incompatibility in favor of direct `three` + `OrbitControls`; rejected duplicating idle campus characters on the map when specialists teleport to HQ; rejected triggering real backend missions during onboarding tour preview steps.
