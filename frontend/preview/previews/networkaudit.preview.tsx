// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { Block } from "@/app/block/block";
import { useWaveEnv } from "@/app/waveenv/waveenv";
import * as React from "react";
import { makeMockNodeModel } from "../mock/mock-node-model";
import { useRpcOverride } from "../mock/use-rpc-override";
import {
    makeNetworkAuditPreviewResponse,
    makeNetworkAuditPreviewScenarios,
    NetworkAuditPreviewBlockId,
} from "./networkaudit.preview-util";

const PreviewNodeId = "preview-networkaudit-node";

export default function NetworkAuditPreview() {
    const env = useWaveEnv();
    const scenarios = React.useMemo(() => makeNetworkAuditPreviewScenarios(), []);
    const [scenarioIndex, setScenarioIndex] = React.useState(0);
    const [blockId, setBlockId] = React.useState<string>(null);
    const scenario = scenarios[scenarioIndex];
    const scenarioRef = React.useRef(scenario);
    scenarioRef.current = scenario;

    useRpcOverride("NetworkAuditRecentCommand" as any, async (_client, data) => {
        const current = scenarioRef.current;
        if (current.error) {
            throw new Error(current.error);
        }
        const kind = data?.kind;
        const events = kind ? current.response.events.filter((event) => event.kind === kind) : current.response.events;
        return makeNetworkAuditPreviewResponse(events, current.response.summary.recording);
    });

    useRpcOverride("NetworkAuditConfigCommand" as any, async (_client, data) => {
        const current = scenarioRef.current;
        const recording = data?.recording ?? current.response.summary.recording;
        return { ...current.response.summary, recording };
    });

    useRpcOverride("NetworkAuditClearCommand" as any, async () => makeNetworkAuditPreviewResponse([], false).summary);

    React.useEffect(() => {
        let cancelled = false;
        setBlockId(null);
        env.createBlock(
            {
                meta: {
                    view: "networkaudit",
                    "networkaudit:tab": scenario.activeTab,
                },
            },
            false,
            false
        ).then((id) => {
            if (!cancelled) {
                setBlockId(id || NetworkAuditPreviewBlockId);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [env, scenario.activeTab, scenario.name]);

    const nodeModel = React.useMemo(
        () =>
            blockId == null
                ? null
                : makeMockNodeModel({
                      nodeId: PreviewNodeId,
                      blockId,
                      innerRect: { width: scenario.width, height: "620px" },
                      numLeafs: 1,
                  }),
        [blockId, scenario.width]
    );

    if (blockId == null || nodeModel == null) {
        return null;
    }

    return (
        <div className="flex w-full max-w-[1160px] flex-col gap-2 px-6 py-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted font-mono">
                <span>networkaudit block (mock RPC - NetworkAuditRecent/Config/Clear)</span>
                {scenarios.map((item, index) => (
                    <button
                        key={item.name}
                        className={`rounded border border-border px-2 py-1 ${index === scenarioIndex ? "text-primary" : "text-muted"}`}
                        type="button"
                        onClick={() => setScenarioIndex(index)}
                    >
                        {item.name}
                    </button>
                ))}
            </div>
            <div className="rounded-md border border-border bg-panel p-4">
                <div style={{ height: "660px", width: scenario.width, maxWidth: "100%" }}>
                    <Block key={scenario.name} preview={false} nodeModel={nodeModel} />
                </div>
            </div>
        </div>
    );
}
