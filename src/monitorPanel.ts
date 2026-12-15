// Copyright (c) 2026 HsomeYang.
// Licensed under the MIT License.

import * as vscode from "vscode";
import { toHex } from "./linkBase";
import { DataBits, FlowControl, Parity, SerialManager, StopBits } from "./serialManager";
import { buildWebviewHtml } from "./webviewHtml";
import { TcpManager } from "./tcpManager";

type LinkMode = "serial" | "tcp";

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const DEFAULT_TCP_HOST = "127.0.0.1";
const DEFAULT_TCP_PORT = 8080;
const ESCAPE_MAP: Record<string, string> = {
  r: "\r",
  n: "\n",
  t: "\t",
  "0": "\0",
  "\\": "\\",
};

/** 退避序列（毫秒）：1.5s → 3s → 5s 封顶，总窗口约 1 分钟后放弃 */
const RECONNECT_BACKOFF_MS = [1500, 3000, 5000] as const;
const RECONNECT_DEADLINE_MS = 60_000;

interface OpenRequest {
  mode: LinkMode;
  path: string;
  host?: string;
  port?: number;
  /** TCP 连接方式：client=主动连远端（缺省），listen=在本机监听等对端连入 */
  tcpMode?: "client" | "listen";
  /** 监听绑定地址（仅 listen）：缺省 127.0.0.1；填 0.0.0.0 表示对局域网开放 */
  bindHost?: string;
  baudRate: number;
  dataBits: DataBits;
  stopBits: StopBits;
  parity: Parity;
  flow: FlowControl;
  encoding: string;
}

type IncomingMessage =
  | { type: "init" }
  | { type: "refreshPorts" }
  | { type: "savePrefs"; prefs: PanelPrefs }
  | { type: "open"; options: OpenRequest }
  | { type: "close" }
  | { type: "send"; data: string; hex: boolean; ending: string; escape: boolean }
  | { type: "encoding"; encoding: string }
  | { type: "signals"; dtr: boolean; rts: boolean }
  | { type: "reconnect"; enabled: boolean }
  | { type: "activity" }
  | { type: "save"; content: string };

/** 面板界面偏好：保存上次选的连接参数，重开面板恢复（不含连接状态本身） */
interface PanelPrefs {
  mode?: LinkMode;
  path?: string;
  baudRate?: number;
  baudCustom?: string;
  dataBits?: number;
  stopBits?: number;
  parity?: string;
  flow?: string;
  ending?: string;
  encoding?: string;
  tcpHost?: string;
  tcpPort?: string;
  tcpListen?: boolean;
  /** 监听绑定地址（仅监听模式）：缺省 127.0.0.1；0.0.0.0 表示对局域网开放 */
  bindHost?: string;
  history?: string[];
  advanced?: boolean;
}

const PREFS_KEY = "serialAssistant.panelPrefs";

/** 端口轮询间隔：活跃期 0.5 秒；面板闲置超过 PORT_IDLE_AFTER_MS 后降为 2 秒（少打扰系统枚举） */
const PORT_ACTIVE_MS = 500;
const PORT_IDLE_MS = 2000;
const PORT_IDLE_AFTER_MS = 15000;

/**
 * 底部面板视图。
 *
 * 使用 WebviewViewProvider 注册到 viewsContainers.panel，
 * 使其与「问题 / 输出 / 调试控制台 / 终端」并列为面板 Tab，
 * 而不是像 createWebviewPanel 那样占用编辑器标签页。
 */
export class SerialMonitorView implements vscode.WebviewViewProvider, vscode.Disposable {
  public static readonly viewId = "serialAssistant.main";

