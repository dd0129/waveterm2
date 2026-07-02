#!/usr/bin/env bash
# Claude Code PreToolUse hook — blocks until the user approves or denies the action.
# On allow/allow-always → exit 0 (Claude proceeds).
# On deny/timeout       → exit 1 (Claude aborts the tool call).
#
# Environment variables provided by Claude Code:
#   CLAUDE_TOOL_NAME         – e.g. "Edit", "Write", "Bash"
#   CLAUDE_TOOL_INPUT        – JSON object (tool_input)
#   WAVETERM_AGENT_NAME      – agent identity set by the Wave hook (e.g. "claude")
#   WAVETERM_BLOCK_ID        – block id (set by Wave Terminal)

set -euo pipefail

TOOL_NAME="${CLAUDE_TOOL_NAME:-Edit}"
TOOL_INPUT="${CLAUDE_TOOL_INPUT:-{}}"

# Extract fields from tool_input (jq optional; fall back to empty strings if absent)
if command -v jq >/dev/null 2>&1; then
    FILE_PATH=$(echo "$TOOL_INPUT" | jq -r '.file_path // empty' 2>/dev/null || true)
    OLD_STRING=$(echo "$TOOL_INPUT" | jq -r '.old_string // empty' 2>/dev/null || true)
    NEW_STRING=$(echo "$TOOL_INPUT" | jq -r '.new_string // empty' 2>/dev/null || true)
else
    FILE_PATH=""
    OLD_STRING=""
    NEW_STRING=""
fi

# Base64-encode diff content (empty string → empty flag)
OLD_B64=""
NEW_B64=""
if [ -n "$OLD_STRING" ]; then
    OLD_B64=$(printf '%s' "$OLD_STRING" | base64)
fi
if [ -n "$NEW_STRING" ]; then
    NEW_B64=$(printf '%s' "$NEW_STRING" | base64)
fi

AGENT="${WAVETERM_AGENT_NAME:-claude}"

# Claude Code's PreToolUse hook stdin does NOT reliably expose the user's task
# text or display tags — only tool_name/tool_input/cwd/session_id/transcript_path
# are guaranteed. So --task/--tags are best-effort via env (default empty),
# and may be injected by an external wrapper in the future.
exec wsh agent approval-request \
    --agent "$AGENT" \
    --tool  "$TOOL_NAME" \
    --file  "${FILE_PATH:-}" \
    --old   "${OLD_B64:-}" \
    --new   "${NEW_B64:-}" \
    --task  "${WAVETERM_AGENT_TASK:-}" \
    --tags  "${WAVETERM_AGENT_TAGS:-}" \
    >/dev/null 2>&1
