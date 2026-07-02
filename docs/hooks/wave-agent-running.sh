#!/usr/bin/env bash
# Wave Agent Hub — SessionStart + UserPromptSubmit hook. Reports "running" without storing prompt
# text. stdout/stderr suppressed (this hook's stdout is injected into Claude context); always exits 0.
{
    input=$(cat 2>/dev/null || true)
    sid=""
    if command -v jq >/dev/null 2>&1 && [ -n "$input" ]; then
        sid=$(printf '%s' "$input" | jq -r '.session_id // empty' 2>/dev/null || true)
    fi
    wsh agent status running --agent claude
    audit_args=(audit event --kind local --type agent-session --actor claude --target "claude" --summary "Claude session running")
    [ -n "$sid" ] && audit_args+=(--sessionid "$sid")
    wsh "${audit_args[@]}"
} >/dev/null 2>&1 || true