  private view: vscode.WebviewView | undefined;
  private readonly serial = new SerialManager();
  private readonly tcp = new TcpManager();
  private mode: LinkMode = "serial";
  private readonly prefsState: vscode.Memento | undefined;
  // 运行日志（输出通道）：只记关键事件一行，不记数据内容、不回显到接收区
  private readonly log: vscode.OutputChannel | undefined;
  // 端口列表：轮询更新下拉内容，不自动连接；可见/点开下拉时立即枚举（见 syncPorts 节流）
  private portsTimer: NodeJS.Timeout | undefined;
  // 轮询链路代号：停表/重启后旧一轮 sync 的回调不再续期，避免叠加出多条定时链
  private portWatchSeq = 0;
  private lastPortsKey = "";
  // 已打开的串口从列表消失时的去重键：同一口只提示一次，重新出现/换口后重置
  private lastGoneKey = "";
  // 断线重连：串口与 TCP 客户端意外断开时用原参数退避重试；TCP 监听模式断开后自动重回监听
  private reconnectEnabled = true;
  private reconnectTimer: NodeJS.Timeout | undefined;
  private reconnectOptions: OpenRequest | undefined;
  private reconnectAttempts = 0;
  private reconnectDeadline = 0;
  // 连接状态变化回调：状态栏用（参数为当前可读状态）
  private stateChangedHandler: ((open: boolean, label: string) => void) | undefined;
  // 同一时间只允许一次打开流程，避免重复点击把同一个端口打开两次
  private opening = false;
  // 每次发起打开/手动关闭递增：关闭后仍在等待/重试的旧打开流程据此立即取消
  private openSeq = 0;
  // 端口轮询的重入保护：慢系统上枚举可能超过一个周期
  private polling = false;
  // 最近一次真正枚举的时间戳；轮询与手动刷新共用节流，避免连点下拉时反复枚举
  private lastEnumerateAt = 0;
  // 面板最近一次交互的时刻；轮询间隔据此自适应：近期交互过用 0.5 秒，闲置后降到 2 秒
  private lastActivityAt = 0;
  private messageDisposable: vscode.Disposable | undefined;
  // 面板被关闭重建后要把 DTR/RTS 回填给界面，宿主侧得记住当前电平
  private signals = { dtr: true, rts: true };

  constructor(state?: vscode.Memento, log?: vscode.OutputChannel) {
    this.prefsState = state;
    this.log = log;
    const bind = (link: SerialManager | TcpManager): void => {
      link.onData((text, hex) => {
        void this.post({ type: "data", text, hex, ts: Date.now() });
      });
      link.onClosed((reason) => {
        this.logLine("连接关闭" + (reason ? `：${reason}` : ""));
        void this.post({ type: "closed", reason });
        // 监听模式对端断开后仍在监听：状态保持打开（等下一个），只提示一行
        void this.postState();
        // 意外断开时尝试重连（串口与 TCP 客户端；监听模式由 TcpManager 内部自动重回监听）
        this.scheduleReconnect();
      });
    };

    bind(this.serial);
    bind(this.tcp);
  }

  /** 当前生效的连接层，状态查询与数据写入都走它 */
  private get link(): SerialManager | TcpManager {
    return this.mode === "tcp" ? this.tcp : this.serial;
  }

  /** 注册连接状态变化回调（状态栏用）；返回取消函数 */
  public onStateChanged(handler: (open: boolean, label: string) => void): () => void {
    this.stateChangedHandler = handler;
    return () => {
      if (this.stateChangedHandler === handler) {
        this.stateChangedHandler = undefined;
      }
    };
  }

  public resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = buildWebviewHtml();

    this.messageDisposable?.dispose();
    this.messageDisposable = view.webview.onDidReceiveMessage((message: IncomingMessage) => {
      this.handleMessage(message);
    });

    // 切到别的面板 Tab 时视图仍存活但不可见（retainContextWhenHidden）：
    // 立即停掉端口轮询（省原生调用），数据仍由宿主侧继续收、只攒进界面 records；
    // 切回可见时立即枚举并通知界面补渲染最近 2000 行 DOM。主面板关闭走下面的 onDidDispose
    view.onDidChangeVisibility(() => {
      if (view.visible) {
        this.startPortWatch();
        void this.syncPorts(true);
        void this.post({ type: "becameVisible" });
      } else {
        this.stopPortWatch();
        void this.post({ type: "becameHidden" });
      }
    });

    // 面板被关闭时仅解除引用，保持串口连接，重新打开后仍可继续收发
    view.onDidDispose(() => {
      this.view = undefined;
      this.messageDisposable?.dispose();
      this.messageDisposable = undefined;
      // 界面没了就不必继续枚举端口，省掉一轮轮原生调用
      this.stopPortWatch();
    });

