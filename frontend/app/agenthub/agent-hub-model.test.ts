// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import * as jotai from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let mockSubscribeHandler: ((event: WaveEvent & { event: "agent:status" }) => void) | null = null;
let mockBlockcloseHandler: ((event: WaveEvent) => void) | null = null;
const mockUnsubscribe = vi.fn();
const mockRefocusNode = vi.fn();
const mockAgentFocusToBlock = vi.fn();
const mockGetNodeByBlockId = vi.fn();

const mockStore = {
    get: vi.fn((atom: any) => atom._init),
    set: vi.fn(),
};

beforeEach(() => {
    vi.resetModules();
    mockSubscribeHandler = null;
    mockBlockcloseHandler = null;
    mockUnsubscribe.mockReset();
    mockRefocusNode.mockReset();
    mockAgentFocusToBlock.mockReset();
    mockGetNodeByBlockId.mockReset();
    mockStore.get.mockReset();
    mockStore.set.mockReset();

    vi.doMock("@/app/store/wps", () => ({
        waveEventSubscribeSingle: vi.fn((sub: any) => {
            if (sub.eventType === "agent:status") mockSubscribeHandler = sub.handler;
            if (sub.eventType === "blockclose") mockBlockcloseHandler = sub.handler;
            return mockUnsubscribe;
        }),
    }));
    vi.doMock("@/app/store/global", () => ({
        refocusNode: mockRefocusNode,
        agentFocusToBlock: mockAgentFocusToBlock,
    }));
    vi.doMock("@/layout/index", () => ({
        getLayoutModelForStaticTab: vi.fn(() => ({
            getNodeByBlockId: mockGetNodeByBlockId,
        })),
    }));
    vi.doMock("@/app/store/jotaiStore", () => ({
        globalStore: mockStore,
    }));
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("AgentHubModel", () => {
    it("is a singleton — getInstance returns the same instance", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const a = AgentHubModel.getInstance();
        const b = AgentHubModel.getInstance();
        expect(a).toBe(b);
        AgentHubModel.resetInstance();
    });

    it("subscribes to agent:status with allscopes on construction", async () => {
        const { waveEventSubscribeSingle } = await import("@/app/store/wps");
        const { AgentHubModel } = await import("./agent-hub-model");
        AgentHubModel.getInstance();
        expect(waveEventSubscribeSingle).toHaveBeenCalledWith(
            expect.objectContaining({ eventType: "agent:status" })
        );
        const arg = (waveEventSubscribeSingle as any).mock.calls[0][0];
        expect(arg.eventType).toBe("agent:status");
        expect(arg.scope).toBeUndefined();
        AgentHubModel.resetInstance();
    });

    it("stores running entry in agentsAtom on agent:status event", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        const runningData: AgentStatusData = {
            blockid: "blk-001",
            status: "running",
            agent: "claude",
            task: "fix auth bug",
            ts: 1000,
        };
        mockSubscribeHandler!({ event: "agent:status", data: runningData } as any);
        const calls = mockStore.set.mock.calls;
        const setCall = calls.find((c) => c[0] === model.agentsAtom);
        expect(setCall).toBeTruthy();
        const newRecord: Record<string, AgentStatusData> = setCall![1];
        expect(newRecord["blk-001"]).toEqual(runningData);
        AgentHubModel.resetInstance();
    });

    it("removes blockid from agentsAtom when status is idle", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        mockStore.get.mockReturnValue({ "blk-001": { blockid: "blk-001", status: "running" } });
        const idleData: AgentStatusData = { blockid: "blk-001", status: "idle", ts: 2000 };
        mockSubscribeHandler!({ event: "agent:status", data: idleData } as any);
        const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.agentsAtom);
        expect(setCall).toBeTruthy();
        expect(setCall![1]["blk-001"]).toBeUndefined();
        AgentHubModel.resetInstance();
    });

    it("activeCountAtom returns count of running + waiting entries", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        const record: Record<string, AgentStatusData> = {
            a: { blockid: "a", status: "running" },
            b: { blockid: "b", status: "waiting-approval" },
            c: { blockid: "c", status: "done" },
            d: { blockid: "d", status: "idle" },
        };
        const store = jotai.createStore();
        store.set(model.agentsAtom, record);
        expect(store.get(model.activeCountAtom)).toBe(2);
        AgentHubModel.resetInstance();
    });

    it("waitingApprovalCountAtom counts only waiting-approval entries", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        const record: Record<string, AgentStatusData> = {
            a: { blockid: "a", status: "waiting-approval" },
            b: { blockid: "b", status: "waiting-approval" },
            c: { blockid: "c", status: "running" },
            d: { blockid: "d", status: "done" },
        };
        const store = jotai.createStore();
        store.set(model.agentsAtom, record);
        expect(store.get(model.waitingApprovalCountAtom)).toBe(2);
        AgentHubModel.resetInstance();
    });

    it("agentListAtom excludes idle and sorts by ts descending (missing ts last)", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        const record: Record<string, AgentStatusData> = {
            a: { blockid: "a", status: "running", ts: 100 },
            b: { blockid: "b", status: "waiting-approval", ts: 300 },
            c: { blockid: "c", status: "done" },
            d: { blockid: "d", status: "idle", ts: 500 },
        };
        const store = jotai.createStore();
        store.set(model.agentsAtom, record);
        const list = store.get(model.agentListAtom);
        expect(list.map((a) => a.blockid)).toEqual(["b", "a", "c"]);
        AgentHubModel.resetInstance();
    });

    it("jumpToBlock calls refocusNode when block is on current tab", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        mockGetNodeByBlockId.mockReturnValue({ id: "node-42" });
        const model = AgentHubModel.getInstance();
        await model.jumpToBlock("blk-001");
        expect(mockRefocusNode).toHaveBeenCalledWith("blk-001");
        expect(mockAgentFocusToBlock).not.toHaveBeenCalled();
        AgentHubModel.resetInstance();
    });

    it("jumpToBlock calls agentFocusToBlock when block is on a different tab", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        mockGetNodeByBlockId.mockReturnValue(null);
        mockAgentFocusToBlock.mockResolvedValue(undefined);
        const model = AgentHubModel.getInstance();
        await model.jumpToBlock("blk-off-tab");
        expect(mockRefocusNode).not.toHaveBeenCalled();
        expect(mockAgentFocusToBlock).toHaveBeenCalledWith("blk-off-tab");
        AgentHubModel.resetInstance();
    });

    it("jumpToBlock logs error but does not throw when agentFocusToBlock rejects", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        mockGetNodeByBlockId.mockReturnValue(null);
        mockAgentFocusToBlock.mockRejectedValue(new Error("rpc error"));
        const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const model = AgentHubModel.getInstance();
        await expect(model.jumpToBlock("blk-off-tab")).resolves.toBeUndefined();
        expect(consoleSpy).toHaveBeenCalledWith(
            "[AgentHub] jumpToBlock cross-tab failed:",
            "blk-off-tab",
            expect.any(Error)
        );
        consoleSpy.mockRestore();
        AgentHubModel.resetInstance();
    });

    it("jumpToBlock removes the zombie entry when the block no longer exists", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        mockGetNodeByBlockId.mockReturnValue(null);
        mockAgentFocusToBlock.mockRejectedValue(new Error("no tab found for block blk-zombie"));
        mockStore.get.mockReturnValue({
            "blk-zombie": { blockid: "blk-zombie", status: "waiting-approval" },
            "blk-live": { blockid: "blk-live", status: "running" },
        });
        const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const model = AgentHubModel.getInstance();
        await model.jumpToBlock("blk-zombie");
        // the dead entry is dropped, the live one is preserved
        expect(mockStore.set).toHaveBeenCalledWith(model.agentsAtom, {
            "blk-live": { blockid: "blk-live", status: "running" },
        });
        consoleSpy.mockRestore();
        AgentHubModel.resetInstance();
    });

    it("cleanup() unsubscribes from all subscriptions", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        model.cleanup();
        expect(mockUnsubscribe).toHaveBeenCalledTimes(3);
        AgentHubModel.resetInstance();
    });

    it("removes entry when blockclose event fires for that blockid", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();

        mockStore.get.mockReturnValue({ "blk-001": { blockid: "blk-001", status: "running" } });
        mockBlockcloseHandler!({ event: "blockclose", data: "blk-001" } as any);

        const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.agentsAtom);
        expect(setCall).toBeTruthy();
        expect(setCall![1]["blk-001"]).toBeUndefined();
        AgentHubModel.resetInstance();
    });

    it("does not overwrite entry when incoming.ts < existing.ts", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        const existing: AgentStatusData = { blockid: "blk-001", status: "running", agent: "claude", task: "task A", ts: 2000 };
        mockStore.get.mockReturnValue({ "blk-001": existing });
        const older: AgentStatusData = { blockid: "blk-001", status: "done", agent: "claude", task: "task B", ts: 1000 };
        mockSubscribeHandler!({ event: "agent:status", data: older } as any);
        const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.agentsAtom);
        expect(setCall).toBeFalsy();
        AgentHubModel.resetInstance();
    });

    it("does overwrite entry when incoming.ts >= existing.ts", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        const existing: AgentStatusData = { blockid: "blk-002", status: "running", agent: "codex", task: "task X", ts: 1500 };
        mockStore.get.mockReturnValue({ "blk-002": existing });
        const newer: AgentStatusData = { blockid: "blk-002", status: "waiting-approval", agent: "codex", task: "task Y", ts: 2500 };
        mockSubscribeHandler!({ event: "agent:status", data: newer } as any);
        const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.agentsAtom);
        expect(setCall).toBeTruthy();
        const newRecord: Record<string, AgentStatusData> = setCall![1];
        expect(newRecord["blk-002"].ts).toBe(2500);
        expect(newRecord["blk-002"].task).toBe("task Y");
        AgentHubModel.resetInstance();
    });

    it("does not overwrite an active entry when only the heartbeat timestamp changed", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        const existing: AgentStatusData = {
            blockid: "blk-004",
            status: "running",
            agent: "codex",
            tool: "Running: npm test",
            task: "fix hub jitter",
            ts: 1500,
        };
        mockStore.get.mockReturnValue({ "blk-004": existing });
        const heartbeat: AgentStatusData = { ...existing, ts: 2500 };
        mockSubscribeHandler!({ event: "agent:status", data: heartbeat } as any);
        const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.agentsAtom);
        expect(setCall).toBeFalsy();
        AgentHubModel.resetInstance();
    });

    it("does overwrite entry when incoming.ts == existing.ts (equal allowed)", async () => {
        const { AgentHubModel } = await import("./agent-hub-model");
        const model = AgentHubModel.getInstance();
        const existing: AgentStatusData = { blockid: "blk-003", status: "running", agent: "claude", task: "old", ts: 1800 };
        mockStore.get.mockReturnValue({ "blk-003": existing });
        const sameTs: AgentStatusData = { blockid: "blk-003", status: "done", agent: "claude", task: "new", ts: 1800 };
        mockSubscribeHandler!({ event: "agent:status", data: sameTs } as any);
        const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.agentsAtom);
        expect(setCall).toBeTruthy();
        const newRecord: Record<string, AgentStatusData> = setCall![1];
        expect(newRecord["blk-003"].task).toBe("new");
        AgentHubModel.resetInstance();
    });
});
