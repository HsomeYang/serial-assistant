// Copyright (c) 2026 HsomeYang.
// Licensed under the MIT License.

import * as crypto from "crypto";

/** Full webview markup: styles and script are inline, allowed by the CSP nonce. */
export function buildWebviewHtml(): string {
  const nonce = crypto.randomBytes(16).toString("base64");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0; padding: 8px; display: flex; flex-direction: column; gap: 8px;
    color: var(--vscode-foreground); background: var(--vscode-panel-background, var(--vscode-editor-background));
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); line-height: 1.4;
  }

  /* 工具栏行：自动换行，行高与控件齐平 */
  .bar { display: flex; flex-wrap: wrap; gap: 4px 5px; align-items: center; flex: 0 0 auto; min-height: 24px; }

  /* 功能分组分隔线 */
  .sep {
    flex: 0 0 auto; width: 1px; height: 18px; margin: 0 2px;
    background: var(--vscode-panel-border, var(--vscode-widget-border, rgba(128,128,128,.3)));
  }

  /* 控件统一尺寸与外观 */
  select, input[type="text"], input[type="number"], textarea, button {
    height: 24px; padding: 0 6px; border-radius: 2px; outline: none;
    font-family: inherit; font-size: inherit; line-height: 22px;
    color: var(--vscode-input-foreground); background-color: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent);
  }
  select {
    color: var(--vscode-dropdown-foreground); background-color: var(--vscode-dropdown-background);
    border-color: var(--vscode-dropdown-border, var(--vscode-input-border, transparent));
  }
  /* 原生下拉列表默认白底浅字，深色主题下几乎看不清 */
  body.vscode-dark select,
  body.vscode-high-contrast select,
  body.vscode-high-contrast-light select { color-scheme: dark; }
  body.vscode-light select { color-scheme: light; }
  select option {
    background-color: var(--vscode-dropdown-background, #3c3c3c);
    color: var(--vscode-dropdown-foreground, #cccccc);
  }
  select:focus, input:focus, button:focus { border-color: var(--vscode-focusBorder); }
  input::placeholder { color: var(--vscode-input-placeholderForeground, var(--vscode-descriptionForeground)); }

  /* 按钮分两级：primary 为主操作，其余为次要操作 */
  button {
    cursor: pointer; white-space: nowrap;
    color: #1f1f1f; background-color: #ffffff;
    border-color: rgba(0, 0, 0, .2);
    transition: background-color .1s ease, transform .06s ease, box-shadow .06s ease;
  }
  button:hover:not(:disabled) { background-color: #e8e8e8; }
  /* 按下反馈：下移 1px + 内凹阴影，模拟物理按压 */
  button:active {
    transform: translateY(1px);
    box-shadow: inset 0 1px 3px var(--vscode-widget-shadow, rgba(0, 0, 0, .45));
  }
  button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  button:disabled { opacity: .45; cursor: default; }
  button:disabled:active { transform: none; box-shadow: none; }
  /* 主操作（开始/停止监视、发送）：硬编码蓝底白字——不用主题变量，
     有些主题下 --vscode-button-background 是浅色，会让白字看不见 */
  button.primary {
    padding: 0 16px;
    font-weight: 700;
    color: #ffffff;
    background-color: #0e639c;
    border-color: rgba(0, 0, 0, .35);
  }
  button.primary:hover:not(:disabled) { background-color: #094771; }
  button.primary:disabled { opacity: .55; background-color: #0e639c; color: #ffffff; }
  /* 监视中：白底红字，示意“点此停止”，与开始监视的蓝底形成正/负反馈 */
  button.primary.stop {
    color: #b42318;
    background-color: #ffffff;
    border-color: rgba(180, 35, 24, .45);
  }
  button.primary.stop:hover:not(:disabled) { background-color: #fdecea; }
  button.toggle { text-align: center; }
  /* 开关关闭态：灰字 + 删除线，与开启态的黑字形成对比 */
  button.toggle:not(.plain):not(.active) {
    color: #8a8a8a;
    text-decoration: line-through;
  }
  /* 模式按钮宽度按当前内容走（大字切 HEX 后自动收窄，不留右侧空白） */

  /* 串口 / TCP 模式切换：隐藏与当前模式无关的控件
     用 body:not(...) 提高优先级，避免被后面的 .group { display: inline-flex } 覆盖 */
  body:not(.mode-tcp) .tcp-only { display: none; }
  body.mode-tcp .serial-only { display: none; }
  body.mode-tcp .tcp-only { display: inline-flex; }

  /* 高级参数整行默认隐藏，展开时作为独立一行出现，不挤压上下两行 */
  body:not(.show-advanced) .advanced-row { display: none; }

  /* 「更多设置 / 收起设置」是同一按钮，锁定宽度与伸缩行为，
     保证切换文字时不产生任何位移 */
  #advanced {
    flex: 0 0 auto;
    min-width: 84px;
    text-align: center;
  }
  /* 连接方式/收发模式单按钮：与普通按钮同高同框，大字为当前模式，后跟斜杠 + 小字另一模式，整体居中不浮不沉 */
  #modeBtn, .mode-toggle {
    position: relative;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 24px;
    padding: 0 8px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1;
    text-align: left;
  }
  #modeBtn .cur, .mode-toggle .cur { line-height: 1; padding-bottom: 1px; }
  #modeBtn .slash, #modeBtn .alt, .mode-toggle .slash, .mode-toggle .alt {
    font-size: 8px;
    font-weight: 400;
    line-height: 1;
    color: #8a8a8a;
    padding-top: 1px;
    white-space: nowrap;
    pointer-events: none;
  }
  #modeBtn:disabled { opacity: .45; cursor: default; }
  #tcpHost { flex: 1 1 132px; width: auto; min-width: 120px; max-width: 300px; }
  #tcpPort { width: 64px; }
  /* 监听绑定地址：只在监听模式下由脚本显示，宽度收窄够填 0.0.0.0 即可 */
  #bindHost { width: 104px; }


  /* 标签与控件成组，换行时不拆开 */
  .group { display: inline-flex; align-items: center; gap: 4px; }

  /* 每行的主要操作整体靠右，且不会被拆到两行 */
  .action-group {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
  }
  .tag { color: var(--vscode-descriptionForeground); font-size: 11px; white-space: nowrap; }
  .unit { opacity: .7; }

  /* 端口这一组吸收行内多余空间，右侧按钮左边不会留下大片空白 */
  .group.grow { flex: 1 1 auto; min-width: 0; }
  /* 过滤框随窗口伸缩吃剩余空间，但设上限避免把整行撑得太长；窄时优先压缩它 */
  #filter { flex: 1 1 120px; min-width: 0; max-width: 180px; width: 100%; }
  /* 端口下拉：只显示到刚好够看（见下方 opt.textContent 的去重拼接），再宽就是浪费横向空间。
     min-width 压到 120，窄面板时先让它变窄，而不是把「开始监视」顶到下一行 */
  #port { flex: 1 1 150px; width: auto; min-width: 120px; max-width: 190px; }
  #baud { width: 96px; }
  /* 只有选择「自定义」时才显示输入框 */
  #baudCustom { display: none; width: 78px; }
  #baudCustom.show { display: inline-block; }
  #cycle { width: 66px; }
  /* 单行起步，内容变多时由脚本增高；横向不再滚动，避免滚动条把 24px 高度吃掉 */
  #input {
    flex: 1 1 auto; min-width: 160px;
    height: 24px; min-height: 24px; max-height: 96px;
    line-height: 20px; padding-top: 1px; padding-bottom: 1px;
    resize: none; overflow-x: hidden; overflow-y: auto;
    white-space: pre-wrap; word-break: break-all;
  }
  /* 连接状态徽章；长文本（如带完整路径的已连接提示）截断，避免把「开始监视」顶到下一行 */
  #status {
    padding: 0 8px; height: 20px; line-height: 18px; border-radius: 10px;
    font-size: 11px; white-space: nowrap;
    max-width: 200px; overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 0;
    /* 未连接时保持低调的灰色，不与两侧按钮抢注意力 */
    color: #8a8a8a;
    background: rgba(128, 128, 128, .16);
    border: 1px solid rgba(128, 128, 128, .3);
  }
  #status.on { color: #fff; background: var(--vscode-testing-iconPassed, #388a34); }

  /* 接收区：日志式逐行显示，不用气泡——发送行与系统提示各占整行；
     每条接收行独占一行、紧凑行距、行首固定时间列（秒标记 [HH:MM:SS收] + 三位毫秒加 ms 单位），
     相邻接收行用细横线区分；连续相同行合并为 ×N 徽标，发送/提示行中断合并。
     滚动智能跟随（贴底跟随新数据，滚离底部看历史时不拉回，滚回贴底恢复） */
  #output {
    flex: 1 1 auto; min-height: 60px; overflow: auto; padding: 4px 6px;
    border: 1px solid var(--vscode-panel-border, var(--vscode-input-border, transparent));
    border-radius: 2px; background: var(--vscode-editor-background);
    font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size);
    line-height: 1.45;
    display: flex; flex-direction: column; align-items: stretch;
    gap: 1px;
  }
  #output .line {
    display: flex; align-items: flex-start; gap: 8px;
    width: 100%; max-width: 100%; min-width: 0;
    padding: 0 4px; border-radius: 2px;
  }
  #output .line .when {
    flex: 0 0 132px; width: 132px;
    font-size: 11px; line-height: 1.45; color: var(--vscode-descriptionForeground, #8a8a8a);
    opacity: .78; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
  }
  #output .line .body {
    flex: 1 1 auto; min-width: 0;
    white-space: pre-wrap; word-break: break-all; overflow-wrap: anywhere;
  }
  /* 接收行：每条独立成行，固定时间列左对齐；连续相同行合并显示为 ×N；不同行以细线分隔 */
  #output .line.rx {
    border-bottom: 1px solid rgba(128, 128, 128, .16);
    padding: 1px 4px;
  }
  #output .line.rx.sec-start {
    border-top: 2px solid rgba(128, 128, 128, .42);
    padding-top: 2px;
  }
  #output .line.rx.sec-start:first-child { border-top: none; padding-top: 1px; }
  #output .line.rx:last-child { border-bottom-color: transparent; }
  #output .line.rx .rx-time {
    flex: 0 0 132px; width: 132px;
    display: inline-flex; align-items: baseline; gap: 4px;
    font-size: 11px; line-height: 1.45;
    color: var(--vscode-descriptionForeground, #8a8a8a);
    white-space: nowrap; overflow: hidden; font-variant-numeric: tabular-nums;
  }
  /* 无秒标记的行用同文本隐藏占位撑出等宽秒标记列，使各行毫秒从同一水平位置起排列 */
  #output .line.rx .rx-time .sec-mark { flex: 0 0 auto; opacity: .78; }
  #output .line.rx .rx-time .sec-mark.sec-off { visibility: hidden; user-select: none; }
  #output .line.rx .rx-time .ms {
    flex: 0 0 auto; font-size: 9px; opacity: .6;
    font-variant-numeric: tabular-nums;
  }
  #output .line.rx .rx-time .ms::after { content: ' ms'; }
  #output .line.rx .rx-count {
    flex: 0 0 auto; font-size: 13px; line-height: 1.35;
    font-weight: 700; letter-spacing: .2px;
    padding: 0 8px; border-radius: 10px;
    color: #ffffff; background-color: #0e639c;
    font-variant-numeric: tabular-nums;
  }
  #output .line:hover { background: rgba(128, 128, 128, .08); }
  #output .line.rx .body { color: var(--vscode-foreground); }
  /* 发送行：整行浅绿底 + 绿色时间戳；失败整行淡红并标红文字 */
  #output .line.tx { background: rgba(149, 236, 105, .10); }
  #output .line.tx .when { color: var(--vscode-testing-iconPassed, #388a34); opacity: .95; }
  #output .line.tx.failed { background: rgba(241, 76, 76, .10); }
  #output .line.tx.failed .when, #output .line.tx.failed .body { color: var(--vscode-errorForeground); }
  /* 系统提示行（plain/err）：占满整行小字，不占时间戳列，作为分隔提示 */
  #output .line.plain, #output .line.err { padding: 1px 4px; }
  #output .line.plain .body, #output .line.err .body {
    color: var(--vscode-descriptionForeground, #8a8a8a); font-size: 12px;
  }
  #output .line.err .body { color: var(--vscode-errorForeground); }
  /* 过滤命中片段：红字 + 淡红底，随过滤词实时重绘 */
  #output .line .hit {
    color: var(--vscode-errorForeground, #f14c4c);
    background: rgba(241, 76, 76, .18);
    border-radius: 2px;
  }
  /* 空状态引导 */
  #output:empty::before {
    content: '接收区为空。打开串口后，收到的数据会显示在这里。';
    color: var(--vscode-descriptionForeground); opacity: .55;
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
  }
  /* 过滤后没有命中时给对应提示，而不是「接收区为空」 */
  body.filtering #output:empty::before { content: '没有匹配的内容。'; }

  /* 自绘悬停提示：Webview 中原生 title 不弹出，改用浮层 */
  #tip {
    position: fixed; display: none; z-index: 9999;
    max-width: 320px; padding: 6px 9px;
    font-size: 12px; line-height: 1.55; white-space: pre-line;
    color: var(--vscode-editorHoverWidget-foreground, #cccccc);
    background: var(--vscode-editorHoverWidget-background, #252526);
    border: 1px solid var(--vscode-editorHoverWidget-border, #454545);
    border-radius: 3px;
    box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0, 0, 0, .36));
    pointer-events: none;
  }
