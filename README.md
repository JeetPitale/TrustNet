# TRUSTNET: AGENTVERSE (V1) — A Living 3D Voxel World for AI Agents

**TrustNet: Agentverse** is an interactive, retro-tech Neo-Brutalist AI agent society built around a real-time 3D Three.js voxel campus where **Paradox** (the user's personal AI coordinator) collaborates with verified specialist agents across four stations while operating under server-enforced human oversight and cryptographic trust controls.

---

## V1 Campus & Features

### 1. Interactive 3D Voxel World ([VoxelCampusScene.tsx](file:///Users/jeetpitale/Dumroo%20AI/frontend/src/components/VoxelCampusScene.tsx))
- **Layered Isometric Voxel Campus** visible in a single framed scene:
  - **Multi-Layer Floating Terrain**: Grass blocks, stone cliffs, flowing cyan water stream and waterfall, plank bridge with glowing lantern posts, oak and cherry-blossom voxel trees, stepping stones, and flowers.
  - **PARADOX HQ**: Central elevated command fortress with TrustNet rooftop emblem, satellite dish, dual-side banners, glowing curved collaboration ring table, laptop, Paradox workstation, and 3 holographic cyan wall monitors.
  - **RESEARCH LAB**: Cyan science station with bookshelves, neon chemical flasks, DNA display screen, and rooftop telemetry antennae.
  - **ANALYTICS CENTER**: Electric-yellow data command station with bar/pie chart monitors and strategist terminal.
  - **SECURITY LAB**: Pink/crimson Guardian verification fortress with security shield plaque, encrypted threat terminal, lock console, and dynamic containment cage for quarantined threats.
- **Original Characters & Portraits** ([AgentAvatar.tsx](file:///Users/jeetpitale/Dumroo%20AI/frontend/src/components/AgentAvatar.tsx)):
  - **Paradox (`agent-paradox`)**: Fluffy white layered anime hair, round black glasses, forest-green hoodie, white shirt, and charcoal trousers.
  - **Distinct Specialists & Red-Team Probes**: Custom 3D rigs and expressive bust portraits in Mission Squad cards (`Atlas-Research`, `Quanta-Calc`, `Sentinel-Verify`, `Nova-Scout`, `Ledger-Prime`, etc.) with breathing, blinking, typing, verifying, and red quarantine visual states without duplicate map clones.
- **Camera & Accessibility**: Smooth `OrbitControls` zoom/orbit/pinch-to-zoom, responsive portrait camera framing, `RESET CAM` button, clickable buildings (floating Station Inspector) and agents (Trust Passport), plus a `2D MAP` accessible fallback view.

### 1B. Interactive Spotlight Guided Tour ([GuidedTour.tsx](file:///Users/jeetpitale/Dumroo%20AI/frontend/src/components/GuidedTour.tsx))
- Launches automatically once on first visit (`localStorage` persisted so returning visits do not repeat) and can be replayed anytime via **`TAKE A TOUR`** (`? TOUR` on compact mobile).
- Blurs and softly dims everything outside the highlighted target via an `even-odd` `clip-path` spotlight cutout while keeping only the target element razor-sharp.
- Covers 10 guided steps (`WORLD MAP` → `PARADOX HQ` → `ASK PARADOX` → `RUN MISSION` → `TELEPORT PORTALS` → `MISSION SQUAD` → `MISSION TIMELINE` → `STOP MISSION` sample preview → `SECURITY LAB` → `FINAL RESULT / LOGS`), with `Back`, `Next`, `Skip`, `Finish`, `Escape` dismissal, keyboard arrows, viewport collision avoidance, and `reduced-motion` support.

### 2. "Ask Paradox" Natural-Language Coordinator ([paradoxService.ts](file:///Users/jeetpitale/Dumroo%20AI/backend/src/orchestration/paradoxService.ts), [orchestrator.ts](file:///Users/jeetpitale/Dumroo%20AI/backend/src/orchestration/orchestrator.ts))
Type a natural-language prompt such as `"Plan a campus event within a $5,000 fixed budget for 200 attendees"` in the persistent **Ask Paradox** bar:
1. Paradox walks to its HQ computer and parses constraints (`analyzing`).
2. Discovers qualified, non-quarantined specialists (`discovering`) and sends signed Ed25519 invitations (`invited`).
3. Specialists teleport from their home stations through cyan/yellow portals into **PARADOX HQ** (`summoning` / `agent:teleport` SSE events).
4. Research and Analytics specialists collaborate around the HQ table (`collaborating`).
5. Guardian independently validates arithmetic, capacity, dietary, and provenance rules (`verifying`), signing verified work receipts and awarding XP.
6. Paradox combines approved deliverables into a user briefing (`synthesizing` / `completed`), records the mission in history, and returns specialists via portals to their home stations.

### 3. Retro-Tech Neo-Brutalist Interface & Responsive Layout
- Warm cream graph-paper canvas (`#FAF8E6`), solid `#0A0A0A` `2px–4px` borders, unblurred offset black shadows, Electric Yellow (`#F5FF00`), Bright Cyan (`#00E5F0`), Mint Green (`#7BFFB1`), and Hot Pink (`#FF77BD`) accents, `Space Grotesk` headings, and `JetBrains Mono` telemetry.
- **Desktop**: Top header (`WORLD`, `MISSIONS`, `AGENTS`, `ASSETS`, `LOGS`, `XP`, Commander gear), large 3D Voxel Campus viewport, collapsible right **Mission Squad** & **Mission Timeline** panel, and persistent bottom **Ask Paradox** + **RUN / PAUSE / STOP MISSION** bar.
- **Tablet & Mobile**: Single-column responsive stacking, touch-friendly controls (`min-h-[42px]`), pinch-to-zoom 3D orbit, sticky bottom **Ask Paradox** composer, and `2D MAP` toggle.

### 4. Security, Trust Passports & Cyber Arena
- **Identity & Auth** ([identityService.ts](file:///Users/jeetpitale/Dumroo%20AI/backend/src/identity/identityService.ts), [authService.ts](file:///Users/jeetpitale/Dumroo%20AI/backend/src/auth/authService.ts)): Ed25519 keypairs, DIDs, scoped RBAC permissions, and HMAC-SHA256 server-authenticated Commander sessions (`401` on unauthenticated mutations).
- **Evidence-Based Trust Passports & Verified XP** ([reputationService.ts](file:///Users/jeetpitale/Dumroo%20AI/backend/src/reputation/reputationService.ts), [progressionService.ts](file:///Users/jeetpitale/Dumroo%20AI/backend/src/reputation/progressionService.ts)): Rejects self-issued, fabricated, and duplicate receipts; keeps cosmetic XP/Rank strictly separated from security permissions.
- **Cyber Arena (`LOGS` tab)** ([securityLab.ts](file:///Users/jeetpitale/Dumroo%20AI/backend/src/security/securityLab.ts)): Three isolated runnable challenges (**The Impostor**, **Reputation Fraud**, **Corrupted Mission**) with visual red quarantine, access revocation, automatic replacement recovery, and SHA-256 tamper-evident audit ledger (`/api/audit/verify`).

---

## Setup, Build & Test Commands

```bash
npm install
npm run typecheck    # Typecheck backend + frontend
npm run build        # Build backend dist + frontend Vite bundle
npm test             # Run all 4 test suites (16 tests)
npm run test:security
npm start            # Serve V1 app + API at http://localhost:3001
# or for dev mode:
npm run dev          # Backend :3001 + Vite HMR :5173
```

Default local Commander passkey: `trustnet-admin-2026` (configured in [.env.example](file:///Users/jeetpitale/Dumroo%20AI/.env.example)).

---

## Short Hackathon Demo Script
1. **3D Campus & Ask Paradox**: Open `http://localhost:3001` (`WORLD` tab). Observe **Paradox** in `PARADOX HQ` and specialists at `RESEARCH LAB`, `ANALYTICS CENTER`, and `SECURITY LAB`. Click **▶ RUN MISSION** on `"Plan a campus event within a $5,000 fixed budget for 200 attendees"`. Watch Paradox walk to its computer, specialists teleport into HQ, collaborate at the table, verify, and teleport back.
2. **Inspect Squad & Passports**: Click any 3D character or Mission Squad card to open its **Trust Passport** (Ed25519 key, Trust Score, Verified XP, Skill Tree, Achievements, Signed Receipts).
3. **Fault Recovery & Cyber Arena**: Open `LOGS` (**Cyber Arena**) and run **The Impostor**, **Reputation Fraud**, and **Corrupted Mission** (or toggle `FAULT_TEST` in the Ask Paradox bar). Watch the faulty agent turn red, lock inside **SECURITY LAB**, and get replaced automatically while the legitimate mission completes.
4. **Commander Controls**: Click the gear icon (`Settings`), authenticate with `trustnet-admin-2026`, toggle an agent permission, and verify the SHA-256 audit hash chain.
