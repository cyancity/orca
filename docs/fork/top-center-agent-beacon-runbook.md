# Fork Integration Branch (`yolo/local`) — Isolated Dev Runbook

This runbook covers running the `cyancity/orca` fork integration branch `yolo/local` (which merges fork PR #1 and PR #3/#4) alongside an installed production Orca app. `main` in `cyancity/orca` stays synced with upstream `stablyai/orca` and is **not** modified.

## Isolation Rules (Read Before Running)

- **Do not run packaged builds (`pnpm build:mac`, `pnpm build:win`, or anything under `dist/`).** Packaged builds keep production `appId` (`com.stablyai.orca`), `productName` (`Orca`), and `orca://` protocol registration, and skip dev `userData` isolation when `app.isPackaged` is true. Launching a packaged build reads/writes production `userData`, competes for the single-instance lock, can take over `orca://` on Windows, and shares `~/.orca/bots`.
- **Do not run bare `pnpm dev` in a normal clone without a custom profile.** Bare `pnpm dev` defaults to the shared `orca-dev` profile, which still maps Bots to production `~/.orca/bots`.
- **Never pass `--seed-from` (to `pnpm dev:fresh` or any dev seed script).** Seeding copies `projectGroups` and `folderWorkspaces` verbatim from `orca-dev` or the installed production profile into the dev database, which mounts production `~/.orca/bots` as an ordinary editable folder in the dev sidebar. Always start with blank data.
- **Use only the isolated dev commands below.** With a non-standard `userData` path (anything other than `orca`, `orca-dev`, `~/.orca`, or `$XDG_DATA_HOME/Orca`), Orca isolates all five boundaries from production:
  - App identity: macOS uses `com.stablyai.orca.dev`; Windows uses `process.execPath` for `AppUserModelId`.
  - Protocol: `orca://` is never registered in dev mode.
  - `userData` & single-instance lock: uses only your isolated directory.
  - Bots root: maps to `<userData>/bots` instead of `~/.orca/bots`.
  - Local ports: uses dev port ranges (`15200+` renderer, `9333+` CDP).
- **Shared user-level files (not isolated in dev mode):** Every dev launch still runs startup managed-hook reconciliation (`reconcileStartupManagedAgentHooks` and `startCodexHooks`), which refreshes existing launcher scripts in `~/.orca/agent-hooks/*` and reconciles hook entries in user-global CLI configs (such as `~/.claude/settings.json` and `~/.codex`) for installed CLIs. There is currently no CLI flag or environment variable to disable or redirect this step.
  - **Runtime isolation & compatibility:** Hook protocol `v1` and launcher script templates match current upstream Orca (all POSIX hook scripts are byte-for-byte identical to Orca `1.4.298`). Per-instance runtime files (`endpoint.env`/`endpoint.cmd`, `endpoint.curl`, `last-status.db`) remain isolated under each instance's `<userData>/agent-hooks/` via per-PTY `ORCA_AGENT_HOOK_ENDPOINT`, so dev and production PTYs do not hijack each other's events. On Windows, dev mode without a bundled `orca-agent-hook.exe` leaves an existing production executable untouched. However, if production Orca has been updated ahead of `yolo/local`, starting dev mode can temporarily overwrite `~/.orca/agent-hooks/*` with this branch's script templates.
  - **Do not disable "Agent status hooks" in dev Settings:** Toggling `agentStatusHooksEnabled` off in the dev UI removes Orca's managed hook entries from user-global CLI configs (such as `~/.claude/settings.json`), which breaks hooks for production Orca.
  - **Recovery:** After exiting dev mode, restart production Orca (quit completely and reopen if it was still running). Startup reconciliation compares file bytes and automatically rewrites `~/.orca/agent-hooks/*` and CLI hook registrations back to production's own version.

## Prerequisites

- Git
- Node.js (version matching `.nvmrc` / `package.json`)
- `pnpm`

## 1. Clone or Fetch `yolo/local` from `cyancity/orca`

New clone:

```bash
git clone --filter=blob:none https://github.com/cyancity/orca.git orca-fork
cd orca-fork
git checkout yolo/local
```

Existing `cyancity/orca` clone:

```bash
git fetch origin yolo/local
git checkout yolo/local
git pull --ff-only origin yolo/local
```

Confirm `origin` points only to `cyancity/orca`:

```bash
git remote -v
```

## 2. Install Dependencies

```bash
pnpm install
```

## 3. Launch in Isolated Dev Mode

### Option A: Disposable Clean Run (Safest First Check)

Starts with a blank temporary `userData` directory and deletes it on exit (never pass `--seed-from`):

```bash
pnpm dev:fresh
```

### Option B: Persistent Isolated Profile (Daily Coexistence)

Pick a dedicated directory prefixed with `orca-dev-` (not literally `orca` or `orca-dev`) so CLI/orchestration dev-mode checks recognize it as a dev profile while Bots stay isolated under `<userData>/bots`:

- **macOS (zsh/bash):**
  ```bash
  ORCA_DEV_USER_DATA_PATH="$HOME/Library/Application Support/orca-dev-yolo-local" pnpm dev
  ```
- **Windows (PowerShell):**
  ```powershell
  $env:ORCA_DEV_USER_DATA_PATH = "$env:APPDATA\orca-dev-yolo-local"
  pnpm dev
  ```

Alternatively, set `ORCA_DEV_PROFILE=worktree` to store state under `<appData>/orca-dev-wt/<hash>` (also isolated from `~/.orca/bots`, without relying on `pnpm --` argument forwarding):

- **macOS (zsh/bash):**
  ```bash
  ORCA_DEV_PROFILE=worktree pnpm dev
  ```
- **Windows (PowerShell):**
  ```powershell
  $env:ORCA_DEV_PROFILE = "worktree"
  pnpm dev
  ```

## 4. Stop, Clean Up, and Return to Production Orca

1. Quit the dev window (`Cmd+Q` on macOS, `Alt+F4` / Close on Windows, or `Ctrl+C` in the terminal running `pnpm dev`).
2. Restart your normally installed production Orca app (if it was left running in the background, quit it completely and reopen it once). On startup, production Orca compares file bytes and automatically rewrites `~/.orca/agent-hooks/*` and user-global CLI hook registrations back to production's own version if they differed; production `userData` settings, workspaces, `orca://` handler, and `~/.orca/bots` remain untouched.
3. Optional cleanup:
   - Remove the `orca-fork` clone directory.
   - If you used Option B, delete your isolated profile directory:
     - macOS: `rm -rf "$HOME/Library/Application Support/orca-dev-yolo-local"` (or the hash folder under `~/Library/Application Support/orca-dev-wt/`)
     - Windows (PowerShell): `Remove-Item -Recurse -Force "$env:APPDATA\orca-dev-yolo-local"` (or the hash folder under `%APPDATA%\orca-dev-wt\`)

## 5. Desktop Verification Checklist (Light & Dark)

### Shots to Capture

1. **Light theme:** Open a structured chat pane with waiting/blocked Agents or Bot Needs You items (ideally 2+ distinct waiting sources so you can inspect the open popover list). Capture the full chat pane with the top tab strip and window controls visible.
2. **Dark theme:** Switch Orca Appearance to Dark and capture the same view.

### Pass Criteria

- The Agent avatar pill sits centered horizontally near the top of the chat pane (`top: 8px`, below the 36px tab strip).
- `Needs you = 0`: no count badge is rendered; clicking opens the popover with the empty state and an Activity shortcut.
- Single waiting source (`1` waiting Agent, or `1` Bot with `1+` Needs You items): the orange count badge shows the total count; clicking jumps directly to that waiting session or Bot panel.
- Multiple waiting sources (`2+` distinct waiting Agents / Bots / access requests): the orange count badge shows the total count (capped at `99+`); clicking opens the centered popover list and selecting a row jumps to it and closes the popover.
- Keyboard `Tab` focuses the pill with a visible focus ring; `Enter`/`Space` activates it; `Escape` closes the popover.
- No overlap with macOS traffic lights, Windows window buttons, window drag area, workspace tab strip, right-side chat action buttons, `BotHomeBanner`, the first transcript message, or the Find bar (`Cmd/Ctrl+F`).
- Both light and dark themes keep legible contrast on the pill surface, count badge, and popover rows.

### Fail Criteria

- The pill or popover clips behind or covers macOS traffic lights, Windows window controls, tab strip items, or right-side chat buttons.
- Count badge still renders at `0`, fails to update when a Bot's Needs You count changes or its host goes offline, or reopens unexpectedly after dropping from 2 items to 1 and back.
- Clicking a single waiting source opens an unnecessary list instead of jumping, or clicking a popover row does nothing.
- Text or badge contrast becomes unreadable in either light or dark theme.