    this.startPortWatch();
    // 重建出来的 webview 是全新默认界面，必须回推真实状态，
    // 否则会显示「未连接 / 开始监视」，而端口其实还开着
    void this.postState();
  }

  /** 端口列表定时轮询：活跃时 0.5 秒、闲置 15 秒后降到 2 秒（自调度），不可见/销毁时停表。首刷只走 init，不在此重复枚举。 */
  private startPortWatch(): void {
    if (this.portsTimer) {
      return;
    }
    this.lastPortsKey = "";
    this.lastGoneKey = "";
    this.lastActivityAt = Date.now();
    const seq = ++this.portWatchSeq;
    const tick = (): void => {
      void this.syncPorts(false).finally(() => {
        if (seq !== this.portWatchSeq || !this.portsTimer) {
          return; // 已停表/重启（旧链路的回调不再续期，避免定时器叠加）
        }
        const idle = Date.now() - this.lastActivityAt > PORT_IDLE_AFTER_MS;
        this.portsTimer = setTimeout(tick, idle ? PORT_IDLE_MS : PORT_ACTIVE_MS);
        this.portsTimer.unref?.();
      });
    };
    this.portsTimer = setTimeout(tick, PORT_ACTIVE_MS);
    this.portsTimer.unref?.();
  }

  private stopPortWatch(): void {
    this.portWatchSeq += 1;
    if (this.portsTimer) {
      clearTimeout(this.portsTimer);
      this.portsTimer = undefined;
    }
    this.polling = false;
  }

  /**
   * 枚举端口并推送给界面。
   *
   * 稳态轮询按活跃度自适应（活跃 0.5 秒 / 闲置 2 秒，见 PORT_* 常量），列表没变就不推；
   * 刚切回面板或点开下拉时走 force=true 立即枚举，但距上次真正枚举不足 0.8 秒则直接复用
   * 现有列表，避免连点下拉把系统枚举打爆。force 时的失败报到接收区，轮询失败保持原列表。
   */
  private async syncPorts(force: boolean): Promise<void> {
    if (!this.view || this.polling) {
      return;
    }
    if (force && Date.now() - this.lastEnumerateAt < 800 && this.lastPortsKey !== "") {
      return;
    }
    this.polling = true;
    try {
      const ports = await this.serial.listPorts();
      this.lastEnumerateAt = Date.now();
      // 比较键含 path + 友好名：同一 COM 号换设备（拔掉插了另一个）时也能刷出新名字
      const key = ports
        .map((port) => port.path + "\u0001" + (port.friendlyName ?? port.manufacturer ?? ""))
        .join("\u0002");
      const openedPath = this.serial.openedPath;
      const openedGone =
        openedPath !== undefined && !ports.some((port) => port.path === openedPath);
      // 「已打开的口消失」只提示一次（口重新出现或换口后重置），避免每轮轮询刷一行
      const goneKey = openedGone ? openedPath : "";
      const firstGoneNotice = goneKey !== "" && goneKey !== this.lastGoneKey;
      this.lastGoneKey = goneKey;
      if (force || key !== this.lastPortsKey) {
        this.lastPortsKey = key;
        await this.post({ type: "ports", ports });
      }
      if (firstGoneNotice) {
        await this.notify("已打开的串口 " + openedPath + " 不在列表中，可能已被拔出");
      }
    } catch (error) {
      if (force) {
        await this.notify("枚举串口失败：" + this.describe(error));
      }
    } finally {
      this.polling = false;
    }
  }

  public dispose(): void {
    this.stopReconnect();
    this.stopPortWatch();
    this.messageDisposable?.dispose();
    this.messageDisposable = undefined;
    this.serial.dispose();
    this.tcp.dispose();
  }

  private handleMessage(message: IncomingMessage): void {
    switch (message.type) {
      case "init":
        // 页面加载完成（含面板关闭后重建）：首次推送端口列表与真实连接状态。
        // resolveWebviewView 里推的那次早于页面加载，会被丢弃
        // 偏好（上次的端口/波特率/编码等）比连接状态更早下发，让界面先恢复成上次的样子
        void this.post({ type: "prefs", prefs: this.loadPrefs() });
        void this.syncPorts(true);
        void this.postState();
        break;
      case "refreshPorts":
        // 用户点开端口下拉时触发：立即枚举（内部有 0.8 秒节流，不会连点刷爆系统）
        void this.syncPorts(true);
        break;
      case "savePrefs":
        this.savePrefs(message.prefs);
        break;
      case "open":
        void this.openPort(message.options);
        break;
      case "close":
        void this.closePort();
        break;
      case "send":
        void this.sendData(message.data, message.hex, message.ending, message.escape);
        break;
      case "encoding":
        // 两层都要设置：只改 serial 会让 TCP 模式下的编码切换完全失效
        this.serial.setEncoding(message.encoding);
        this.tcp.setEncoding(message.encoding);
        break;
      case "signals":
        this.signals = { dtr: message.dtr, rts: message.rts };
        void this.applySignals();
        break;
      case "reconnect":
        this.reconnectEnabled = message.enabled;
        if (!message.enabled) {
          this.stopReconnect();
        }
        break;
      case "activity":
        // 面板交互信号：刷新活跃时刻，下一轮端口轮询据此选 0.5 秒还是 2 秒
        this.lastActivityAt = Date.now();
        break;
      case "save":
        void this.saveLog(message.content);
        break;
      default:
        break;
    }
  }

  private async openPort(request: OpenRequest): Promise<void> {
    // 上一次打开还没结束（含 5 秒等待窗口）时不再启动第二次：
    // 否则同一个串口会被打开两次，数据重复回显、句柄互相顶掉
    if (this.opening) {
      await this.notify("正在打开连接，请稍候…");
      await this.postState();
      return;
    }

    this.opening = true;
    const seq = ++this.openSeq;
    try {
      // 另一条链路还开着时不允许切换，避免串口与 TCP 同时存在两条数据流
      const otherBusy =
        request.mode === "tcp" ? this.serial.isOpen : this.tcp.busy;
      if (otherBusy) {
        await this.notify(
          request.mode === "tcp" ? "请先断开串口，再切换到 TCP" : "请先断开 TCP，再切换到串口"
        );
        await this.postState();
        return;
      }

      this.stopReconnect();
      this.reconnectOptions = undefined;

      if (request.mode === "tcp") {
        const openTcp = request.tcpMode === "listen"
          ? this.tcp.listen(request.port || DEFAULT_TCP_PORT, request.bindHost || DEFAULT_TCP_HOST, request.encoding)
          : this.tcp.open(request.host || DEFAULT_TCP_HOST, request.port || DEFAULT_TCP_PORT, request.encoding);
        try {
          await openTcp;
          if (seq !== this.openSeq) {
            // 打开期间已被手动关闭：若迟到连上也立即收掉，不保留连接
            await this.tcp.close();
          } else if (this.tcp.isOpen || this.tcp.listening) {
            // 只有真正连上（或监听已就绪）才切换模式；监听已就绪即可视为已打开
            this.mode = "tcp";
            this.reconnectOptions = request;
          } else {
            // 打开期间可能被手动断开/取消：确认仍处于已连或监听就绪才算成功
            throw new Error("连接已关闭");
          }
        } catch (error) {
          if (seq === this.openSeq) {
            await this.notify("打开失败：" + this.describe(error));
          }
        }
        await this.postState();
        return;
      }

      // 串口：设备可能刚插入而系统尚未枚举完成，给 5 秒窗口反复尝试
      const deadline = Date.now() + 5000;
      let lastError: unknown = new Error("设备未就绪");
      let announced = false;

      for (;;) {
        if (seq !== this.openSeq) {
          await this.postState();
          return;
        }
        try {
          // 初始电平随打开一起下发（见 SerialManager.open），面板重建推送到达前就已生效
          await this.serial.open({ ...request, dtr: this.signals.dtr, rts: this.signals.rts });
          if (seq !== this.openSeq) {
            // 打开期间已被手动关闭：迟到打开也立即收掉
            await this.serial.close();
          } else if (this.serial.isOpen) {
            this.mode = "serial";
            // 记录成功参数，断开后按原样重连
            this.reconnectOptions = request;
          } else {
            // 打开期间被拔出：不能再记成打开成功并保留参数
            throw new Error("连接已关闭");
          }
          await this.postState();
          return;
        } catch (error) {
          if (seq !== this.openSeq) {
            await this.postState();
            return;
          }
          lastError = error;

          // 占用、权限等问题不会自愈，立即结束等待
          if (!this.isPortMissing(error) || Date.now() >= deadline) {
            break;
          }

          if (!announced) {
            announced = true;
            await this.post({ type: "waiting", path: request.path });
          }
          await delay(500);
        }
      }

      await this.notify("打开失败：" + this.describe(lastError));
      await this.postState();
    } finally {
      this.opening = false;
    }
  }

  /** 错误文本（小写）是否包含任一关键字 */
  private errorIncludes(error: unknown, needles: string[]): boolean {
    const text = this.describe(error).toLowerCase();
    return needles.some((needle) => text.includes(needle));
  }

  /** 判断是否为「端口当前不存在」，这类错误值得等待重试 */
  private isPortMissing(error: unknown): boolean {
    return this.errorIncludes(error, ["file not found", "not found", "no such file", "系统找不到"]);
  }

  /** 判断是否为「端口被占用/拒绝访问」，这类错误重试也不会自愈 */
  private isPortBusy(error: unknown): boolean {
    return this.errorIncludes(error, [
      "access denied",
      "access is denied",
      "拒绝访问",
      "eacces",
      "ebusy",
      "device or resource busy",
    ]);
  }

  private async closePort(): Promise<void> {
    // 手动停止意味着主动断开，不再重连；并让进行中的打开/等待循环立即失效
    this.openSeq += 1;
    this.stopReconnect();
    this.reconnectOptions = undefined;
    await this.serial.close();
    await this.tcp.close();
    await this.postState();
  }

  /** 意外断开后按退避序列重试：1.5s → 3s → 5s 封顶，总窗口约 1 分钟。监听模式不走这里（内部自恢复）。 */
  private scheduleReconnect(): void {
    if (!this.reconnectEnabled || this.reconnectTimer || !this.reconnectOptions) {
      return;
    }
    if (this.reconnectOptions.mode === "tcp" && this.reconnectOptions.tcpMode === "listen") {
      return;
    }

    this.reconnectAttempts = 0;
    this.reconnectDeadline = Date.now() + RECONNECT_DEADLINE_MS;
    void this.post({ type: "reconnecting", attempt: 0 });
    this.scheduleNextReconnect();
  }

  private scheduleNextReconnect(): void {
    const step = RECONNECT_BACKOFF_MS[Math.min(this.reconnectAttempts, RECONNECT_BACKOFF_MS.length - 1)];
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.tryReconnect();
    }, step);
  }

  private async tryReconnect(): Promise<void> {
    const options = this.reconnectOptions;
    if (!options) {
      this.stopReconnect();
      return;
    }

    const alreadyOpen = options.mode === "tcp" ? this.tcp.isOpen : this.serial.isOpen;
    if (alreadyOpen) {
      this.stopReconnect();
      return;
    }

    // 上一次 open 还没回调（打开可能耗时数秒）时不要叠加第二次，
    // 否则同一个端口会被两个实例同时打开
    if (this.opening) {
      this.scheduleNextReconnect();
      return;
    }

    this.reconnectAttempts += 1;
    const tcpHost = options.host || DEFAULT_TCP_HOST;
    const tcpPort = options.port || DEFAULT_TCP_PORT;
    const where = options.mode === "tcp" ? `${tcpHost}:${tcpPort}` : options.path;
    if (Date.now() >= this.reconnectDeadline) {
      this.stopReconnect();
      await this.notify(`重连失败：${where} 约 1 分钟未恢复，请检查连接`);
      return;
    }

    this.opening = true;
    try {
      if (options.mode === "tcp") {
        await this.tcp.open(tcpHost, tcpPort, options.encoding);
        this.mode = "tcp";
      } else {
        await this.serial.open({ ...options, dtr: this.signals.dtr, rts: this.signals.rts });
      }
      this.stopReconnect();
      await this.postState();
      await this.notify("已重连 " + where);
    } catch (error) {
      // 端口被占用不会自愈：立即停掉重连并说明，不再反复刷屏
      if (options.mode === "serial" && this.isPortBusy(error)) {
        this.stopReconnect();
        await this.notify("端口 " + options.path + " 被其他程序占用，重连已停止；关闭占用后点「开始监视」即可");
        return;
      }
      // 仍未就绪：安排下一次退避重试（徽章保持未连接，详情只在日志）
      void this.post({ type: "reconnecting", attempt: this.reconnectAttempts });
      this.scheduleNextReconnect();
    } finally {
      this.opening = false;
    }
  }

  private stopReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    this.reconnectAttempts = 0;
    this.reconnectDeadline = 0;
  }

  private async sendData(data: string, hex: boolean, ending: string, escape: boolean): Promise<void> {
    const endingLabel =
      ending === "\r\n" ? " <CRLF>" : ending === "\r" ? " <CR>" : ending === "\n" ? " <LF>" : "";

    try {
      // 允许「只发行尾符」：内容为空但有行尾时，发送的就是行尾字节
      const payload = this.toBuffer(data, hex, escape);
      const trailer = ending ? Buffer.from(ending, "utf8") : Buffer.alloc(0);
      if (payload.length === 0 && trailer.length === 0) {
        throw new Error("发送内容为空");
      }
      const buffer = trailer.length > 0 ? Buffer.concat([payload, trailer]) : payload;

      await this.link.write(buffer);

      // 回显发送内容，便于在接收区区分「我发了什么」与「设备回了什么」
      await this.post({
        type: "tx",
        text: data + endingLabel,
        hex: toHex(buffer),
        ts: Date.now(),
        ok: true,
      });
    } catch (error) {
      // 发送失败同样回显，便于确认「尝试发送了什么」，界面会标记失败
      await this.post({
        type: "tx",
        text: data + endingLabel,
        hex: "",
        ts: Date.now(),
        ok: false,
      });
      await this.notify(this.describe(error));
    }
  }

  private async saveLog(content: string): Promise<void> {
    const target = await vscode.window.showSaveDialog({
      saveLabel: "保存",
      filters: {
        "文本文件": ["txt", "log"],
        "所有文件": ["*"],
      },
    });

    if (!target) {
      return;
    }

    try {
      await vscode.workspace.fs.writeFile(target, Buffer.from(content, "utf8"));
      await this.notify("日志已保存：" + target.fsPath);
    } catch (error) {
      await this.notify("保存失败：" + this.describe(error));
    }
  }

  private toBuffer(data: string, hex: boolean, escape: boolean): Buffer {
    if (hex) {
      const clean = data.replace(/[\s,]/g, "");
      // 空内容返回空缓冲，由 sendData 结合行尾统一判断「只发行尾符」
      if (clean.length === 0) {
        return Buffer.alloc(0);
      }
      if (!/^[0-9a-fA-F]+$/.test(clean)) {
        throw new Error("十六进制发送失败：包含非十六进制字符");
      }
      if (clean.length % 2 !== 0) {
        throw new Error("十六进制发送失败：字符个数必须为偶数");
      }
      return Buffer.from(clean, "hex");
    }

    return escape ? this.unescapeToBuffer(data) : Buffer.from(data, "utf8");
  }

  /**
   * 把 \\r \\n \\t \\0 \\\\ 与 \\xNN 解析为实际字节。
   * \\xNN 必须直接产生单字节，不能走 UTF-8 编码，否则会变成两字节。
   */
  private unescapeToBuffer(data: string): Buffer {
    const parts: Buffer[] = [];
    let literal = "";
    const flushLiteral = (): void => {
      if (literal.length > 0) {
        parts.push(Buffer.from(literal, "utf8"));
        literal = "";
      }
    };
    let index = 0;

    while (index < data.length) {
      const current = data[index];

      if (current === "\\" && index + 1 < data.length) {
        const next = data[index + 1];

        if (next === "x" && /^[0-9a-fA-F]{2}$/.test(data.slice(index + 2, index + 4))) {
          flushLiteral();
          parts.push(Buffer.from([parseInt(data.slice(index + 2, index + 4), 16)]));
          index += 4;
          continue;
        }

        if (ESCAPE_MAP[next] !== undefined) {
          flushLiteral();
          parts.push(Buffer.from(ESCAPE_MAP[next], "utf8"));
          index += 2;
          continue;
        }
      }

      literal += current;
      index += 1;
    }

    flushLiteral();
    return Buffer.concat(parts);
  }

  private async applySignals(): Promise<void> {
    // 控制线只对串口有意义
    if (this.mode === "tcp") {
      return;
    }
    try {
      await this.serial.setSignals(this.signals);
    } catch (error) {
      await this.notify("设置 DTR/RTS 失败：" + this.describe(error));
    }
  }

  private async postState(): Promise<void> {
    const link = this.link;
    const open = link.isOpen;
    // 监听模式：server 已就绪即视为打开（还没对端时也要能收起/切换）
    const listening = this.mode === "tcp" && this.tcp.listening;
    const effectiveOpen = open || listening;
    await this.post({
      type: "state",
      open: effectiveOpen,
      tcpMode: this.reconnectOptions?.tcpMode,
      mode: this.mode,
      // 面板重建后据此回填界面，避免显示状态与真实连接不一致
      encoding: link.currentEncoding,
      baudRate: this.mode === "serial" ? this.serial.baudRate : undefined,
      dtr: this.signals.dtr,
      rts: this.signals.rts,
      reconnect: this.reconnectEnabled,
    });
    this.notifyStateChanged(effectiveOpen);
  }

  /** 状态栏用的连接标签：已连接显示目标，未连接显示空 */
  private currentStatusLabel(): string {
    const link = this.link;
    if (this.mode === "serial") {
      if (!link.isOpen) {
        return "";
      }
      const path = link.openedPath ?? this.reconnectOptions?.path ?? "";
      const baud = this.serial.baudRate;
      return baud ? `${path} ${baud}` : path;
    }
    if (this.tcp.listening) {
      const opts = this.reconnectOptions;
      const base = `${opts?.bindHost || DEFAULT_TCP_HOST}:${opts?.port || DEFAULT_TCP_PORT}`;
      return this.tcp.isOpen ? `${base} ← ${link.openedPath ?? ""}` : `监听 ${base}`;
    }
    return link.isOpen ? (link.openedPath ?? "") : "";
  }

  private notifyStateChanged(open: boolean): void {
    try {
      this.stateChangedHandler?.(open, this.currentStatusLabel());
    } catch {
      // 回调抛错不影响主流程
    }
  }

  /** 读取上次保存的面板偏好（无则 undefined）。extension.ts 在构造时注入 Memento。 */
  private loadPrefs(): PanelPrefs | undefined {
    return this.prefsState?.get<PanelPrefs>(PREFS_KEY);
  }

  private savePrefs(prefs: PanelPrefs): void {
    void this.prefsState?.update(PREFS_KEY, prefs);
  }

  /* 接收区提示（用户可见）；同时落运行日志一行，仅供排查，不含数据内容 */
  private async notify(text: string): Promise<void> {
    this.logLine(text);
    await this.post({ type: "error", message: text });
  }

  /** 写一行运行日志：带本地时间（到秒），只记关键事件，不碰数据正文 */
  private logLine(text: string): void {
    try {
      const d = new Date();
      const pad = (n: number): string => String(n).padStart(2, "0");
      const ts = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      this.log?.appendLine(`[${ts}] ${text}`);
    } catch {
      // 日志通道不可用时忽略，不影响主流程
    }
  }

  private async post(message: unknown): Promise<void> {
    const view = this.view;
    if (!view) {
      return;
    }
    try {
      await view.webview.postMessage(message);
    } catch {
      // 视图已销毁时 postMessage 会抛错，丢弃本次推送即可
    }
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
