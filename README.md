# 串口助手

在 VS Code 底部面板里调试串口。串口直连或 TCP 网络连接，中文不乱码，HEX 收发、时间戳、日志保存都在一个面板里，不占额外窗口——改完代码按 `Ctrl+J` 就能看设备输出。

![打开串口助手面板](docs/open-serial-assistant.gif)

点状态栏右侧的「串口助手」即可打开底部面板（动图在 `docs/open-serial-assistant.gif`，由 `docs/generate_open_gif.py` 生成，非实拍，演示面板打开后的逐行接收区样式；打包时一并带上，扩展详情页可正常显示）。

## 功能

| 分类 | 能力 |
|---|---|
| 连接 | 串口直连 / TCP 客户端 / TCP 本机监听（绑定地址可填 `127.0.0.1` 或 `0.0.0.0`）；波特率（15 个预设 + 自定义）、数据位、停止位、校验位、流控制全配 |
| 中文 | UTF-8 / GB18030 / Latin1；**增量解码**，多字节字符被分包截断也不会出现半个汉字 |
| 收发 | ASCII 与十六进制双向切换；行尾符（无 / LF / CR / CRLF）；转义 `\r` `\n` `\t` `\xNN`；循环发送；发送历史（输入框上下键）；发送始终回显 |
| 显示 | 毫秒级时间戳并标注收发方向（固定显示）；无气泡日志式逐行显示：每条接收行独占一行、紧凑行距、行首固定时间列对齐，相邻接收行之间以细分隔横线区分，连续相同的行合并显示为「666 ×N」（次数用亮蓝底白字加粗大字号胶囊徽标展示，原始记录仍保留供过滤和保存）；秒变化在行首显示 `[HH:MM:SS收]` 标记并在该行上方加粗分隔线，每条接收行都显示自己的毫秒（低对比三位数字加 `ms` 单位，如 `009 ms`），无秒标记的行用隐藏秒标记占位，使各行毫秒从同一水平位置起对齐显示，空行忽略；分片先拼接再拆行、不拆断词句；发送行浅绿底、失败浅红，系统提示整行小字，各自独占整行；新数据到达或发送指令时自动追到底部（滚回底部后继续跟随）；多词过滤（空格/逗号分隔，任一命中，精确到分片）且命中片段标红；保存为 txt / log（按分片逐段带时间戳） |
| 稳定性 | DTR / RTS 手动电平；断线退避重连（1.5s→3s→5s，约 1 分钟）；写入背压（串行排队，超限拒绝）；打开前 5 秒等待设备枚举；关闭操作可中止进行中的打开/监听启动，失败打开不会改写当前连接方式 |

## 安装

