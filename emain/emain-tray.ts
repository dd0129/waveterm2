// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { ClientService } from "@/app/store/services";
import { fireAndForget } from "../frontend/util/util";
import { randomUUID } from "crypto";
import { BrowserWindow, ipcMain, nativeImage, screen, Tray } from "electron";
import fs from "fs";
import path from "path";
import { getElectronAppBasePath, isDevVite, unamePlatform } from "./emain-platform";
import { focusedWaveWindow, getAllWaveWindows } from "./emain-window";

// Initial BrowserWindow width used at creation time. The renderer reports its measured desired
// width via agenthub-resize and positionPopover accepts any width, so this is only the pre-show
// default (470 card + 2*28 gutter = 526).
const PopoverWindowWidth = 526;
const InitialPopoverHeight = 220;
// Small gap so the card top is not flush against the menu bar.
const PopoverGap = 4;
// On click, the window may have just hidden itself via blur (clicking the tray blurs the popover).
// Within this window we treat the click as "dismiss" rather than reopening immediately.
const BlurReopenGuardMs = 250;

export type AgentHubWindow = BrowserWindow & {
    agentHubId: string;
    savedInitOpts: AgentHubInitOpts;
};

let tray: Tray | null = null;
let popoverWindow: AgentHubWindow | null = null;
let lastTrayBounds: Electron.Rectangle | null = null;
let lastBlurHideTs = 0;
// The main window mirrors its AgentHubModel state here; cached so a freshly-shown (or freshly
// reloaded) popover can be hydrated immediately without waiting for the next main-window push.
let latestAgentHubState: AgentHubStateMsg | null = null;
// Only repaint the menu-bar title when the counts actually change — push-state fires several
// times/sec during active sessions.
let lastTrayActiveCount = -1;
let lastTrayWaitingCount = -1;

// ANSI escapes — tray.setTitle renders these as colored text in the macOS menu bar (only the
// standard 8 ANSI colors are supported there; red is the reliable high-contrast "needs you" signal).
const TrayRedBold = "\x1b[1;31m";
const TrayReset = "\x1b[0m";

// Surface agent status on the menu-bar tray so the user sees, without opening the dropdown, how many
// agents are active and — in bold red — when one is waiting for them (approval). Idle = plain icon.
function updateTrayStatus(activeCount: number, waitingCount: number): void {
    if (tray == null) {
        return;
    }
    if (activeCount === lastTrayActiveCount && waitingCount === lastTrayWaitingCount) {
        return;
    }
    lastTrayActiveCount = activeCount;
    lastTrayWaitingCount = waitingCount;
    if (activeCount === 0) {
        tray.setTitle("");
        tray.setToolTip("Agent Hub");
        return;
    }
    if (waitingCount > 0) {
        tray.setTitle(`${TrayRedBold} ${activeCount}${TrayReset}`);
        tray.setToolTip(`${waitingCount} 个待审批 · ${activeCount} 个运行中`);
        return;
    }
    tray.setTitle(` ${activeCount}`);
    tray.setToolTip(`${activeCount} 个运行中`);
}

export function getAgentHubWindowByWebContentsId(webContentsId: number): AgentHubWindow | null {
    if (popoverWindow != null && !popoverWindow.isDestroyed() && popoverWindow.webContents.id === webContentsId) {
        return popoverWindow;
    }
    return null;
}

function loadTrayIcon(): Electron.NativeImage {
    // base path resolves to <app.asar>/dist in the package, where the bundled logos live under
    // frontend/logos (see asar layout). Read bytes via fs (reliably asar-aware) + createFromBuffer
    // rather than createFromPath, which has historically been flaky reading from inside an asar.
    const candidates = [
        path.join(getElectronAppBasePath(), "frontend", "logos", "wave-logo-dark.png"),
        path.join(getElectronAppBasePath(), "frontend", "logos", "wave-logo.png"),
        path.join(getElectronAppBasePath(), "public", "logos", "wave-logo-dark.png"),
    ];
    for (const candidate of candidates) {
        try {
            const buf = fs.readFileSync(candidate);
            const img = nativeImage.createFromBuffer(buf);
            if (!img.isEmpty()) {
                return img.resize({ width: 18, height: 18 });
            }
        } catch {
            // try next candidate
        }
    }
    return nativeImage.createEmpty();
}

function positionPopover(width: number, height: number) {
    if (popoverWindow == null || popoverWindow.isDestroyed() || lastTrayBounds == null) {
        return;
    }
    const trayCenter = lastTrayBounds.x + lastTrayBounds.width / 2;
    const display = screen.getDisplayNearestPoint({ x: Math.round(trayCenter), y: Math.round(lastTrayBounds.y) });
    const wa = display.workArea;
    let x = Math.round(trayCenter - width / 2);
    if (x + width > wa.x + wa.width) {
        x = wa.x + wa.width - width - 4;
    }
    if (x < wa.x) {
        x = wa.x + 4;
    }
    const y = Math.round(lastTrayBounds.y + lastTrayBounds.height + PopoverGap);
    // Clamp so the window bottom never runs past the work-area bottom: account for the window top y
    // (it starts below the menu-bar tray) and the display's wa.y, not just wa.height.
    const clampedHeight = Math.min(height, wa.y + wa.height - y - 8);
    popoverWindow.setBounds({ x, y, width, height: clampedHeight });
}

