// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { WaveAIModel } from "@/app/aipanel/waveai-model";
import { globalStore } from "@/app/store/jotaiStore";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import type { WaveEnv } from "@/app/waveenv/waveenv";
import * as jotai from "jotai";
import { filterEvents, formatEventForChat, formatEventSummary, sortEventsNewestFirst } from "./networkaudit-format";
import { NetworkAuditView } from "./networkaudit";
import {
    EmptyNetworkAuditResponse,
    EmptyNetworkAuditSummary,
    type NetworkAuditEventLike,
    type NetworkAuditFilter,
    type NetworkAuditRecentResponseLike,
    type NetworkAuditRpc,
    type NetworkAuditSummaryLike,
    type NetworkAuditTab,
} from "./networkaudit-types";

const PollIntervalMs = 1000;
const DefaultLimit = 100;

type NetworkAuditRpcWithMock = NetworkAuditRpc & {
    mockClient?: {
        mockWshRpcCall?: (client: unknown, command: string, data: unknown, opts?: unknown) => Promise<unknown>;
    };
};

export class NetworkAuditViewModel implements ViewModel {
    viewType = "networkaudit";
    blockId: string;
    env: WaveEnv;

    viewIcon = jotai.atom<string>("network-wired");
    viewName = jotai.atom<string>("Network Audit");
    noPadding = jotai.atom<boolean>(true);
    viewComponent = NetworkAuditView as ViewComponent;

    activeTabAtom = jotai.atom<NetworkAuditTab>("network");
    queryAtom = jotai.atom<string>("");
    typeFilterAtom = jotai.atom<string>("");
    scopeFilterAtom = jotai.atom<string>("app-owned");
    correlationIdFilterAtom = jotai.atom<string>("");
    selectedIdAtom = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    autoScrollAtom = jotai.atom<boolean>(true);
    loadingAtom = jotai.atom<boolean>(false);
    errorAtom = jotai.atom<string>(null) as jotai.PrimitiveAtom<string>;
    responseAtom = jotai.atom<NetworkAuditRecentResponseLike>(EmptyNetworkAuditResponse);
    recordingAtom = jotai.atom<boolean>(false);

    filteredEventsAtom = jotai.atom((get) => {
        const response = get(this.responseAtom);
        const filter: NetworkAuditFilter = {
            tab: get(this.activeTabAtom),
            query: get(this.queryAtom),
            type: get(this.typeFilterAtom),
            correlationid: get(this.correlationIdFilterAtom),
        };
        return filterEvents(sortEventsNewestFirst(response.events ?? []), filter);
    });

    selectedEventAtom = jotai.atom<NetworkAuditEventLike>((get) => {
        const selectedId = get(this.selectedIdAtom);
        if (selectedId == null) return null;
        return (get(this.responseAtom).events ?? []).find((event) => event.id === selectedId) ?? null;
    });

    disposed = false;
    private fetchEpoch = 0;
    private pollTimer: number = null;
    private networkAuditUpdateUnsub: (() => void) = null;

    constructor({ blockId, waveEnv }: ViewModelInitType) {
        this.blockId = blockId;
        this.env = waveEnv;
        const initialTab = globalStore.get(waveEnv.getBlockMetaKeyAtom(blockId, "networkaudit:tab"));
        if (initialTab === "network" || initialTab === "local") {
            globalStore.set(this.activeTabAtom, initialTab);
        }
        this.networkAuditUpdateUnsub = waveEventSubscribeSingle({
            eventType: "networkaudit:update",
            handler: (event) => {
                if (event.data != null) {
                    this.applySummary(event.data);
                }
                void this.refresh();
            },
        });
    }

    async refresh(): Promise<void> {
        if (this.disposed) return;
        const epoch = ++this.fetchEpoch;
        globalStore.set(this.loadingAtom, true);
        globalStore.set(this.errorAtom, null);

        try {
            const response = normalizeResponse(
                await this.callNetworkAuditRecent({
                    kind: globalStore.get(this.activeTabAtom),
                    query: blankToUndefined(globalStore.get(this.queryAtom)),
                    type: blankToUndefined(globalStore.get(this.typeFilterAtom)),
                    correlationid: blankToUndefined(globalStore.get(this.correlationIdFilterAtom)),
                    start: 0,
                    limit: DefaultLimit,
                })
            );
            if (!this.isCurrentEpoch(epoch)) return;
            globalStore.set(this.responseAtom, response);
            globalStore.set(this.recordingAtom, response.summary.recording);
            globalStore.set(this.loadingAtom, false);
        } catch (e) {
            if (!this.isCurrentEpoch(epoch)) return;
            globalStore.set(this.loadingAtom, false);
            globalStore.set(this.errorAtom, String(e));
        }
    }

    async start(): Promise<void> {
        const summary = await this.callNetworkAuditConfig({ recording: true });
        this.applySummary(summary);
        await this.refresh();
    }

    async pause(): Promise<void> {
        const summary = await this.callNetworkAuditConfig({ recording: false });
        this.applySummary(summary);
        await this.refresh();
    }

    async clear(): Promise<void> {
        const summary = await this.callNetworkAuditClear();
        const response = normalizeResponse({ ...EmptyNetworkAuditResponse, summary });
        globalStore.set(this.responseAtom, response);
        globalStore.set(this.recordingAtom, response.summary.recording);
        globalStore.set(this.selectedIdAtom, null);
    }

