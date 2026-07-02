// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { Popover, PopoverButton, PopoverContent } from "@/app/element/popover";
import { cn } from "@/util/util";
import { useAtomValue } from "jotai";
import { memo } from "react";
import type { CSSProperties } from "react";
import { AgentHubModel } from "./agent-hub-model";
import { AgentHubPanel } from "./agent-hub-panel";

export const AgentHubButton = memo(() => {
    const model = AgentHubModel.getInstance();
    const activeCount = useAtomValue(model.activeCountAtom);
    const waitingApprovalCount = useAtomValue(model.waitingApprovalCountAtom);

    return (
        <Popover placement="bottom-end" offset={8}>
            <PopoverButton
                className={cn(
                    "agent-hub-island inline-flex items-center gap-2 cursor-pointer select-none",
                    "bg-gradient-to-b from-[#171d28] to-[#0e131b]",
                    "border border-[rgba(255,255,255,0.14)] rounded-full",
                    "px-3.5 py-1.5 text-[#e9edf5]",
                    "shadow-[0_6px_22px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.05)]",
                    "hover:border-[rgba(46,230,197,0.4)] hover:-translate-y-px transition-all duration-[180ms]",
                    "[&.is-active]:border-[rgba(46,230,197,0.5)]",
                    // Suppress the global Button's green (--success-color) focus-visible outline: it
                    // clashes with the Hub's teal theme and its 2px offset gets clipped at the window's
                    // top edge. Open state is already conveyed by the active border + flipped chevron.
                    "focus:outline-none! focus-visible:outline-none!"
                )}
                style={{ WebkitAppRegion: "no-drag", color: "#e9edf5" } as CSSProperties}
            >
                {activeCount > 0 && (
                    <span className="w-2 h-2 rounded-full bg-[#2ee6c5] shadow-[0_0_0_3px_rgba(46,230,197,0.18)] flex-none" />
                )}
                <span className="text-[12.5px] font-semibold tracking-wide">Agent Hub</span>
                {activeCount > 0 && (
                    <span className="font-mono text-[11px] font-bold text-[#06221c] bg-[#2ee6c5] rounded-full px-1.5 py-px leading-[1.5]">
                        {activeCount}
                    </span>
                )}
                {waitingApprovalCount > 0 && (
                    <span className="font-mono text-[11px] text-[#f5b23a] inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#f5b23a] animate-pulse" />
                        {waitingApprovalCount} 待审批
                    </span>
                )}
                <i className="fa fa-chevron-down text-[11px] text-[#646f80] transition-transform duration-200 [.is-active_&]:rotate-180" />
            </PopoverButton>
            <PopoverContent
                className={cn(
                    "w-[470px] max-w-[calc(100vw-28px)]",
                    "bg-gradient-to-b from-[#0c0f15] to-[#090b10]",
                    "border border-[rgba(255,255,255,0.14)] rounded-[18px]",
                    "shadow-[0_26px_70px_rgba(0,0,0,0.6),0_2px_0_rgba(255,255,255,0.04)_inset]",
                    "overflow-hidden"
                )}
            >
                <AgentHubPanel />
            </PopoverContent>
        </Popover>
    );
});
AgentHubButton.displayName = "AgentHubButton";
