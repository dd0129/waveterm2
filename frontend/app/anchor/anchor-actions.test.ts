// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";

const mockControllerInputCommand = vi.fn();
const mockJobControllerStartJobCommand = vi.fn();
const mockNotifyCommand = vi.fn();
const mockGetFocusedBlockId = vi.fn();
const mockGetBlockComponentModel = vi.fn();
const mockGlobalStoreGet = vi.fn();
const mockTabRpcClient = { client: "tab" };
const ExpectedAnchorCooldownScript =
    'ANCHOR_SKILL_DIR="${WAVETERM_ANCHOR_SKILL_DIR:?Set WAVETERM_ANCHOR_SKILL_DIR to the anchor skill directory}" && bash "$ANCHOR_SKILL_DIR/scripts/anchor_cooldown.sh"';
const ExpectedAnchorClearDryRunCommand =
    'ANCHOR_SKILL_DIR="${WAVETERM_ANCHOR_SKILL_DIR:?Set WAVETERM_ANCHOR_SKILL_DIR to the anchor skill directory}" && bash "$ANCHOR_SKILL_DIR/scripts/clear_traces.sh"';

beforeEach(() => {
    vi.resetModules();
    mockControllerInputCommand.mockReset();
    mockJobControllerStartJobCommand.mockReset();
    mockNotifyCommand.mockReset();
    mockGetFocusedBlockId.mockReset();
    mockGetBlockComponentModel.mockReset();
    mockGlobalStoreGet.mockReset();

    vi.doMock("@/app/store/wshclientapi", () => ({
        RpcApi: {
            ControllerInputCommand: mockControllerInputCommand,
            JobControllerStartJobCommand: mockJobControllerStartJobCommand,
            NotifyCommand: mockNotifyCommand,
        },
    }));
    vi.doMock("@/app/store/wshrpcutil", () => ({
        TabRpcClient: mockTabRpcClient,
    }));
    vi.doMock("@/app/store/global", () => ({
        getFocusedBlockId: mockGetFocusedBlockId,
        getBlockComponentModel: mockGetBlockComponentModel,
        globalStore: {
            get: mockGlobalStoreGet,
        },
    }));
    vi.doMock("@/util/util", () => ({
        stringToBase64: (input: string) => `b64:${input}`,
    }));
});

describe("anchor actions", () => {
    it("sends the primary prompt to the focused terminal and starts cooldown", async () => {
        const blockAtom = {};
        mockGetFocusedBlockId.mockReturnValue("block-1");
        mockGetBlockComponentModel.mockReturnValue({
            viewModel: {
                viewType: "term",
                blockAtom,
                isBasicTerm: vi.fn(() => true),
            },
        });
        mockGlobalStoreGet.mockReturnValue({ meta: { connection: "remote-dev" } });
        mockJobControllerStartJobCommand.mockResolvedValue("job-1");

        const { runAnchorAction } = await import("./anchor-actions");
        const result = await runAnchorAction("resist");

        expect(result).toEqual({
            action: "resist",
            sentToTerminal: true,
            cooldownStarted: true,
            notified: false,
        });
        expect(mockControllerInputCommand).toHaveBeenCalledWith(mockTabRpcClient, {
            blockid: "block-1",
            inputdata64: "b64:帮我扛一下\n",
        });
        expect(mockJobControllerStartJobCommand).toHaveBeenCalledWith(mockTabRpcClient, {
            connname: "remote-dev",
            jobkind: "task",
            cmd: "/bin/zsh",
            args: ["-lc", ExpectedAnchorCooldownScript],
            env: {},
            termsize: { rows: 24, cols: 80 },
        });
        expect(mockNotifyCommand).not.toHaveBeenCalled();
    });

    it("starts cooldown and shows a gentle notification when no terminal is focused", async () => {
        mockGetFocusedBlockId.mockReturnValue(null);
        mockJobControllerStartJobCommand.mockResolvedValue("job-1");

        const { runAnchorAction } = await import("./anchor-actions");
        const result = await runAnchorAction("resist");

        expect(result).toEqual({
            action: "resist",
            sentToTerminal: false,
            cooldownStarted: true,
            notified: true,
        });
        expect(mockControllerInputCommand).not.toHaveBeenCalled();
        expect(mockJobControllerStartJobCommand).toHaveBeenCalledWith(
            mockTabRpcClient,
            expect.objectContaining({
                connname: "local",
                args: ["-lc", ExpectedAnchorCooldownScript],
            })
        );
        expect(mockNotifyCommand).toHaveBeenCalledWith(mockTabRpcClient, {
            title: "Anchor",
            body: "没有可用的终端；已先启动冷静期。",
            silent: true,
        });
    });

    it("sends secondary prompts without starting cooldown", async () => {
        mockGetFocusedBlockId.mockReturnValue("block-1");
        mockGetBlockComponentModel.mockReturnValue({
            viewModel: {
                viewType: "term",
                isBasicTerm: vi.fn(() => true),
            },
        });

        const { runAnchorAction } = await import("./anchor-actions");
        const result = await runAnchorAction("examen");

        expect(result.sentToTerminal).toBe(true);
        expect(result.cooldownStarted).toBe(false);
        expect(mockControllerInputCommand).toHaveBeenCalledWith(mockTabRpcClient, {
            blockid: "block-1",
            inputdata64: "b64:省察\n",
        });
        expect(mockJobControllerStartJobCommand).not.toHaveBeenCalled();
    });

    it("runs clear traces in dry-run mode without --apply", async () => {
        mockJobControllerStartJobCommand.mockResolvedValue("job-1");

        const { runAnchorAction } = await import("./anchor-actions");
        const result = await runAnchorAction("clear-dry-run");

        expect(result).toEqual({
            action: "clear-dry-run",
            sentToTerminal: false,
            cooldownStarted: false,
            notified: false,
        });
        expect(mockControllerInputCommand).not.toHaveBeenCalled();
        expect(mockJobControllerStartJobCommand).toHaveBeenCalledWith(mockTabRpcClient, {
            connname: "local",
            jobkind: "task",
            cmd: "/bin/zsh",
            args: ["-lc", ExpectedAnchorClearDryRunCommand],
            env: {},
            termsize: { rows: 24, cols: 80 },
        });
        expect(mockJobControllerStartJobCommand.mock.calls[0][1].args.join(" ")).not.toContain("--apply");
    });
});