</style>
</head>
<body>
  <div class="bar">
    <button id="advanced" class="toggle plain" data-tip="展开：数据位、停止位、校验、流控、DTR/RTS、行尾、编码&#10;收起：同上">更多设置</button>
    <span class="sep"></span>
    <span class="group">
      <button id="modeBtn" data-tip="点击切换连接方式"><span class="cur">串口</span><span class="slash">/</span><span class="alt">TCP</span></button>
    </span>
    <span class="group serial-only grow">
      <select id="port" data-tip="选择串口（自动刷新：活跃时约 0.5 秒，闲置 15 秒后降为 2 秒&#10;点开下拉会立即重新枚举）"></select>
    </span>
    <span class="group tcp-only grow">
      <span id="tcpListenWrap">
        <button id="tcpListen" class="toggle" data-tip="开：等对端连入（监听本机端口）&#10;关：主动连远端 IP">监听</button>
      </span>
      <input type="text" id="tcpHost" value="192.168.1.100" data-tip="远端 IP 或域名">
      <input type="text" id="tcpPort" value="8080" data-tip="远端端口号，范围 1~65535">
      <input type="text" id="bindHost" value="127.0.0.1" style="display:none" data-tip="监听绑定地址（仅监听模式生效）&#10;127.0.0.1：只有本机能连入&#10;0.0.0.0：对局域网开放">
    </span>
    <span class="sep serial-only"></span>
      <span class="group serial-only"><span class="tag">波特率</span>
      <select id="baud" data-tip="必须与设备一致，否则乱码或无数据&#10;自定义：手动填数值">
        <option value="300">300</option>
        <option value="1200">1200</option>
        <option value="2400">2400</option>
        <option value="4800">4800</option>
        <option value="9600" selected style="font-weight:700">9600</option>
        <option value="19200">19200</option>
        <option value="38400">38400</option>
        <option value="57600">57600</option>
        <option value="74880">74880</option>
        <option value="115200" style="font-weight:700">115200</option>
        <option value="230400">230400</option>
        <option value="250000">250000</option>
        <option value="460800">460800</option>
        <option value="921600">921600</option>
        <option value="1500000">1500000</option>
        <option value="custom">自定义…</option>
      </select>
      <input type="text" id="baudCustom" value="9600" placeholder="bps" data-tip="手动填波特率（正整数）">
    </span>
    <span class="action-group">
      <button id="toggle" class="primary" data-tip="打开选中的串口">开始监视</button>
      <span id="status" data-tip="已连接或未连接">未连接</span>
    </span>
  </div>

  <div class="bar advanced-row">
    <span class="group serial-only"><span class="tag">数据位</span>
      <select id="dataBits" data-tip="一般选 8 位">
        <option value="5">5 位</option><option value="6">6 位</option>
        <option value="7">7 位</option><option value="8" selected>8 位</option>
      </select>
    </span>
    <span class="group serial-only"><span class="tag">停止位</span>
      <select id="stopBits" data-tip="一般选 1 位；部分芯片不支持 1.5 位">
        <option value="1" selected>1 位</option>
        <option value="1.5">1.5 位</option>
        <option value="2">2 位</option>
      </select>
    </span>
    <span class="group serial-only"><span class="tag">校验</span>
      <select id="parity" data-tip="无要求时选「无校验」">
        <option value="none" selected>无校验</option>
        <option value="odd">奇校验</option>
        <option value="even">偶校验</option>
        <option value="mark">标记</option>
        <option value="space">空格</option>
      </select>
    </span>
    <span class="group serial-only"><span class="tag">流控</span>
      <select id="flow" data-tip="无要求时选「无流控」；选错会收不到数据">
        <option value="none" selected>无流控</option>
        <option value="hardware">硬件 RTS/CTS</option>
        <option value="software">软件 XON/XOFF</option>
      </select>
    </span>
    <span class="sep serial-only"></span>
    <button id="reconnect" class="toggle active serial-only" data-tip="断开后按原参数重连（约 1 分钟）；手动停止不重连">断线重连</button>
    <span class="sep serial-only"></span>
    <button id="dtr" class="toggle active serial-only" data-tip="点击切换电平：高亮=拉高，不亮=拉低">DTR</button>
    <button id="rts" class="toggle active serial-only" data-tip="点击切换电平：高亮=拉高，不亮=拉低">RTS</button>
    <span class="sep"></span>    <span class="group"><span class="tag">行尾</span>
      <select id="ending" data-tip="发送时自动追加；AT 指令一般用 CRLF">
        <option value="none" selected>无</option>
        <option value="lf">LF</option>
        <option value="cr">CR</option>
        <option value="crlf">CRLF</option>
      </select>
    </span>
    <span class="sep"></span>
    <span class="group">
      <span class="tag" data-tip="只影响接收显示（发送仍按 UTF-8）">编码选择</span>
      <select id="encoding" data-tip="接收解码：乱码时在此切换&#10;Latin1：按字节原样显示">
        <option value="utf-8">UTF-8（通用）</option>
        <option value="gb18030">GB18030（简中）</option>
        <option value="latin1">Latin1（原始字节）</option>
      </select>
    </span>
  </div>

  <div class="bar">
    <span class="group"><span class="tag">接收</span>
      <button id="viewMode" class="mode-toggle" data-mode="text" data-tip="接收显示：ASCII，点击切换 HEX"><span class="cur">ASCII</span><span class="slash">/</span><span class="alt">HEX</span></button>
    </span>
    <span class="group grow">
      <input type="text" id="filter" placeholder="过滤接收内容（多个词用空格或逗号分隔）…" data-tip="多个词用空格或逗号分隔，任一命中即显示&#10;命中片段标红；Esc 清空">    </span>
    <span class="action-group">
      <button id="clear" data-tip="清空接收区和已保存的日志缓存">清空</button>
      <button id="save" data-tip="把当前显示内容存为 txt/log">保存</button>
    </span>
  </div>

  <div id="output"></div>

  <div class="bar">
    <textarea id="input" rows="1" placeholder="输入要发送到串口的内容，回车发送；Shift+回车换行" data-tip="按回车发送，Shift+回车插入换行而不发送"></textarea>
    <button id="send" class="primary" data-tip="把输入框内容发送到串口">发送</button>
    <button id="sendMode" class="mode-toggle" data-mode="text" data-tip="发送解析：ASCII，点击切换 HEX（每两字一字节）"><span class="cur">ASCII</span><span class="slash">/</span><span class="alt">HEX</span></button>
    <button id="escape" class="toggle active" data-tip="把 \\r \\n \\t \\xNN 转成实际字节，如 AT\\r\\n">解析转义</button>
    <button id="loop" class="toggle" data-tip="按右侧间隔重复发送输入内容；再点一次停止">循环发送</button>
    <input type="number" id="cycle" min="100" step="100" value="1000" data-tip="循环发送的间隔，单位毫秒，最小 100">
    <span class="unit">ms</span>
  </div>

