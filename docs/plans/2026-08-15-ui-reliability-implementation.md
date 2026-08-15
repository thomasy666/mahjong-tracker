# UI Reliability Implementation Plan

**Status:** Implemented (Phases 0–6)  
**Created:** 2026-08-15

## Goal

Fix the UI issues that can cause incorrect score/session data first, then improve error feedback, responsive behavior, accessibility, localization, and polish without redesigning the application.

## Priorities

1. Establish test infrastructure before changing behavior.
2. Preserve recorder and session correctness.
3. Make failures visible to users.
4. Make drawer-hosted modals and mobile navigation reliable.
5. Address accessibility and localization gaps.
6. Finish low-risk display polish and automated checks.

## Phase 0: Test Infrastructure and Baseline

The repository currently has no frontend or backend test runner. Add the tooling before behavior changes so every subsequent phase can include regression tests.

### 0.1 Add frontend test tooling

**Files:**
- `frontend/package.json`
- `frontend/package-lock.json`
- New: `frontend/vitest.config.ts`
- New: `frontend/src/test/setup.ts`

**Changes:**
- Add development dependencies: `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, and `@testing-library/user-event`.
- Add `test` (`vitest run`) and `test:watch` (`vitest`) scripts.
- Configure Vitest to use jsdom and load the jest-dom matchers from the setup file.
- Add one minimal render/smoke test to prove React Query and i18n providers can be supplied by a shared test render helper.

### 0.2 Add backend test tooling

**Files:**
- New: `backend/requirements-dev.txt`
- New: `backend/tests/conftest.py`
- New: `backend/tests/test_health.py`

**Changes:**
- Put `-r requirements.txt`, `pytest`, and `httpx` in `requirements-dev.txt` so test-only packages do not inflate the production image.
- Configure pytest with a temporary SQLite database and override `get_db` for API tests.
- Set `MAHJONG_DATABASE_URL` before importing `app.main` in tests so test collection never creates or uses the developer database.
- Add a TestClient health-check test to verify the FastAPI/httpx setup.

### 0.3 Record the baseline

**Commands:**
```bash
cd frontend && npm run build && npm run lint && npm test
cd backend && python -m pytest
```

The initial lint command is expected to expose the existing `ScoreInput` effect, statistics `any`, and `App` dependency findings. Do not weaken lint rules to make the gate pass.

**Acceptance criteria:**
- Both test commands execute successfully and discover at least one test.
- Tests never read, write, or delete `backend/mahjong.db`.
- The production Docker image continues to install only `backend/requirements.txt`.

## Phase 1: Session and Recorder Correctness

### 1.1 Display the active session

**Files:**
- `frontend/src/App.tsx`
- `frontend/src/api/client.ts`
- `frontend/src/i18n/index.ts`

**Changes:**
- Add a new React Query query that calls `sessionsApi.active()` and uses `['activeSession']` as its key. The existing dangling invalidations in `SessionManager` will then begin refreshing real cached data.
- Show a compact active-session badge below the header. Show the translated default/no-session label when no saved session is active.
- Show a loading-neutral state until the active-session request resolves, so the UI does not briefly claim the default session is active.
- Keep the badge outside the narrow mobile icon row.

**Acceptance criteria:**
- The active session is visible without opening Settings.
- Creating, loading, renaming, or deleting a session updates the badge immediately.
- Default/no-session mode is clearly identified.

### 1.2 Scope recorder selection to the active session

**Files:**
- `frontend/src/components/ScoreInput.tsx`
- New: `frontend/src/lib/recorderStorage.ts`

**Changes:**
- Replace the single `mahjong_recorder` value with a versioned map keyed by session context, for example `session:12` or `default`.
- Read and defensively parse the complete storage map exactly once through a lazy `useState(() => parseRecorderStorage())` initializer. Do not read storage and call `setState` synchronously inside a mount/session-change effect.
- Update the in-memory map and local storage together from recorder lock/unlock event handlers.
- Derive `recorderPlayer` from the current session's player list.
- Define `canRecord` from a valid current-session player, not merely from a non-null numeric ID.
- Disable score fields, Balance, and Submit while the active session is loading or when the saved recorder is invalid.
- If a stored recorder no longer exists, derive the UI as unlocked immediately. A cleanup effect may remove the stale value from local storage because that is synchronization with an external system, but it must not call `setRecorderMap`; the next lock/unlock handler updates React state.
- Keep storage parsing and mutation in `recorderStorage.ts` as pure/testable helpers wherever possible.

**Acceptance criteria:**
- Switching sessions never enables score entry under a recorder from another session.
- Returning to a session restores only that session's recorder.
- Deleting the selected player returns the UI to recorder selection.
- Corrupt local storage does not break rendering.

### 1.3 Submit and validate recorder/session membership

**Files:**
- `frontend/src/components/ScoreInput.tsx`
- `frontend/src/api/client.ts`
- `backend/app/routers/rounds.py`
- `backend/app/routers/players.py`

**Changes:**
- Pass the validated `recorderId` to `roundsApi.create(scores, recorderId)`.
- On round success, also invalidate `['sessions']` and `['activeSession']` so displayed round counts stay current.
- In the backend, reject a recorder who is not part of the active session/default context.
- Reject score entries for players outside that same context.
- Reject duplicate player IDs and an empty score list.
- Keep the backend zero-sum validation authoritative.
- Fix `players.py:list_players` so each player's score aggregate joins through `Round` and filters by the active session/default context. Apply the same helper to player-update responses if score aggregation remains duplicated there.

**Acceptance criteria:**
- Newly created rounds contain the selected recorder ID.
- Cross-session or stale player IDs receive a clear 400 response and create no partial round.
- Session round counts update after submit and undo.
- Player list scores cannot include deltas attached to rounds from another session, including pre-existing contaminated data.

## Phase 2: Visible Loading, Empty, and Error States

### 2.1 Add shared API error extraction and feedback

**Files:**
- New: `frontend/src/api/errors.ts`
- New: `frontend/src/components/InlineFeedback.tsx`
- `frontend/src/i18n/index.ts`

**Changes:**
- Add a typed helper that safely extracts FastAPI's `detail` from Axios errors and otherwise uses a translated fallback.
- Add a reusable `aria-live="polite"` inline feedback component for error and success messages.
- Add translations for generic load/save/delete/upload failures.

### 2.2 Apply feedback to user actions

**Files:**
- `frontend/src/components/ScoreInput.tsx`
- `frontend/src/components/PlayerManager.tsx`
- `frontend/src/components/SessionManager.tsx`
- `frontend/src/components/Settings.tsx`
- `frontend/src/components/RoundHistory.tsx`

**Changes:**
- Show errors for score submission, player add/rename/delete, avatar upload, session create/load/rename/delete, reset, and undo.
- Clear an old error when the user retries or edits the relevant input.
- Keep pending buttons disabled and use translated pending text where the operation is not instantaneous.
- Replace native `alert()` score validation with translated inline validation.

### 2.3 Add query and empty states

**Files:**
- `frontend/src/components/Standings.tsx`
- `frontend/src/components/RoundHistory.tsx`
- `frontend/src/components/Statistics.tsx`
- `frontend/src/components/PlayerManager.tsx`
- `frontend/src/components/SessionManager.tsx`

**Changes:**
- Translate all loading labels.
- Distinguish loading, failed, and empty responses.
- Add useful empty-state guidance for no players, no rounds, and no statistics.

**Acceptance criteria:**
- Disconnecting the backend never leaves an unexplained blank panel or no-op button.
- Failed mutations preserve user input where retrying makes sense.
- Error feedback is announced to assistive technology.

## Phase 3: Modal and Drawer Reliability

### 3.1 Introduce a portal-based Modal component

**Files:**
- New: `frontend/src/components/Modal.tsx`
- `frontend/src/components/AdminModal.tsx`
- `frontend/src/components/Settings.tsx`

**Changes:**
- Render modals into `document.body` with `createPortal`, outside transformed drawer panels.
- Give the modal `role="dialog"`, `aria-modal="true"`, and a unique labelled title ID.
- Support Escape and backdrop dismissal when no destructive operation is pending.
- Restore focus to the triggering control on close.
- Make admin verification and change-code controls real forms so Enter submits.
- Prevent duplicate submissions while mutations are pending.

**Acceptance criteria:**
- Admin and change-code overlays cover and center within the full viewport on mobile and desktop.
- Modals work from History, Players, and Settings drawers.
- Keyboard focus enters the modal and returns to the trigger after close.

### 3.2 Refactor Drawer accessibility

**Files:**
- `frontend/src/components/Drawer.tsx`

**Changes:**
- Use one responsive dialog panel instead of separate mobile and desktop dialogs.
- Generate unique title IDs with `useId()`.
- Mark a closed animated drawer `inert` and `aria-hidden` so invisible controls cannot receive focus.
- Move focus to the drawer close button on open, trap Tab within the open drawer, and restore trigger focus on close.
- Preserve Escape, backdrop dismissal, body scroll locking, and the existing slide animation.
- Localize the close button label.

**Acceptance criteria:**
- Tab never reaches controls in closed drawers.
- There are no duplicate drawer title IDs.
- Focus cannot escape an open drawer into the obscured page.
- Existing mobile bottom-sheet and desktop side-drawer animations remain intact.

## Phase 4: Responsive Header

### 4.1 Simplify the mobile header

**Files:**
- `frontend/src/App.tsx`
- `frontend/src/components/IconButton.tsx`
- `frontend/src/components/Settings.tsx`

**Changes:**
- Move the language control into Settings, as specified by the approved drawer design; optionally retain a desktop-only shortcut.
- Make the title container shrinkable and truncate only at the narrowest width.
- Use smaller gaps on mobile while retaining at least a 40×40 px target for icon buttons.
- Keep the active-session badge on its own line.

**Acceptance criteria:**
- No horizontal overflow at 320, 375, 390, or 430 px widths in English or Chinese.
- All four drawer actions remain visible and tappable.
- Language switching remains discoverable on mobile.

## Phase 5: Localization, Statistics, and Code Quality

### 5.1 Complete translations

**Files:**
- `frontend/src/App.tsx`
- `frontend/src/components/Drawer.tsx`
- `frontend/src/components/ScoreInput.tsx`
- `frontend/src/components/Standings.tsx`
- `frontend/src/components/RoundHistory.tsx`
- `frontend/src/components/Statistics.tsx`
- `frontend/src/i18n/index.ts`

**Changes:**
- Replace `t('history')` with the existing `t('roundHistory')`, or add a consistently named `history` key in both languages.
- Translate loading, close, validation, empty-state, and failure text.
- Ensure the browser title effect includes the correct dependencies.

### 5.2 Type and format statistics

**Files:**
- `frontend/src/api/client.ts`
- `frontend/src/components/Statistics.tsx`
- New or existing utility module for number formatting

**Changes:**
- Add a `Statistic` response interface and type `gameApi.statistics()`.
- Remove the explicit `any`.
- Use one signed-number formatter so positive values receive `+`, while zero and negative values render correctly.
- Do not render `+-5` when a player's best result is negative.
- Add a translated no-statistics state.

### 5.3 Resolve lint findings

**Files:**
- `frontend/src/App.tsx`
- `frontend/src/components/ScoreInput.tsx`
- `frontend/src/components/Statistics.tsx`

**Implementation constraints:**
- `ScoreInput` must load recorder storage through the lazy state initializer defined in Phase 1.2.
- Effects may synchronize current state to local storage or remove a stale external value, but must not synchronously call `setState` merely to initialize or clean recorder state.
- Type the statistics response rather than suppressing `no-explicit-any`.
- Add the correct translation dependency to the browser-title effect rather than disabling `exhaustive-deps`.

**Acceptance criteria:**
- `npm run build` passes.
- `npm run lint` passes with no errors or warnings and without lint-rule suppressions for these findings.

## Phase 6: Tests and Verification

Phase 6 expands the infrastructure established in Phase 0; it does not introduce a new test runner at the end of implementation.

### Automated tests

**Frontend:**
- Unit-test recorder storage parsing and session-key behavior.
- Test that stale recorders leave score controls disabled.
- Test that round submission includes the current recorder.
- Test signed statistics formatting.
- Test that closed drawers are inert and open drawers have unique labels.
- Test English and Chinese history labels.

**Backend:**
- Use the temporary SQLite/TestClient fixtures established in Phase 0.
- Test valid round creation with a recorder.
- Test cross-session recorder and score rejection.
- Test duplicate players, empty scores, and non-zero totals.
- Verify failed creation leaves no `Round` or `RoundScore` rows.
- Seed a deliberately cross-session score association and verify `GET /api/players` excludes it from the active session's player totals.

### Manual responsive matrix

Test at 320, 375, 768, and 1440 px in both languages:

1. Create and switch between two sessions.
2. Select different recorders in each session and refresh.
3. Submit, undo, and reset rounds.
4. Trigger a backend error and verify visible feedback.
5. Open every drawer with mouse, touch, and keyboard.
6. Open each admin modal from inside a drawer.
7. Navigate dialogs using Tab, Shift+Tab, Escape, and Enter.
8. Test long player and session names.
9. Test empty players, rounds, sessions, and statistics states.

## Deferred Work

The following should remain out of this implementation unless user testing shows clear demand:

- Swipe-to-dismiss gestures for the mobile drawer.
- Direct switching between drawers while the backdrop is open.
- Elaborate skeleton loaders or a global toast framework.
- Any standings layout redesign, including a mobile 2×2 grid.
- Broad visual redesign beyond the mobile header fix.

## Suggested Commit Sequence

1. `test: add frontend and backend test infrastructure`
2. `fix: scope recorder state to active sessions`
3. `fix: validate and isolate session score data`
4. `feat: show active session and operation feedback`
5. `refactor: render accessible modals through a portal`
6. `fix: improve drawer focus and hidden-state behavior`
7. `fix: make the header mobile responsive`
8. `fix: complete UI translations and statistic formatting`
9. `test: cover session recorder and drawer behavior`