- **商店**：VS Code 系列在扩展视图搜索「串口助手」，或[打开商店页面](https://marketplace.visualstudio.com/items?itemName=HsomeYang.serial-assistant)；使用 Open VSX 的 IDE（TRAE / CodeBuddy / Cursor 等）可搜索「串口助手」或[打开 Open VSX 页面](https://open-vsx.org/extension/HsomeYang/serial-assistant)
- **VSIX**：`code --install-extension dist/serial-assistant-0.2.0.vsix`；TRAE / CodeBuddy 等衍生 IDE 用「扩展视图 → `...` → 从 VSIX 安装」

装完按 `Ctrl+Shift+P` → `Developer: Reload Window` 重载窗口。

## 使用

1. 点状态栏右侧的「串口助手」，或 `Ctrl+Shift+P` 搜「打开串口助手面板」
2. 选端口与波特率 →「开始监视」；底部输入框回车发送，`Shift+回车` 换行
3. 「更多设置」里是数据位、停止位、校验、流控、断线重连、DTR/RTS、行尾、编码这些不常用参数

面板按三行排布：连接与开关、接收与过滤、发送。点击式按钮高亮表示开启，关闭时文字带删除线。

| 需求 | 做法 |
|---|---|
| 发 AT 指令 | 「更多设置」把行尾设为 CRLF，输入 `AT` 回车 |
| 只发一个换行 | 清空输入框、行尾选 LF / CRLF 后回车 |
| 列表外的波特率 | 波特率选「自定义…」再填数值 |
| 看原始字节 | 点「接收 ASCII / HEX」按钮切到 `HEX` |
| 中文乱码 | 编码切到 `GB18030`（GBK / GB2312 的超集）或 `UTF-8` |
| 只盯某条报文 | 第二行过滤框输入关键字（多个词用**空格或逗号**分隔，任一命中即显示），命中的片段标红，`Esc` 清空；过滤只影响显示，缓存不外丢 |

## TCP 模式

点第一行模式按钮切换到 TCP，端口下拉换成 IP + 端口输入框。适合 ESP32 / ESP8266 的 WiFi 日志、串口服务器（USR-TCP232、ESP-Link）转发的数据。

「监听」是**模式开关**，不负责连接：关 = 主动连远端 IP（客户端），开 = 等对端连入本机（此时 IP 框置灰）。两种模式都由右侧「开始监视」真正发起。监听只接一个对端，对端断开自动重回监听；默认绑 `127.0.0.1`（仅本机可连），界面绑定地址填 `0.0.0.0` 可对局域网开放。客户端与串口共用退避重连。连接状态同步显示在状态栏（如 `● COM4 9600`）。

## 兼容性

VS Code 1.75 及以上，以及 TRAE、CodeBuddy、Cursor、VSCodium 等衍生 IDE（内核 ≥ 1.75）。只用标准扩展 API，不依赖市场专有能力；串口驱动 `serialport` 13 走 N-API 预编译二进制，无需按 IDE 重编。面板内联脚本保持精简（约 37.2 KB），不引入额外运行时依赖。

TRAE、CodeBuddy、Cursor 等衍生 IDE 通常使用 Open VSX，可在其扩展视图搜索「串口助手」或手动安装 vsix；VS Code 系列使用微软市场。

## 常见问题

| 现象 | 处理 |
|---|---|
| 端口列表为空 | 设备管理器里看不到 COM 口，装 USB 转串口驱动（CH340、CP2102 等） |
| 提示「拒绝访问」 | 端口被占用，关掉其他串口工具（含另一个窗口的本扩展） |
| 能打开但收不到数据 | 多半是流控选错，设备不支持时选「无流控」 |
| 1.5 停止位报错 | 部分 USB 转串口芯片不支持，属硬件限制 |
| 1500000 波特率乱码 | CH340 / CP2102 跑不了这么高，降到 921600 或 460800 |
| 看不到 ESP8266 启动日志 | 上电瞬间是 74880 波特率，选它才能看全 |

## 限制

- HEX 按数据包显示，不保证与物理帧边界对齐

## 开发

```bash
npm install
npm run build      # eslint + tsc，输出到 dist/
npm run compile    # 仅编译，供 F5 调试
npm run package    # 生成 dist/serial-assistant-<版本>.vsix
```

按 `F5` 启动扩展宿主调试（配置见 `.vscode/launch.json`）。主要源码：

- `src/extension.ts`：激活入口、状态栏与命令
- `src/monitorPanel.ts`：底部面板、连接与消息处理
- `src/webviewHtml.ts`：面板界面（HTML/CSS/内联脚本）
- `src/linkBase.ts`、`src/serialManager.ts`、`src/tcpManager.ts`：串口与 TCP 收发

演示动图由 `python docs/generate_open_gif.py` 生成（需要 Pillow），更多技术约定见 `docs/开发备忘.md`。

发布：同步更新 `package.json` 的 `version` 与 `CHANGELOG.md`，提交并推送 `main`，再创建并推送与版本一致的标签（如 `v0.2.0`）。`.github/workflows/publish.yml` 会校验标签版本、打包并创建 GitHub Release；配置 `VSCE_PAT` 时发布到 VS Code Marketplace，配置 `OVSX_PAT` 时发布到 Open VSX。已有标签补发布时，可在 Actions 中手动触发 Publish 并选择对应标签，或重跑该标签的 Publish 运行。

## 反馈与许可

扩展 ID `HsomeYang.serial-assistant`，源码在 [HsomeYang/serial-assistant](https://github.com/HsomeYang/serial-assistant)。问题走 [Issues](https://github.com/HsomeYang/serial-assistant/issues)，安全漏洞走 [安全公告](https://github.com/HsomeYang/serial-assistant/security/advisories/new)，请勿公开提交。

本项目派生自 Microsoft 的 [vscode-serial-monitor](https://github.com/microsoft/vscode-serial-monitor)（MIT），保留原始版权与许可条款，见 [LICENSE](LICENSE)。涉及 Microsoft 商标或徽标的使用须遵循 [Microsoft 商标与品牌指南](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks/usage/general)。
