// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { globalStore } from "@/app/store/jotaiStore";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { makeMockWaveEnv } from "@/preview/mock/mockwaveenv";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { formatEventForChat } from "./networkaudit-format";
import { NetworkAuditViewModel } from "./networkaudit-model";
import type { NetworkAuditEventLike, NetworkAuditRecentResponseLike } from "./networkaudit-types";

const wpsMock = vi.hoisted(() => ({
    networkAuditUpdateHandler: null as ((event: WaveEvent & { event: "networkaudit:update" }) => void) | null,
    unsubscribe: vi.fn(),
}));

vi.mock("@/app/store/wps", () => ({
    waveEventSubscribeSingle: vi.fn((subscription: any) => {
        if (subscription.eventType === "networkaudit:update") {
            wpsMock.networkAuditUpdateHandler = subscription.handler;
        }
        return wpsMock.unsubscribe;
    }),
}));

function makeResponse(events: NetworkAuditEventLike[], recording = false): NetworkAuditRecentResponseLike {
    return {
        events,
        summary: {
            recording,
            total: events.length,
            network: events.filter((event) => event.kind === "network").length,
            local: events.filter((event) => event.kind === "local").length,
            ringmax: 5000,
            previewbytes: 12 * 1024,
            lasteventts: events[0]?.ts,
        },
        totalcount: events.length,
        filteredcount: events.length,
        start: 0,
        limit: 100,
    };
}

function makeModel(rpc: Record<string, (...args: any[]) => Promise<any>>, meta: Partial<MetaType> = {}) {
    const blockId = "networkaudit-test-block";
    return new NetworkAuditViewModel({
        blockId,
        nodeModel: {} as any,
        tabModel: {} as any,
        waveEnv: makeMockWaveEnv({
            rpc: rpc as any,
            mockWaveObjs: {
                [`block:${blockId}`]: {
                    otype: "block",
                    oid: blockId,
                    version: 1,
                    meta: { view: "networkaudit", ...meta },
                } as any,
            },
        }),
    });
}

describe("NetworkAuditViewModel", () => {
    beforeEach(() => {
        wpsMock.networkAuditUpdateHandler = null;
        wpsMock.unsubscribe.mockReset();
        vi.mocked(waveEventSubscribeSingle).mockClear();
    });

    test("starts on the network tab with recording paused", () => {
        const model = makeModel({});

        expect(globalStore.get(model.activeTabAtom)).toBe("network");
        expect(globalStore.get(model.recordingAtom)).toBe(false);
        expect(globalStore.get(model.responseAtom).summary.recording).toBe(false);

        model.dispose();
    });

    test("uses the network audit tab block meta as the initial tab", () => {
        const model = makeModel({}, { "networkaudit:tab": "local" });

        expect(globalStore.get(model.activeTabAtom)).toBe("local");

        model.dispose();
    });

    test("refresh applies RPC summary recording state", async () => {
        const model = makeModel({
            NetworkAuditRecentCommand: async () => makeResponse([], true),
        });

        await model.refresh();

        expect(globalStore.get(model.recordingAtom)).toBe(true);

        model.dispose();
    });

    test("subscribes to networkaudit update events and refreshes immediately", async () => {
        const event: NetworkAuditEventLike = { id: "wps-event", ts: 30, kind: "network", type: "sse" };
        const rpc = {
            NetworkAuditRecentCommand: vi.fn(async () => makeResponse([event], true)),
        };
        const model = makeModel(rpc);

        expect(waveEventSubscribeSingle).toHaveBeenCalledWith(
            expect.objectContaining({ eventType: "networkaudit:update" })
        );
        expect(wpsMock.networkAuditUpdateHandler).toBeTruthy();

        wpsMock.networkAuditUpdateHandler!({
            event: "networkaudit:update",
            data: { recording: true, total: 1, network: 1, local: 0, ringmax: 5000, previewbytes: 12 * 1024 },
        } as any);
        await vi.waitFor(() => expect(rpc.NetworkAuditRecentCommand).toHaveBeenCalledTimes(1));
        await vi.waitFor(() => expect(globalStore.get(model.responseAtom).events).toEqual([event]));
        await vi.waitFor(() => expect(globalStore.get(model.recordingAtom)).toBe(true));

        model.dispose();
        expect(wpsMock.unsubscribe).toHaveBeenCalledTimes(1);
    });

    test("sendSelectionToChatText uses the chat formatter", () => {
        const selected: NetworkAuditEventLike = {
            id: "evt-chat",
            ts: 10,
            kind: "local",
            type: "shell",
            actor: "codex",
            target: "npm test",
            redactions: ["terminal input omitted"],
        };
        const model = makeModel({});
        globalStore.set(model.responseAtom, makeResponse([selected]));
        model.selectEvent(selected.id);

        expect(model.sendSelectionToChatText()).toBe(formatEventForChat(selected));

        model.dispose();
    });

    test("openRelated exposes and clears the correlation filter through scope state", () => {
        const selected: NetworkAuditEventLike = {
            id: "evt-related",
            ts: 10,
            kind: "network",
            type: "https",
            correlationid: "session:abc",
        };
        const model = makeModel({});
        globalStore.set(model.responseAtom, makeResponse([selected]));
        model.selectEvent(selected.id);

        model.openRelated();

        expect(globalStore.get(model.scopeFilterAtom)).toBe("related");
        expect(globalStore.get(model.correlationIdFilterAtom)).toBe("session:abc");

        model.setScopeFilter("app-owned");

        expect(globalStore.get(model.scopeFilterAtom)).toBe("app-owned");
        expect(globalStore.get(model.correlationIdFilterAtom)).toBe("");

        model.dispose();
    });

    test("stale refresh results do not overwrite newer data", async () => {
        let resolveOld: (value: NetworkAuditRecentResponseLike) => void;
        let resolveNew: (value: NetworkAuditRecentResponseLike) => void;
        const oldPromise = new Promise<NetworkAuditRecentResponseLike>((resolve) => {
            resolveOld = resolve;
        });
        const newPromise = new Promise<NetworkAuditRecentResponseLike>((resolve) => {
            resolveNew = resolve;
        });
        let callCount = 0;
        const model = makeModel({
            NetworkAuditRecentCommand: async () => {
                callCount++;
                return callCount === 1 ? oldPromise : newPromise;
            },
        });

        const oldRefresh = model.refresh();
        const newRefresh = model.refresh();
        const newEvent: NetworkAuditEventLike = { id: "new", ts: 20, kind: "network", type: "https" };
        const oldEvent: NetworkAuditEventLike = { id: "old", ts: 10, kind: "local", type: "shell" };

        resolveNew(makeResponse([newEvent], true));
        await newRefresh;
        resolveOld(makeResponse([oldEvent], false));
        await oldRefresh;

        expect(globalStore.get(model.responseAtom).events).toEqual([newEvent]);
        expect(globalStore.get(model.recordingAtom)).toBe(true);

        model.dispose();
    });
});
