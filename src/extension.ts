// Copyright (c) 2026 HsomeYang.
// Licensed under the MIT License.

import * as vscode from "vscode";
import { SerialMonitorView } from "./monitorPanel";

export function activate(context: vscode.ExtensionContext): void {
  // 运行日志通道：只记连接生命周期关键事件（打开/关闭/重连/错误），不记数据内容
  const log = vscode.window.createOutputChannel("串口助手日志");
  context.subscriptions.push(log);
  const monitor = new SerialMonitorView(context.workspaceState, log);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(SerialMonitorView.viewId, monitor, {
      // 切到其他面板 Tab 时不销毁 webview，避免接收区内容丢失
      webviewOptions: { retainContextWhenHidden: true },
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("serialAssistant.open", async () => {
      // <viewId>.focus 由 VS Code 自动生成，用于把底部面板切到本视图
      await vscode.commands.executeCommand(SerialMonitorView.viewId + ".focus");
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("serialAssistant.showLog", () => {
      log.show(true);
    })
  );

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  // name 用于区分同优先级的多个状态栏项，缺失时可能显示异常
  statusBar.name = "串口助手";
  const defaultTooltip = `打开串口助手面板\n${vscode.env.appName} ${vscode.version}`;
  statusBar.text = "$(plug) 串口助手";
  // 悬停可确认当前运行环境，便于在多 IDE 场景下排查
  statusBar.tooltip = defaultTooltip;
  statusBar.command = "serialAssistant.open";
  statusBar.show();

  // 连接状态同步到状态栏：连上显示目标（如 ● COM4 115200），断开恢复默认
  const offState = monitor.onStateChanged((open, label) => {
    if (open && label) {
      statusBar.text = `$(plug) ${label}`;
      statusBar.tooltip = `串口助手：${label}\n点击打开面板`;
    } else {
      statusBar.text = "$(plug) 串口助手";
      statusBar.tooltip = defaultTooltip;
    }
  });
  context.subscriptions.push({ dispose: offState }, statusBar, monitor);
}

export function deactivate(): void {
  // 资源由 context.subscriptions 统一释放
}
