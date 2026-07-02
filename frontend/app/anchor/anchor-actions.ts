// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { getBlockComponentModel, getFocusedBlockId, globalStore } from "@/app/store/global";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { stringToBase64 } from "@/util/util";

export type AnchorAction = "resist" | "examen" | "shutdown" | "review" | "clear-dry-run";

export type AnchorActionResult = {
    action: AnchorAction;
    sentToTerminal: boolean;
    cooldownStarted: boolean;
    notified: boolean;
};

type AnchorTermViewModel = ViewModel & {
    blockAtom?: unknown;
};

type AnchorTermTarget = {
    blockId: string;
    connName: string;
};

export const AnchorPrimaryPrompt = "帮我扛一下\n";
export const AnchorSkillDirEnvVar = "WAVETERM_ANCHOR_SKILL_DIR";
const AnchorSkillDirAssignment = `ANCHOR_SKILL_DIR="\${${AnchorSkillDirEnvVar}:?Set ${AnchorSkillDirEnvVar} to the anchor skill directory}"`;
export const AnchorCooldownScript = `${AnchorSkillDirAssignment} && bash "$ANCHOR_SKILL_DIR/scripts/anchor_cooldown.sh"`;
export const AnchorClearDryRunCommand = `${AnchorSkillDirAssignment} && bash "$ANCHOR_SKILL_DIR/scripts/clear_traces.sh"`;

const AnchorPromptByAction: Partial<Record<AnchorAction, string>> = {
    resist: AnchorPrimaryPrompt,
    examen: "省察\n",
    shutdown: "收工\n",
    review: "复盘\n",
};

const DefaultJobTermSize: TermSize = { rows: 24, cols: 80 };

function getConnName(viewModel?: AnchorTermViewModel): string {
    if (viewModel?.blockAtom == null) {
        return "local";
    }
    const blockData = globalStore.get(viewModel.blockAtom as any) as Block;
    return blockData?.meta?.connection || "local";
}

function isUsableTerminal(viewModel?: AnchorTermViewModel): boolean {
    if (viewModel?.viewType !== "term") {
        return false;
    }
    if (typeof viewModel.isBasicTerm === "function") {
        return viewModel.isBasicTerm((atom) => globalStore.get(atom));
    }
    return true;
}

export function getFocusedAnchorTermTarget(): AnchorTermTarget | null {
    const blockId = getFocusedBlockId();
    if (blockId == null) {
        return null;
    }
    const blockComponentModel = getBlockComponentModel(blockId);
    const viewModel = blockComponentModel?.viewModel as AnchorTermViewModel;
    if (!isUsableTerminal(viewModel)) {
        return null;
    }
    return {
        blockId,
        connName: getConnName(viewModel),
    };
}

async function sendPromptToTerminal(target: AnchorTermTarget, prompt: string): Promise<void> {
    await RpcApi.ControllerInputCommand(TabRpcClient, {
        blockid: target.blockId,
        inputdata64: stringToBase64(prompt),
    });
}

async function startAnchorJob(connName: string, command: string): Promise<void> {
    await RpcApi.JobControllerStartJobCommand(TabRpcClient, {
        connname: connName || "local",
        jobkind: "task",
        cmd: "/bin/zsh",
        args: ["-lc", command],
        env: {},
        termsize: DefaultJobTermSize,
    });
}

async function notifyNoTerminal(body: string): Promise<void> {
    await RpcApi.NotifyCommand(TabRpcClient, {
        title: "Anchor",
        body,
        silent: true,
    });
}

export async function runAnchorAction(action: AnchorAction): Promise<AnchorActionResult> {
    const target = getFocusedAnchorTermTarget();
    const result: AnchorActionResult = {
        action,
        sentToTerminal: false,
        cooldownStarted: false,
        notified: false,
    };

    const prompt = AnchorPromptByAction[action];
    if (prompt != null && target != null) {
        await sendPromptToTerminal(target, prompt);
        result.sentToTerminal = true;
    }

    if (action === "resist") {
        await startAnchorJob(target?.connName || "local", AnchorCooldownScript);
        result.cooldownStarted = true;
        if (target == null) {
            await notifyNoTerminal("没有可用的终端；已先启动冷静期。");
            result.notified = true;
        }
        return result;
    }

    if (action === "clear-dry-run") {
        await startAnchorJob(target?.connName || "local", AnchorClearDryRunCommand);
        return result;
    }

    if (prompt != null && target == null) {
        await notifyNoTerminal("请先聚焦一个终端块。");
        result.notified = true;
    }

    return result;
}