    setActiveTab(tab: NetworkAuditTab): void {
        globalStore.set(this.activeTabAtom, tab);
        const selected = this.getSelectedEvent();
        if (selected != null && selected.kind !== tab) {
            globalStore.set(this.selectedIdAtom, null);
        }
    }

    setQuery(query: string): void {
        globalStore.set(this.queryAtom, query);
    }

    setTypeFilter(type: string): void {
        globalStore.set(this.typeFilterAtom, type);
    }

    setScopeFilter(scope: string): void {
        globalStore.set(this.scopeFilterAtom, scope);
        if (scope !== "related") {
            globalStore.set(this.correlationIdFilterAtom, "");
        }
    }

    setAutoScroll(enabled: boolean): void {
        globalStore.set(this.autoScrollAtom, enabled);
    }

    selectEvent(id: string): void {
        globalStore.set(this.selectedIdAtom, id);
    }

    openRelated(): void {
        const selected = this.getSelectedEvent();
        if (!selected?.correlationid) return;
        globalStore.set(this.correlationIdFilterAtom, selected.correlationid);
        globalStore.set(this.scopeFilterAtom, "related");
        globalStore.set(this.queryAtom, "");
    }

    clearRelatedFilter(): void {
        globalStore.set(this.correlationIdFilterAtom, "");
    }

    copySummaryText(): string {
        const selected = this.getSelectedEvent();
        return selected == null ? "" : formatEventSummary(selected);
    }

    copyRawJsonText(): string {
        const selected = this.getSelectedEvent();
        return selected == null ? "" : JSON.stringify(selected, null, 2);
    }

    sendSelectionToChatText(): string {
        const selected = this.getSelectedEvent();
        return selected == null ? "" : formatEventForChat(selected);
    }

    sendSelectionToChat(): void {
        const text = this.sendSelectionToChatText();
        if (!text) return;
        const model = WaveAIModel.getInstance?.();
        model?.appendText?.(text, true, { scrollToBottom: true });
    }

    startPolling(): void {
        if (this.pollTimer != null || this.disposed) return;
        const tick = () => {
            if (this.disposed) return;
            this.refresh().finally(() => {
                if (!this.disposed) {
                    this.pollTimer = window.setTimeout(tick, PollIntervalMs);
                }
            });
        };
        tick();
    }

    stopPolling(): void {
        if (this.pollTimer == null) return;
        window.clearTimeout(this.pollTimer);
        this.pollTimer = null;
    }

    dispose(): void {
        this.disposed = true;
        this.stopPolling();
        this.networkAuditUpdateUnsub?.();
        this.networkAuditUpdateUnsub = null;
    }

    private getSelectedEvent(): NetworkAuditEventLike {
        return globalStore.get(this.selectedEventAtom);
    }

    private isCurrentEpoch(epoch: number): boolean {
        return !this.disposed && this.fetchEpoch === epoch;
    }

    private applySummary(summary: NetworkAuditSummaryLike): void {
        const normalized = normalizeSummary(summary);
        globalStore.set(this.recordingAtom, normalized.recording);
        const response = globalStore.get(this.responseAtom);
        globalStore.set(this.responseAtom, normalizeResponse({ ...response, summary: normalized }));
    }

    private async callNetworkAuditRecent(data: Parameters<NonNullable<NetworkAuditRpc["NetworkAuditRecentCommand"]>>[1]) {
        const rpc = this.env.rpc as unknown as NetworkAuditRpcWithMock;
        if (rpc.NetworkAuditRecentCommand != null) {
            return rpc.NetworkAuditRecentCommand(TabRpcClient, data);
        }
        return this.callMockOrThrow("networkauditrecent", data);
    }

    private async callNetworkAuditConfig(data: { recording?: boolean }) {
        const rpc = this.env.rpc as unknown as NetworkAuditRpcWithMock;
        if (rpc.NetworkAuditConfigCommand != null) {
            return rpc.NetworkAuditConfigCommand(TabRpcClient, data);
        }
        return this.callMockOrThrow("networkauditconfig", data) as Promise<NetworkAuditSummaryLike>;
    }

    private async callNetworkAuditClear() {
        const rpc = this.env.rpc as unknown as NetworkAuditRpcWithMock;
        if (rpc.NetworkAuditClearCommand != null) {
            return rpc.NetworkAuditClearCommand(TabRpcClient);
        }
        return this.callMockOrThrow("networkauditclear", null) as Promise<NetworkAuditSummaryLike>;
    }

    private async callMockOrThrow(command: string, data: unknown): Promise<any> {
        const rpc = this.env.rpc as unknown as NetworkAuditRpcWithMock;
        if (rpc.mockClient?.mockWshRpcCall != null) {
            return rpc.mockClient.mockWshRpcCall(TabRpcClient, command, data);
        }
        throw new Error("Network Audit RPC is not available");
    }
}

function normalizeResponse(response: Partial<NetworkAuditRecentResponseLike>): NetworkAuditRecentResponseLike {
    const events = response?.events ?? [];
    const summary = normalizeSummary(response?.summary);
    return {
        events,
        summary,
        totalcount: response?.totalcount ?? events.length,
        filteredcount: response?.filteredcount ?? events.length,
        start: response?.start ?? 0,
        limit: response?.limit ?? DefaultLimit,
    };
}

function normalizeSummary(summary?: Partial<NetworkAuditSummaryLike>): NetworkAuditSummaryLike {
    return {
        ...EmptyNetworkAuditSummary,
        ...(summary ?? {}),
        recording: summary?.recording ?? false,
    };
}

function blankToUndefined(value: string): string | undefined {
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
}
