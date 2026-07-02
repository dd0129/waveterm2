// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { getApi } from "@/store/global";
import { cn } from "@/util/util";
import { memo, useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { AgentHubPanel } from "./agent-hub-panel";
import { calcCardWidth, MinCardWidth } from "./agent-hub-popover-size";

// Transparent gutter around the card so the card's large drop-shadow is not clipped at the
// frameless window edge. The window is sized to card + 2*gutter (see initAgentHub / emain-tray).
const PopoverGutter = 28;
const ResizeReportThresholdPx = 2;

// Canvas measurement avoids layout dependency (no resize feedback loop).
// Sampling the first task element's computed font is sufficient — all task rows share the same CSS.
function measureTaskTextWidths(taskEls: NodeListOf<Element>): number[] {
    if (taskEls.length === 0) {
        return [];
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (ctx == null) {
        return [];
    }
    const style = getComputedStyle(taskEls[0]);
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;

    return Array.from(taskEls).map((el) => ctx.measureText(el.textContent ?? "").width);
}

export const AgentHubPopoverRoot = memo(() => {
    const cardRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    // cardWidth drives the inline style; starts at the default minimum so the first paint
    // is already a stable width before any measurements complete.
    const [cardWidth, setCardWidth] = useState(MinCardWidth);
    // Tracks the last dimensions sent to the main process. Running agents update content every
    // second, firing ResizeObserver continuously — skip agentHubResize when nothing changed to
    // avoid unnecessary cross-process setBounds calls.
    const lastReportedDims = useRef<{ width: number; height: number } | null>(null);

    useEffect(() => {
        const card = cardRef.current;
        const content = contentRef.current;
        if (card == null || content == null) {
            return;
        }

        const report = () => {
            const taskEls = card.querySelectorAll<Element>(".agent-hub-task");
            const textWidths = measureTaskTextWidths(taskEls);

            // chrome is derived from a live element so it stays accurate if CSS ever changes;
            // it is width-independent (fixed-size columns only), so reading it here does not
            // form a resize feedback loop.
            let chrome = 0;
            if (taskEls.length > 0) {
                // taskEl lives inside the scrollable card; use offsetWidth for a reliable measure
                // that is not affected by any CSS transforms applied to the card during animation.
                const taskElWidth = (taskEls[0] as HTMLElement).offsetWidth;
                const cardOffsetWidth = card.offsetWidth;
                chrome = Math.max(0, cardOffsetWidth - taskElWidth);
            }

            const newCardWidth = calcCardWidth(textWidths, chrome);
            setCardWidth(newCardWidth);

            // card.scrollHeight is content-intrinsic: immune to the card's max-height cap and not
            // artificially floored. positionPopover (main process) clamps to the display work area.
            // We observe the INNER content wrapper (not the card) so ResizeObserver keeps firing
            // even after content grows past the card's max-height — otherwise the capped card
            // stops emitting resizes and the window would freeze at a stale height.
            const height = card.scrollHeight;
            const ipcWidth = newCardWidth + PopoverGutter * 2;
            const ipcHeight = height + PopoverGutter * 2;
            const last = lastReportedDims.current;
            if (
                last == null ||
                Math.abs(last.width - ipcWidth) >= ResizeReportThresholdPx ||
                Math.abs(last.height - ipcHeight) >= ResizeReportThresholdPx
            ) {
                lastReportedDims.current = { width: ipcWidth, height: ipcHeight };
                getApi().agentHubResize({ width: ipcWidth, height: ipcHeight });
            }
        };

        let cancelled = false;
        report();
        const rafId = requestAnimationFrame(report);
        const ro = new ResizeObserver(report);
        ro.observe(content);

        // Re-measure after fonts load — canvas metrics are wrong if fonts are not yet available.
        document.fonts.ready.then(() => { if (!cancelled) report(); });

        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            ro.disconnect();
        };
    }, []);

    // Clicking an agent row routes focus to the owning block server-side (model.jumpToBlock). From
    // this detached popover that also means raising the main window to the front and dismissing the
    // dropdown. Approval-card buttons stay inside the popover, so only row clicks are intercepted.
    const onClickCapture = (e: ReactMouseEvent) => {
        if ((e.target as HTMLElement).closest(".agent-hub-row") != null) {
            getApi().agentHubFocusMain();
        }
    };

    return (
        <div
            className="agent-hub-popover-shell flex items-start justify-center w-screen h-screen overflow-hidden bg-transparent"
            style={{ padding: PopoverGutter }}
            onClickCapture={onClickCapture}
        >
            <div
                ref={cardRef}
                className={cn(
                    "agent-hub-popover-card",
                    "max-h-[calc(100vh-56px)] overflow-y-auto scrollbar-hide-until-hover",
                    "bg-gradient-to-b from-[#0c0f15] to-[#090b10]",
                    "border border-[rgba(255,255,255,0.14)] rounded-[18px]",
                    "shadow-[0_26px_70px_rgba(0,0,0,0.6),0_2px_0_rgba(255,255,255,0.04)_inset]"
                )}
                style={{ width: cardWidth }}
            >
                <div ref={contentRef}>
                    <AgentHubPanel />
                </div>
            </div>
        </div>
    );
});
AgentHubPopoverRoot.displayName = "AgentHubPopoverRoot";
