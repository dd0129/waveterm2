#!/usr/bin/env bash
# Wave Agent Hub — PreToolUse hook. Reports a *descriptive* current action to the hub
# (e.g. "Editing middleware.ts", "Running: npm test") instead of the bare tool name, so the
# Agent Hub rows read like the design. stdout/stderr suppressed; always exits 0 (never blocks).
{
    input=$(cat 2>/dev/null || true)
    tool=""
    action=""
    sid=""
    audit_type=""
    audit_target=""
    audit_summary=""
    if command -v jq >/dev/null 2>&1 && [ -n "$input" ]; then
        sid=$(printf '%s' "$input" | jq -r '.session_id // empty' 2>/dev/null || true)
        tool=$(printf '%s' "$input" | jq -r '.tool_name // empty' 2>/dev/null || true)
        audit_type="tool"
        audit_target="${tool:-tool}"
        audit_summary="Using ${tool:-tool}"
        case "$tool" in
            Edit | Write | MultiEdit)
                f=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty' 2>/dev/null | sed 's#.*/##')
                action="Editing ${f:-files}"
                audit_type="file-write"
                audit_target="${f:-file}"
                audit_summary="Editing file"
                ;;
            Read | NotebookEdit)
                f=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' 2>/dev/null | sed 's#.*/##')
                action="Reading ${f:-file}"
                audit_type="file-read"
                audit_target="${f:-file}"
                audit_summary="Reading file"
                ;;
            Bash)
                c=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null | tr '\n' ' ' | head -c 48)
                action="Running: ${c:-bash}"
                audit_type="shell"
                audit_target="shell command"
                audit_summary="Running shell command"
                ;;
            Grep | Glob)
                action="Searching…"
                audit_type="search"
                audit_target="${tool:-search}"
                audit_summary="Searching workspace"
                ;;
            WebSearch | WebFetch)
                q=$(printf '%s' "$input" | jq -r '.tool_input.query // .tool_input.url // empty' 2>/dev/null | head -c 40)
                action="Searching: ${q:-web}"
                audit_type="web"
                audit_target="web request"
                audit_summary="Using web tool"
                ;;
            Task | Agent)
                action="Running subagent…"
                audit_type="agent"
                audit_target="subagent"
                audit_summary="Running subagent"
                ;;
            "")
                action=""
                audit_type=""
                audit_target=""
                audit_summary=""
                ;;
            *)
                action="$tool"
                ;;
        esac
    fi
    wsh agent status running --agent claude --tool "$action"
    if [ -n "$audit_type" ]; then
        audit_args=(audit event --kind local --type "$audit_type" --actor claude --target "$audit_target" --summary "$audit_summary")
        [ -n "$sid" ] && audit_args+=(--sessionid "$sid")
        wsh "${audit_args[@]}"
    fi
} >/dev/null 2>&1 || true
