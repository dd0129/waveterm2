// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

export type TabAgentStatus = "running" | "none";

// running/waiting agents all read as the "running" (teal) state on a tab — the user only cares
// "is something working here", not the finer hub states.
const ActiveAgentStatuses = new Set(["running", "waiting-input", "waiting-approval"]);

// Aggregate the per-block agent statuses of one tab into a single tab indicator.
export function computeTabStatus(blockids: string[], agents: Record<string, AgentStatusData>): TabAgentStatus {
    if (blockids == null || blockids.length === 0 || agents == null) return "none";
    for (const blockId of blockids) {
        const agent = agents[blockId];
        if (agent != null && ActiveAgentStatuses.has(agent.status)) return "running";
    }
    return "none";
}
