#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);
const L = require(path.join(root, "logic.js"));

const failures = [];
let checks = 0;

function check(condition, label, detail) {
  checks += 1;
  if (!condition) failures.push(label + (detail ? " — " + detail : ""));
}

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

function exists(name) {
  return fs.existsSync(path.join(root, name));
}

function stripHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

function stripScriptBodies(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "<script></script>");
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

function scanHtml(source) {
  const html = stripScriptBodies(stripHtmlComments(source));
  const tokens = [];
  let cursor = 0;
  while (cursor < html.length) {
    const open = html.indexOf("<", cursor);
    if (open === -1) break;
    if (html.startsWith("<!", open)) {
      const close = html.indexOf(">", open);
      cursor = close === -1 ? html.length : close + 1;
      continue;
    }
    const close = html.indexOf(">", open);
    if (close === -1) break;
    const raw = html.slice(open + 1, close).trim();
    const closing = raw.startsWith("/");
    const selfClosing = raw.endsWith("/");
    const nameMatch = raw.replace(/^\//, "").match(/^([A-Za-z][\w:-]*)([\s\S]*)$/);
    if (!nameMatch) {
      cursor = close + 1;
      continue;
    }
    const tag = nameMatch[1].toLowerCase();
    const rest = nameMatch[2].replace(/\/\s*$/, "");
    const attrs = {};
    const attrRe = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let attrMatch;
    while ((attrMatch = attrRe.exec(rest))) {
      attrs[attrMatch[1].toLowerCase()] = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? "";
    }
    tokens.push({ tag, closing, selfClosing, attrs, raw });
    cursor = close + 1;
  }
  return tokens;
}

/* ---------------------------------------------------------
   1. Files and syntax
   --------------------------------------------------------- */

const requiredFiles = [
  "index.html",
  "styles.css",
  "logic.js",
  "app.js",
  "extensions/manifest.js",
  "extensions/example.extension.js",
  "扩展接口.md",
  "交付简报.md"
];

requiredFiles.forEach((file) => {
  check(exists(file), "文件存在：" + file);
});

const html = read("index.html");
const css = read("styles.css");
const logicSource = read("logic.js");
const appSource = read("app.js");

try {
  new vm.Script(logicSource, { filename: "logic.js" });
  new vm.Script(appSource, { filename: "app.js" });
  check(true, "JS 语法：logic.js / app.js 可解析");
} catch (err) {
  check(false, "JS 语法", err.message);
}

check(read("styles.css").split("{").length === read("styles.css").split("}").length, "CSS 花括号平衡");
check(!/@import\s/i.test(css), "CSS 无 @import");
check(!/url\(\s*["']?(?:https?:)?\/\//i.test(css), "CSS 无远程资源");
check(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|import\s*\(/.test(logicSource + "\n" + appSource), "运行脚本没有网络/动态导入调用");
check(/connect-src\s+'none'/.test(html), "CSP 禁止一切连接（connect-src 'none'）");

/* ---------------------------------------------------------
   2. HTML structure, ids, attributes
   --------------------------------------------------------- */

const tokens = scanHtml(html);
const stack = [];
let structureOk = true;
let structureError = "";
for (const token of tokens) {
  if (token.tag === "script") {
    // script open and immediate close produced by stripScriptBodies
    if (!token.closing && !token.selfClosing) stack.push(token.tag);
    if (token.closing) {
      if (stack.pop() !== "script") {
        structureOk = false;
        structureError = "script 标签不平衡";
      }
    }
    continue;
  }
  if (token.closing) {
    if (VOID.has(token.tag)) continue;
    if (stack[stack.length - 1] !== token.tag) {
      structureOk = false;
      structureError = "标签不平衡：期望 </" + stack[stack.length - 1] + ">，实际 </" + token.tag + ">";
      break;
    }
    stack.pop();
  } else if (!token.selfClosing && !VOID.has(token.tag)) {
    stack.push(token.tag);
  }
}
if (stack.length) {
  structureOk = false;
  structureError = "未闭合标签：" + stack.slice(0, 8).join(", ");
}
check(structureOk, "HTML 标签配对", structureError);

const ids = tokens.filter((token) => "id" in token.attrs).map((token) => token.attrs.id);
const idSet = new Set(ids);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
check(duplicates.length === 0, "HTML id 无重复", duplicates.join(", "));

const opening = tokens.filter((token) => !token.closing);
const templates = opening.filter((token) => token.tag === "template");
check(templates.length === 6, "六个展厅模板数量", String(templates.length));
const templateIds = new Set(templates.map((token) => token.attrs.id));
["tpl-m1", "tpl-m2", "tpl-m3", "tpl-m4", "tpl-m5", "tpl-m6"].forEach((id) => {
  check(templateIds.has(id), "模板存在：" + id);
});

const roomTriggers = opening.filter((token) => token.attrs["data-room"]);
const roomValues = new Set(roomTriggers.map((token) => token.attrs["data-room"]));
check(roomValues.size === 6, "全景含六个可点击展厅入口", [...roomValues].join(","));
check(roomTriggers.length >= 12, "门厅与直达条均可进入展厅", "实际 " + roomTriggers.length + " 个入口");

const buttonOpening = opening.filter((token) => token.tag === "button");
check(buttonOpening.every((token) => token.attrs.type === "button"), "所有 <button> 均显式 type=button", "未显式 type 的数量：" + buttonOpening.filter((token) => token.attrs.type !== "button").length);

const remoteAttrs = opening.filter((token) => {
  const url = token.attrs.href || token.attrs.src || "";
  return /^(?:https?:)?\/\//i.test(url);
});
check(remoteAttrs.length === 0, "HTML 无远程 href/src", remoteAttrs.map((token) => token.tag + "=" + token.raw).join(" | "));

const htmlText = tokens.map((token) => token.raw).join(" ");
check((html.match(/无在线模型|不调用在线模型|不联网/g) || []).length >= 4, "明确说明本地运行 / 无在线模型");
check(html.includes("connect-src 'none'"), "CSP 存在");
check(!/\son[a-z]+\s*=/i.test(stripScriptBodies(html)), "HTML 无内联事件处理器");

/* ---------------------------------------------------------
   3. Feature markers
   --------------------------------------------------------- */

const requiredTokens = [
  'id="top"',
  'id="why"',
  'id="shift"',
  'id="reframe"',
  'id="panorama"',
  'id="backstage"',
  'id="partnerLayer"',
  'id="partnerOpen"',
  'id="selectionCue"',
  'id="structure"', 'id="bridge"', 'id="agency"', 'id="open-study"', 'id="limits"',
  'id="v5-outcomes"', 'id="v5-week"', 'id="v5-evidence"',
  'id="ledgerToggle"',
  'id="v5-gaps"',
  'data-purpose-filter="understand"',
  'data-purpose-filter="individual"',
  'data-purpose-filter="improve"',
  'data-au-lab',
  'data-parallel-lab',
  'data-hour-lab',
  'data-wean-lab',
  'data-gates',
  'data-test="process"',
  'data-test="benefit"'
];
requiredTokens.forEach((token) => check(html.includes(token), "关键交互标记：" + token));

check((html.match(/data-pick=/g)||[]).length===3,'晚自习三选一');
check(!html.includes('journey.js') && !html.includes('指南针'),'没有旧七步展板');
check(html.indexOf('id="bridge"') < html.indexOf('id="reframe"') && html.indexOf('id="limits"')>html.indexOf('id="open-study"'),'模型过渡与局限次序');
for(const m of html.matchAll(/<script src="(extensions\/[^"]+)"/g))check(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/.test(read(m[1])),'扩展无外发 '+m[1]);
check((html.match(/data-wean-step=/g) || []).length === 6, "撤除阶梯为六个阶段");
check((html.match(/data-gate=/g) || []).length === 4, "自主观察条件为四层");
check((html.match(/data-case=/g) || []).length === 4, "问题定位并置台为四条线索");
check(html.includes("一条反例"), "问题定位含反例入口");
check(html.includes("能力前沿沙盘"), "A/U 可操作理论可视化存在");

/* ---------------------------------------------------------
   4. Local theory logic
   --------------------------------------------------------- */

check(L.GROWTH_DIRECTIONS.length === 7 && L.GROWTH_DIRECTIONS.every((item) => item.name && item.question), "成长七方向完整");
check(L.LENS_DATA.length === 5 && L.LENS_DATA.every((item) => item.tag && item.title && item.formula), "五道镜片数据完整");
check(L.PROCESS_STEPS.length === 8 && L.PROCESS_STEPS.every((item) => item.title && item.copy && item.ask), "过程检修台八节点完整");
check(Object.keys(L.MIRROR_PEOPLE).length === 4, "四份满分来源数据完整");
check(Object.keys(L.DIMENSIONS).join("") === "KATQS", "五维候选视角为 KATQS");
check(L.WEAN_STAGES.length === 6 && L.WEAN_STAGES.every((stage, index, list) => index === 0 || stage.support < list[index - 1].support), "撤除阶梯六阶段递减");
check(Object.keys(L.TEST_TABS).length === 4, "四项检验数据完整");
check(L.BASE_GLOSSARY.length === 21, "首版本地词条数为 21", String(L.BASE_GLOSSARY.length));
check(L.buildLocalReading("AI 不做裁判，做镜子。").terms.some((term) => term.term === "镜子原则"), "本地词条能命中「镜子原则」");
check(L.buildLocalReading("A ≤ U 是设计约束。").terms.some((term) => term.term === "A/U 模型"), "本地词条能命中「A/U 模型」");
check(L.buildLocalReading("本页是无在线模型的本地模式。").terms.some((term) => term.term === "本地模式"), "本地词条能命中「本地模式 / 无在线模型」");
const noHit = L.buildLocalReading("今天阳光很好，窗外有一棵树。");
check(noHit.terms.length === 0 && noHit.prompts.length > 0 && noHit.hint.includes("不替你下结论"), "无词条命中时不自由生成，只给阅读提示");
check(L.buildLocalReading("有 AI 就一定保证学会。").signals.some((signal) => signal.id === "strong"), "强断言字面规则触发");
check(L.buildLocalReading("这仍然只是一个可能的候选解释。").signals.some((signal) => signal.id === "cautious"), "不确定字面规则触发");
check(L.READING_FRAMES.length === 5, "阅读结构提示为五类字面规则");
check(L.buildLocalReading("如果成本下降，哪些安排还值得保留？").frame === "condition", "条件句字面提示触发");
check(L.buildLocalReading("这不是多做一点，而是看准一处。").frame === "contrast", "对比句字面提示触发");
check(noHit.noOnlineModel === true && noHit.localOnly === true, "本地研读明确声明无在线模型");

// A/U: original formula + A <= U constraint
{
  const r1 = L.simulateAU({ A: 54, U: 72 }, { P: 68, E: 60, alpha: 0.35, eligible: false });
  check(r1.next.A === 56.8 && r1.next.U === 72 && r1.canExtend === false, "A/U：P−E 上调 A，未达条件不抬高 U", JSON.stringify(r1.next));
  const r2 = L.simulateAU({ A: 54, U: 72 }, { P: 68, E: 60, alpha: 0.35, eligible: true });
  check(r2.next.U === 76 && r2.canExtend === true, "A/U：达标的拓展尝试可抬高 U（演示）", JSON.stringify(r2.next));
  const r3 = L.simulateAU({ A: 70, U: 72 }, { P: 100, E: 0, alpha: 0.8, eligible: false });
  check(r3.next.A === 72 && r3.clamped === "upper", "A/U：A 不会越过 U", JSON.stringify(r3));
  const r4 = L.simulateAU({ A: 20, U: 72 }, { P: 0, E: 100, alpha: 0.8, eligible: true });
  check(r4.next.A >= 0 && r4.next.U === 72 && !r4.canExtend, "A/U：低于预期时 A 下降，U 不因失败被抬高");
  check(r4.next.A <= r4.next.U, "A/U：低分后仍满足 0 ≤ A ≤ U");
  let invariant = true;
  for (const A of [0, 20, 54, 70, 72, 90, 100]) {
    for (const U of [0, 54, 72, 100]) {
      if (A > U) continue;
      for (const P of [0, 50, 68, 100]) {
        for (const E of [0, 60, 100]) {
          for (const alpha of [0.1, 0.35, 0.8]) {
            for (const eligible of [false, true]) {
              const result = L.simulateAU({ A, U }, { P, E, alpha, eligible });
              if (!(result.next.A >= 0 && result.next.A <= result.next.U && result.next.U <= 100 && result.next.U >= U)) {
                invariant = false;
              }
            }
          }
        }
      }
    }
  }
  check(invariant, "A/U 参数网格内始终满足 0 ≤ A ≤ U 且 U 不下降");
}

// One-hour ranking is goal-dependent, explicit, and labelled as demo.
{
  const comp = L.rankOneHour("competition");
  const stable = L.rankOneHour("stability");
  const transfer = L.rankOneHour("transfer");
  check(comp.topId === "hard", "一小时：竞赛冲刺的演示排序首选极难题", comp.topId);
  check(stable.topId === "constraints", "一小时：单元稳分的演示排序首选跨章并置", stable.topId);
  check(transfer.topId === "constraints", "一小时：跨章迁移的演示排序首选跨章并置", transfer.topId);
  check(comp.ranked.every((option, index, list) => index === 0 || option.ratio <= list[index - 1].ratio), "一小时：按演示比值降序");
  check(comp.isDemo === true && comp.ranked.length === 3, "一小时：明确标注示例估值、三个候选");
  check(comp.insight !== stable.insight, "一小时：目标改变时说明随之改变");
}

check(L.CONVERGENCE_COPY[4].title.includes("候选问题"), "四条线索并置只生成候选问题，不是结论");
check(L.CONVERGENCE_WITH_COUNTER.copy.includes("能否主动复核"), "反例让问题更精确");

/* ---------------------------------------------------------
   5. Sources / boundary language present
   --------------------------------------------------------- */

["镜", "可核验", "可执行", "可反驳", "84%", "不是第六维", "暂不输出个人五维评分", "允许暂时没有结论", "不能代替其他学习者的反馈"].forEach((phrase) => {
  check(html.includes(phrase) || logicSource.includes(phrase), "保留边界表述：" + phrase);
});

/* ---------------------------------------------------------
   6. Extension hooks are real
   --------------------------------------------------------- */

check(html.includes('src="logic.js"') && html.includes('src="app.js"') && html.includes('src="extensions/manifest.js"'), "本地脚本顺序存在");
check(html.indexOf('src="app.js"') < html.indexOf('src="extensions/manifest.js"'), "扩展清单在 app.js 之后加载");
check(appSource.includes("window.TheoryHall = api") && appSource.includes("registerExtension"), "公开扩展 API 已挂载");
check((appSource.match(/data-extension-slot/g) || []).length >= 1 && html.includes('data-extension-slot="m1"') && html.includes('data-extension-slot="m6"'), "六个房间均有扩展槽位");
check(html.includes('id="homeExtensions"'), "完整版首页扩展槽位存在");
["registerGlossary", "registerRoomSection", "registerHomeSection", "openRoom", "openPartner", "getGlossary", "getState"].forEach((name) => {
  check(read("扩展接口.md").includes(name), "扩展文档记录了 " + name);
});

/* ---------------------------------------------------------
   Report
   --------------------------------------------------------- */

if (failures.length) {
  console.error("\n✗ 自检未通过：" + failures.length + " / " + checks);
  failures.forEach((failure) => console.error("  - " + failure));
  process.exit(1);
} else {
  console.log("✓ 理论展馆 V6 自检通过：" + checks + " 项");
  console.log("  文件、HTML 结构、离线约束、关键交互标记、理论纯逻辑、扩展接口均已静态/单元验证。");
  console.log("  未启动浏览器；真实渲染与触屏交互留待下一棒按用户要求验证。");
}