async function createPopoverWindow(): Promise<AgentHubWindow> {
    const clientData = await ClientService.GetClientData();
    const clientId = clientData?.oid;
    const agentHubId = randomUUID();
    const windowId = randomUUID();

    const win = new BrowserWindow({
        width: PopoverWindowWidth,
        height: InitialPopoverHeight,
        show: false,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        backgroundColor: "#00000000",
        webPreferences: {
            preload: path.join(getElectronAppBasePath(), "preload", "index.cjs"),
            backgroundThrottling: false,
        },
    }) as AgentHubWindow;

    // skipTransformProcessType is REQUIRED: without it, setVisibleOnAllWorkspaces({visibleOnFullScreen})
    // internally calls Electron's DockHide() (TransformProcessType -> UIElement), demoting the WHOLE app
    // to a macOS accessory — no Dock icon, absent from Cmd+Tab. We only want this hidden popover to float
    // over fullscreen, not to change the app's process type.
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });

    const initOpts: AgentHubInitOpts = { agentHubId, clientId, windowId };
    win.agentHubId = agentHubId;
    win.savedInitOpts = initOpts;
    // Register before loadFile: the renderer's fonts.ready -> set-window-init-status("ready") IPC can
    // arrive mid-await, and the main-process handler resolves the sender via the module-level
    // popoverWindow. If it is still null, agenthub-init is never sent and the panel never inits.
    popoverWindow = win;

    win.on("blur", () => {
        if (win.isVisible()) {
            win.hide();
            lastBlurHideTs = Date.now();
        }
    });
    win.on("closed", () => {
        if (popoverWindow === win) {
            popoverWindow = null;
        }
    });

    if (isDevVite) {
        await win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/index.html`);
    } else {
        await win.loadFile(path.join(getElectronAppBasePath(), "frontend", "index.html"));
    }
    return win;
}

async function togglePopover(bounds: Electron.Rectangle) {
    lastTrayBounds = bounds;
    if (popoverWindow == null || popoverWindow.isDestroyed()) {
        popoverWindow = await createPopoverWindow();
    }
    if (popoverWindow.isVisible()) {
        popoverWindow.hide();
        return;
    }
    if (Date.now() - lastBlurHideTs < BlurReopenGuardMs) {
        return;
    }
    const bw = popoverWindow.getBounds();
    positionPopover(bw.width, bw.height);
    if (latestAgentHubState != null) {
        popoverWindow.webContents.send("agenthub-state", latestAgentHubState);
    }
    popoverWindow.webContents.send("agenthub-refresh");
    popoverWindow.show();
    popoverWindow.focus();
}

function registerAgentHubIpc() {
    ipcMain.on("agenthub-resize", (event, dims: { width: number; height: number }) => {
        const win = getAgentHubWindowByWebContentsId(event.sender.id);
        if (win == null) {
            return;
        }
        const width = Math.max(100, Math.round(dims.width));
        const height = Math.max(80, Math.round(dims.height));
        if (win.isVisible()) {
            positionPopover(width, height);
            return;
        }
        const cur = win.getBounds();
        win.setBounds({ x: cur.x, y: cur.y, width, height });
    });

    ipcMain.on("agenthub-focus-main", () => {
        const win = focusedWaveWindow ?? getAllWaveWindows()[0];
        if (win != null && !win.isDestroyed()) {
            win.show();
            win.focus();
        }
        if (popoverWindow != null && popoverWindow.isVisible()) {
            popoverWindow.hide();
        }
    });

    ipcMain.on("agenthub-push-state", (_event, state: AgentHubStateMsg) => {
        latestAgentHubState = state;
        const agents = state?.agents ? Object.values(state.agents) : [];
        const activeCount = agents.filter(
            (a) => a.status === "running" || a.status === "waiting-input" || a.status === "waiting-approval"
        ).length;
        const waitingCount = agents.filter((a) => a.status === "waiting-approval").length;
        console.log(`[agenthub] push-state received: ${agents.length} agents`);
        updateTrayStatus(activeCount, waitingCount);
        if (popoverWindow != null && !popoverWindow.isDestroyed()) {
            popoverWindow.webContents.send("agenthub-state", state);
        }
    });
}

export async function createAgentHubTray() {
    if (tray != null) {
        return;
    }
    const icon = loadTrayIcon();
    tray = new Tray(icon);
    tray.setToolTip("Agent Hub");
    tray.on("click", (_event, bounds) => {
        fireAndForget(() => togglePopover(bounds));
    });
    if (unamePlatform === "darwin") {
        tray.on("right-click", (_event, bounds) => {
            fireAndForget(() => togglePopover(bounds));
        });
    }
    registerAgentHubIpc();
    // Pre-warm the popover so the first open is instant and already shows live agents
    // (the renderer subscribes to agent:status as soon as it mounts).
    popoverWindow = await createPopoverWindow();
}
