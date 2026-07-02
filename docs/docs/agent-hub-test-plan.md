# Agent Hub — Phase 1 Manual Test Plan

> Phase 1 scope: monitor only. Clicking a HUD entry jumps to the block (same tab). No approval from HUD (Phase 2).

## Pre-conditions

- [ ] Wave is running. At least one workspace open with a terminal block.
- [ ] `wsh` is on PATH inside the block shell (`which wsh` returns a path).
- [ ] Hook scripts installed at `~/.claude/hooks/wave-agent-*.sh` and `chmod +x` (see `docs/hooks/`).
- [ ] `~/.claude/settings.json` updated with the hooks snippet (see [Claude Code Integration](/claude-code)).
- [ ] `jq` is available (required by `wave-agent-tool.sh`).
- [ ] The Agent Hub HUD island is visible in the top-center of the Wave titlebar.

## Scenario A — Single block, full lifecycle

- [ ] **A1.** Open a terminal block in Wave.
- [ ] **A2.** Inside the block, launch `claude` with a trivial prompt: `claude "print hello"`.
- [ ] **A3.** **SessionStart fires.** Hub island badge count should increment to **1**. Island dot turns teal.
- [ ] **A4.** Expand the HUD dropdown. Confirm: one row with agent `claude`, status `running`, host pill shows terminal hostname, elapsed timer is counting.
- [ ] **A5.** Claude runs a tool (e.g. Bash). **PreToolUse fires.** HUD panel: the `tool` column for this agent row should update to the tool name (e.g. `Bash`).
- [ ] **A6.** Claude finishes. **Stop fires.** Hub status pill changes to `done` (green). Elapsed timer freezes.
- [ ] **A7.** Close the HUD dropdown. Island dot is green or count shows completion.

## Scenario B — Permission prompt → waiting-approval

- [ ] **B1.** In the same or a new block, run a Claude task that will trigger a permission prompt.
- [ ] **B2.** When Claude asks for permission, **Notification permission_prompt fires**. Hub status pill for this agent should change to `waiting-approval` (amber).
- [ ] **B3.** Confirm in the HUD dropdown that the row shows `waiting-approval`.
- [ ] **B4.** Approve or deny in the block terminal (not in the HUD — Phase 1 only monitors). The row returns to `running` then eventually `done`.

## Scenario C — Two blocks simultaneously

- [ ] **C1.** Open a second terminal block in Wave (same tab).
- [ ] **C2.** Launch `claude` independently in each block at roughly the same time.
- [ ] **C3.** Expand the HUD. Confirm **two rows**, one per block, each with its own status pill and elapsed timer.
- [ ] **C4.** Let one block finish first. Confirm that block's row flips to `done` while the other remains `running`.
- [ ] **C5.** Click the `done` row in the HUD dropdown. Confirm Wave **focuses that block** (same-tab jump). No crash.
- [ ] **C6.** Let the second block finish. Confirm it also transitions to `done`.

## Scenario D — Stale status across reopen (Persist:1 verification)

- [ ] **D1.** Close and reopen Wave (or refresh the window).
- [ ] **D2.** Navigate to the tab containing the blocks from Scenario C.
- [ ] **D3.** Expand the HUD. Because events are published with `Persist: 1`, the last status for each block should be restored. Confirm rows are present.
- [ ] **D4.** If rows are NOT present after reopen, document this as a known limitation (Persist:1 replay may not fire for late subscribers — Phase 1 known caveat). Remediation is Phase 2.

## Scenario E — Negative / no wsh

- [ ] **E1.** Open a plain (non-Wave) terminal (e.g. macOS Terminal.app). Run `~/.claude/hooks/wave-agent-done.sh`. The script should exit 0 without error (wsh resolves via PATH; if absent, `|| true` suppresses it).
- [ ] **E2.** Confirm no output appears on stdout (important for SessionStart/UserPromptSubmit safety).

## Expected Outcomes Summary

| Scenario | Key Signal | Pass Criteria |
|----------|-----------|---------------|
| A — Lifecycle | SessionStart + PreToolUse + Stop | Badge increments/decrements; tool name appears; done pill shows |
| B — Approval | Notification permission_prompt | Amber `waiting-approval` pill appears in HUD |
| C — Two blocks | Simultaneous agents | Two rows; independent status; same-tab jump works |
| D — Reopen | Persist:1 replay | Rows persist (or limitation documented) |
| E — No wsh | Hook without Wave | Script exits 0, no stdout |
