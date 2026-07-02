// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { getBlockMetaKeyAtom } from "@/app/store/global";
import { cn } from "@/util/util";
import { useAtomValue } from "jotai";
import React, { memo } from "react";
import { ApprovalCard } from "./agent-hub-approval-card";
import { AgentHubModel } from "./agent-hub-model";
import { formatElapsed, getAgentAvatarGlyph, getAgentKind, getStatusLabel } from "./agent-hub-status";
import "./agent-hub-panel.scss";

function pathBasename(p: string): string {
    if (!p) return "";
    const trimmed = p.endsWith("/") ? p.slice(0, -1) : p;
    const idx = trimmed.lastIndexOf("/");
    return idx === -1 ? trimmed : trimmed.slice(idx + 1);
}

const AgentRow = memo(({ entry }: { entry: AgentStatusData }) => {
    const model = AgentHubModel.getInstance();
    const connAtom = getBlockMetaKeyAtom(entry.blockid, "connection");
    const connection = useAtomValue(connAtom);
    const cwdAtom = getBlockMetaKeyAtom(entry.blockid, "cmd:cwd");
    const cwd = useAtomValue(cwdAtom);

    const [elapsed, setElapsed] = React.useState<string>("");

    React.useEffect(() => {
        const updateElapsed = () => {
            const nowMs = Date.now();
            const elapsedMs = Math.max(0, nowMs - (entry.ts ?? 0));
            setElapsed(entry.ts ? formatElapsed(elapsedMs) : "");
        };
        updateElapsed();
        const intervalId = setInterval(updateElapsed, 1000);
        return () => clearInterval(intervalId);
    }, [entry.ts]);

    const hostLabel = connection && connection !== "" && connection !== "local" ? connection : "local";

    const agentName = entry.agent ?? "agent";
    const cwdBase = pathBasename(cwd);
    const hostText = cwdBase ? `${hostLabel} · ${cwdBase}` : hostLabel;

    const agentGlyph = getAgentAvatarGlyph(entry.agent);
    const avatarClass = getAgentKind(entry.agent);

    const statusLabel = getStatusLabel(entry.status);
    const isRunning = entry.status === "running";
    const isWaiting = entry.status === "waiting-approval" || entry.status === "waiting-input";
    const isDone = entry.status === "done";

    return (
        <div className="agent-hub-row" onClick={() => model.jumpToBlock(entry.blockid)}>
            <div className={cn("agent-hub-avatar", avatarClass)}>{agentGlyph}</div>

            <div className="agent-hub-info">
                <div className="agent-hub-name">
                    <span className="agent-hub-title-text">{agentName}</span>
                    <span className="agent-hub-host-chip">{hostText}</span>
                </div>
                {entry.task && <div className="agent-hub-task">{entry.task}</div>}
                {(entry.tool || isRunning) && (
                    <div className={cn("agent-hub-action", { waiting: isWaiting, done: isDone })}>
                        <span className="action-indicator">{entry.tool || "运行中…"}</span>
                        {isRunning && <span className="agent-hub-caret" />}
                    </div>
                )}
            </div>

            <div className="agent-hub-right">
                <span className="agent-hub-time">{elapsed}</span>
                <span className={cn("agent-hub-status-pill", { running: isRunning, waiting: isWaiting, done: isDone })}>
                    {statusLabel}
                </span>
            </div>

            <span className="jump-hint">jump ↵</span>
        </div>
    );
});
AgentRow.displayName = "AgentRow";

export const AgentHubPanel = memo(() => {
    const model = AgentHubModel.getInstance();
    const list = useAtomValue(model.agentListAtom);
    const pendingApprovals = useAtomValue(model.pendingApprovalsAtom);

    const approvalList = Object.values(pendingApprovals);

    if (list.length === 0 && approvalList.length === 0) {
        return (
            <div className="agent-hub-panel">
                <div className="agent-hub-empty">
                    <div className="empty-icon">
                        <i className="fa fa-sparkles text-[#2ee6c5]" />
                    </div>
                    <div className="empty-title">暂无运行中的 Agent</div>
                    <div className="empty-description">在任意终端块里启动 claude / codex，状态会自动出现在这里</div>
                </div>
            </div>
        );
    }

    return (
        <div className="agent-hub-panel">
            {/* PHASE 3 TODO: pstrip 用量数据接入（spec Task 9）。无数据前不渲染空条，避免顶部出现死白条。 */}
            <div className="agent-hub-list">
                {list.map((entry) => (
                    <AgentRow key={entry.blockid} entry={entry} />
                ))}
            </div>

            {approvalList.map((req) => (
                <ApprovalCard key={req.requestid} request={req} />
            ))}
        </div>
    );
});
AgentHubPanel.displayName = "AgentHubPanel";
