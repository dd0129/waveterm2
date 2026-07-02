// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRegisterGlobalWebviewKeys = vi.fn();

beforeEach(() => {
    vi.resetModules();
    mockRegisterGlobalWebviewKeys.mockReset();

    vi.doMock("@/app/aipanel/waveai-model", () => ({
        WaveAIModel: {
            getInstance: vi.fn(() => ({
                focusInput: vi.fn(),
            })),
        },
    }));
    vi.doMock("@/app/store/focusManager", () => ({
        FocusManager: {
            getInstance: vi.fn(() => ({
                getFocusType: vi.fn(() => "block"),
                requestWaveAIFocus: vi.fn(),
                requestNodeFocus: vi.fn(),
                refocusNode: vi.fn(),
            })),
        },
    }));
    vi.doMock("@/app/store/global", () => ({
        atoms: {
            controlShiftDelayAtom: {},
            fullConfigAtom: {},
            modalOpen: {},
            staticTabId: {},
            workspace: {},
        },
        createBlock: vi.fn(),
        createBlockSplitHorizontally: vi.fn(),
        createBlockSplitVertically: vi.fn(),
        createTab: vi.fn(),
        getAllBlockComponentModels: vi.fn(() => []),
        getApi: vi.fn(() => ({
            onControlShiftStateUpdate: vi.fn(),
            onReinjectKey: vi.fn(),
            registerGlobalWebviewKeys: mockRegisterGlobalWebviewKeys,
            setKeyboardChordMode: vi.fn(),
            setActiveTab: vi.fn(),
        })),
        getBlockComponentModel: vi.fn(() => ({ viewModel: {} })),
        getFocusedBlockId: vi.fn(),
        getSettingsKeyAtom: vi.fn((key: string) => ({ key })),
        globalStore: {
            get: vi.fn(),
            set: vi.fn(),
        },
        recordTEvent: vi.fn(),
        refocusNode: vi.fn(),
        replaceBlock: vi.fn(),
        WOS: {
            getWaveObjectAtom: vi.fn((oref: string) => ({ oref })),
            makeORef: vi.fn((type: string, id: string) => `${type}:${id}`),
        },
    }));
    vi.doMock("@/app/store/tab-model", () => ({
        getActiveTabModel: vi.fn(() => null),
    }));
    vi.doMock("@/app/workspace/workspace-layout-model", () => ({
        WorkspaceLayoutModel: {
            getInstance: vi.fn(() => ({
                getAIPanelVisible: vi.fn(() => false),
                setAIPanelVisible: vi.fn(),
            })),
        },
    }));
    vi.doMock("@/layout/index", () => ({
        deleteLayoutModelForTab: vi.fn(),
        getLayoutModelForStaticTab: vi.fn(() => ({
            closeFocusedNode: vi.fn(),
            closeNode: vi.fn(),
            focusedNode: {},
            focusFirstNode: vi.fn(),
            getNodeByBlockId: vi.fn(),
            magnifyNodeToggle: vi.fn(),
            numLeafs: {},
            switchNodeFocusByBlockNum: vi.fn(),
            switchNodeFocusInDirection: vi.fn(() => ({})),
        })),
        NavigateDirection: {
            Down: "Down",
            Left: "Left",
            Right: "Right",
            Up: "Up",
        },
    }));
    vi.doMock("@/util/platformutil", () => ({
        isWindows: vi.fn(() => false),
    }));
    vi.doMock("@/util/sharedconst", () => ({
        CHORD_TIMEOUT: 1000,
    }));
    vi.doMock("@/util/util", () => ({
        fireAndForget: vi.fn((fn: any) => fn?.()),
    }));
    vi.doMock("./modalmodel", () => ({
        modalsModel: {
            hasOpenModals: vi.fn(() => false),
            popModal: vi.fn(),
            pushModal: vi.fn(),
        },
    }));
    vi.doMock("./windowtype", () => ({
        isBuilderWindow: vi.fn(() => false),
        isTabWindow: vi.fn(() => true),
    }));
});

describe("registerGlobalKeys", () => {
    it("registers Chrome-style macOS tab switching aliases", async () => {
        const { registerGlobalKeys } = await import("./keymodel");

        registerGlobalKeys();

        expect(mockRegisterGlobalWebviewKeys).toHaveBeenCalledWith(
            expect.arrayContaining(["Cmd:Option:ArrowLeft", "Cmd:Option:ArrowRight"])
        );
    });
});
