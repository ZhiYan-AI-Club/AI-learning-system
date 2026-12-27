/* 理论展馆 V5 · 第四部分「理解学习」片段脚本
   只在本地运行；不读取、不发送任何网络。所有 DOM 入口都限定在 #structure 内，
   对外只暴露纯计算的 window.TheoryModelLab，供自检与后续维护核对。 */

(function () {
  "use strict";

  /* ---------------------------------------------------------
     λ 坐标下的 A/U 候选模型
     依据：理论现行口径 §4.2（第 104–169 行），2026-10-06 决策 063
     λ 坐标 0–9.2；A0=2.00、U0=3.33 为原文给出的起点。
     这里不构造 D→λ 映射，也不模拟需要 D 坐标的 U↑ / U↓。
     --------------------------------------------------------- */

  var MX = Object.freeze({
    k: 3,          // 期望曲线陡峭度
    s0: 0.35,      // λ 轴状态噪声下限
    pt: 0.80,      // A 处的期望过程分（“有一定把握”）
    alpha: 0.9,    // A 更新步长（λ 单位）
    delta: 0.03,   // U 下调幅度（本片段不自动执行）
    kLow: 3,       // ② 区累计触发次数（本片段不自动执行）
    pc: 0.6,       // U 抬升的过程分门槛（本片段不自动执行）
    au: 0.75,      // U 抬升压缩系数（本片段不自动执行）
    denom: 9.2,    // λ / 9.2 的归一化分母
    a0: 2.00,      // λ(0.30) = 2.00
    u0: 3.33       // λ(0.50) = 3.33
  });

  var LOGIT_OFFSET = Math.log((1 - MX.pt) / MX.pt); // logit(1 − p_t) < 0

  function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
  }

  function shapeOf(lamA, lamU) {
    var s = (lamU - lamA) / 2 + MX.s0;
    var m = lamA - (s / MX.k) * LOGIT_OFFSET;
    return { s: s, m: m };
  }

  function expScore(lamD, lamA, lamU) {
    var shape = shapeOf(lamA, lamU);
    return 1 / (1 + Math.exp(MX.k * (lamD - shape.m) / shape.s));
  }

  function stepA(lamA, lamU, P, E) {
    var shape = shapeOf(lamA, lamU);
    var raw = lamA + MX.alpha * (P - E);
    var next = clamp(raw, 0, lamU);
    return {
      s: shape.s,
      m: shape.m,
      E: E,
      raw: raw,
      next: next,
      from: lamA,
      clamped: raw > lamU ? "upper" : raw < 0 ? "lower" : ""
    };
  }

  window.TheoryModelLab = {
    constants: MX,
    shapeOf: shapeOf,
    expScore: expScore,
    stepA: stepA
  };

  if (typeof document === "undefined") return;

  /* ---------------------------------------------------------
     Boot
     --------------------------------------------------------- */

  var booted = false;

  function boot() {
    if (booted) return;
    var root = document.getElementById("structure");
    if (!root) return;
    if (root.getAttribute("data-mx-booted") === "1") { booted = true; return; }
    root.setAttribute("data-mx-booted", "1");
    if (!root.hasAttribute("aria-labelledby")) root.setAttribute("aria-labelledby", "mx-title");
    booted = true;

    var reduceMotion = false;
    try {
      reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (err) {}

    initRide(root);
    initLoop(root, reduceMotion);
    initSheets(root);
    initMirror(root);
    initDims(root);
    initAU(root);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }

  if (!document.getElementById("structure") && typeof MutationObserver !== "undefined") {
    var insertionObserver = new MutationObserver(function () {
      boot();
      if (booted) insertionObserver.disconnect();
    });
    insertionObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  /* ---------------------------------------------------------
     01 · 赶车映射
     --------------------------------------------------------- */

  function initRide(root) {
    var ride = root.querySelector("[data-mx-ride]");
    if (!ride) return;

    var labels = [
      { travel: "车站在哪", study: "记得知识" },
      { travel: "有哪些车", study: "知道方法" },
      { travel: "看懂地图", study: "读懂情境" },
      { travel: "选哪条路", study: "选择与组织" },
      { travel: "真的去走", study: "执行与推理" },
      { travel: "临时改道", study: "监控与调整" }
    ];

    var stops = [
      {
        travel: "你知道车站在城东，也知道七点二十发车。这一刻你拥有的，是关于“去哪”的知识。",
        study: "你能背出求根公式，也记得“分母不能为零”。知识还在，但还只是一条可以想起来的东西。",
        gap: "真正出发时，第一件事是把它从记忆里认出来：它还在这里吗？"
      },
      {
        travel: "地铁、公交、打车都能到。你知道有哪几种走法，也知道大概要多久。",
        study: "你知道去分母、换元、因式分解这些方法都学过。",
        gap: "可是“有哪些工具”和“此刻该拿哪一件”，是两个问题。"
      },
      {
        travel: "地图上的换乘线、施工路段、步行距离，你都读得懂。",
        study: "题目说“解分式方程”，你注意到 x−2 在分母上——这意味着什么？",
        gap: "同一张图，只扫一眼，也可能把关键条件看漏。"
      },
      {
        travel: "还有四十分钟。你在三条路里选了不堵的那一条，并安排在哪一站换乘。",
        study: "先移项还是先通分？你把会的方法排成一条走得通的路线。",
        gap: "每种方法都会，不等于能把它们排成一条走得通的路。"
      },
      {
        travel: "进站、安检、换乘、出站。每一步都要真的走完。",
        study: "去分母、解整式方程，写下每一步。选对了路，也要真的走得下去。",
        gap: "选对了路线，仍然可能算错一步。这不是同一回事。"
      },
      {
        travel: "广播说二号线临时停运。你停了一下，改坐公交，还来得及。",
        study: "算出 x = 2，代回原式发现分母为 0。你停笔，回头查：是变形时多了一个解，还是我漏看了条件？",
        gap: "只顾往前写，会把矛盾也一路带进答案。"
      }
    ];

    var stopButtons = Array.prototype.slice.call(ride.querySelectorAll("[data-mx-stop]"));
    var flip = ride.querySelector("[data-mx-flip]");
    var flipTravel = ride.querySelector("[data-mx-flip-travel]");
    var flipStudy = ride.querySelector("[data-mx-flip-study]");
    var travelText = ride.querySelector("[data-mx-travel]");
    var studyText = ride.querySelector("[data-mx-study]");
    var gapText = ride.querySelector("[data-mx-gap]");
    var current = 0;
    var side = "travel";

    function paint() {
      stopButtons.forEach(function (button, index) {
        var active = index === current;
        button.classList.toggle("mx-is-active", active);
        button.setAttribute("aria-pressed", String(active));

        var travelLabel = button.querySelector("[data-mx-stop-travel]");
        var studyLabel = button.querySelector("[data-mx-stop-study]");
        if (travelLabel) travelLabel.textContent = labels[index].travel;
        if (studyLabel) studyLabel.textContent = labels[index].study;
        if (travelLabel) travelLabel.hidden = side === "study";
        if (studyLabel) studyLabel.hidden = side !== "study";
      });

      if (travelText) travelText.textContent = stops[current].travel;
      if (studyText) studyText.textContent = stops[current].study;
      if (gapText) gapText.textContent = stops[current].gap;

      if (flip) flip.setAttribute("aria-pressed", String(side === "study"));
      if (flipTravel) flipTravel.hidden = side === "study";
      if (flipStudy) flipStudy.hidden = side !== "study";
      ride.setAttribute("data-mx-side", side);
    }

    stopButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        var index = Number(button.getAttribute("data-mx-stop"));
        if (!isFinite(index) || index < 0 || index >= stops.length) return;
        current = index;
        paint();
      });
    });

    if (flip) {
      flip.addEventListener("click", function () {
        side = side === "study" ? "travel" : "study";
        paint();
      });
    }

    paint();
  }

  /* ---------------------------------------------------------
     02 · 知识节点：分支、回退、重组
     --------------------------------------------------------- */

  function initLoop(root, reduceMotion) {
    var loop = root.querySelector("[data-mx-loop]");
    if (!loop) return;

    var graph = loop.querySelector("[data-mx-graph]");
    var svg = loop.querySelector("[data-mx-edges]");
    var nodeButtons = Array.prototype.slice.call(loop.querySelectorAll("[data-mx-node]"));
    var presetButtons = Array.prototype.slice.call(loop.querySelectorAll("[data-mx-route]"));
    var replay = loop.querySelector("[data-mx-replay]");
    var verdictEl = loop.querySelector("[data-mx-verdict]");
    var noteNo = loop.querySelector("[data-mx-note-no]");
    var noteTitle = loop.querySelector("[data-mx-note-title]");
    var noteBack = loop.querySelector("[data-mx-note-back]");
    var noteCopy = loop.querySelector("[data-mx-note-copy]");
    if (!graph || !svg || nodeButtons.length !== 8) return;

    var NODES = [
      {
        no: "01", title: "已有知识与经验",
        copy: "你记得的概念、做过的事、失败过的尝试都在这里。它们不会自动出现在眼前；能否在需要时被想起，还要看后面的环节。"
      },
      {
        no: "02", title: "读懂当前情境",
        copy: "题目给了什么条件、要求什么、对象被限制在什么范围里。这一步看偏，方法再熟也可能用错地方。"
      },
      {
        no: "03", title: "识别、提取相关知识",
        copy: "从记忆里找到此刻用得上的一条，而不是只说得出名称。老师提示“用公式”，常常是替你完成了这一步。",
        back: "读懂当前情境"
      },
      {
        no: "04", title: "组织、组合或重构",
        copy: "把零散的方法排成一条走得通的顺序，或者改换它们的形状。每个单项都会，不等于能接成一段完整的路。",
        back: "重新识别与提取"
      },
      {
        no: "05", title: "执行与推理",
        copy: "把每一步真的写出来、算出来。可能算错，也可能因为题目条件而走不下去。"
      },
      {
        no: "06", title: "监控、检查与调整",
        copy: "过程中出现矛盾时停一下：算错了？条件看漏了？还是路线本来就不合适？检查会把人送回前面任何一环，而不是只留在最后。",
        back: "识别与提取 / 组织、组合或重构 / 执行与推理"
      },
      {
        no: "07", title: "实际表现",
        copy: "这一次交上来的结果。它可能独立得来，也可能提示过才做成；可能是会了，也可能只是写到一半。"
      },
      {
        no: "08", title: "反馈与下一次学习",
        copy: "结果以及你怎样看待结果，会改变下一次从哪里出发。若什么也没带回去，这次答对也可能只是一条孤立的记录。",
        back: "已有知识与经验 / 读懂当前情境"
      }
    ];

    var ROUTES = [
      {
        label: "听懂了，却做不出",
        path: [0, 1, 2],
        focus: 2,
        verdict: "知识还在，题意也读懂了，却卡在「识别、提取相关知识」：没有把方法从记忆里取出来。刚才老师讲的时候，这一步其实已经由他替你走完了。"
      },
      {
        label: "单项都会，合起来不会",
        path: [0, 1, 2, 3, 2, 3, 4, 5, 6],
        focus: 3,
        verdict: "取来的方法没有一次排好。回到「识别、提取相关知识」换一种拿法，再回到「组织、组合或重构」里重排——最后做出来了，但这不是一条直线。"
      },
      {
        label: "算到一半，发现不对",
        path: [0, 1, 2, 3, 4, 5, 3, 4, 5, 6],
        focus: 5,
        verdict: "检查不是最后的那一道验算。它把执行中的矛盾送回「组织、组合或重构」，让你中途改道，而不是硬着头皮写到尾。"
      },
      {
        label: "这次对了，下次呢",
        path: [0, 1, 2, 3, 4, 5, 6, 7, 0],
        focus: 7,
        verdict: "结果会进入下一次出发：它可能改变你能想起什么、先看什么。若没有东西被带回去，这次答对，也可能只是一张孤零零的答卷。"
      }
    ];

    // 主链：0→1→…→7；带 bend 的虚线是回退 / 再次反馈的支路。
    var edgeDefs = [];
    for (var i = 0; i < 7; i++) edgeDefs.push({ from: i, to: i + 1, bend: 0, back: false });
    edgeDefs.push({ from: 3, to: 2, bend: -36, back: true });
    edgeDefs.push({ from: 2, to: 1, bend: -34, back: true });
    edgeDefs.push({ from: 5, to: 3, bend: 20, back: true });
    edgeDefs.push({ from: 5, to: 2, bend: 40, back: true });
    edgeDefs.push({ from: 5, to: 4, bend: -30, back: true });
    edgeDefs.push({ from: 7, to: 0, bend: 52, back: true });
    edgeDefs.push({ from: 7, to: 1, bend: 16, back: true });

    var edgeEls = [];
    var timers = [];
    var routeIndex = 0;
    var visited = new Set([0, 1, 2]);
    var trail = new Set(["0>1", "1>2"]);
    var focus = 2;
    var playing = false;

    function edgeKey(from, to) {
      return from + ">" + to;
    }

    function paintNodes() {
      nodeButtons.forEach(function (button, index) {
        var isFocus = index === focus;
        button.classList.toggle("mx-is-visited", visited.has(index));
        button.classList.toggle("mx-is-focus", isFocus);
        button.setAttribute("aria-pressed", String(isFocus));
      });
    }

    function syncEdges() {
      edgeEls.forEach(function (edgeEl) {
        edgeEl.classList.toggle("mx-is-trail", trail.has(edgeEl.getAttribute("data-mx-edge")));
      });
    }

    function showNode(index) {
      var node = NODES[index];
      if (!node) return;
      if (noteNo) noteNo.textContent = node.no;
      if (noteTitle) noteTitle.textContent = node.title;
      if (noteCopy) noteCopy.textContent = node.copy;
      if (noteBack) {
        if (node.back) {
          noteBack.hidden = false;
          noteBack.textContent = "可退回 · " + node.back;
        } else {
          noteBack.hidden = true;
        }
      }
    }

    function clearTimers() {
      timers.forEach(function (timer) { clearTimeout(timer); });
      timers = [];
    }

    function completeRoute(index) {
      var route = ROUTES[index];
      visited = new Set(route.path);
      trail = new Set();
      for (var step = 1; step < route.path.length; step++) {
        trail.add(edgeKey(route.path[step - 1], route.path[step]));
      }
      focus = route.focus;
      playing = false;
      paintNodes();
      syncEdges();
      showNode(focus);
      if (verdictEl) verdictEl.textContent = route.verdict;
    }

    function selectRoute(index, animate) {
      var route = ROUTES[index];
      if (!route) return;
      clearTimers();
      routeIndex = index;
      presetButtons.forEach(function (button, i) {
        button.setAttribute("aria-pressed", String(i === index));
      });

      if (!animate || reduceMotion) {
        completeRoute(index);
        return;
      }

      // 先空场，再让“这一次的路径”顺着节点走一遍；支路用橙色虚线留下痕迹。
      visited = new Set();
      trail = new Set();
      focus = route.path[0];
      playing = true;
      paintNodes();
      syncEdges();
      if (verdictEl) verdictEl.textContent = "正在沿这条线走一遍……";

      route.path.forEach(function (nodeIndex, step) {
        timers.push(setTimeout(function () {
          visited.add(nodeIndex);
          if (step > 0) trail.add(edgeKey(route.path[step - 1], nodeIndex));
          focus = nodeIndex;
          paintNodes();
          syncEdges();

          if (step === route.path.length - 1) {
            timers.push(setTimeout(function () {
              completeRoute(index);
            }, 200));
          }
        }, 60 + step * 180));
      });
    }

    function anchorPoints(a, b) {
      var dx = b.cx - a.cx;
      var dy = b.cy - a.cy;
      if (Math.abs(dx) >= Math.abs(dy)) {
        var hx = dx >= 0 ? 1 : -1;
        return { sx: a.cx + hx * a.w / 2, sy: a.cy, ex: b.cx - hx * b.w / 2, ey: b.cy };
      }
      var vy = dy >= 0 ? 1 : -1;
      return { sx: a.cx, sy: a.cy + vy * a.h / 2, ex: b.cx, ey: b.cy - vy * b.h / 2 };
    }

    function pathFor(a, b, bend) {
      var dx = b.ex - a.sx;
      var dy = b.ey - a.sy;
      var length = Math.sqrt(dx * dx + dy * dy) || 1;
      if (!bend) {
        return "M" + a.sx.toFixed(2) + " " + a.sy.toFixed(2) + " L" + b.ex.toFixed(2) + " " + b.ey.toFixed(2);
      }
      var nx = dy / length;
      var ny = -dx / length;
      var cx = (a.sx + b.ex) / 2 + nx * bend;
      var cy = (a.sy + b.ey) / 2 + ny * bend;
      return "M" + a.sx.toFixed(2) + " " + a.sy.toFixed(2) +
        " Q" + cx.toFixed(2) + " " + cy.toFixed(2) + " " + b.ex.toFixed(2) + " " + b.ey.toFixed(2);
    }

    function drawEdges() {
      var box = graph.getBoundingClientRect();
      var W = box.width;
      var H = box.height;
      if (W < 20 || H < 20) return;

      var geom = nodeButtons.map(function (button) {
        var r = button.getBoundingClientRect();
        return {
          cx: r.left - box.left + r.width / 2,
          cy: r.top - box.top + r.height / 2,
          w: r.width,
          h: r.height
        };
      });
      if (!geom.length) return;

      var defs =
        "<defs>" +
          '<marker id="mx-arrow-soft" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#71887b"/></marker>' +
          '<marker id="mx-arrow-lit" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#eeb37a"/></marker>' +
        "</defs>";

      var markup = [defs];
      edgeDefs.forEach(function (edge) {
        var anchor = anchorPoints(geom[edge.from], geom[edge.to]);
        markup.push(
          '<path class="mx-edge' + (edge.back ? " mx-edge-back" : "") + '" data-mx-edge="' +
          edge.from + ">" + edge.to + '" d="' + pathFor(anchor, anchor, edge.bend) + '"/>'
        );
      });

      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      svg.setAttribute("preserveAspectRatio", "none");
      svg.innerHTML = markup.join("");
      edgeEls = Array.prototype.slice.call(svg.querySelectorAll("path[data-mx-edge]"));
      syncEdges();
    }

    presetButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        var index = Number(button.getAttribute("data-mx-route"));
        if (!isFinite(index) || !ROUTES[index]) return;
        selectRoute(index, true);
      });
    });

    if (replay) {
      replay.addEventListener("click", function () {
        selectRoute(routeIndex, true);
      });
    }

    nodeButtons.forEach(function (button, index) {
      button.addEventListener("click", function () {
        if (playing) completeRoute(routeIndex);
        focus = index;
        paintNodes();
        showNode(index);
      });
    });

    // 初始状态：情形一；没有动画，直接显形。
    paintNodes();
    showNode(focus);
    if (verdictEl) verdictEl.textContent = ROUTES[routeIndex].verdict;

    var drawFrame = 0;
    function scheduleDraw() {
      if (drawFrame) return;
      drawFrame = requestAnimationFrame(function () {
        drawFrame = 0;
        drawEdges();
      });
    }

    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(scheduleDraw).observe(graph);
    }
    window.addEventListener("resize", scheduleDraw);
    scheduleDraw();
    // 字体或样式稍后才稳定时，再对齐一次。
    setTimeout(scheduleDraw, 120);
    setTimeout(scheduleDraw, 420);
  }

  /* ---------------------------------------------------------
     03 · 同分不同来源：翻到背面；镜子原则：换一句反馈
     --------------------------------------------------------- */

  function initSheets(root) {
    var sheets = Array.prototype.slice.call(root.querySelectorAll("[data-mx-sheet]"));
    sheets.forEach(function (sheet) {
      var button = sheet.querySelector("[data-mx-sheet-btn]");
      var back = sheet.querySelector(".mx-sheet-back");
      var label = button ? button.querySelector("[data-mx-sheet-label]") : null;
      if (!button || !back) return;
      button.addEventListener("click", function () {
        var next = button.getAttribute("aria-expanded") !== "true";
        button.setAttribute("aria-expanded", String(next));
        back.hidden = !next;
        if (label) label.textContent = next ? "翻回正面" : "翻到背面";
      });
    });
  }

  function initMirror(root) {
    var mirror = root.querySelector("[data-mx-mirror]");
    if (!mirror) return;

    var modes = {
      verdict: {
        tag: "一句判词",
        quote: "“你总是忘记验根，说明你没有真正理解分式方程。”",
        why: "它把几页作业写成了对一个人的判断，却没有指出证据在哪儿，也没有给下一句话留余地。",
        student: ""
      },
      mirror: {
        tag: "一面镜子",
        quote: "“在可核对的 5 道相关题里，有 3 道的最后一步没有出现『分母不为零』的核对；位置是第 2、4、5 题。一个可试的下一步：先只看这三道的原推导，找出你当时用到了哪些条件。”",
        why: "它说得出题目、位置和缺口，也留着一件学生自己能做的事；若学生指出别处已经有限定，后面还能更正。",
        student: ""
      },
      appeal: {
        tag: "再看一眼",
        quote: "“重看第 2 题第 1 行，确实已有范围限定：撤回『第 2 题缺少核对』。需要核对的题从 3 道改为 2 道（第 4、5 题）；其余部分仍只看卷面所写的，不替你推想当时怎么想。”",
        why: "新证据出现时，镜子要能改自己的话。原描述、更正依据和更正后的结论一起留下。",
        student: "“第 2 题我第一行就写了 x ≠ 2，后面也没有多出无效根。”"
      }
    };

    var modeButtons = Array.prototype.slice.call(mirror.querySelectorAll("[data-mx-mirror-mode]"));
    var tagEl = mirror.querySelector("[data-mx-mirror-tag]");
    var quoteEl = mirror.querySelector("[data-mx-mirror-quote]");
    var whyEl = mirror.querySelector("[data-mx-mirror-why]");
    var studentEl = mirror.querySelector("[data-mx-mirror-student]");
    var studentSay = mirror.querySelector("[data-mx-mirror-student-say]");

    function showMode(name) {
      var data = modes[name];
      if (!data) return;
      modeButtons.forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.getAttribute("data-mx-mirror-mode") === name));
      });
      if (tagEl) tagEl.textContent = data.tag;
      if (quoteEl) quoteEl.textContent = data.quote;
      if (whyEl) whyEl.textContent = data.why;
      if (studentEl) {
        studentEl.hidden = !data.student;
        if (studentSay) studentSay.textContent = data.student;
      }
      mirror.setAttribute("data-mx-mode", name);
    }

    modeButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        showMode(button.getAttribute("data-mx-mirror-mode"));
      });
    });

    showMode("verdict");
  }

  /* ---------------------------------------------------------
     04 · 五维：五个候选视角
     --------------------------------------------------------- */

  function initDims(root) {
    var buttons = Array.prototype.slice.call(root.querySelectorAll("[data-mx-dim]"));
    if (!buttons.length) return;

    function setExpanded(button, open) {
      button.setAttribute("aria-expanded", String(open));
      var id = button.getAttribute("aria-controls");
      var body = id ? root.querySelector("#" + id) : null;
      if (body) body.hidden = !open;
    }

    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        var open = button.getAttribute("aria-expanded") !== "true";
        buttons.forEach(function (other) {
          setExpanded(other, other === button && open);
        });
      });
    });
  }

  /* ---------------------------------------------------------
     05 · A/U 与能力前沿：λ 坐标、期望曲线、A 的更新
     --------------------------------------------------------- */

  function initAU(root) {
    var auRoot = root.querySelector("[data-mx-au]");
    if (!auRoot) return;

    var chartHost = auRoot.querySelector("[data-mx-chart]");
    var dIn = auRoot.querySelector("[data-mx-d]");
    var pIn = auRoot.querySelector("[data-mx-p]");
    var uIn = auRoot.querySelector("[data-mx-u-slider]");
    if (!chartHost || !dIn || !pIn || !uIn) return;

    var ui = {
      a: auRoot.querySelector("[data-mx-a]"),
      u: auRoot.querySelector("[data-mx-u]"),
      gap: auRoot.querySelector("[data-mx-gap]"),
      dOut: auRoot.querySelector("[data-mx-d-out]"),
      pOut: auRoot.querySelector("[data-mx-p-out]"),
      uOut: auRoot.querySelector("[data-mx-u-out]"),
      s: auRoot.querySelector("[data-mx-s]"),
      m: auRoot.querySelector("[data-mx-m]"),
      eq: auRoot.querySelector("[data-mx-eq]"),
      anchors: auRoot.querySelector("[data-mx-anchors]"),
      reading: auRoot.querySelector("[data-mx-reading]"),
      result: auRoot.querySelector("[data-mx-result]"),
      hypo: auRoot.querySelector("[data-mx-hypo]"),
      commit: auRoot.querySelector("[data-mx-commit]"),
      reset: auRoot.querySelector("[data-mx-reset]")
    };

    var SUBS = {
      a: "λ<sub>A</sub>",
      u: "λ<sub>U</sub>",
      d: "λ<sub>D</sub>"
    };

    var state = { a: MX.a0, u: MX.u0, d: 2.40, p: 0.62, count: 0 };
    var chartWidth = 0;
    var lastData = null;

    dIn.value = String(state.d);
    pIn.value = String(state.p);
    uIn.value = String(state.u);

    function f3(value) { return value.toFixed(3); }
    function f2(value) { return value.toFixed(2); }

    function compute() {
      var shape = shapeOf(state.a, state.u);
      var E = 1 / (1 + Math.exp(MX.k * (state.d - shape.m) / shape.s));
      var Ea = 1 / (1 + Math.exp(MX.k * (state.a - shape.m) / shape.s));
      var Eu = 1 / (1 + Math.exp(MX.k * (state.u - shape.m) / shape.s));
      var raw = state.a + MX.alpha * (state.p - E);
      var next = clamp(raw, 0, state.u);
      return {
        a: state.a,
        u: state.u,
        d: state.d,
        p: state.p,
        s: shape.s,
        m: shape.m,
        E: E,
        Ea: Ea,
        Eu: Eu,
        raw: raw,
        next: next,
        clamped: raw > state.u ? "upper" : raw < 0 ? "lower" : ""
      };
    }

    function readingFor(data) {
      var hypothesis = state.u > MX.u0 + 0.0005;
      var output;
      if (hypothesis) {
        if (state.a <= MX.u0 + 1e-9) {
          var baseShape = shapeOf(state.a, MX.u0);
          var baseE = 1 / (1 + Math.exp(MX.k * (state.d - baseShape.m) / baseShape.s));
          output = SUBS.d + " = " + f2(state.d) + "：把 " + SUBS.u + " 假设从 " + f2(MX.u0) + " 外扩到 " + f2(state.u) +
            " 后，s 由 " + f3(baseShape.s) + " 变为 " + f3(data.s) + "；同一难度处的 E 从 " + f3(baseE) +
            " 变为 " + f3(data.E) + "。" + SUBS.a + " 未动，A 处的 E 仍是 " + f3(data.Ea) + "。";
        } else {
          output = SUBS.d + " = " + f2(state.d) + "：前沿假设为 " + f3(state.u) + "，E = " + f3(data.E) +
            "。" + SUBS.a + " 已高于原起点；A 处的 E 仍是 " + f3(data.Ea) + "。";
        }
        return output;
      }

      var move;
      if (data.clamped === "upper") {
        move = SUBS.a + " 会从 " + f3(state.a) + " 上移，但原始结果 " + f3(data.raw) + " 越过 " + SUBS.u + "，被截在 " + f3(data.next);
      } else if (data.clamped === "lower") {
        move = SUBS.a + " 会从 " + f3(state.a) + " 下移，但原始结果 " + f3(data.raw) + " 低于 0，被截在 0.000";
      } else if (data.next > state.a + 0.0005) {
        move = SUBS.a + " 会从 " + f3(state.a) + " 上移到 " + f3(data.next);
      } else if (data.next < state.a - 0.0005) {
        move = SUBS.a + " 会从 " + f3(state.a) + " 下移到 " + f3(data.next);
      } else {
        move = SUBS.a + " 几乎不动（" + f3(state.a) + "）";
      }
      return SUBS.d + " = " + f2(state.d) + "：E = " + f3(data.E) + "，P = " + f3(state.p) + "。若记下这一次，" +
        move + "；" + SUBS.u + " 不会被这次抬高。";
    }

    function drawChart(data) {
      var measured = chartHost.clientWidth;
      if (measured < 200) return;
      chartWidth = measured;

      var narrow = measured < 500;
      var W = Math.round(measured);
      var H = narrow ? 280 : 348;
      var pl = narrow ? 34 : 46;
      var pr = narrow ? 8 : 16;
      var pt = 18;
      var pb = narrow ? 30 : 36;
      var pw = W - pl - pr;
      var ph = H - pt - pb;
      var X = function (value) { return pl + (value / MX.denom) * pw; };
      var Y = function (value) { return pt + (1 - value) * ph; };

      var a = data.a;
      var u = data.u;
      var d = data.d;
      var p = data.p;
      var xa = X(a);
      var xu = X(u);
      var xd = X(d);
      var ya = Y(data.Ea);
      var yu = Y(data.Eu);
      var ye = Y(data.E);
      var yp = Y(p);
      var out = [];

      // A—U 之间的余量区间
      if (xu - xa > 2) {
        out.push('<rect class="mx-chart-band" x="' + xa.toFixed(2) + '" y="' + pt + '" width="' +
          (xu - xa).toFixed(2) + '" height="' + ph + '"/>');
      }

      // 网格与刻度
      for (var gxValue = 1; gxValue <= 8; gxValue++) {
        var gx = X(gxValue).toFixed(2);
        out.push('<line class="mx-chart-grid" x1="' + gx + '" y1="' + pt + '" x2="' + gx + '" y2="' + (pt + ph) + '"/>');
      }
      var yTicks = [0, 0.2, 0.4, 0.6, 0.8, 1];
      yTicks.forEach(function (value) {
        var gy = Y(value).toFixed(2);
        out.push('<line class="mx-chart-grid' + (value === 0.8 ? " mx-chart-grid-key" : "") +
          '" x1="' + pl + '" y1="' + gy + '" x2="' + (W - pr) + '" y2="' + gy + '"/>');
        var label = value === 0 ? "0" : value === 1 ? "1" : value.toFixed(1);
        out.push('<text class="mx-chart-tick" x="' + (pl - 6) + '" y="' + (Y(value) + 4).toFixed(2) +
          '" text-anchor="end">' + label + "</text>");
      });
      var xTicks = narrow ? [0, 2, 4, 6, 8, 9.2] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9.2];
      xTicks.forEach(function (value) {
        var label = value === 9.2 ? "9.2" : String(value);
        out.push('<text class="mx-chart-tick" x="' + X(value).toFixed(2) + '" y="' + (H - pb + 14) +
          '" text-anchor="' + (value === 9.2 ? "end" : "middle") + '">' + label + "</text>");
      });
      out.push('<path class="mx-chart-axis" d="M' + pl + " " + (H - pb) + " H" + (W - pr) +
        " M" + pl + " " + pt + " V" + (H - pb) + '"/>');
      out.push('<text class="mx-chart-axis-label" x="' + Math.max(3, pl - (narrow ? 26 : 32)) + '" y="' + (pt - 3) +
        '">E</text>');
      out.push('<text class="mx-chart-axis-label" x="' + (W - pr) + '" y="' + (H - 3) +
        '" text-anchor="end">' + (narrow ? "λ →" : "难度 λ →") + "</text>");

      // 余量区字样（只在足够宽时出现，避免与曲线、标记相撞）
      if (xu - xa > 66) {
        out.push('<text class="mx-chart-band-text" x="' + ((xa + xu) / 2).toFixed(2) + '" y="' + (H - pb - 8) +
          '" text-anchor="middle">发挥余量</text>');
      }

      // A、U 的竖线（U 仅为候选上沿）；λ_D 的任务难度线
      out.push('<line class="mx-chart-va" x1="' + xa.toFixed(2) + '" y1="' + pt + '" x2="' + xa.toFixed(2) +
        '" y2="' + (H - pb) + '"/>');
      out.push('<line class="mx-chart-vu" x1="' + xu.toFixed(2) + '" y1="' + pt + '" x2="' + xu.toFixed(2) +
        '" y2="' + (H - pb) + '"/>');
      out.push('<line class="mx-chart-vd" x1="' + xd.toFixed(2) + '" y1="' + pt + '" x2="' + xd.toFixed(2) +
        '" y2="' + (H - pb) + '"/>');

      // 期望曲线
      var points = [];
      var samples = narrow ? 110 : 170;
      for (var si = 0; si <= samples; si++) {
        var lam = (si / samples) * MX.denom;
        var eValue = 1 / (1 + Math.exp(MX.k * (lam - data.m) / data.s));
        points.push((si === 0 ? "M" : "L") + X(lam).toFixed(2) + " " + Y(eValue).toFixed(2));
      }
      out.push('<path class="mx-chart-curve" d="' + points.join(" ") + '"/>');

      // 本次 P 与 E 的落差
      if (Math.abs(yp - ye) > 2) {
        out.push('<line class="mx-chart-connector" x1="' + xd.toFixed(2) + '" y1="' + ye.toFixed(2) +
          '" x2="' + xd.toFixed(2) + '" y2="' + yp.toFixed(2) + '"/>');
      }

      // 点：A、U、E、P
      var dotR = narrow ? 4.3 : 4.8;
      out.push('<circle class="mx-chart-dot-a" cx="' + xa.toFixed(2) + '" cy="' + ya.toFixed(2) + '" r="' + dotR + '"/>');
      out.push('<circle class="mx-chart-dot-u" cx="' + xu.toFixed(2) + '" cy="' + yu.toFixed(2) + '" r="' + dotR + '"/>');
      out.push('<circle class="mx-chart-dot-e" cx="' + xd.toFixed(2) + '" cy="' + ye.toFixed(2) + '" r="' + (dotR - 0.9) + '"/>');
      out.push('<circle class="mx-chart-dot-p" cx="' + xd.toFixed(2) + '" cy="' + yp.toFixed(2) + '" r="' + dotR + '"/>');

      // A / U 的顶部小旗。距离太近时把 U 往下让一格。
      var flagA = clamp(xa, pl + 10, W - pr - 10);
      var flagU = clamp(xu, pl + 10, W - pr - 10);
      var flagY = pt + 11;
      var flagYU = Math.abs(xu - xa) < 26 ? pt + 34 : flagY;
      out.push('<circle class="mx-chart-flag-a" cx="' + flagA.toFixed(2) + '" cy="' + flagY + '" r="10"/>');
      out.push('<text class="mx-chart-flag-text" x="' + flagA.toFixed(2) + '" y="' + (flagY + 4) + '">A</text>');
      out.push('<rect class="mx-chart-flag-u" x="' + (flagU - 8).toFixed(2) + '" y="' + (flagYU - 8) +
        '" width="16" height="16" rx="2" transform="rotate(45 ' + flagU.toFixed(2) + " " + flagYU + ')"/>');
      out.push('<text class="mx-chart-flag-text" x="' + flagU.toFixed(2) + '" y="' + (flagYU + 4) + '">U</text>');

      // E 与 P 的小字，放在 λ_D 线的一侧，上下错开
      var labelSide = xd > W - pr - 30 ? -1 : 1;
      var labelX = xd + labelSide * 7;
      var labelAnchor = labelSide > 0 ? "start" : "end";
      var eLabelY = ye - 6;
      if (eLabelY < pt + 4) eLabelY = ye + 14;
      var pLabelY = yp + 15;
      if (pLabelY > H - pb - 2) pLabelY = yp - 6;
      if (Math.abs(eLabelY - pLabelY) < 14) {
        var topLabel = Math.max(pt + 11, Math.min(Math.min(yp, ye) - 6, H - pb - 20));
        eLabelY = topLabel + (ye > yp ? 17 : 0);
        pLabelY = topLabel + (ye > yp ? 0 : 17);
      }
      out.push('<text class="mx-chart-label" x="' + labelX.toFixed(2) + '" y="' + eLabelY.toFixed(2) +
        '" text-anchor="' + labelAnchor + '">E</text>');
      out.push('<text class="mx-chart-label mx-chart-label-p" x="' + labelX.toFixed(2) + '" y="' + pLabelY.toFixed(2) +
        '" text-anchor="' + labelAnchor + '">P</text>');

      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label",
        "候选模型曲线：当前 λ_A " + f3(a) + "，λ_U " + f3(u) +
        "，任务难度 λ_D " + f2(d) + "；期望过程分 E 为 " + f3(data.E) +
        "，观测过程分 P 为 " + f3(p) + "。A 处的 E 恒为 " + f3(data.Ea) + "。");
      svg.innerHTML = out.join("");
      chartHost.replaceChildren(svg);
    }

    function render() {
      // 让 U 的手动假设始终至少与 A 同高；真实模型更新由原条件另行把关。
      uIn.min = Math.max(MX.u0, state.a).toFixed(3);
      if (state.u + 1e-9 < Number(uIn.min)) {
        state.u = Number(uIn.min);
        uIn.value = String(state.u);
      }

      var data = compute();
      lastData = data;

      if (ui.a) ui.a.textContent = f3(state.a);
      if (ui.u) ui.u.textContent = f3(state.u);
      if (ui.gap) ui.gap.textContent = f3(state.u - state.a);
      if (ui.dOut) ui.dOut.textContent = f2(state.d);
      if (ui.pOut) ui.pOut.textContent = f2(state.p);
      if (ui.uOut) ui.uOut.textContent = f3(state.u);

      var hypothesis = state.u > MX.u0 + 0.0005;
      if (ui.hypo) ui.hypo.hidden = !hypothesis;

      if (ui.s) ui.s.textContent = f3(data.s);
      if (ui.m) ui.m.textContent = f3(data.m);
      if (ui.eq) {
        ui.eq.innerHTML = "E(" + f2(state.d) + ") = 1 / (1 + e<sup>" + MX.k + " × (" + f2(state.d) + " − " +
          f3(data.m) + ") / " + f3(data.s) + "</sup>) = <b>" + f3(data.E) + "</b>";
      }
      if (ui.anchors) {
        ui.anchors.innerHTML = "E(λ<sub>A</sub>) = " + f3(data.Ea) + "　·　E(λ<sub>U</sub>) = " + f3(data.Eu);
      }
      if (ui.reading) ui.reading.innerHTML = readingFor(data);

      drawChart(data);
    }

    function commit() {
      var data = compute();
      var oldA = state.a;
      var hypothesis = state.u > MX.u0 + 0.0005;
      var uNote = hypothesis
        ? "λ_U 保持 " + f3(state.u) + "（仍是你设的假设值，不是更新结果）。"
        : "λ_U 保持 " + f3(state.u) + "，这次没有抬高前沿。";

      state.count += 1;
      state.a = data.next;

      if (Math.abs(data.next - oldA) < 0.0005) {
        ui.result.textContent = "已记下第 " + state.count + " 次：P 与 E 几乎相等，" + SUBS.a +
          " 几乎不动（" + f3(state.a) + "）。" + uNote;
      } else if (data.clamped === "upper") {
        ui.result.textContent = "已记下第 " + state.count + " 次：原始结果 " + f3(data.raw) +
          " 越过 " + SUBS.u + "，被截在 " + f3(state.a) + "（A ≤ U 是设计约束）。" + uNote;
      } else if (data.clamped === "lower") {
        ui.result.textContent = "已记下第 " + state.count + " 次：原始结果 " + f3(data.raw) +
          " 低于 0，被截在 0.000。" + uNote;
      } else {
        ui.result.textContent = "已记下第 " + state.count + " 次：" + SUBS.a + " 从 " + f3(oldA) +
          " 变为 " + f3(state.a) + "。" + uNote;
      }
      render();
    }

    function resetAU() {
      state.a = MX.a0;
      state.u = MX.u0;
      state.d = 2.40;
      state.p = 0.62;
      state.count = 0;
      dIn.value = String(state.d);
      pIn.value = String(state.p);
      uIn.value = String(state.u);
      uIn.min = String(MX.u0);
      if (ui.result) ui.result.textContent = "已回到起点：λ_A = 2.000，λ_U = 3.330；现在由你调整难度与过程分。";
      render();
    }

    dIn.addEventListener("input", function () {
      var value = Number(dIn.value);
      if (isFinite(value)) state.d = clamp(value, 0, MX.denom);
      render();
    });

    pIn.addEventListener("input", function () {
      var value = Number(pIn.value);
      if (isFinite(value)) state.p = clamp(value, 0, 1);
      render();
    });

    uIn.addEventListener("input", function () {
      var value = Number(uIn.value);
      if (!isFinite(value)) value = MX.u0;
      state.u = Math.max(MX.u0, state.a, value);
      if (ui.result) {
        ui.result.textContent = "前沿假设 λ_U = " + f3(state.u) +
          "。这只是曲线上沿的对照，不是按原稿 U↑/U↓ 条件算出的更新。";
      }
      render();
    });

    if (ui.commit) ui.commit.addEventListener("click", commit);
    if (ui.reset) ui.reset.addEventListener("click", resetAU);

    // 一开始就按原文起点显示；若浏览器恢复了旧滑块值，也回到这套一致状态。
    render();

    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(function () {
        var width = chartHost.clientWidth;
        if (lastData && Math.abs(width - chartWidth) > 0.5) drawChart(lastData);
      }).observe(chartHost);
    }
    window.addEventListener("resize", function () {
      var width = chartHost.clientWidth;
      if (lastData && Math.abs(width - chartWidth) > 0.5) drawChart(lastData);
    });

    // 首次布局若还没量到宽度，就在下一帧再试一次。
    requestAnimationFrame(function () {
      if (lastData && Math.abs(chartHost.clientWidth - chartWidth) > 0.5) drawChart(lastData);
    });
  }
})();
