// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { runAnchorAction, type AnchorAction, type AnchorActionResult } from "@/app/anchor/anchor-actions";
import { Tooltip } from "@/app/element/tooltip";
import { makeIconClass } from "@/util/util";
import {
    autoUpdate,
    FloatingPortal,
    offset,
    shift,
    useDismiss,
    useFloating,
    useInteractions,
} from "@floating-ui/react";
import clsx from "clsx";
import { memo, useCallback, useState, type RefObject } from "react";

type AnchorWidgetButtonProps = {
    mode: "normal" | "compact" | "supercompact";
    isOpen: boolean;
    buttonRef: RefObject<HTMLDivElement | null>;
    onClick: () => void;
};

type AnchorFloatingWindowProps = {
    isOpen: boolean;
    onClose: () => void;
    referenceElement: HTMLElement;
};

type AnchorStatus = {
    tone: "normal" | "error";
    text: string;
};

type AnchorActionButtonProps = {
    action: AnchorAction;
    icon: string;
    label: string;
    busyAction: AnchorAction | null;
    onAction: (action: AnchorAction) => void;
};

export const AnchorWidgetButton = memo(({ mode, isOpen, buttonRef, onClick }: AnchorWidgetButtonProps) => {
    return (
        <div
            ref={buttonRef}
            className={clsx(
                "flex flex-col justify-center items-center w-full py-1.5 pr-0.5 text-secondary overflow-hidden rounded-sm hover:bg-hoverbg hover:text-white cursor-pointer",
                mode === "supercompact" ? "text-sm" : "text-lg"
            )}
            onClick={onClick}
            aria-label="Anchor"
            data-testid="anchor-widget-button"
        >
            <Tooltip content="Anchor" placement="left" disable={isOpen}>
                <div className="flex flex-col items-center w-full">
                    <div style={isOpen ? { color: "#2ee6c5" } : undefined}>
                        <i className={makeIconClass("anchor", true)}></i>
                    </div>
                    {mode === "normal" && (
                        <div className="text-xxs mt-0.5 w-full px-0.5 text-center whitespace-nowrap overflow-hidden text-ellipsis">
                            anchor
                        </div>
                    )}
                </div>
            </Tooltip>
        </div>
    );
});

AnchorWidgetButton.displayName = "AnchorWidgetButton";

function getStatusForResult(action: AnchorAction, result: AnchorActionResult): AnchorStatus {
    if (action === "resist") {
        return {
            tone: "normal",
            text: result.sentToTerminal ? "已发送到当前终端，冷静期已启动。" : "没有可用的终端；已先启动冷静期。",
        };
    }
    if (action === "clear-dry-run") {
        return { tone: "normal", text: "已启动 dry-run，不会执行删除。" };
    }
    return {
        tone: "normal",
        text: result.sentToTerminal ? "已发送到当前终端。" : "请先聚焦一个终端块。",
    };
}

const AnchorActionButton = memo(({ action, icon, label, busyAction, onAction }: AnchorActionButtonProps) => {
    const isBusy = busyAction === action;
    return (
        <button
            type="button"
            className={clsx(
                "h-8 min-w-0 rounded-md border border-border px-2 text-xs text-secondary hover:bg-hoverbg hover:text-white transition-colors",
                "flex items-center justify-center gap-1.5 disabled:cursor-default disabled:opacity-60"
            )}
            disabled={busyAction != null}
            onClick={() => onAction(action)}
        >
            <i className={clsx(makeIconClass(isBusy ? "spinner" : icon, true), isBusy && "fa-spin")}></i>
            <span className="truncate">{label}</span>
        </button>
    );
});

AnchorActionButton.displayName = "AnchorActionButton";

export const AnchorFloatingWindow = memo(({ isOpen, onClose, referenceElement }: AnchorFloatingWindowProps) => {
    const [busyAction, setBusyAction] = useState<AnchorAction | null>(null);
    const [status, setStatus] = useState<AnchorStatus | null>(null);

    const { refs, floatingStyles, context } = useFloating({
        open: isOpen,
        onOpenChange: onClose,
        placement: "left-start",
        middleware: [offset(-2), shift({ padding: 12 })],
        whileElementsMounted: autoUpdate,
        elements: {
            reference: referenceElement,
        },
    });

    const dismiss = useDismiss(context);
    const { getFloatingProps } = useInteractions([dismiss]);

    const handleAction = useCallback(async (action: AnchorAction) => {
        setBusyAction(action);
        setStatus(null);
        try {
            const result = await runAnchorAction(action);
            setStatus(getStatusForResult(action, result));
        } catch (error) {
            console.error("Failed to run anchor action:", error);
            setStatus({ tone: "error", text: "这次没有启动成功。" });
        } finally {
            setBusyAction(null);
        }
    }, []);

    if (!isOpen) return null;

    return (
        <FloatingPortal>
            <div
                ref={refs.setFloating}
                style={floatingStyles}
                {...getFloatingProps()}
                className="z-50 w-[292px] overflow-hidden rounded-lg border border-[rgba(255,255,255,0.14)] bg-modalbg shadow-xl"
                data-testid="anchor-floating-window"
            >
                <div className="px-3 pt-3 pb-2 border-b border-border">
                    <div className="flex items-center gap-2 text-white">
                        <i className={makeIconClass("anchor", true)}></i>
                        <div className="text-sm">Anchor</div>
                    </div>
                    <div className="mt-1 text-xs text-muted leading-4">先把这一阵留出来。</div>
                </div>
                <div className="p-3">
                    <button
                        type="button"
                        className="h-10 w-full rounded-md bg-accent px-3 text-sm text-white hover:brightness-110 transition flex items-center justify-center gap-2 disabled:cursor-default disabled:opacity-70"
                        disabled={busyAction != null}
                        onClick={() => handleAction("resist")}
                    >
                        <i
                            className={clsx(
                                makeIconClass(busyAction === "resist" ? "spinner" : "anchor", true),
                                busyAction === "resist" && "fa-spin"
                            )}
                        ></i>
                        <span>帮我扛一下</span>
                    </button>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                        <AnchorActionButton
                            action="examen"
                            icon="magnifying-glass"
                            label="省察"
                            busyAction={busyAction}
                            onAction={handleAction}
                        />
                        <AnchorActionButton
                            action="shutdown"
                            icon="moon"
                            label="收工"
                            busyAction={busyAction}
                            onAction={handleAction}
                        />
                        <AnchorActionButton
                            action="review"
                            icon="rotate-left"
                            label="复盘"
                            busyAction={busyAction}
                            onAction={handleAction}
                        />
                        <AnchorActionButton
                            action="clear-dry-run"
                            icon="broom"
                            label="清理 dry-run"
                            busyAction={busyAction}
                            onAction={handleAction}
                        />
                    </div>
                    <div
                        className={clsx(
                            "mt-3 min-h-4 text-[11px] leading-4",
                            status?.tone === "error" ? "text-error" : "text-secondary"
                        )}
                    >
                        {status?.text}
                    </div>
                </div>
            </div>
        </FloatingPortal>
    );
});

AnchorFloatingWindow.displayName = "AnchorFloatingWindow";
