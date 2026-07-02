// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { agentFocusToBlock, refocusNode } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { getLayoutModelForStaticTab } from "@/layout/index";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import * as jotai from "jotai";

const ActiveStatuses = new Set(["running", "waiting-input", "waiting-approval"]);

// A "running" agent that stops reporting (killed / no "done" event fired) would otherwise display
// forever. Sweep periodically and drop running agents with no update within this window. Not applied
// to waiting-* (legitimately idle awaiting the user). A falsely-pruned long-tool agent re-appears on
// its next status event.
const StaleRunningMs = 15 * 60 * 1000;
const StaleSweepMs = 60 * 1000;

function isActiveStatus(status: string): boolean {
    return ActiveStatuses.has(status);
}

function isSameAgentStatusPayload(a: AgentStatusData, b: AgentStatusData): boolean {
    return a.status === b.status && a.agent === b.agent && a.tool === b.tool && a.task === b.task;
}

export class AgentHubModel {
    private static instance: AgentHubModel | null = null;

    agentsAtom: jotai.PrimitiveAtom<Record<string, AgentStatusData>> = jotai.atom({});
    pendingApprovalsAtom: jotai.PrimitiveAtom<Record<string, AgentApprovalRequestData>> = jotai.atom({});
    activeCountAtom!: jotai.Atom<number>;
    waitingApprovalCountAtom!: jotai.Atom<number>;
    agentListAtom!: jotai.Atom<AgentStatusData[]>;

    private unsub: (() => void) | null = null;
    private unsubClose: (() => void) | null = null;
    private unsubApproval: (() => void) | null = null;
    private staleTimer: ReturnType<typeof setInterval> | null = null;
    private lastSeenTsByBlock = new Map<string, number>();

    private constructor() {
        this.activeCountAtom = jotai.atom((get) => {
            const agents = get(this.agentsAtom);
            return Object.values(agents).filter((a) => isActiveStatus(a.status)).length;
        });

        this.waitingApprovalCountAtom = jotai.atom((get) => {
            const agents = get(this.agentsAtom);
            return Object.values(agents).filter((a) => a.status === "waiting-approval").length;
        });

        this.agentListAtom = jotai.atom((get) => {
            const agents = get(this.agentsAtom);
            return Object.values(agents)
                .filter((a) => a.status !== "idle")
                .sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
        });

        this.unsub = waveEventSubscribeSingle({
            eventType: "agent:status",
            handler: (event) => {
                this.applyAgentStatus(event.data);
            },
        });

        this.unsubClose = waveEventSubscribeSingle({
            eventType: "blockclose",
            handler: (event) => {
                const blockId = event.data as string;
                if (!blockId) return;
                const current = globalStore.get(this.agentsAtom);
                if (current[blockId] == null) return;
                const next = { ...current };
                delete next[blockId];
                this.lastSeenTsByBlock.delete(blockId);
                globalStore.set(this.agentsAtom, next);
            },
        });

        this.unsubApproval = waveEventSubscribeSingle({
            eventType: "agent:approval-request",
            handler: (event) => {
                const data = event.data as AgentApprovalRequestData;
                if (data == null || !data.requestid) return;
                const current = globalStore.get(this.pendingApprovalsAtom);
                globalStore.set(this.pendingApprovalsAtom, { ...current, [data.requestid]: data });
            },
        });

        this.loadAgentHistory();
        this.startStaleSweep();
    }

    private startStaleSweep(): void {
        this.staleTimer = setInterval(() => this.pruneStaleAgents(), StaleSweepMs);
    }

    private pruneStaleAgents(): void {
        const current = globalStore.get(this.agentsAtom);
        if (current == null) return;
        const nowMs = Date.now();
        let changed = false;
        const next = { ...current };
        for (const [blockId, agent] of Object.entries(current)) {
            const lastSeenTs = this.lastSeenTsByBlock.get(blockId) ?? agent.ts ?? 0;
            if (agent.status === "running" && nowMs - lastSeenTs > StaleRunningMs) {
                delete next[blockId];
                this.lastSeenTsByBlock.delete(blockId);
                changed = true;
            }
        }
        if (changed) {
            globalStore.set(this.agentsAtom, next);
        }
    }

