// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { openLink } from "@/app/store/global";
import { cn, makeIconClass } from "@/util/util";
import { useAtomValue } from "jotai";
import type { CSSProperties } from "react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { DragHandleGlyph, useSortableRow } from "./todo-dnd";
import type { Todo, TodoOwner, TodoStatus } from "./todo-model";
import { TodoModel } from "./todo-model";

const TODO_ITEM_DND_TYPE = "TODO_ITEM_ROW";
const TodoTextClampStyle: CSSProperties = {
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
};

function ownerLabel(owner: TodoOwner): string {
    if (owner === "me") return "我";
    if (owner === "claude") return "C";
    return "Cx";
}

function ownerClass(owner: TodoOwner): string {
    if (owner === "me") return "bg-[#2a3040] text-[#646f80]";
    if (owner === "claude") return "bg-[rgba(245,120,40,0.3)] text-[#f57828] border border-[rgba(245,120,40,0.4)]";
    return "bg-[rgba(60,130,230,0.3)] text-[#5a9cf0] border border-[rgba(60,130,230,0.4)]";
}

function StatusPill({ status }: { status: TodoStatus }) {
    if (status === "todo") {
        return (
            <span className="text-[10px] font-medium px-[7px] py-[1.5px] rounded-full leading-[15px] bg-[rgba(255,255,255,0.10)] text-[#5a6880] border border-[rgba(255,255,255,0.14)] whitespace-nowrap">
                待办
            </span>
        );
    }
    if (status === "running") {
        return (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-[7px] py-[1.5px] rounded-full leading-[15px] bg-[rgba(46,230,197,0.1)] text-[#2ee6c5] border border-[rgba(46,230,197,0.2)] whitespace-nowrap">
                <span className="text-[9px]">◷</span>运行中
            </span>
        );
    }
    if (status === "waiting") {
        return (
            <span className="text-[10px] font-medium px-[7px] py-[1.5px] rounded-full leading-[15px] bg-[rgba(245,178,58,0.1)] text-[#f5b23a] border border-[rgba(245,178,58,0.2)] whitespace-nowrap">
                待审批
            </span>
        );
    }
    return (
        <span className="text-[10px] font-medium px-[7px] py-[1.5px] rounded-full leading-[15px] bg-[rgba(255,255,255,0.04)] text-[#3d4a5c] border border-[rgba(255,255,255,0.06)] whitespace-nowrap">
            ✓ 完成
        </span>
    );
}

type TodoRowProps = {
    todo: Todo;
    index: number;
    onToggle: (id: string) => void;
    moveRow: (dragIndex: number, hoverIndex: number) => void;
    onDrop: () => void;
};

const TodoRow = memo(({ todo, index, onToggle, moveRow, onDrop }: TodoRowProps) => {
    const [hovered, setHovered] = useState(false);
    const [linkInputOpen, setLinkInputOpen] = useState(false);
    const [linkInputValue, setLinkInputValue] = useState("");
    const skipLinkBlurRef = useRef(false);
    const isDone = todo.status === "done";
    const { rowRef, handleRef, isDragging } = useSortableRow<HTMLDivElement, HTMLSpanElement>(
        TODO_ITEM_DND_TYPE,
        todo.id,
        index,
        moveRow,
        onDrop
    );

    function openLinkInput() {
        setLinkInputValue(todo.refUrl ?? "");
        setLinkInputOpen(true);
    }

    function commitLinkInput() {
        TodoModel.getInstance().setTodoLink(todo.id, linkInputValue);
        setLinkInputOpen(false);
    }

    return (
        <div
            ref={rowRef}
            className={cn(
                "flex items-start px-[14px] py-[8px] gap-[9px] relative cursor-pointer transition-colors duration-100",
                "rounded-[6px] mx-[8px] my-[2px] border border-[rgba(255,255,255,0.09)]",
                "hover:border-[rgba(255,255,255,0.22)] hover:bg-[rgba(255,255,255,0.06)]",
                isDragging && "opacity-40"
            )}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            <span
                ref={handleRef}
                className={cn(
                    "w-[10px] h-[14px] flex-shrink-0 mt-[2px] flex items-center justify-center",
                    "cursor-grab active:cursor-grabbing text-[#3d4a5c] hover:text-[#8891a0]",
                    "transition-opacity duration-100",
                    hovered ? "opacity-100" : "opacity-0"
                )}
            >
                <DragHandleGlyph />
            </span>

            <button
                className={cn(
                    "w-[15px] h-[15px] rounded-[4px] flex-shrink-0 mt-[1px] flex items-center justify-center",
                    "text-[9px] transition-all duration-100 cursor-pointer border-none outline-none p-0",
                    isDone
                        ? "bg-[rgba(46,230,197,0.2)] border border-[rgba(46,230,197,0.5)] text-[#2ee6c5]"
                        : "bg-transparent border border-[rgba(255,255,255,0.2)] text-transparent"
                )}
                style={{ border: isDone ? "1.5px solid rgba(46,230,197,0.5)" : "1.5px solid rgba(255,255,255,0.2)" }}
                onClick={(e) => {
                    e.stopPropagation();
                    onToggle(todo.id);
                }}
            >
                {isDone && "✓"}
            </button>

            <div className="flex-1 min-w-0">
                <div className="flex items-start gap-2 min-w-0">
                    <div className="flex-1 min-w-0">
                        <div
                            title={todo.text}
                            style={TodoTextClampStyle}
                            className={cn(
                                "text-[12.5px] leading-[1.45] overflow-hidden break-words",
                                isDone ? "line-through text-[#3d4a5c]" : "text-[#c8d0dc]"
                            )}
                        >
                            {todo.text}
                        </div>
                        {todo.tool != null && todo.status === "running" && (
                            <div className="font-mono text-[10px] text-[#2d3a4a] mt-[2px] flex items-center gap-1 min-w-0">
                                <span className="flex-shrink-0">▸</span>
                                <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
                                    {todo.tool}
                                </span>
                            </div>
                        )}
                    </div>

                    {todo.refUrl && !linkInputOpen && (
                        <button
                            type="button"
                            title="打开链接"
                            className="mt-[1px] w-[18px] h-[18px] text-[10px] text-[#4a5568] bg-transparent border-none p-0 cursor-pointer hover:text-[#2ee6c5] flex-shrink-0"
                            onClick={(e) => {
                                e.stopPropagation();
                                void openLink(todo.refUrl!, true);
                            }}
                        >
                            <i className={makeIconClass("link", true)} />
                        </button>
                    )}

                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        <div
                            className={cn(
                                "w-[18px] h-[18px] rounded-full flex items-center justify-center",
                                "text-[9px] font-bold flex-shrink-0",
                                ownerClass(todo.owner)
                            )}
                        >
                            {ownerLabel(todo.owner)}
                        </div>
                        <StatusPill status={todo.status} />
                    </div>
                </div>

                {(linkInputOpen || (hovered && !isDragging)) && (
                    <div className="mt-[7px] flex items-center justify-end gap-[6px] min-w-0">
                        {linkInputOpen ? (
                            <input
                                autoFocus
                                type="text"
                                className={cn(
                                    "w-full max-w-[420px] bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.12)] rounded-[5px]",
                                    "px-[7px] py-[4px] text-[11.5px] text-[#e9edf5] outline-none font-[inherit]",
                                    "placeholder:text-[#3d4a5c]",
                                    "focus:border-[rgba(46,230,197,0.4)]",
                                    "transition-colors duration-100"
                                )}
                                placeholder="粘贴文档链接…"
                                value={linkInputValue}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => setLinkInputValue(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") commitLinkInput();
                                    if (e.key === "Escape") {
                                        skipLinkBlurRef.current = true;
                                        setLinkInputOpen(false);
                                    }
                                }}
                                onBlur={() => {
                                    if (skipLinkBlurRef.current) {
                                        skipLinkBlurRef.current = false;
                                        return;
                                    }
                                    commitLinkInput();
                                }}
                            />
                        ) : (
                            <>
                                <button
                                    type="button"
                                    className="text-[10.5px] text-[#2ee6c5] bg-[rgba(46,230,197,0.08)] border border-[rgba(46,230,197,0.3)] rounded-[5px] px-[7px] py-[2.5px] cursor-pointer hover:bg-[rgba(46,230,197,0.15)] whitespace-nowrap font-[inherit]"
                                >
                                    派给 Agent ▸
                                </button>
                                {todo.refUrl ? (
                                    <>
                                        <button
                                            type="button"
                                            className="text-[10.5px] text-[#646f80] bg-[rgba(255,255,255,0.06)] border border-[rgba(255,255,255,0.1)] rounded-[5px] px-[7px] py-[2.5px] cursor-pointer hover:text-[#c8d0dc] hover:bg-[rgba(255,255,255,0.1)] whitespace-nowrap font-[inherit]"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                void openLink(todo.refUrl!, true);
                                            }}
                                        >
                                            打开 ↵
                                        </button>
                                        <button
                                            type="button"
                                            className="text-[10.5px] text-[#646f80] bg-transparent border border-transparent rounded-[5px] px-[5px] py-[2.5px] cursor-pointer hover:text-[#c8d0dc] hover:bg-[rgba(255,255,255,0.06)] whitespace-nowrap font-[inherit]"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                openLinkInput();
                                            }}
                                        >
                                            编辑
                                        </button>
                                    </>
                                ) : (
                                    <button
                                        type="button"
                                        className="text-[10.5px] text-[#646f80] bg-[rgba(255,255,255,0.06)] border border-[rgba(255,255,255,0.1)] rounded-[5px] px-[7px] py-[2.5px] cursor-pointer hover:text-[#c8d0dc] hover:bg-[rgba(255,255,255,0.1)] whitespace-nowrap font-[inherit]"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            openLinkInput();
                                        }}
                                    >
                                        + 链接
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
});
TodoRow.displayName = "TodoRow";

export const TodoList = memo(() => {
    const model = TodoModel.getInstance();
    const selectedProject = useAtomValue(model.selectedProjectAtom);
    const todos = useAtomValue(model.selectedTodosAtom);
    const allTodos = useAtomValue(model.todosAtom);
    const [quickAddText, setQuickAddText] = useState("");
    const [localOrder, setLocalOrder] = useState<string[]>([]);

    useEffect(() => {
        setLocalOrder(todos.map((t) => t.id));
    }, [todos]);

    const moveRow = useCallback((dragIndex: number, hoverIndex: number) => {
        setLocalOrder((prev) => {
            const next = [...prev];
            const [moved] = next.splice(dragIndex, 1);
            next.splice(hoverIndex, 0, moved);
            return next;
        });
    }, []);

    const commitOrder = useCallback(() => {
        if (selectedProject) model.reorderTodos(selectedProject, localOrder);
    }, [localOrder, selectedProject]);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    weekStart.setHours(0, 0, 0, 0);

    const doneTodayCount = allTodos.filter(
        (t) => t.status === "done" && t.donets != null && t.donets >= todayStart.getTime()
    ).length;
    const doneWeekCount = allTodos.filter(
        (t) => t.status === "done" && t.donets != null && t.donets >= weekStart.getTime()
    ).length;
    const doneCount = todos.filter((t) => t.status === "done").length;
    const totalCount = todos.length;

    const todoMap = new Map(todos.map((t) => [t.id, t]));
    const orderedTodos = localOrder.map((id) => todoMap.get(id)).filter((t): t is Todo => t != null);

    function handleAdd() {
        if (quickAddText.trim() === "" || selectedProject == null || selectedProject === "") return;
        model.addTodo(selectedProject, quickAddText.trim());
        setQuickAddText("");
    }

    return (
        <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-[14px] pt-[10px] pb-[8px] border-b border-[rgba(255,255,255,0.11)] flex-shrink-0">
                <div className="flex items-baseline gap-2">
                    <span className="text-[13px] font-semibold text-[#e9edf5]">{selectedProject || "—"}</span>
                    <span className="font-mono text-[10.5px] text-[#3d4a5c] flex-1 whitespace-nowrap overflow-hidden text-ellipsis">
                        ~/code/{selectedProject}
                    </span>
                    <span className="text-[11px] text-[#646f80] whitespace-nowrap flex-shrink-0">
                        <em className="text-[#2ee6c5] not-italic font-semibold">{doneCount}</em>/{totalCount} 完成
                    </span>
                </div>
            </div>

            <div className="flex items-center gap-2 px-[14px] py-[8px] border-b border-[rgba(255,255,255,0.11)] flex-shrink-0">
                <input
                    type="text"
                    className={cn(
                        "flex-1 bg-[rgba(255,255,255,0.06)] border border-[rgba(255,255,255,0.14)] rounded-[6px]",
                        "px-[9px] py-[5px] text-[12px] text-[#e9edf5] outline-none font-[inherit]",
                        "placeholder:text-[#3d4a5c]",
                        "focus:border-[rgba(46,230,197,0.35)] focus:bg-[rgba(46,230,197,0.04)]",
                        "transition-colors duration-100",
                        (selectedProject == null || selectedProject === "") && "opacity-40"
                    )}
                    placeholder={selectedProject ? `给 ${selectedProject} 记一条…` : "先选择或新建项目…"}
                    value={quickAddText}
                    disabled={selectedProject == null || selectedProject === ""}
                    onChange={(e) => setQuickAddText(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") handleAdd();
                    }}
                />
                <button
                    className="bg-[rgba(46,230,197,0.15)] border border-[rgba(46,230,197,0.3)] rounded-[6px] px-[10px] py-[5px] text-[11.5px] font-semibold text-[#2ee6c5] cursor-pointer hover:bg-[rgba(46,230,197,0.22)] whitespace-nowrap font-[inherit] transition-colors duration-100"
                    onClick={handleAdd}
                >
                    添加
                </button>
            </div>

            <div
                className={cn(
                    "flex-1 overflow-y-auto py-[6px]",
                    "[&::-webkit-scrollbar]:w-[3px]",
                    "[&::-webkit-scrollbar-thumb]:bg-[rgba(255,255,255,0.15)]",
                    "[&::-webkit-scrollbar-thumb]:rounded-[2px]"
                )}
            >
                {orderedTodos.length === 0 ? (
                    <div className="flex items-center justify-center h-20 text-[12px] text-[#3d4a5c]">
                        还没有待办，记一条吧
                    </div>
                ) : (
                    orderedTodos.map((todo, idx) => (
                        <TodoRow
                            key={todo.id}
                            todo={todo}
                            index={idx}
                            onToggle={(id) => model.toggleDone(id)}
                            moveRow={moveRow}
                            onDrop={commitOrder}
                        />
                    ))
                )}
            </div>

            <div className="h-[34px] border-t border-[rgba(255,255,255,0.11)] flex items-center px-[14px] gap-3 flex-shrink-0">
                <span className="text-[11px] text-[#3d4a5c] flex items-center gap-1">
                    今天完成 <em className="text-[#646f80] not-italic font-medium">{doneTodayCount}</em>
                </span>
                <span className="text-[11px] text-[#3d4a5c]">·</span>
                <span className="text-[11px] text-[#3d4a5c] flex items-center gap-1">
                    本周 <em className="text-[#646f80] not-italic font-medium">{doneWeekCount}</em>
                </span>
            </div>
        </div>
    );
});
TodoList.displayName = "TodoList";
