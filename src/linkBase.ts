// Copyright (c) 2026 HsomeYang.
// Licensed under the MIT License.

import { TextDecoder } from "util";

export type DataHandler = (text: string, hex: string) => void;
export type CloseHandler = (reason?: string) => void;

/** 串口与 TCP 底层流共有的写侧能力（SerialPort 与 net.Socket 均满足） */
export interface ByteStream {
  readonly writableLength: number;
  write(data: Buffer, callback: (error?: Error | null) => void): boolean;
  once(event: "drain", listener: () => void): unknown;
  removeListener(event: "drain", listener: () => void): unknown;
}

/**
 * Shared part of the serial and TCP links: incremental decoding, event
 * dispatch and queued/backpressured writes. Subclasses only handle
 * connect/disconnect, expose the active writable stream via `writable`,
 * and call handleChunk() when data arrives.
 *
 * Decoding is incremental (stream: true) so multi-byte characters split across
 * chunks are restored correctly instead of showing half a glyph.
 */
export abstract class LinkBase {
  private decoder = new TextDecoder("utf-8");
  private encoding = "utf-8";

  private readonly dataHandlers: DataHandler[] = [];
  private readonly closeHandlers: CloseHandler[] = [];

  public abstract get isOpen(): boolean;

  public abstract close(): Promise<void>;

  /** 子类提供当前可写的底层流；未连接时返回 undefined */
  protected abstract get writable(): ByteStream | undefined;

  /** 底层不可写时的报错文案 */
  protected abstract get closedMessage(): string;

  // 写入串行链：入队顺序即发送顺序，等待 drain 时后续写入不再往底层塞字节
  private writeChain: Promise<void> = Promise.resolve();
  private writeQueuedBytes = 0;

  /** 串行发送一块字节：等前面字节排空再写本块；超 256KB 直接拒绝，避免对端不读时无限积压 */
  public write(data: Buffer): Promise<void> {
    if (data.length > 256 * 1024) {
      return Promise.reject(new Error("单次发送过长（上限 256KB）"));
    }
    this.writeQueuedBytes += data.length;
    if (this.writeQueuedBytes > 1024 * 1024) {
      this.writeQueuedBytes -= data.length;
      return Promise.reject(new Error("发送缓冲已满，请稍后重试"));
    }
    const task = this.writeChain.then(async () => {
      try {
        await this.waitDrain();
        await this.writeRaw(data);
      } finally {
        this.writeQueuedBytes -= data.length;
        if (this.writeQueuedBytes < 0) {
          this.writeQueuedBytes = 0;
        }
      }
    });
    // 链上吞掉失败：单块失败不能中断后面排队的块
    this.writeChain = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }

  /** 等底层可写（drain）；流已可写时直接 resolve，久等无 drain 则超时放行 */
  private waitDrain(): Promise<void> {
    const stream = this.writable;
    if (!stream || stream.writableLength === 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        stream.removeListener("drain", onDrain);
        resolve();
      }, 3000);
      const onDrain = (): void => {
        clearTimeout(timer);
        resolve();
      };
      stream.once("drain", onDrain);
    });
  }

  /** 把字节交给底层流并等写回调；串行化与 drain 等待由 write() 统一做 */
  private writeRaw(data: Buffer): Promise<void> {
    const stream = this.writable;
    if (!stream) {
      return Promise.reject(new Error(this.closedMessage));
    }
    return new Promise<void>((resolve, reject) => {
      stream.write(data, (error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  public onData(handler: DataHandler): void {
    this.dataHandlers.push(handler);
  }

  public onClosed(handler: CloseHandler): void {
    this.closeHandlers.push(handler);
  }

  /** 当前生效的解码方式，供界面在面板重建后回填 */
  public get currentEncoding(): string {
    return this.encoding;
  }

  public setEncoding(encoding: string): void {
    // 换编码前先把增量解码器里攒着的半截字符 flush 出来，否则一换编码就丢一个字符。
    try {
      const tail = this.decoder.decode();
      if (tail) {
        for (const handler of this.dataHandlers) {
          handler(tail, "");
        }
      }
    } catch {
      // 解码器已失效时忽略
    }
    try {
      this.decoder = new TextDecoder(encoding);
      this.encoding = encoding;
    } catch {
      this.decoder = new TextDecoder("utf-8");
      this.encoding = "utf-8";
    }
  }

  public dispose(): void {
    void this.close();
  }

  /** 解码一个数据分片：text 供文本视图，hex 供十六进制视图 */
  protected handleChunk(chunk: Buffer): void {
    const text = this.decoder.decode(chunk, { stream: true });
    const hex = toHex(chunk);
    for (const handler of this.dataHandlers) {
      handler(text, hex);
    }
  }

  protected emitClosed(reason?: string): void {
    for (const handler of this.closeHandlers) {
      handler(reason);
    }
  }
}

export function toHex(chunk: Buffer): string {
  const pairs = chunk.toString("hex").match(/../g);
  return pairs ? pairs.join(" ").toUpperCase() : "";
}
