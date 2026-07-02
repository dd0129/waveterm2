// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

export function getAgentKind(agent: string): "claude" | "codex" | "gemini" | "unknown" {
    if (!agent) return "unknown";
    const name = agent.toLowerCase();
    if (name.includes("claude")) return "claude";
    if (name.includes("codex")) return "codex";
    if (name.includes("gemini")) return "gemini";
    return "unknown";
}

export function getAgentAvatarGlyph(agent: string): string {
    if (!agent) return "?";
    const kind = getAgentKind(agent);
    const glyphs = { claude: "C", codex: "⌥", gemini: "G" };
    return glyphs[kind] ?? agent.charAt(0).toUpperCase();
}

export function getStatusLabel(status: string): string {
    switch (status) {
        case "running":
            return "运行中";
        case "waiting-approval":
            return "等待审批";
        case "waiting-input":
            return "等待输入";
        case "done":
            return "完成";
        default:
            // The status pill is a fixed 64px column; an unknown raw status (e.g. a long English
            // enum) would overflow and get silently ellipsis-clipped, so cap it here instead.
            return status.length > 4 ? status.slice(0, 4) + "…" : status;
    }
}

export function formatElapsed(ms: number): string {
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    return `${h}h`;
}
