# Monster World 3D — Architecture & Implementation Plan

## 1. Phase 0 Audit Summary

- **Repository & Branch**: `duongtuanvu/mcp` · branch `feature/monster-math-camera-web` · workspace `camera-learning/`.
- **Uncommitted Changes Preserved**: `camera-learning/src/game/MonsterScene.ts` (cel-shaded 3D arena) and root `sync-runner-hotfix.ps1` (unrelated, untouched).
- **Zero Impact on Other Services**: Only `camera-learning/` is modified. LinSuMi, StudyTV, `wrangler.jsonc` (`monster-math-web` / `monster-math-db`), and other Workers are untouched.
- **Reusable Assets & Modules**:
  - `three` (`^0.181` + `@types/three`): Chosen as the **single unified 3D rendering engine** (avoids adding Babylon.js or keeping duplicate engines).
  - `@mediapipe/tasks-vision` + `src/vision/*` (`useCameraGestures.ts`, `gesture-engine.mjs`, `hand-gesture.mjs`, `camera-facing.mjs`): Reused across Monster Arena and Dance Studio (Pose Tracking).
  - `src/game/rules.mjs` + 30,000 verified questions (`public/banks/`): Reused by the shared Learning Engine.
  - `src/game/soundEffects.ts`: Reused and extended with procedural Web Audio music loops for Dance Studio.
  - `worker/index.ts` & `migrations/0001_init.sql`: Existing D1 schema (`users`, `sessions`, `profiles`, `play_results`) stays 100% backward-compatible. Mode completions sync to `/api/results` when logged in and persist extended world progression (houses built, unlocked cars, dance outfits, career XP) per profile in local storage.

## 2. Dependency Impact Analysis

| Package / Module | Role | Impact |
|---|---|---|
| `three` | Unified 3D WebGL engine (Hub + Builder + Dance + Driving + Arena) | No new 3D packages needed; procedural toon shading + outlines keep bundle lean and offline-ready. |
| `zustand` | Already installed (`5.0.8`); used for `progressionStore` | Zero new dependency added. |
| `@mediapipe/tasks-vision` | On-device Hand & Pose tracking | Reused without uploading video/images. |
| `phaser` | Legacy dependency in `package.json` | Unused at runtime; kept untouched to avoid lockfile churn until Phase 4 cleanup. |

## 3. Modular Architecture

```text
camera-learning/src/
├── learning/
│   ├── learningEngine.mjs       # Shared Educational Engine (Builder, Dance, Driving, Arena adapters)
│   └── learningEngine.d.ts      # TypeScript contracts
├── progression/
│   └── progressionStore.ts      # Unified Coins, XP, Level, Houses, Cars, Outfits, Career Ranks
├── game/
│   ├── core/
│   │   └── threeCore.ts         # Shared Toon shading, Ink outlines, Sky dome, Adaptive WebGL loop, Particles
│   ├── character/
│   │   └── HeroRig.ts           # Articulated 3D Hero (idle, walk, run, jump, interact, dance, celebrate)
│   ├── world-hub/
│   │   └── CityHubScene.ts      # Explorable 3D City Plaza, NPCs, moving cars, interactive landmarks
│   ├── modes/
│   │   ├── builder/BuilderScene.ts   # MODE 01: 3D House Construction
│   │   ├── dance/DanceScene.ts       # MODE 02: 3D Concert Stage & Dance Pose
│   │   └── driving/DrivingScene.ts   # MODE 03: 3D City Driving & Delivery
│   ├── MonsterScene.ts          # MODE 10: Monster Arena (preserved & upgraded)
│   ├── rules.mjs                # Verified question bank rules
│   ├── soundEffects.ts          # Procedural Web Audio SFX + Dance Music Beat Engine
│   └── worlds.ts                # 5 Grade-themed Worlds
└── components/
    ├── CityHubScreen.tsx        # 3D City Hub UI + Joystick + Fast-Travel
    ├── BuilderModeScreen.tsx    # MODE 01 UI & Builder workflow
    ├── DanceModeScreen.tsx      # MODE 02 UI + MediaPipe Pose & Touch fallback
    ├── DrivingModeScreen.tsx    # MODE 03 UI + Touch/Keyboard Driving + Missions
    └── GameScreen.tsx           # MODE 10 Monster Arena UI (preserved)
```

## 4. Phased Delivery Plan

- **Phase 0 (Done)**: Audit, dependency impact analysis, architecture document.
- **Phase 1 (Current — Playable Vertical Slice)**:
  1. 3D City Hub with animated Hero, moving cars, NPCs, virtual joystick + keyboard controls.
  2. MODE 01 — Builder World (full 5-stage 3D house building + geometry/arithmetic + save house).
  3. MODE 02 — Dance Studio (3D concert stage + MediaPipe Pose + touch fallback + English action vocab + procedural music).
  4. MODE 03 — Driving City (3D drivable car + traffic lights + 3 delivery math missions + unlockable cars).
  5. MODE 10 — Monster Arena (100% preserved).
  6. Shared Learning Engine + Shared Progression Store + Lazy-loaded 3D modes + Mobile/TV responsive HUD.
- **Phase 2 (Next)**: Roleplay modes — Teacher School (Mode 04), Police City (Mode 05), Doctor World (Mode 06).
- **Phase 3 (Next)**: Little Chef (Mode 07), Farm World (Mode 08), Space Explorer (Mode 09), Monster Arena multi-phase bosses.
- **Phase 4 (Next)**: Adaptive difficulty tuning, D1 extended progression schema migration (`0002_world_progression.sql`), Google Cast Receiver separation, hardware QA on iPhone/Android/TV.
