// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { base64ToString, cn } from "@/util/util";
import React, { memo, useMemo } from "react";
import { AgentHubModel } from "./agent-hub-model";
import { formatElapsed, getAgentAvatarGlyph, getAgentKind } from "./agent-hub-status";
import { buildDiffLines, countAddDel } from "./diff-builder";

export const ApprovalCard = memo(({ request }: { request: AgentApprovalRequestData }) => {
    const agentGlyph = getAgentAvatarGlyph(request.agent);
    const avatarClass = getAgentKind(request.agent);

    const originalText = useMemo(() => base64ToString(request.originalcontents64 ?? ""), [request.originalcontents64]);
    const modifiedText = useMemo(() => base64ToString(request.modifiedcontents64 ?? ""), [request.modifiedcontents64]);
    const diffLines = useMemo(() => buildDiffLines(originalText, modifiedText), [originalText, modifiedText]);
    const { addCount, delCount } = useMemo(() => countAddDel(diffLines), [diffLines]);

    const [elapsed, setElapsed] = React.useState<string>("");
    const [submitting, setSubmitting] = React.useState(false);

    React.useEffect(() => {
        const update = () => setElapsed(formatElapsed(Math.max(0, Date.now() - (request.ts ?? 0))));
        update();
        const id = setInterval(update, 1000);
        return () => clearInterval(id);
    }, [request.ts]);

    const handleRespond = async (decision: string) => {
        if (submitting) return;
        setSubmitting(true);
        try {
            await RpcApi.AgentApprovalRespondCommand(TabRpcClient, {
                requestid: request.requestid,
                decision,
            });
            AgentHubModel.getInstance().respondApproval(request.requestid);
        } catch (err) {
            console.error("[ApprovalCard] respond failed:", err);
            setSubmitting(false);
        }
    };

    const displayDiffLines = diffLines.slice(0, 10);

    return (
        <div className="agent-hub-card">
            <div className="card-head">
                <div className={cn("card-avatar", avatarClass)}>{agentGlyph}</div>
                <div className="card-title">{request.agent ?? "Agent"}</div>
                {request.tags != null && request.tags.length > 0 && (
                    <div className="card-tags">
                        {request.tags.map((tag) => (
                            <span key={tag} className="card-tag">
                                {tag}
                            </span>
                        ))}
                    </div>
                )}
                {elapsed && <div className="card-time">{elapsed}</div>}
            </div>

            {request.taskecho && <div className="card-you">You: {request.taskecho}</div>}

            {request.tool && <div className="card-edit-warning">{request.tool}</div>}

            {request.filepath && (
                <div className="card-file-chip">
                    <span className="file-path">{request.filepath}</span>
                    <span className="file-counts">
                        <span className="count add">+{addCount}</span>
                        <span className="count del">−{delCount}</span>
                    </span>
                </div>
            )}

            {displayDiffLines.length > 0 && (
                <div className="card-diff">
                    {displayDiffLines.map((line, idx) => (
                        <div key={`${line.kind}-${line.lineNo}-${idx}`} className={cn("diff-line", line.kind)}>
                            <div className="diff-lineno">{line.lineNo}</div>
                            <div className="diff-sign">{line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}</div>
                            <div className="diff-text">{line.text}</div>
                        </div>
                    ))}
                    {diffLines.length > 10 && <div className="diff-overflow">… +{diffLines.length - 10} more lines</div>}
                </div>
            )}

            <div className="card-buttons">
                <button className="card-btn card-btn-deny" disabled={submitting} onClick={() => handleRespond("deny")}>
                    拒绝
                </button>
                <button className="card-btn card-btn-allow" disabled={submitting} onClick={() => handleRespond("allow")}>
                    允许一次 <span className="btn-kbd">^Y</span>
                </button>
                <button
                    className="card-btn card-btn-bypass"
                    disabled={submitting}
                    onClick={() => handleRespond("allow-always")}
                >
                    始终允许
                </button>
            </div>
        </div>
    );
});
ApprovalCard.displayName = "ApprovalCard";
