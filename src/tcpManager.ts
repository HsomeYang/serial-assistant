// Copyright (c) 2026 HsomeYang.
// Licensed under the MIT License.

import * as net from "net";
import { ByteStream, LinkBase } from "./linkBase";

/** 连接建立的超时时间：必须小于界面 12 秒的「打开超时」兜底，否则用户只看到超时而不知原因 */
const CONNECT_TIMEOUT = 8000;

/**
 * TCP 连接管理，对外接口与 SerialManager 保持一致。
 *
 * 用于监视网络侧的数据流：ESP32 的 WiFi 日志、串口服务器转发的串口数据等。
 * 解码与事件分发由 LinkBase 统一处理，这里只负责连接的建立与释放。
 */
export class TcpManager extends LinkBase {
  // 连接中与已连接都由该字段持有，close() 才能取消进行中的 connect
  private socket: net.Socket | undefined;
  private connected = false;
  // 防止 error 与 close 重复上报
  private closing = false;
  private target = "";
  // 连接被取消时用来结算仍在等待的 open()/listen()，否则调用方会永久 await
  private pendingCancel: ((error: Error) => void) | undefined;
  // 监听模式：server 持有、已有对端连接时拒绝第二个；对端断开后自动重回监听
  private server: net.Server | undefined;
  private listenPort = 0;
  private listenHost = "127.0.0.1";

  private readonly onChunk = (chunk: Buffer): void => this.handleChunk(chunk);
  private readonly onSocketError = (error: Error): void => this.handleClosed(error.message);
  private readonly onSocketClose = (): void => this.handleClosed();

  public get isOpen(): boolean {
    return this.connected && this.socket !== undefined && !this.socket.destroyed;
  }

  /** 连接中、已连接或监听中，用于拒绝重复发起连接 */
  public get busy(): boolean {
    return this.socket !== undefined || this.server !== undefined;
  }

  /** 是否处于监听模式（已建 server 或等对端期间） */
  public get listening(): boolean {
    return this.server !== undefined;
  }

  public get openedPath(): string | undefined {
    return this.isOpen ? this.target : undefined;
  }

  public open(host: string, port: number, encoding: string): Promise<void> {
    if (this.busy) {
      return Promise.reject(new Error("连接已建立或正在连接，请先断开"));
    }

    this.setEncoding(encoding);
    this.target = host + ":" + port;
    this.closing = false;

    return new Promise<void>((resolve, reject) => {
      const socket = net.connect({ host, port });
      // 立即登记，close() 才能销毁尚未连上的 socket
      this.socket = socket;

      let settled = false;
      let timer: NodeJS.Timeout | undefined;

      const fail = (error: Error): void => {
        if (settled) {
          return;
        }
        settled = true;
        this.pendingCancel = undefined;
        if (timer) {
          clearTimeout(timer);
          timer = undefined;
        }
        this.abandon(socket);
        if (this.socket === socket) {
          this.socket = undefined;
          this.connected = false;
        }
        reject(error);
      };

      // 未配置超时的话，不可达主机会让 SYN 重试几十秒，期间界面还能再点一次「开始监视」
      timer = setTimeout(() => {
        fail(new Error("连接 " + this.target + " 超时（" + CONNECT_TIMEOUT / 1000 + " 秒）"));
      }, CONNECT_TIMEOUT);

      this.pendingCancel = fail;
      socket.once("error", fail);
      socket.once("connect", () => {
        if (settled) {
          return;
        }
        settled = true;
        this.pendingCancel = undefined;
        if (timer) {
          clearTimeout(timer);
          timer = undefined;
        }
        socket.removeListener("error", fail);

        // 连接期间被 close() 取消：此时 this.socket 已被清空，丢弃这个迟到的连接
        if (this.socket !== socket) {
          this.abandon(socket);
          reject(new Error("连接已取消"));
          return;
        }

        this.connected = true;
        this.attachSocket(socket);
        resolve();
      });
    });
  }

  public close(): Promise<void> {
    const socket = this.socket;
    this.socket = undefined;
    this.connected = false;
    this.closing = true;
    this.listenPort = 0;

    // 连接中的 open() 必须一并结算，否则调用方会永久 await、打开流程再也进不去
    const cancel = this.pendingCancel;
    this.pendingCancel = undefined;
    if (cancel) {
      cancel(new Error("连接已取消"));
    }

    // 监听模式：先关 server（不再接新连接）再断开当前对端
    const server = this.server;
    this.server = undefined;
    if (server) {
      try {
        server.close();
      } catch {
        // 已关过，忽略
      }
    }

    if (!socket) {
      return Promise.resolve();
    }

    // 只摘自己的监听；随后仍可能收到 ECONNRESET，留空监听兜底
    this.detach(socket);

    if (socket.destroyed) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        resolve();
      };