<script nonce="${nonce}">
(function () {
  var vscode = acquireVsCodeApi();
  var $ = function (id) { return document.getElementById(id); };
  var modeBtnEl = $('modeBtn'), advancedEl = $('advanced');
  var tcpHostEl = $('tcpHost'), tcpPortEl = $('tcpPort'), tcpListenEl = $('tcpListen'), bindHostEl = $('bindHost');
  var portEl = $('port'), baudEl = $('baud'), baudCustomEl = $('baudCustom');
  var dataBitsEl = $('dataBits'), stopBitsEl = $('stopBits'), parityEl = $('parity'), flowEl = $('flow');
  var encEl = $('encoding'), toggleEl = $('toggle'), statusEl = $('status'), filterEl = $('filter');
  var outputEl = $('output'), inputEl = $('input'), sendModeEl = $('sendMode'), viewModeEl = $('viewMode');
  var reconnectEl = $('reconnect'), escapeEl = $('escape'), loopEl = $('loop'), cycleEl = $('cycle');
  var endingEl = $('ending'), dtrEl = $('dtr'), rtsEl = $('rts');
  var sendEl = $('send'), clearEl = $('clear'), saveEl = $('save');

  function mkEl(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) { node.className = cls; }
    if (text != null) { node.textContent = text; }
    return node;
  }
  function setCurAlt(target, cur, alt, tip) {
    target.querySelector('.cur').textContent = cur;
    target.querySelector('.alt').textContent = alt;
    target.setAttribute('data-tip', tip);
  }

  var ENDING_MAP = { none: '', lf: '\\n', cr: '\\r', crlf: '\\r\\n' };

  /* 面板偏好：参数变化防抖回传宿主保存，重开面板恢复；已连接时由宿主 state 覆盖 */
  var prefsTimer = null;
  var pendingPath = null; // ports 列表回来后要选中的端口（下拉项此时可能还没建好）

  function collectPrefs() {
    var baud = baudEl.value === 'custom' ? baudCustomEl.value : baudEl.value;
    return {
      mode: linkMode,
      path: portEl.value || pendingPath || undefined,
      baudRate: Number(baud) || undefined,
      baudCustom: baudCustomEl.value || undefined,
      dataBits: Number(dataBitsEl.value) || undefined,
      stopBits: Number(stopBitsEl.value) || undefined,
      parity: parityEl.value || undefined,
      flow: flowEl.value || undefined,
      ending: endingEl.value || undefined,
      encoding: encEl.value || undefined,
      tcpHost: tcpHostEl.value || undefined,
      tcpPort: tcpPortEl.value || undefined,
      tcpListen: tcpListenOn || undefined,
      bindHost: (tcpListenOn && bindHostEl.value.trim()) || undefined,
      history: sendHistory.length ? sendHistory.slice(-50) : undefined,
      advanced: advancedOn || undefined,
    };
  }

  function savePrefsSoon() {
    if (prefsTimer) { clearTimeout(prefsTimer); }
    prefsTimer = setTimeout(function () {
      prefsTimer = null;
      vscode.postMessage({ type: 'savePrefs', prefs: collectPrefs() });
    }, 300);
  }

  function addOption(select, value, text, title) {
    var opt = mkEl('option', '', text);
    opt.value = value;
    if (title !== undefined) { opt.title = title; }
    select.appendChild(opt);
  }

  function hasOption(select, value) {
    for (var i = 0; i < select.options.length; i++) {
      if (select.options[i].value === value) { return true; }
    }
    return false;
  }

  function setSelectValue(el, value) {
    if (value === undefined || value === null || value === '') { return; }
    var v = String(value);
    el.value = v;
    if (el.value === v) { return; }
    // 自定义波特率不在预设里时，落到自定义框而不是丢值
    if (el === baudEl && /^[0-9]+$/.test(v)) {
      baudEl.value = 'custom';
      baudCustomEl.value = v;
      baudCustomEl.classList.add('show');
    }
  }

  function applyPrefs(prefs) {
    if (!prefs) { return; }
    if (prefs.mode === 'serial' || prefs.mode === 'tcp') {
      linkMode = prefs.mode;
      applyLinkMode();
    }
    if (prefs.path) { pendingPath = prefs.path; }
    if (prefs.baudRate !== undefined) { setSelectValue(baudEl, prefs.baudRate); }
    if (prefs.baudCustom) { baudCustomEl.value = prefs.baudCustom; }
    setSelectValue(dataBitsEl, prefs.dataBits);
    setSelectValue(stopBitsEl, prefs.stopBits);
    setSelectValue(parityEl, prefs.parity);
    setSelectValue(flowEl, prefs.flow);
    setSelectValue(endingEl, prefs.ending);
    setSelectValue(encEl, prefs.encoding);
    if (prefs.tcpHost) { tcpHostEl.value = prefs.tcpHost; }
    if (prefs.tcpPort) { tcpPortEl.value = prefs.tcpPort; }
    if (prefs.bindHost) { bindHostEl.value = prefs.bindHost; }
    if (typeof prefs.tcpListen === 'boolean') {
      tcpListenOn = prefs.tcpListen;
      setToggle(tcpListenEl, tcpListenOn);
      syncTcpHostDisabled();
      syncToggleLabel();
    }
    if (prefs.history && prefs.history.length) {
      sendHistory = prefs.history.slice();
      histIndex = sendHistory.length;
    }
    if (prefs.advanced && !advancedOn) {
      advancedEl.click();
    }
    // 端口下拉若已建好就立刻选中；还没建好时由 ports 分支在列表回来后补选
    if (pendingPath && hasOption(portEl, pendingPath)) { portEl.value = pendingPath; }
  }

  // 接收上限：DOM 2000 条、日志 2 万条、待渲染队列 2000 条、每帧最多 400 条
  var MAX_DOM_LINES = 2000;
  var MAX_LOG_LINES = 20000;
  var MAX_QUEUE = 2000;
  var FLUSH_BATCH = 400;

  var isOpen = false;
  // 前台判定只认宿主下发的 visible/becameVisible；document.hidden 在切 Tab 时不可靠
  var panelVisible = true;
  var queue = [];
  var queueHead = 0; // 消费游标：下标推进代替 Array.shift
  var pending = false;
  // 接收区连续相同行合并状态与已标过的秒
  var rxLastRun = null; // { text, count, row, countEl }
  var rxLastSec = null;
  var lastSent = ''; // 发送失败且输入框已清空时用于回填
  var records = []; // 保存原始记录，切换显示模式时可重绘历史
  var loopTimer = null;
  var openGuard = null; // 打开串口的兜底计时器
  var linkMode = 'serial';
  var advancedOn = false;
  var viewMode = 'text';
  var sendMode = 'text';
  var tcpListenOn = false; // TCP 监听：开=等对端连入，关=主动连远端
  var sendHistory = []; // 最近 50 条发送记录，上下键翻
  var histIndex = 0;
  var histDraft = '';
  var dtrOn = true;
  var rtsOn = true;
  var reconnectOn = true;
  var escapeOn = true;
  var loopOn = false;

  function setToggle(el, on) {
    el.classList.toggle('active', !!on);
  }

  /* 仅当取值为布尔且与当前不同才更新开关，返回最终状态 */
  function syncSwitch(value, current, el) {
    if (typeof value !== 'boolean' || value === current) { return current; }
    setToggle(el, value);
    return value;
  }

  function setStatus(text, cls) {
    statusEl.textContent = text;
    statusEl.className = cls || '';
  }

  /* ASCII/HEX 单按钮：大字为当前模式，小字为另一模式；data-mode 保持 text/hex */
  function toggleMode(target, current) {
    var next = current === 'text' ? 'hex' : 'text';
    var tip = target === viewModeEl
      ? (next === 'hex' ? '接收显示：HEX，点击切换 ASCII' : '接收显示：ASCII，点击切换 HEX')
      : (next === 'hex' ? '发送解析：HEX（每两字一字节），点击切换 ASCII' : '发送解析：ASCII，点击切换 HEX（每两字一字节）');
    setCurAlt(target, next === 'hex' ? 'HEX' : 'ASCII', next === 'hex' ? 'ASCII' : 'HEX', tip);
    target.setAttribute('data-mode', next);
    return next;
  }

  /* 一行拆成时间列、保存用前缀、正文；合并记录按分片拼正文，时间戳取首个显示分片 */
  function lineParts(rec, forSave) {
    var head = fmtStamp(rec.ts, rec.dir, forSave) + (rec.dir === 'tx' ? '\\u2192 ' : '\\u2190 ');
    var body;
    var whenTs = rec.ts;
    var segCount = 0;
    if (rec.segs) {
      var segs = shownSegs(rec);
      var chunks = [];
      for (var i = 0; i < segs.length; i++) {
        var segBody = bodyOf(segs[i]);
        if (segBody) { chunks.push(segBody); }
      }
      body = chunks.join(viewMode === 'hex' ? ' ' : '');
      segCount = segs.length;
      if (segs.length) { whenTs = segs[0].ts; }
    } else {
      // 没有十六进制数据时（如发送失败）回退显示原始文本
      body = bodyOf(rec);
    }
    if (rec.failed) { body += ' （发送失败）'; }
    var when = fmtStamp(whenTs, rec.dir, false).trim();
    // 合并记录补分片数：一个时间戳代表多段数据时，段数能看出这批来得有多密
    if (segCount > 1) { when += ' ×' + segCount; }
    return { head: head, body: body, when: when };
  }

  /* 纯文本形式，供保存日志使用：带完整日期，合并记录按分片逐段带时间戳，过滤时只存命中分片 */
  function lineText(rec) {
    if (rec.plain) { return rec.text; }
    if (rec.segs) {
      var segs = shownSegs(rec);
      var out = [];
      for (var i = 0; i < segs.length; i++) {
        out.push(fmtStamp(segs[i].ts, rec.dir, true) + '\\u2190 ' + bodyOf(segs[i]));
      }
      return out.join('\\n');
    }
    var parts = lineParts(rec, true);
    return parts.head + parts.body;
  }

  /* 过滤词（空格/逗号分隔，任一命中，不区分大小写），只作用于显示，原始记录始终保留 */
  var filterTerms = [];

  function parseFilterTerms(raw) {
    // 模板字符串里反斜杠要写两份，否则 \s 会被模板吃掉
    return raw.toLowerCase().split(/[\\s,，]+/).filter(function (t) { return !!t; });
  }

  /* 取正文：十六进制视图且有 hex 就用 hex，否则用文本 */
  function bodyOf(item) {
    return viewMode === 'hex' && item.hex ? item.hex : item.text;
  }

  function textMatches(text) {
    if (!text) { return false; }
    // 保存格式带完整日期，比对前剥掉日期段与显示一致；模板字符串里反斜杠要写两份
    var lower = text.toLowerCase().replace(/^\\[\\d{4}-\\d{2}-\\d{2} /, '[');
    for (var i = 0; i < filterTerms.length; i++) {
      if (lower.indexOf(filterTerms[i]) !== -1) { return true; }
    }
    return false;
  }

  /* 合并记录里实际要显示的分片：有过滤词只取命中分片，否则全取 */
  function shownSegs(rec) {
    if (!filterTerms.length) { return rec.segs; }
    var out = [];
    for (var i = 0; i < rec.segs.length; i++) {
      if (textMatches(bodyOf(rec.segs[i]))) { out.push(rec.segs[i]); }
    }
    return out;
  }

  function matchesFilter(rec) {
    if (!filterTerms.length) { return true; }
    // HEX 视图按分片判断；文本视图按合并拆行后的行判断，避免分片边界截断过滤词
    if (rec.segs) {
      if (viewMode !== 'hex') {
        var lines = rxLines(rec);
        for (var i = 0; i < lines.length; i++) {
          if (textMatches(lines[i].text)) { return true; }
        }
        return false;
      }
      return shownSegs(rec).length > 0;
    }
    return textMatches(bodyOf(rec));
  }

  /* 按多个过滤词把文本切开，命中的片段分别包进 span.hit 标红（重叠时取先到先标） */
  function appendHits(parent, text) {
    if (!filterTerms.length || !text) {
      parent.appendChild(document.createTextNode(text || ''));
      return;
    }
    var lower = text.toLowerCase();
    var pos = 0;
    while (pos < text.length) {
      var bestAt = -1;
      var bestTerm = '';
      for (var i = 0; i < filterTerms.length; i++) {
        var at = lower.indexOf(filterTerms[i], pos);
        if (at !== -1 && (bestAt === -1 || at < bestAt || (at === bestAt && filterTerms[i].length > bestTerm.length))) {
          bestAt = at;
          bestTerm = filterTerms[i];
        }
      }
      if (bestAt === -1) {
        parent.appendChild(document.createTextNode(text.slice(pos)));
        break;
      }
      if (bestAt > pos) {
        parent.appendChild(document.createTextNode(text.slice(pos, bestAt)));
      }
      var hit = mkEl('span', 'hit', text.slice(bestAt, bestAt + bestTerm.length));
      parent.appendChild(hit);
      pos = bestAt + bestTerm.length;
    }
  }

  function makeNode(rec) {
    var line = mkEl('div', 'line' + (rec.dir ? ' ' + rec.dir : '') + (rec.plain ? ' plain' : '') + (rec.failed ? ' failed' : ''));
    if (rec.plain) {
      var plainBody = mkEl('div', 'body');
      appendHits(plainBody, rec.text);
      line.appendChild(plainBody);
      return line;
    }
    var parts = lineParts(rec);
    if (parts.when) { line.appendChild(mkEl('div', 'when', parts.when)); }
    var body = mkEl('div', 'body');
    appendHits(body, parts.body);
    line.appendChild(body);
    return line;
  }

  function resetRxRun() {
    rxLastRun = null;
    rxLastSec = null;
  }

  /* 同一记录的多个分片先拼成连续文本流再拆行：分片边界不切断文本、不产生假空行 */
  function rxLines(rec) {
    var segs = rec.segs || [rec];
    var fallbackTs = rec.ts;
    var full = '';
    var bounds = [];
    for (var i = 0; i < segs.length; i++) {
      var raw = bodyOf(segs[i]);
      full += raw == null ? '' : String(raw);
      bounds.push({ end: full.length, ts: typeof segs[i].ts === 'number' ? segs[i].ts : fallbackTs });
    }
    full = full.replace(/[\\r\\n]+$/, '');
    var parts = full.split(/(\\r\\n|\\r|\\n)/);
    var lines = [];
    var pos = 0;
    var bi = 0;
    for (var k = 0; k < parts.length; k += 2) {
      while (bi < bounds.length - 1 && pos >= bounds[bi].end) { bi++; }
      lines.push({ text: parts[k], ts: bounds[bi].ts });
      pos += parts[k].length + (parts[k + 1] ? parts[k + 1].length : 0);
    }
    return lines;
  }

  /* HEX 视图按分片各自拆行，避免不同分片的十六进制被拼成一行 */
  function rxHexLines(rec) {
    var segs = rec.segs ? shownSegs(rec) : [rec];
    var lines = [];
    for (var i = 0; i < segs.length; i++) {
      var raw = bodyOf(segs[i]);
      var text = (raw == null ? '' : String(raw)).replace(/[\\r\\n]+$/, '');
      var parts = text.split(/\\r\\n|\\r|\\n/);
      var ts = typeof segs[i].ts === 'number' ? segs[i].ts : rec.ts;
      for (var k = 0; k < parts.length; k++) {
        lines.push({ text: parts[k], ts: ts });
      }
    }
    return lines;
  }

  /* 接收记录逐行追加，每条独占一行并显示自己的毫秒；连续相同文本合并为一项并更新 ×N 计数 */
  function appendRxRecord(root, rec) {
    var lines = viewMode === 'hex' ? rxHexLines(rec) : rxLines(rec);
    var shown = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line.text) { continue; }
      if (filterTerms.length && !textMatches(line.text)) { continue; }
      if (rxLastRun && rxLastRun.text === line.text) {
        rxLastRun.count++;
        if (!rxLastRun.countEl) {
          rxLastRun.countEl = mkEl('span', 'rx-count');
          rxLastRun.row.appendChild(rxLastRun.countEl);
        }
        rxLastRun.countEl.textContent = '×' + rxLastRun.count;
        shown++;
        continue;
      }
      var sec = Math.floor(line.ts / 1000);
      var showSec = rxLastSec !== sec;
      if (showSec) { rxLastSec = sec; }
      var row = mkEl('div', 'line rx' + (showSec ? ' sec-start' : ''));
      row.setAttribute('data-sec', String(sec));
      var time = mkEl('span', 'rx-time');
      var mark = mkEl('span', 'sec-mark' + (showSec ? '' : ' sec-off'), fmtSecStamp(line.ts));
      if (!showSec) { mark.setAttribute('aria-hidden', 'true'); }
      time.appendChild(mark);
      time.appendChild(mkEl('span', 'ms', fmtMs(line.ts)));
      row.appendChild(time);
      var body = mkEl('span', 'body');
      appendHits(body, line.text);
      row.appendChild(body);
      root.appendChild(row);
      rxLastRun = { text: line.text, count: 1, row: row, countEl: null };
      shown++;
    }
    return shown;
  }

  /* 裁剪后若首行秒标记被删掉，显示该行原有的隐藏占位标记，保持行首时间完整 */
  function ensureFirstRxMarker() {
    var first = outputEl.firstElementChild;
    if (!first || !first.classList.contains('rx')) { return; }
    var mark = first.querySelector('.rx-time .sec-mark.sec-off');
    if (!mark) { return; }
    mark.classList.remove('sec-off');
    mark.removeAttribute('aria-hidden');
  }

  /* 按 DOM 行数计入上限，超出时从最前裁剪；合并行只占一行 */
  function trimDom() {
    while (outputEl.childElementCount > MAX_DOM_LINES) {
      outputEl.removeChild(outputEl.firstElementChild);
    }
    if (outputEl.firstElementChild) { ensureFirstRxMarker(); }
    if (rxLastRun && !outputEl.contains(rxLastRun.row)) { rxLastRun = null; }
  }

  /* 自动追底：新数据或发送后滚到底；滚回底部恢复跟随，贴底时不重复赋值 scrollTop */
  var FOLLOW_EPSILON = 4;
  var followBottom = true;
  function isNearBottom() {
    return outputEl.scrollHeight - outputEl.scrollTop - outputEl.clientHeight <= FOLLOW_EPSILON;
  }
  outputEl.addEventListener('scroll', function () {
    followBottom = isNearBottom();
  });
  function scrollToBottom() {
    followBottom = true;
    if (outputEl.scrollHeight - outputEl.scrollTop - outputEl.clientHeight <= 1) { return; }
    outputEl.scrollTop = outputEl.scrollHeight;
  }

  function flush() {
    if (pending || !panelVisible) { return; }
    pending = true;
    requestAnimationFrame(paint);
  }

  /* 每帧只画一批，积压时继续排下一帧，避免一次插入上万节点卡住界面 */
  function paint() {
    pending = false;
    if (queueHead >= queue.length) {
      queue.length = 0;
      queueHead = 0;
      return;
    }

    var end = Math.min(queue.length, queueHead + FLUSH_BATCH);
    var frag = document.createDocumentFragment();
    var added = 0;
    for (var i = queueHead; i < end; i++) {
      var rec = queue[i];
      if (!matchesFilter(rec)) { continue; }
      if (rec.dir === 'rx' && !rec.plain) {
        added += appendRxRecord(frag, rec);
      } else {
        // 发送行/系统提示行独占整行并中断连续相同行合并
        resetRxRun();
        frag.appendChild(makeNode(rec));
        added++;
      }
    }
    queueHead = end;
    outputEl.appendChild(frag);
    trimDom();
    // 新数据到达或发送指令（有实际追加的可见行）就追到底
    if (added > 0) { scrollToBottom(); }

    if (queueHead >= queue.length) {
      queue.length = 0;
      queueHead = 0;
    } else {
      // 已消费的前缀及时丢弃，否则数组本体仍会随积压无限增长
      if (queueHead > 4096) {
        queue = queue.slice(queueHead);
        queueHead = 0;
      }
      flush();
    }
  }

  /* 接收分片合并：按到达速率自适应窗口（密集 400ms / 稀疏 120ms），单条超 4000 字或 1.5 秒另起 */
  var MERGE_WINDOW_MS = 400;
  var MERGE_SPARSE_WINDOW_MS = 120;
  var MERGE_DENSE_GAP_MS = 80;
  var MERGE_MAX_AGE_MS = 1500;
  var MERGE_MAX_CHARS = 4000;
  var rxPending = null; // { ts, lastTs, size, segs: [{ ts, text, hex }] }
  var rxTimer = null;
  var rxLastTs = -1; // 上一片到达时刻（跨批次估速）
  var rxGapEma = -1; // 相邻分片间隔指数平滑

  function stopRxTimer() {
    if (rxTimer) { clearTimeout(rxTimer); rxTimer = null; }
  }

  function dropRx() {
    stopRxTimer();
    rxPending = null;
    rxLastTs = -1;
    rxGapEma = -1;
  }

  function flushRx() {
    stopRxTimer();
    if (!rxPending) { return; }
    var rec = rxPending;
    rxPending = null;
    pushRecord({ ts: rec.ts, dir: 'rx', segs: rec.segs });
  }

  function pushRx(frag) {
    var text = frag.text || '';
    var hex = frag.hex || '';
    // 跨批次平滑间隔：密集流用长窗口合并，稀疏流用短窗口各自成记录
    if (rxLastTs >= 0) {
      var gap = frag.ts - rxLastTs;
      rxGapEma = rxGapEma < 0 ? gap : rxGapEma * 0.7 + gap * 0.3;
    }
    rxLastTs = frag.ts;
    var mergeWindow = rxGapEma > MERGE_DENSE_GAP_MS ? MERGE_SPARSE_WINDOW_MS : MERGE_WINDOW_MS;

    if (rxPending) {
      var idle = frag.ts - rxPending.lastTs;
      var age = frag.ts - rxPending.ts;
      var lastSeg = rxPending.segs[rxPending.segs.length - 1];
      var lastText = lastSeg ? (lastSeg.text || '') : '';
      // 上一条以换行结束时另起记录；末尾只有回车时等下一片拼回 CRLF
      var lineEnded = /\\n$/.test(lastText) || (/\\r$/.test(lastText) && !/^\\n/.test(text));
      if (lineEnded || idle > mergeWindow || age > MERGE_MAX_AGE_MS ||
          rxPending.size + text.length > MERGE_MAX_CHARS) {
        flushRx();
      }
    }
    if (!rxPending) {
      rxPending = { ts: frag.ts, lastTs: frag.ts, size: 0, segs: [] };
    }
    rxPending.segs.push({ ts: frag.ts, text: text, hex: hex });
    rxPending.size += text.length;
    rxPending.lastTs = frag.ts;
    stopRxTimer();
    rxTimer = setTimeout(flushRx, mergeWindow);
  }

  /* 记录一条数据并裁剪日志缓冲 */
  function pushRecord(rec) {
    // 发送行、系统提示行插进来前先落地下待合并分片，保证顺序不乱
    if (rec.dir !== 'rx' || rec.plain) { flushRx(); }
    records.push(rec);
    if (records.length > MAX_LOG_LINES + 1000) {
      records.splice(0, records.length - MAX_LOG_LINES);
    }
    // 不在前台只攒 records 不进队列，切回可见后由 rebuild() 按最近 2000 条补 DOM
    if (!panelVisible) { return; }
    queue.push(rec);
    if (queue.length - queueHead > MAX_QUEUE) {
      queue = queue.slice(queue.length - MAX_QUEUE);
      queueHead = 0;
    }
    flush();
  }

  /* 系统提示行，不带时间戳与方向标记 */
  function notice(text) {
    pushRecord({ plain: true, dir: 'err', text: text });
  }

  /* 全量重绘：从最新一条往前找最多 MAX_DOM_LINES 条，开了过滤也能命中较早记录 */
  function rebuild() {
    flushRx(); // 待合并的接收分片先落地
    if (!panelVisible) { return; }
    // 清空 DOM 前先记住是否贴底：停在历史中间重绘时不跳到底部
    var pinned = followBottom && isNearBottom();
    var picked = [];
    for (var i = records.length - 1; i >= 0 && picked.length < MAX_DOM_LINES; i--) {
      if (matchesFilter(records[i])) { picked.push(records[i]); }
    }
    resetRxRun();
    var frag = document.createDocumentFragment();
    for (var j = picked.length - 1; j >= 0; j--) {
      var rec = picked[j];
      if (rec.dir === 'rx' && !rec.plain) {
        appendRxRecord(frag, rec);
      } else {
        resetRxRun();
        frag.appendChild(makeNode(rec));
      }
    }
    outputEl.textContent = '';
    queue.length = 0;
    queueHead = 0;
    outputEl.appendChild(frag);
    trimDom();
    // 重绘（切模式/过滤/切回面板）：此前贴底就滚到底，停在历史中间不跳位
    followBottom = pinned;
    if (pinned) { scrollToBottom(); }
  }

  function pad(n, w) {
    return String(n).padStart(w, '0');
  }

  function hms(d) {
    return pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2) + ':' + pad(d.getSeconds(), 2);
  }

  /* 显示短格式 [16:26:03.259发]；保存时带完整日期 */
  function fmtStamp(ts, dir, forSave) {
    var d = new Date(ts), mark = dir === 'tx' ? '发' : '收';
    var time = hms(d) + '.' + pad(d.getMilliseconds(), 3) + mark;
    if (!forSave) { return '[' + time + '] '; }
    return '[' + d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2) + ' ' + time + '] ';
  }

  /* 接收时间秒标记只到秒：[16:26:03收]；跨秒时显示在对应接收行行首，每条接收行另显示自己的毫秒（009 ms） */
  function fmtSecStamp(ts) {
    return '[' + hms(new Date(ts)) + '收]';
  }

  function fmtMs(ts) {
    return pad(new Date(ts).getMilliseconds(), 3);
  }

  /* 连接期间锁住连接参数；连接方式按钮也一起锁，避免状态错乱 */
  function lockPort(enabled) {
    var controls = [portEl, baudEl, baudCustomEl, dataBitsEl, stopBitsEl,
      parityEl, flowEl, tcpHostEl, tcpPortEl, modeBtnEl, tcpListenEl];
    for (var i = 0; i < controls.length; i++) { controls[i].disabled = enabled; }
    syncTcpHostDisabled();
  }

  /* 监听模式下远端 IP 不用，置灰；绑定地址只在监听模式显示，连接期间锁定 */
  function syncTcpHostDisabled() {
    tcpHostEl.disabled = tcpListenOn || isOpen;
    tcpHostEl.placeholder = tcpListenOn ? '监听模式：忽略' : '';
    bindHostEl.style.display = tcpListenOn ? '' : 'none';
    bindHostEl.disabled = isOpen;
  }

  /* 主按钮文案随连接方式走：监听模式说「监听」，其余说「监视」 */
  function syncToggleLabel() {
    var listening = linkMode === 'tcp' && tcpListenOn;
    var tip;
    if (isOpen) {
      toggleEl.textContent = listening ? '停止监听' : '停止监视';
      tip = listening ? '停止监听，关闭本机端口' : '停止监视，断开当前连接';
    } else {
      toggleEl.textContent = listening ? '开始监听' : '开始监视';
      tip = listening ? '在本机端口等对端连入'
        : (linkMode === 'tcp' ? '连接远端主机' : '打开选中的串口');
    }
    toggleEl.setAttribute('data-tip', tip);
  }

  /* 面板重建后用宿主真实状态回填，避免显示未连接/编码错位 */
  function applyRemoteState(msg) {
    if (msg.encoding && encEl.value !== msg.encoding) {
      encEl.value = msg.encoding;
    }
    // 宿主当前实际波特率回填下拉（如自定义档位）
    var foundBaud = typeof msg.baudRate === 'number' && msg.baudRate > 0 ? String(msg.baudRate) : '';
    if (foundBaud && hasOption(baudEl, foundBaud)) { baudEl.value = foundBaud; }
    dtrOn = syncSwitch(msg.dtr, dtrOn, dtrEl);
    rtsOn = syncSwitch(msg.rts, rtsOn, rtsEl);
    reconnectOn = syncSwitch(msg.reconnect, reconnectOn, reconnectEl);
    // 仅在确实已连接时用宿主 mode 覆盖，避免打开失败/面板重建时弹回用户选择
    if (msg.open && msg.mode && msg.mode !== linkMode) {
      linkMode = msg.mode;
      applyLinkMode();
    }
    if (msg.tcpMode === 'listen' || msg.tcpMode === 'client') {
      var listen = msg.tcpMode === 'listen';
      if (listen !== tcpListenOn) {
        tcpListenOn = listen;
        setToggle(tcpListenEl, tcpListenOn);
        syncTcpHostDisabled();
      }
    }
    syncToggleLabel();
  }

  function clearOpenGuard() {
    if (openGuard) {
      clearTimeout(openGuard);
      openGuard = null;
    }
  }

  function applyState(msg) {
    isOpen = !!msg.open;
    // 无论成功失败都要解除锁定，否则打开失败后按钮会一直不可点
    clearOpenGuard();
    applyRemoteState(msg);
    toggleEl.disabled = false;
    toggleEl.classList.toggle('stop', isOpen);
    lockPort(isOpen);
    if (isOpen) {
      // 徽章只显示状态本身；当前连的是哪个端口看左侧下拉即可，不再重复拼路径
      setStatus('已连接', 'on');
      pushSignals();
    } else {
      // 断开后循环发送没有意义，只会不停产生失败记录
      stopLoop();
      setStatus('未连接', '');
    }
  }

  function pushSignals() {
    if (!isOpen) { return; }
    vscode.postMessage({ type: 'signals', dtr: dtrOn, rts: rtsOn });
  }

  /* 收集当前界面上的串口参数 */
  function currentOptions() {
    // 选自定义取输入框，否则取下拉选中项；非法回退默认 9600
    var baud = baudEl.value === 'custom' ? Number(baudCustomEl.value) : Number(baudEl.value);
    if (!isFinite(baud) || baud <= 0) { baud = 9600; }
    baud = Math.floor(baud);

    return {
      mode: linkMode,
      path: portEl.value,
      host: tcpHostEl.value.trim(),
      port: Number(tcpPortEl.value) || 8080,
      tcpMode: tcpListenOn ? 'listen' : 'client',
      // 绑定地址只在监听模式下有意义；客户端模式不传，宿主按 127.0.0.1 兜底
      bindHost: (tcpListenOn && bindHostEl.value.trim()) || '127.0.0.1',
      baudRate: baud,
      dataBits: Number(dataBitsEl.value),
      stopBits: Number(stopBitsEl.value),
      parity: parityEl.value,
      flow: flowEl.value,
      encoding: encEl.value
    };
  }

  function send(keepInput) {
    var value = inputEl.value;
    var ending = ENDING_MAP[endingEl.value] || '';
    // 内容为空时只允许「只发行尾符」
    if (value.length === 0 && ending === '') { return; }
    if (!isOpen) {
      if (!loopOn) { notice('连接未建立，无法发送'); }
      return;
    }
    lastSent = value;
    // 发送成功入历史（去重相邻重复、上限 50）；循环发送 keepInput 时不重复入队
    if (!keepInput && value) {
      if (!sendHistory.length || sendHistory[sendHistory.length - 1] !== value) {
        sendHistory.push(value);
        if (sendHistory.length > 50) { sendHistory = sendHistory.slice(-50); }
      }
      histIndex = sendHistory.length;
      histDraft = '';
      savePrefsSoon();
    }
    vscode.postMessage({
      type: 'send',
      data: value,
      hex: sendMode === 'hex',
      ending: ending,
      escape: escapeOn
    });
    if (!keepInput) {
      inputEl.value = '';
      autoGrow();
    }
  }

  /* 输入框随内容增高：空内容回落到单行，最多约 4 行；面板隐藏时 scrollHeight 可能为 0，钳住下限 */
  function autoGrow() {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(96, Math.max(24, inputEl.scrollHeight)) + 'px';
  }

  inputEl.addEventListener('input', autoGrow);

  function stopLoopTimer() {
    if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
  }

  function updateLoop() {
    stopLoopTimer();
    if (!loopOn) { return; }
    var ms = Math.max(100, Number(cycleEl.value) || 1000);
    loopTimer = setInterval(function () { send(true); }, ms);
  }

  /* 连接断开或发送失败时停掉循环发送，避免每个周期都刷一条失败记录 */
  function stopLoop() {
    stopLoopTimer();
    if (loopOn) {
      loopOn = false;
      setToggle(loopEl, false);
    }
  }

  advancedEl.addEventListener('click', function () {
    advancedOn = !advancedOn;
    document.body.classList.toggle('show-advanced', advancedOn);
    advancedEl.textContent = advancedOn ? '收起设置' : '更多设置';
    savePrefsSoon();
  });

  /* 串口 / TCP 各自控件的显隐由 CSS 的 .mode-tcp 规则统一控制 */
  function applyLinkMode() {
    var isTcp = linkMode === 'tcp';
    document.body.classList.toggle('mode-tcp', isTcp);
    setCurAlt(modeBtnEl, isTcp ? 'TCP' : '串口', isTcp ? '串口' : 'TCP',
      isTcp ? '当前 TCP，点击切换串口' : '当前串口，点击切换 TCP');
    modeBtnEl.setAttribute('aria-label', isTcp ? '切换到串口模式' : '切换到 TCP 模式');
    syncToggleLabel();
  }

  function setLinkMode(next) {
    if (next === linkMode || isOpen) { return; }
    linkMode = next;
    applyLinkMode();
    savePrefsSoon();
  }

  modeBtnEl.addEventListener('click', function () {
    setLinkMode(linkMode === 'tcp' ? 'serial' : 'tcp');
  });

  // TCP 监听开关：开=等对端连入本机端口，关=主动连远端；切换即存偏好
  tcpListenEl.addEventListener('click', function () {
    if (isOpen) { return; }
    tcpListenOn = !tcpListenOn;
    setToggle(tcpListenEl, tcpListenOn);
    syncTcpHostDisabled();
    syncToggleLabel();
    savePrefsSoon();
  });

  // 初始按串口模式应用一次，确保 TCP 专属控件一开始就是隐藏的
  applyLinkMode();

  // 点开端口下拉时立即向宿主再枚举一次，不必等下一轮轮询
  portEl.addEventListener('mousedown', function () {
    vscode.postMessage({ type: 'refreshPorts' });
  });
  portEl.addEventListener('change', function () { savePrefsSoon(); });

  /* 打开兜底锁定：防连点；12 秒没回状态就解锁并提示打开超时 */
  function lockOpenButtons() {
    toggleEl.disabled = true;
    setStatus('未连接', '');
    clearOpenGuard();
    openGuard = setTimeout(function () {
      openGuard = null;
      toggleEl.disabled = false;
      setStatus('未连接', '');
      notice('打开超时：端口无响应，请检查设备连接或是否被其他程序占用');
    }, 12000);
  }

  toggleEl.addEventListener('click', function () {
    if (isOpen) {
      vscode.postMessage({ type: 'close' });
      return;
    }
    if (linkMode === 'tcp') {
      if (!tcpHostEl.value.trim()) {
        notice('请填写远端 IP 或主机名');
        return;
      }
    } else if (!portEl.value) {
      notice('请先选择串口');
      return;
    }

    lockOpenButtons();
    vscode.postMessage({ type: 'open', options: currentOptions() });
  });

  encEl.addEventListener('change', function () {
    vscode.postMessage({ type: 'encoding', encoding: encEl.value });
    savePrefsSoon();
  });

  // 其余连接参数变化同样回写偏好（下拉 change + TCP 输入防抖）
  [dataBitsEl, stopBitsEl, parityEl, flowEl, endingEl].forEach(function (el) {
    el.addEventListener('change', savePrefsSoon);
  });
  [tcpHostEl, tcpPortEl, bindHostEl, baudCustomEl].forEach(function (el) {
    el.addEventListener('input', savePrefsSoon);
  });

  var filterTimer = null;

  /* 过滤词落地：同步状态、空态提示并重绘 */
  function commitFilter() {
    filterTerms = parseFilterTerms(filterEl.value);
    document.body.classList.toggle('filtering', !!filterTerms.length);
    rebuild();
  }

  // 输入防抖 80ms 再重绘，避免每敲一个字扫描全部记录
  filterEl.addEventListener('input', function () {
    if (filterTimer) { clearTimeout(filterTimer); }
    filterTimer = setTimeout(function () { filterTimer = null; commitFilter(); }, 80);
  });

  // Esc 快速清空过滤词，立即生效
  filterEl.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      filterEl.value = '';
      if (filterTimer) { clearTimeout(filterTimer); filterTimer = null; }
      commitFilter();
      e.stopPropagation();
    }
  });

  sendEl.addEventListener('click', function () { send(false); });

  setToggle(dtrEl, dtrOn);
  dtrEl.addEventListener('click', function () {
    dtrOn = !dtrOn;
    setToggle(dtrEl, dtrOn);
    pushSignals();
  });

  setToggle(rtsEl, rtsOn);
  rtsEl.addEventListener('click', function () {
    rtsOn = !rtsOn;
    setToggle(rtsEl, rtsOn);
    pushSignals();
  });

  setToggle(loopEl, loopOn);
  loopEl.addEventListener('click', function () {
    loopOn = !loopOn;
    setToggle(loopEl, loopOn);
    updateLoop();
  });

  cycleEl.addEventListener('change', updateLoop);

  inputEl.addEventListener('keydown', function (e) {
    // 上/下翻发送历史：第一次按上先存当前草稿，下到底恢复草稿
    if (e.key === 'ArrowUp' && sendHistory.length) {
      e.preventDefault();
      if (histIndex >= sendHistory.length) { histDraft = inputEl.value; }
      histIndex = Math.max(0, histIndex - 1);
      inputEl.value = sendHistory[histIndex];
      autoGrow();
      return;
    }
    if (e.key === 'ArrowDown' && sendHistory.length) {
      e.preventDefault();
      histIndex = Math.min(sendHistory.length, histIndex + 1);
      inputEl.value = histIndex >= sendHistory.length ? histDraft : sendHistory[histIndex];
      autoGrow();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(false);
    }
  });

  /* 清空接收区：丢弃待落地分片、DOM、记录与队列，恢复自动追底 */
  function clearOutput() {
    dropRx();
    resetRxRun();
    outputEl.textContent = '';
    records.length = 0;
    queue.length = 0;
    queueHead = 0;
    followBottom = true;
  }

  clearEl.addEventListener('click', clearOutput);

  saveEl.addEventListener('click', function () {
    flushRx(); // 攒着的最后一批也要写进日志
    var lines = [];
    for (var i = 0; i < records.length; i++) {
      if (matchesFilter(records[i])) { lines.push(lineText(records[i])); }
    }
    if (lines.length === 0) {
      notice('暂无可保存的接收内容');
      return;
    }
    vscode.postMessage({ type: 'save', content: lines.join('\\n') });
  });

  // 接收模式点击切换后立即重绘历史内容
  viewModeEl.addEventListener('click', function () {
    viewMode = toggleMode(viewModeEl, viewMode);
    rebuild();
  });

  // 发送模式只影响之后的发送，无需重绘
  sendModeEl.addEventListener('click', function () {
    sendMode = toggleMode(sendModeEl, sendMode);
  });

  // 选择「自定义」才显示输入框，并自动聚焦
  baudEl.addEventListener('change', function () {
    var custom = baudEl.value === 'custom';
    baudCustomEl.classList.toggle('show', custom);
    if (custom) {
      baudCustomEl.focus();
    }
    savePrefsSoon();
  });

  // 自定义波特率失焦时校正，非法内容回落到默认 9600
  baudCustomEl.addEventListener('blur', function () {
    var value = Number(baudCustomEl.value);
    if (!isFinite(value) || value <= 0) {
      baudCustomEl.value = '9600';
    } else {
      baudCustomEl.value = String(Math.floor(value));
    }
  });

  setToggle(reconnectEl, reconnectOn);
  reconnectEl.addEventListener('click', function () {
    reconnectOn = !reconnectOn;
    setToggle(reconnectEl, reconnectOn);
    vscode.postMessage({ type: 'reconnect', enabled: reconnectOn });
  });

  setToggle(escapeEl, escapeOn);
  escapeEl.addEventListener('click', function () {
    escapeOn = !escapeOn;
    setToggle(escapeEl, escapeOn);
  });

  window.addEventListener('message', function (event) {
    var msg = event.data;
    if (msg.type === 'ports') {
      // 刷新后若原端口仍在列表中则保持选中，避免跳回第一个端口
      var keep = portEl.value;
      portEl.textContent = '';
      if (!msg.ports || msg.ports.length === 0) {
        addOption(portEl, '', '未发现串口');
      } else {
        var stillThere = false;
        for (var i = 0; i < msg.ports.length; i++) {
          var p = msg.ports[i];
          var name = p.friendlyName || '';
          var suffix = ' (' + p.path + ')';
          // Windows 的 friendlyName 末尾带 (COMx)：显示缩为 "COM6 - 设备名"，完整串放 title
          var full = name ? p.path + ' - ' + name : p.path;
          var short = name.endsWith(suffix) ? p.path + ' - ' + name.slice(0, -suffix.length) : full;
          addOption(portEl, p.path, short, full);
          if (p.path === keep) { stillThere = true; }
        }
        if (stillThere) {
          portEl.value = keep;
        } else if (pendingPath && !keep) {
          // 首次恢复：项已建好后补选上次的端口（applyPrefs 时下拉可能还没建）
          if (hasOption(portEl, pendingPath)) { portEl.value = pendingPath; }
        } else if (keep) {
          // 原端口已拔出：保留占位项维持选择，点开始监视会进入 5 秒等待
          addOption(portEl, keep, keep + '（已断开）');
          portEl.value = keep;
        }
      }
    } else if (msg.type === 'prefs') {
      // 未连接时才恢复偏好：正在连接时真实状态由随后的 state 覆盖，偏好不抢
      if (!isOpen) { applyPrefs(msg.prefs); }
    } else if (msg.type === 'becameVisible') {
      // 切回前台：后台只攒了 records，现在按最近 2000 行补一次 DOM
      panelVisible = true;
      rebuild();
    } else if (msg.type === 'becameHidden') {
      panelVisible = false;
    } else if (msg.type === 'state') {
      applyState(msg);
    } else if (msg.type === 'data') {
      pushRx({ ts: msg.ts, text: msg.text, hex: msg.hex });
    } else if (msg.type === 'tx') {
      pushRecord({ ts: msg.ts, dir: 'tx', text: msg.text, hex: msg.hex, failed: msg.ok === false });
      if (msg.ok === false) {
        // 发送失败时把内容放回输入框，避免用户重打
        if (!inputEl.value && lastSent) {
          inputEl.value = lastSent;
          autoGrow();
        }
        if (loopOn) {
          stopLoop();
          notice('循环发送已停止：发送失败');
        }
      }
    } else if (msg.type === 'waiting' || msg.type === 'reconnecting') {
      setStatus('未连接', '');
      if (msg.type === 'waiting') { notice('等待串口 ' + msg.path + '，最多 5 秒…'); }
    } else if (msg.type === 'closed') {
      applyState({ open: false });
      notice('连接已关闭' + (msg.reason ? '：' + msg.reason : ''));
    } else if (msg.type === 'error') {
      // 错误详情只进接收区一行 + 运行日志，徽章不显示长文案（截断后也看不清）
      if (!isOpen) { setStatus('未连接', ''); }
      notice(msg.message);
    }
  });

  /* 自绘悬停提示：不受 Webview 对原生 title 的限制，且立即显示 */
  var tipEl = mkEl('div');
  tipEl.id = 'tip';
  document.body.appendChild(tipEl);

  function showTip(target) {
    var text = target.getAttribute('data-tip');
    if (!text) { return; }
    tipEl.textContent = text;
    tipEl.style.display = 'block';

    var rect = target.getBoundingClientRect();
    var left = rect.left;
    var maxLeft = window.innerWidth - tipEl.offsetWidth - 8;
    if (left > maxLeft) { left = Math.max(8, maxLeft); }

    var top = rect.bottom + 6;
    if (top + tipEl.offsetHeight > window.innerHeight - 8) {
      var above = rect.top - tipEl.offsetHeight - 6;
      if (above > 8) { top = above; }
    }

    tipEl.style.left = left + 'px';
    tipEl.style.top = top + 'px';
  }

  function hideTip() {
    tipEl.style.display = 'none';
  }

  document.addEventListener('mouseover', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
    if (target) { showTip(target); }
  });

  document.addEventListener('mouseout', function (e) {
    var target = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
    if (!target) { return; }
    // 在同一元素的子节点之间移动时不隐藏，避免闪烁
    if (e.relatedTarget && target.contains(e.relatedTarget)) { return; }
    hideTip();
  });

  document.addEventListener('mousedown', hideTip);
  window.addEventListener('scroll', hideTip, true);

  /* 面板活跃信号：宿主据此保持端口轮询 0.5 秒，闲置 15 秒后降到 2 秒；最多每 2 秒发一次 */
  var lastActivitySent = 0;
  function noteActivity() {
    var now = Date.now();
    if (now - lastActivitySent < 2000) { return; }
    lastActivitySent = now;
    vscode.postMessage({ type: 'activity' });
  }
  document.addEventListener('pointerdown', noteActivity, true);
  document.addEventListener('keydown', noteActivity, true);
  document.addEventListener('input', noteActivity, true);
  document.addEventListener('wheel', noteActivity, { passive: true, capture: true });

  // 页面就绪：宿主收到后会回推端口列表与真实连接状态
  vscode.postMessage({ type: 'init' });
})();
</script>
</body>
</html>`;
}
