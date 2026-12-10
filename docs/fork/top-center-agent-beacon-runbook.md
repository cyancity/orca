# Top-Center Agent Needs You Beacon — Fork Runbook

This branch lives in the `cyancity/orca` fork (`feat/top-center-agent-beacon`) and is **not** intended for upstream `stablyai/orca`.

## Prerequisites

- Git
- Node.js (matching the repo's pinned version in `.nvmrc` / `package.json`)
- `pnpm` (Corepack enabled or installed globally)

## 1. Clone or Fetch the Fork Branch

If you do not have the fork cloned yet:

```bash
git clone --filter=blob:none https://github.com/cyancity/orca.git orca-fork
cd orca-fork
git checkout feat/top-center-agent-beacon
```

If you already have a `cyancity/orca` clone:

```bash
git fetch origin feat/top-center-agent-beacon
git checkout feat/top-center-agent-beacon
git pull --ff-only origin feat/top-center-agent-beacon
```

Verify that `origin` points to `cyancity/orca`:

```bash
git remote -v
```

## 2. Install Dependencies

```bash
pnpm install
```

## 3. Build and Launch Alongside Production Orca

### Recommended: Dev Mode (Safest Coexistence)

Run the fork directly with isolated dev state:

```bash
pnpm dev
```

Or launch with a disposable copy seeded from your existing workspaces/settings (automatically cleaned up on exit):

```bash
pnpm dev:fresh -- --seed-from
```

**Why this coexists safely with production Orca:**

- `pnpm dev` uses an isolated dev userData directory (`orca-dev` or per-worktree `orca-dev-wt/<hash>`) instead of the production Orca profile directory.
- Dev mode binds separate local ports (`15200+` for the renderer, `9333+` for CDP) and uses a separate dev bundle identifier, so it can run side by side with the installed production Orca app without touching production data, settings, or auto-updater state.
- `pnpm dev:fresh -- --seed-from` copies only a slim snapshot into a temporary directory and leaves the source profile untouched.

### Optional: Local Packaged App Build

If you prefer a standalone local build instead of `pnpm dev`:

- **macOS:**
  ```bash
  pnpm build:mac
  ```
- **Windows (PowerShell):**
  ```powershell
  pnpm build:win
  ```

Keep the packaged build in its output directory (`dist/`) and do **not** overwrite the installed production Orca binary in `/Applications` or `%LOCALAPPDATA%`.

## 4. Returning to Production Orca

1. Quit the fork dev window (`Cmd+Q` on macOS, `Alt+F4` / Close on Windows, or `Ctrl+C` in the terminal running `pnpm dev`).
2. Launch your normally installed production Orca app from Applications / Start Menu. Production settings, workspaces, and accounts remain intact.
3. Optional cleanup: remove the cloned `orca-fork` directory and (if desired) the isolated dev profile directory (`~/Library/Application Support/orca-dev` on macOS, `%APPDATA%\orca-dev` on Windows).

## 5. Desktop Verification Checklist (Light & Dark)

When verifying on a real macOS or Windows desktop:

### Shots to Capture

1. **Light theme:** Open any structured chat pane with at least 1 waiting/blocked Agent or Bot Needs You item (ideally 2+ items to also inspect the open popover list). Capture the full chat pane including the top tab strip and window controls.
2. **Dark theme:** Switch Orca Appearance to Dark and capture the same view.

### Pass Criteria

- The Agent avatar pill sits centered horizontally near the top of the chat pane (`top: 8px`, below the 36px tab strip).
- When `Needs you = 0`, no count badge is shown; clicking opens the popover showing the empty state and an Activity shortcut.
- When `Needs you = 1`, the orange count badge shows `1`; clicking jumps directly to the waiting Agent session or Bot panel.
- When `Needs you >= 2`, the count badge shows the total count (capped at `99+`); clicking opens the popover list and selecting an item jumps to it and closes the popover.
- Keyboard `Tab` focuses the pill with a visible focus ring; `Enter`/`Space` activates it; `Escape` closes the popover.
- No overlap with macOS traffic lights, Windows window buttons, window drag area, workspace tab strip, right-side chat action buttons, `BotHomeBanner` (in Bot Home chats), the first transcript message, or the Find bar (`Cmd/Ctrl+F`).
- Both light and dark themes keep legible contrast on the pill surface, count badge, and popover rows.

### Fail Criteria

- The pill or popover clips behind or covers macOS traffic lights, Windows window controls, tab strip items, or right-side chat buttons.
- Count badge still appears when count is `0`, or fails to update when a waiting Agent resumes/finishes.
- Clicking a single waiting Agent opens an unnecessary menu instead of jumping, or clicking a row does nothing.
- Text or badge contrast becomes unreadable in either light or dark theme.