    private applyAgentStatus(data: AgentStatusData): void {
        if (data == null || !data.blockid) return;
        const current = globalStore.get(this.agentsAtom) ?? {};
        if (data.status === "idle") {
            if (current[data.blockid] == null) return;
            const next = { ...current };
            delete next[data.blockid];
            this.lastSeenTsByBlock.delete(data.blockid);
            globalStore.set(this.agentsAtom, next);
            return;
        }
        const existing = current[data.blockid];
        const shouldSet = existing == null || (data.ts ?? 0) >= (existing.ts ?? 0);
        if (shouldSet) {
            this.lastSeenTsByBlock.set(data.blockid, data.ts ?? Date.now());
            if (existing != null && isSameAgentStatusPayload(existing, data)) {
                return;
            }
            globalStore.set(this.agentsAtom, { ...current, [data.blockid]: data });
        }
    }

    // The WPS subscription only delivers LIVE events; agents that reported status before this
    // model mounted would otherwise be invisible until their next event. Replay the in-memory
    // persisted history once on construction. (PersistMap is backend-in-memory, so it is empty
    // after an app restart — this only restores agents from the current backend session.)
    private async loadAgentHistory(): Promise<void> {
        try {
            const events = await RpcApi.EventReadHistoryCommand(TabRpcClient, {
                event: "agent:status",
                scope: "",
                maxitems: 200,
            });
            if (events == null) return;
            for (const event of events) {
                this.applyAgentStatus(event.data as AgentStatusData);
            }
        } catch (e) {
            console.warn("[AgentHub] failed to load agent status history:", e);
        }
    }

    static getInstance(): AgentHubModel {
        if (!AgentHubModel.instance) {
            AgentHubModel.instance = new AgentHubModel();
        }
        return AgentHubModel.instance;
    }

    static resetInstance(): void {
        AgentHubModel.instance?.cleanup();
        AgentHubModel.instance = null;
    }

    reloadHistory(): void {
        this.loadAgentHistory();
    }

    respondApproval(requestId: string): void {
        const current = globalStore.get(this.pendingApprovalsAtom);
        const next = { ...current };
        delete next[requestId];
        globalStore.set(this.pendingApprovalsAtom, next);
    }

    private removeAgent(blockId: string): void {
        const current = globalStore.get(this.agentsAtom) ?? {};
        if (current[blockId] == null) return;
        const next = { ...current };
        delete next[blockId];
        this.lastSeenTsByBlock.delete(blockId);
        globalStore.set(this.agentsAtom, next);
    }

    async jumpToBlock(blockId: string): Promise<void> {
        const layoutModel = getLayoutModelForStaticTab();
        if (layoutModel?.getNodeByBlockId(blockId) != null) {
            refocusNode(blockId);
            return;
        }
        try {
            await agentFocusToBlock(blockId);
        } catch (e) {
            // The backend could not find a tab for this block — it was closed/killed without
            // emitting a terminal status, leaving a zombie row (e.g. a "waiting-approval" entry
            // that is never pruned). It can never be focused, so drop it instead of leaving the
            // user clicking a dead row that does nothing.
            console.error("[AgentHub] jumpToBlock cross-tab failed:", blockId, e);
            this.removeAgent(blockId);
        }
    }

    cleanup(): void {
        this.unsub?.();
        this.unsub = null;
        this.unsubClose?.();
        this.unsubClose = null;
        this.unsubApproval?.();
        this.unsubApproval = null;
        if (this.staleTimer != null) {
            clearInterval(this.staleTimer);
            this.staleTimer = null;
        }
        this.lastSeenTsByBlock.clear();
    }
}
