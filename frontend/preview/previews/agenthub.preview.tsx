// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { AgentHubModel } from "@/app/agenthub/agent-hub-model";
import { AgentHubPanel } from "@/app/agenthub/agent-hub-panel";
import { globalStore } from "@/app/store/jotaiStore";
import * as WOS from "@/app/store/wos";
import { stringToBase64 } from "@/util/util";
import { useEffect, useState } from "react";

// Standalone visual harness for the Agent Hub dropdown panel. Seeds the model atoms directly with
// the same three-agent + one-approval scenario as docs-design/hub-proto-top.html so the render can
// be screenshotted and diffed against the prototype.
//
// Block meta is seeded via mockObjectForPreview so each row gets a different cwd, producing
// short/medium/long host chip labels — this is the regression scenario for the right-column
// alignment fix (right.left must be identical across all rows regardless of host chip width).

const OriginalCode = "const theme = 'light'\nconst fontSize = 14\n";
const ModifiedCode = "const theme = isDark ? 'dark' : 'light'\nconst fontSize = settings.fontSize ?? 14\n";

function seedModel() {
    const model = AgentHubModel.getInstance();
    const nowMs = Date.now();

    // Seed block meta so each row gets a different cwd → different host chip length.
    // This is the regression fixture for right-column alignment: all three rows must
    // have identical .agent-hub-right left positions despite the varying chip widths.
    WOS.mockObjectForPreview("block:blk-claude", {
        otype: "block",
        oid: "blk-claude",
        version: 1,
        meta: { "cmd:cwd": "/Users/example/code/market-research" },
    } as any);
    WOS.mockObjectForPreview("block:blk-codex", {
        otype: "block",
        oid: "blk-codex",
        version: 1,
        meta: { "cmd:cwd": "/Users/example/code/content-lab" },
    } as any);
    WOS.mockObjectForPreview("block:blk-gemini", {
        otype: "block",
        oid: "blk-gemini",
        version: 1,
        meta: { "cmd:cwd": "/home/user" },
    } as any);

    globalStore.set(model.agentsAtom, {
        "blk-claude": {
            blockid: "blk-claude",
            agent: "claude",
            task: "我给你提醒啊，我告诉你啊，我跟你讲几个思路啊。第一个呢，就是别人可以借着 DQ 的势，反过来我们也可以借他们的势",
            tool: "Running: python3 -c \" import json # 跟风乞硬邦邦 DQ 这是一条很长的命令用来验证不换行截断",
            status: "running",
            ts: nowMs - 28 * 60 * 1000,
        },
        "blk-codex": {
            blockid: "blk-codex",
            agent: "codex",
            task: "optimize the slow queries",
            tool: "等你在下方审批一次 Edit",
            status: "waiting-approval",
            ts: nowMs - 60 * 60 * 1000,
        },
        "blk-gemini": {
            blockid: "blk-gemini",
            agent: "gemini",
            task: "analyze prisma schema",
            tool: "完成 — 点击跳回查看结果",
            status: "done",
            ts: nowMs - 5 * 60 * 60 * 1000,
        },
    });
    globalStore.set(model.pendingApprovalsAtom, {
        "req-1": {
            requestid: "req-1",
            blockid: "blk-codex",
            agent: "codex",
            tool: "Edit",
            taskecho: "Update the config file",
            tags: ["Codex", "Terminal"],
            filepath: "src/components/App.tsx",
            originalcontents64: stringToBase64(OriginalCode),
            modifiedcontents64: stringToBase64(ModifiedCode),
            addcount: 2,
            delcount: 2,
            timeoutms: 0,
            ts: nowMs - 30 * 1000,
        },
    });
}

export default function AgentHubPreview() {
    const [ready, setReady] = useState(false);
    useEffect(() => {
        seedModel();
        setReady(true);
    }, []);
    if (!ready) {
        return null;
    }
    return (
        <div className="flex items-start gap-10 p-8 bg-[#05070b]">
            <div className="flex flex-col gap-2">
                <div className="text-[#646f80] text-xs font-mono">current impl · AgentHubPanel (470px card)</div>
                <div className="w-[470px] overflow-hidden rounded-[18px] border border-[rgba(255,255,255,0.14)] bg-gradient-to-b from-[#0c0f15] to-[#090b10] shadow-[0_26px_70px_rgba(0,0,0,0.6),0_2px_0_rgba(255,255,255,0.04)_inset]">
                    <AgentHubPanel />
                </div>
            </div>
        </div>
    );
}
