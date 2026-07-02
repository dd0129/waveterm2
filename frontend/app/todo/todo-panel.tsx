// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { cn } from "@/util/util";
import { useAtomValue } from "jotai";
import { memo, useEffect } from "react";
import { TodoList } from "./todo-list";
import { TodoModel } from "./todo-model";
import { TodoProjectRail } from "./todo-projectrail";

export const TodoPanel = memo(() => {
    const model = TodoModel.getInstance();
    const projects = useAtomValue(model.projectsAtom);
    const selectedProject = useAtomValue(model.selectedProjectAtom);
    const allTodos = useAtomValue(model.todosAtom);

    useEffect(() => {
        model.load();
    }, []);

    useEffect(() => {
        if (projects.length === 0) return;
        const names = projects.map((p) => p.name);
        if (selectedProject == null || selectedProject === "" || !names.includes(selectedProject)) {
            model.selectProject(projects[0].name);
        }
    }, [projects, selectedProject]);

    const totalItems = projects.reduce((s, p) => s + p.total, 0);
    const runningCount = allTodos.filter((t) => t.status === "running").length;

    return (
        <div
            className={cn(
                "w-full min-w-0 h-full flex flex-col flex-shrink-0",
                "bg-gradient-to-b from-[#1c2535] to-[#192030]"
            )}
        >
            <div className="h-[46px] border-b border-[rgba(255,255,255,0.13)] flex items-center px-4 gap-[10px] flex-shrink-0">
                <div className="text-[13px] font-semibold text-[#e9edf5] tracking-[0.01em] flex-1">
                    台账 · ToDo
                    <span className="text-[#646f80] font-normal text-[12px] ml-[6px]">{totalItems} items</span>
                </div>
                {runningCount > 0 && (
                    <div className="text-[11.5px] text-[#646f80]">
                        <em className="text-[#2ee6c5] not-italic font-semibold">{runningCount}</em> 进行中
                    </div>
                )}
            </div>

            <div className="flex-1 flex overflow-hidden">
                <TodoProjectRail />
                {projects.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-2 text-[#3d4a5c]">
                        <span className="text-[12px]">还没有项目</span>
                        <span className="text-[11px]">点击左侧 + 项目 开始</span>
                    </div>
                ) : (
                    <TodoList />
                )}
            </div>
        </div>
    );
});
TodoPanel.displayName = "TodoPanel";