      // 对端不回应 FIN 时 end 可能长时间不回调，超时后强制销毁
      const timer = setTimeout(() => {
        this.destroyQuietly(socket);
        finish();
      }, 1000);

      socket.end(() => {
        clearTimeout(timer);
        this.destroyQuietly(socket);
        finish();
      });
    });
  }

  /** 底层写侧流：仅在连接建立时可用 */
  protected get writable(): ByteStream | undefined {
    return this.isOpen ? this.socket : undefined;
  }

  protected get closedMessage(): string {
    return "连接未建立";
  }

  /**
   * 监听模式：在本机 bindHost:port 上等对端连入（只接一个）。
   * listen 成功即 resolve（不等对端）；对端连入后数据/写入走同一套回调。
   * 对端断开时自动回到监听等待下一个（除非 close() 已关）。重复 listen 直接 reject。
   */
  public listen(port: number, bindHost: string, encoding: string): Promise<void> {
    if (this.busy) {
      return Promise.reject(new Error("已在连接或监听中，请先断开"));
    }
    this.setEncoding(encoding);
    this.closing = false;
    this.listenPort = port;
    this.listenHost = bindHost;
    this.target = bindHost + ":" + port;

    return new Promise<void>((resolve, reject) => {
      const server = net.createServer();
      this.server = server;
      let settled = false;
      const fail = (error: Error): void => {
        if (settled) {
          return;
        }
        settled = true;
        this.pendingCancel = undefined;
        try {
          server.close();
        } catch {
          // 忽略
        }
        if (this.server === server) {
          this.server = undefined;
          this.listenPort = 0;
        }
        reject(error);
      };
      // 监听启动中也可能被 close() 取消：登记取消函数，避免打开流程永久 await
      this.pendingCancel = fail;
      server.once("error", fail);
      server.on("connection", (sock) => {
        // 只接一个：server 已关闭或已有对端时直接断开新连入者
        if (this.server !== server || this.isOpen) {
          sock.destroy();
          return;
        }
        this.adoptSocket(sock);
      });
      server.listen(port, bindHost, () => {
        if (settled) {
          return;
        }
        settled = true;
        this.pendingCancel = undefined;
        server.removeListener("error", fail);
        server.on("error", () => undefined);
        resolve();
      });
    });
  }

  /** 给已连接 socket 挂上收发监听与低延迟选项（主动连接与监听接入共用） */
  private attachSocket(socket: net.Socket): void {
    // 小包实时日志关掉 Nagle，避免多出几十毫秒延迟；KeepAlive 用于发现半开连接
    socket.setNoDelay(true);
    socket.setKeepAlive(true, 10000);
    socket.on("data", this.onChunk);
    socket.on("error", this.onSocketError);
    socket.on("close", this.onSocketClose);
  }

  /** 把已接受的 socket 纳入收发：关闭时若还在监听则自动等下一个 */
  private adoptSocket(sock: net.Socket): void {
    this.socket = sock;
    this.connected = true;
    this.closing = false;
    this.target = sock.remoteAddress ? sock.remoteAddress + ":" + (sock.remotePort ?? "") : this.target;
    this.attachSocket(sock);
  }

  private handleClosed(reason?: string): void {
    const socket = this.socket;
    if (this.closing || !socket) {
      return;
    }

    this.closing = true;
    this.socket = undefined;
    this.connected = false;
    this.detach(socket);
    this.destroyQuietly(socket);

    // 监听模式对端断开：不清 server，自动回到「等待下一个」；宿主层不走退避重连
    if (this.server && this.listenPort > 0) {
      this.target = this.listenHost + ":" + this.listenPort;
    }
    this.emitClosed(reason);
  }

  /** 摘掉自己的监听，并挂一个空 error 监听兜底 */
  private detach(socket: net.Socket): void {
    socket.removeListener("data", this.onChunk);
    socket.removeListener("error", this.onSocketError);
    socket.removeListener("close", this.onSocketClose);
    socket.on("error", () => undefined);
  }

  /** 销毁一个可能仍在连接中的 socket */
  private abandon(socket: net.Socket): void {
    socket.removeAllListeners();
    socket.on("error", () => undefined);
    this.destroyQuietly(socket);
  }

  private destroyQuietly(socket: net.Socket): void {
    try {
      if (!socket.destroyed) {
        socket.destroy();
      }
    } catch {
      // 已销毁，忽略
    }
  }
}
