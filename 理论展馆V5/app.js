/*!
 * 理论展馆 · 首版交互
 * 离线原生 JavaScript；无依赖、无网络请求、无在线模型。
 */
(function () {
  "use strict";

  var Logic = window.TheoryHallLogic;
  var docEl = document.documentElement;
  var reduceMotion = false;

  try {
    reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (err) {
    reduceMotion = false;
  }

  function qs(selector, root) {
    return (root || document).querySelector(selector);
  }

  function qsa(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function on(target, type, handler, options) {
    if (!target) return;
    target.addEventListener(type, handler, options);
  }

  function normalize(text) {
    return String(text || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function escapeHTML(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function nodeToElement(node) {
    if (!node) return null;
    return node.nodeType === 1 ? node : node.parentElement;
  }

  function pad2(number) {
    return number < 10 ? "0" + number : String(number);
  }

  function retriggerClass(el, className, duration) {
    if (!el) return;
    el.classList.remove(className);
    // Force a style flush so the same class can restart its animation.
    void el.offsetWidth;
    el.classList.add(className);
    if (duration) {
      window.setTimeout(function () {
        el.classList.remove(className);
      }, duration);
    }
  }

  function pulse(el) {
    if (!el || reduceMotion || typeof el.animate !== "function") return;
    el.animate(
      [
        { opacity: 0.32, transform: "translateY(5px)" },
        { opacity: 1, transform: "translateY(0)" }
      ],
      { duration: 340, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
    );
  }

  var toastEl = document.getElementById("toast");
  var toastTimer = 0;

  function showToast(message, duration) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.hidden = true;
    }, duration || 2700);
  }

  /* =========================================================
     全局：进度、导航、滚动出现
     ========================================================= */

  var sectionIdsForNav = ["why", "structure", "bridge", "panorama", "open-study"];

  function initChrome() {
    var progress = document.getElementById("readProgress");
    var head = document.getElementById("siteHead");
    var navLinks = qsa(".head-nav a");
    var ticking = false;

    function update() {
      ticking = false;
      var scrollTop = window.scrollY || window.pageYOffset || 0;
      var max = Math.max(0, docEl.scrollHeight - window.innerHeight);
      if (progress) progress.style.width = (max > 0 ? (scrollTop / max) * 100 : 0).toFixed(2) + "%";
      if (head) head.classList.toggle("is-scrolled", scrollTop > 8);

      var anchor = window.innerHeight * 0.42;
      var activeId = "";
      sectionIdsForNav.forEach(function (id) {
        var section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= anchor) activeId = id;
      });
      navLinks.forEach(function (link) {
        var target = link.getAttribute("href").replace("#", "");
        var isActive = target === activeId;
        link.classList.toggle("is-active", isActive);
        if (isActive) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    }

    function requestUpdate() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    }

    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    update();
  }

  function initReveal() {
    var nodes = qsa("[data-reveal]");
    if (!("IntersectionObserver" in window) || reduceMotion) {
      nodes.forEach(function (node) {
        node.classList.add("is-visible");
      });
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -7% 0px" }
    );

    nodes.forEach(function (node) {
      observer.observe(node);
    });
  }

  /* =========================================================
     开场：接下来一小时放在哪里
     ========================================================= */

  function initHero() {
    var hero = document.getElementById("top");
    var outcome = document.getElementById("heroOutcome");
    var buttons = qsa("[data-hero-choice]");

    buttons.forEach(function (button) {
      on(button, "click", function () {
        var choice = button.getAttribute("data-hero-choice");
        if (!Object.prototype.hasOwnProperty.call(Logic.HERO_OUTCOMES, choice)) return;
        buttons.forEach(function (other) {
          other.setAttribute("aria-pressed", other === button ? "true" : "false");
        });
        hero.setAttribute("data-choice", choice);
        outcome.textContent = Logic.HERO_OUTCOMES[choice];
        pulse(outcome);
      });
    });
  }

  /* =========================================================
     为什么学习：成长星盘 + 时间账本
     ========================================================= */

  function initGrowth() {
    var orbit = document.getElementById("growthOrbit");
    var svg = qs(".growth-lines", orbit);
    var copy = qs(".growth-copy");
    var growthNum = document.getElementById("growthNum");
    var growthName = document.getElementById("growthName");
    var growthQuestion = document.getElementById("growthQuestion");
    var directions = Logic.GROWTH_DIRECTIONS;
    var NS = "http://www.w3.org/2000/svg";
    var buttons = [];
    var lines = [];

    // 一条内圈装饰线 + 七条从中心指向方向的光线
    var ring = document.createElementNS(NS, "circle");
    ring.setAttribute("cx", "260");
    ring.setAttribute("cy", "260");
    ring.setAttribute("r", "203");
    ring.setAttribute("class", "orbit-ring");
    svg.appendChild(ring);

    directions.forEach(function (direction, index) {
      var angle = ((-90 + index * (360 / directions.length)) * Math.PI) / 180;
      var cos = Math.cos(angle);
      var sin = Math.sin(angle);
      var line = document.createElementNS(NS, "line");
      line.setAttribute("x1", "260");
      line.setAttribute("y1", "260");
      line.setAttribute("x2", (260 + cos * 202).toFixed(2));
      line.setAttribute("y2", (260 + sin * 202).toFixed(2));
      line.setAttribute("class", "orbit-line");
      svg.appendChild(line);
      lines.push(line);

      var button = document.createElement("button");
      button.type = "button";
      button.className = "growth-node";
      button.setAttribute("data-growth", String(index));
      button.setAttribute("aria-pressed", "false");
      button.style.setProperty("--x", (50 + cos * 39).toFixed(2) + "%");
      button.style.setProperty("--y", (50 + sin * 39).toFixed(2) + "%");

      var number = document.createElement("span");
      number.textContent = pad2(index + 1);
      button.appendChild(number);
      button.appendChild(document.createTextNode(direction.name));
      button.setAttribute("aria-label", pad2(index + 1) + " " + direction.name);
      orbit.appendChild(button);
      buttons.push(button);
    });

    function select(index, animate) {
      buttons.forEach(function (button, i) {
        var active = i === index;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
        lines[i].classList.toggle("is-active", active);
      });

      growthNum.textContent = pad2(index + 1);
      growthName.textContent = directions[index].name;
      growthQuestion.textContent = directions[index].question;

      if (animate) {
        retriggerClass(copy, "is-swapping", 460);
      }
    }

    buttons.forEach(function (button) {
      on(button, "click", function () {
        select(Number(button.getAttribute("data-growth")), true);
      });
    });

    select(0, false);
  }

  function initLedger() {
    var demo = document.getElementById("ledgerDemo");
    var toggle = document.getElementById("ledgerToggle");
    var total = document.getElementById("ledgerTotal");
    var note = document.getElementById("ledgerNote");
    var includeMaintenance = false;

    function render() {
      demo.setAttribute("data-cost", includeMaintenance ? "on" : "off");
      toggle.setAttribute("aria-pressed", includeMaintenance ? "true" : "false");
      toggle.textContent = includeMaintenance ? "只看整理更快" : "把维护时间也计入";
      total.textContent = includeMaintenance ? "净增 5 分钟" : "省 15 分钟";
      note.textContent = includeMaintenance
        ? "省下 15 分钟整理，却新增 20 分钟维护：单看这两项，净增 5 分钟。它仍可能带来更好效果，但不能仅凭“整理更快”声称省时。"
        : "只看“整理更快”，容易高估省下的时间。";
      pulse(total);
    }

    on(toggle, "click", function () {
      includeMaintenance = !includeMaintenance;
      render();
    });

    render();
  }

  /* =========================================================
     旧约束与新可能：四条件思想实验
     ========================================================= */

  function initCostLab() {
    var switches = qsa(".cost-switch");
    var rings = qsa(".field-ring");
    var satellites = qsa(".field-satellites circle");
    var title = document.getElementById("fieldTitle");
    var desc = document.getElementById("fieldDesc");

    var copy = [
      {title:'如果有人陪你翻一遍作业', desc:'选一项，看看多了这份帮助，你能发现什么。'},
      {title:'多了一条线索', desc:'你可以先核对原卷。AI 找到的这句话，和你当时写的一样吗？'},
      {title:'把两条线索放在一起', desc:'有没有哪一步，你有时记得做，有时却忘了？'},
      {title:'想想还有没有别的可能', desc:'如果是因为时间不够才没检查，那你想试的练法会有什么不同？'},
      {title:'现在，轮到你来选了', desc:'你想再练计算，还是找一道没人提醒你验根的新题？说说你为什么这样选。'}
    ];

    function render() {
      var count = 0;
      switches.forEach(function (button) {
        var pressed = button.getAttribute("aria-pressed") === "true";
        if (pressed) count += 1;
        var state = qs(".cost-state", button);
        if (state) state.textContent = pressed ? "有 AI" : "平时";
        var oldText = qs(".cost-old", button);
        var newText = qs(".cost-new", button);
        if (oldText) oldText.setAttribute("aria-hidden", pressed ? "true" : "false");
        if (newText) newText.setAttribute("aria-hidden", pressed ? "false" : "true");
      });

      rings.forEach(function (ring) {
        ring.classList.toggle("is-lit", count > 0 && Number(ring.getAttribute("data-ring")) <= count);
      });
      satellites.forEach(function (dot, index) {
        dot.classList.toggle("is-lit", count > 0 && (count === 4 || index < count * 2));
      });

      var current = copy[count] || copy[0];
      title.textContent = current.title;
      desc.textContent = current.desc;
      pulse(title);
      pulse(desc);
    }

    switches.forEach(function (button) {
      on(button, "click", function () {
        var next = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", next ? "true" : "false");
        render();
      });
    });

    render();
  }

  /* =========================================================
     重新审视：滚动驱动的五道镜片
     ========================================================= */

  function initReframe() {
    var section = document.getElementById("reframe");
    var steps = qsa(".reframe-step", section);
    var ticks = document.getElementById("lensTicks");
    var pointer = document.getElementById("lensPointer");
    var core = document.getElementById("lensCore");
    var countEl = document.getElementById("lensCount");
    var tagEl = document.getElementById("lensTag");
    var titleEl = document.getElementById("lensTitle");
    var captionEl = document.getElementById("lensCaption");
    var formulaEl = document.getElementById("lensFormula");
    var progressEl = document.getElementById("lensProgress");
    var stepCountEl = document.getElementById("lensStepCount");
    var marks = [];
    var currentIndex = -1;
    var ticking = false;
    var lensData = Logic.LENS_DATA;

    lensData.forEach(function (item, index) {
      var angle = ((-90 + index * (360 / lensData.length)) * Math.PI) / 180;
      var mark = document.createElement("span");
      mark.className = "lens-mark";
      mark.textContent = item.tag;
      mark.style.setProperty("--x", (50 + Math.cos(angle) * 44).toFixed(2) + "%");
      mark.style.setProperty("--y", (50 + Math.sin(angle) * 44).toFixed(2) + "%");
      ticks.appendChild(mark);
      marks.push(mark);
    });

    function setActive(index, force) {
      if (!force && index === currentIndex) return;
      currentIndex = index;
      var item = lensData[index];
      var pointerAngle = -90 + index * (360 / lensData.length) - 90;

      marks.forEach(function (mark, i) {
        mark.classList.toggle("is-active", i === index);
      });
      pointer.style.setProperty("--pointer-angle", pointerAngle.toFixed(1) + "deg");
      steps.forEach(function (step, i) {
        step.classList.toggle("is-current", i === index);
      });

      countEl.textContent = pad2(index + 1);
      tagEl.textContent = item.tag;
      titleEl.textContent = item.title;
      captionEl.textContent = item.caption;
      formulaEl.textContent = item.formula;
      progressEl.style.width = ((index + 1) / lensData.length) * 100 + "%";
      stepCountEl.textContent = pad2(index + 1) + " / " + pad2(lensData.length);
      retriggerClass(core, "is-swapping", 460);
    }

    function computeActive() {
      ticking = false;
      var rect = section.getBoundingClientRect();
      if (rect.bottom < 0) return;
      var anchor = window.innerHeight * (window.innerWidth <= 1020 ? 0.62 : 0.5);
      var active = 0;
      steps.forEach(function (step, index) {
        if (step.getBoundingClientRect().top <= anchor) active = index;
      });
      setActive(active, false);
    }

    function requestCompute() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(computeActive);
    }

    window.addEventListener("scroll", requestCompute, { passive: true });
    window.addEventListener("resize", requestCompute);
    setActive(0, true);
    computeActive();
    window.setTimeout(requestCompute, 300);
  }

  /* =========================================================
     全景：按目的聚焦
     ========================================================= */

  function initAtlas() {
    var atlas = document.getElementById("atlas");
    var filters = qsa(".purpose-filter");
    var caption = document.getElementById("atlasCaption");
    var copy = {
      all: "从听懂到独立完成，中间哪一步最值得你再看一眼？",
      understand: "理解学习：① 学习结构 → ② 过程观察。先问一次学习怎样发生，再让过程有据可查。",
      individual: "认识个体：③ 能力模型 ↔ ④ 问题定位。用可比较的解释看差异，再把疑点定位到可被新证据推翻的问题。",
      improve: "改善学习：⑤ 定点突破与时间优化 → ⑥ 自主成长。让下一次行动更值得，也让判断能力留在人身上。"
    };

    function setFilter(value) {
      if (!Object.prototype.hasOwnProperty.call(copy, value)) return;
      atlas.setAttribute("data-filter", value);
      filters.forEach(function (button) {
        var active = button.getAttribute("data-purpose-filter") === value;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      caption.textContent = copy[value];
      pulse(caption);
    }

    filters.forEach(function (button) {
      on(button, "click", function () {
        setFilter(button.getAttribute("data-purpose-filter"));
      });
    });

    setFilter("all");
  }

  /* =========================================================
     展馆背面：循环分支 + 四项检验
     ========================================================= */

  function initBackstage() {
    var loopResult = document.getElementById("loopResult");
    var branchButtons = qsa("[data-loop-branch]");

    branchButtons.forEach(function (button) {
      on(button, "click", function () {
        var branch = button.getAttribute("data-loop-branch");
        if (!Object.prototype.hasOwnProperty.call(Logic.LOOP_BRANCHES, branch)) return;
        branchButtons.forEach(function (other) {
          other.setAttribute("aria-pressed", other === button ? "true" : "false");
        });
        loopResult.textContent = Logic.LOOP_BRANCHES[branch];
        retriggerClass(loopResult, "is-swapping", 420);
      });
    });

    var tabs = qsa(".tests-tabs [role='tab']");
    var panel = document.getElementById("testPanel");
    var testQuestion = document.getElementById("testQuestion");
    var testBad = document.getElementById("testBad");
    var testGood = document.getElementById("testGood");

    function selectTest(id, focusTab) {
      var item = Logic.TEST_TABS[id];
      if (!item) return;
      tabs.forEach(function (tab) {
        var active = tab.getAttribute("data-test") === id;
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.tabIndex = active ? 0 : -1;
        if (active) {
          panel.setAttribute("aria-labelledby", tab.id);
          if (focusTab) tab.focus();
        }
      });
      testQuestion.textContent = item.question;
      testBad.textContent = item.bad;
      testGood.textContent = item.good;
      retriggerClass(panel, "is-swapping", 400);
    }

    tabs.forEach(function (tab, index) {
      on(tab, "click", function () {
        selectTest(tab.getAttribute("data-test"), false);
      });
      on(tab, "keydown", function (event) {
        var nextIndex = -1;
        if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = tabs.length - 1;

        if (nextIndex >= 0) {
          event.preventDefault();
          selectTest(tabs[nextIndex].getAttribute("data-test"), true);
        }
      });
    });
  }

  /* =========================================================
     六间展厅：模板、历史、返回、切换
     ========================================================= */

  var ROOM_ORDER = ["m1", "m2", "m3", "m4", "m5", "m6"];
  var ROOM_META = {
    m1: { no: "01", name: "学习结构" },
    m2: { no: "02", name: "过程观察" },
    m3: { no: "03", name: "能力模型" },
    m4: { no: "04", name: "问题定位" },
    m5: { no: "05", name: "定点突破与时间优化" },
    m6: { no: "06", name: "自主成长" }
  };

  var roomLayer = document.getElementById("roomLayer");
  var roomPanel = document.getElementById("roomPanel");
  var roomScroll = document.getElementById("roomScroll");
  var roomInner = document.getElementById("roomInner");
  var roomPrev = document.getElementById("roomPrev");
  var roomNext = document.getElementById("roomNext");
  var roomCrumbNo = qs("[data-room-crumb-no]", roomPanel);
  var roomCrumbName = qs("[data-room-crumb-name]", roomPanel);

  var roomIsOpen = false;
  var roomClosing = false;
  var roomCloseTimer = 0;
  var currentRoom = null;
  var roomHistoryMode = null;
  var lastFocusBeforeRoom = null;
  var roomSwitchAnimation = null;

  function updateScrollLock() {
    docEl.classList.toggle("has-overlay", roomIsOpen || partnerIsOpen);
  }

  function currentRoomIndex() {
    return ROOM_ORDER.indexOf(currentRoom);
  }

  function initM1(root) {
    var nodes = qsa("[data-flow]", root);
    var detail = qs("[data-process-detail]", root);
    var detailNo = qs("[data-flow-detail-no]", detail);
    var detailTitle = qs("[data-flow-detail-title]", detail);
    var detailCopy = qs("[data-flow-detail-copy]", detail);
    var detailAsk = qs("[data-flow-detail-ask]", detail);
    var story = qs("[data-process-story]", root);
    var scenarioButtons = qsa("[data-scenario]", root);
    var steps = Logic.PROCESS_STEPS;
    var scenarios = Logic.PROCESS_SCENARIOS;
    var activeScenario = "stuck";

    function selectNode(index, animate) {
      var step = steps[index];
      if (!step) return;
      nodes.forEach(function (node) {
        var active = Number(node.getAttribute("data-flow")) === index;
        node.classList.toggle("is-selected", active);
        node.setAttribute("aria-pressed", active ? "true" : "false");
      });
      detailNo.textContent = pad2(index + 1);
      detailTitle.textContent = step.title;
      detailCopy.textContent = step.copy;
      detailAsk.textContent = step.ask;
      if (animate) retriggerClass(detail, "is-swapping", 400);
    }

    function pulse(field) {
      if (reduceMotion || typeof field.animate !== "function") return;
      field.animate(
        [{ opacity: 0.26, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }],
        { duration: 300, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      );
    }

    function selectScenario(key, animate) {
      var scenario = scenarios[key];
      if (!scenario) return;
      activeScenario = key;
      scenarioButtons.forEach(function (button) {
        var active = button.getAttribute("data-scenario") === key;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      story.textContent = scenario.story;
      nodes.forEach(function (node) {
        node.classList.toggle("is-suspect", scenario.focus.indexOf(Number(node.getAttribute("data-flow"))) !== -1);
      });
      if (animate) pulse(story);
    }

    nodes.forEach(function (node) {
      on(node, "click", function () {
        selectNode(Number(node.getAttribute("data-flow")), true);
      });
    });
    scenarioButtons.forEach(function (button) {
      on(button, "click", function () {
        selectScenario(button.getAttribute("data-scenario"), true);
      });
    });

    selectScenario(activeScenario, false);
    selectNode(0, false);
  }

  function initM2(root) {
    var lab = qs("[data-mirror-lab]", root);
    var cards = qsa("[data-mirror-person]", root);
    var revealButton = qs("[data-mirror-reveal]", root);
    var scoreView = qs("[data-score-view]", root);
    var evidenceView = qs("[data-evidence-view]", root);
    var seal = qs("[data-evidence-seal]", root);
    var name = qs("[data-evidence-name]", root);
    var tag = qs("[data-evidence-tag]", root);
    var timeline = qs("[data-evidence-timeline]", root);
    var support = qs("[data-evidence-support]", root);
    var unknown = qs("[data-evidence-unknown]", root);
    var foot = qs("[data-mirror-foot]", root);
    var mode = "score";
    var person = "A";

    function renderPool() {
      timeline.replaceChildren();
      var data = Logic.MIRROR_PEOPLE[person];
      data.timeline.forEach(function (item, index) {
        if (index > 0) {
          var arrow = document.createElement("li");
          arrow.className = "tl-arrow";
          arrow.setAttribute("aria-hidden", "true");
          arrow.textContent = "→";
          timeline.appendChild(arrow);
        }
        var li = document.createElement("li");
        li.textContent = item;
        timeline.appendChild(li);
      });
    }

    function render(animate) {
      var evidenceMode = mode === "evidence";
      var data = Logic.MIRROR_PEOPLE[person];
      lab.setAttribute("data-mode", mode);
      scoreView.hidden = evidenceMode;
      evidenceView.hidden = !evidenceMode;
      revealButton.setAttribute("aria-pressed", evidenceMode ? "true" : "false");
      revealButton.textContent = evidenceMode ? "回到只看分数" : "揭示来源记录";

      cards.forEach(function (card) {
        var active = card.getAttribute("data-mirror-person") === person;
        card.classList.toggle("is-active", active);
        card.setAttribute("aria-pressed", active ? "true" : "false");
      });

      if (evidenceMode) {
        seal.textContent = data.seal;
        name.textContent = data.name;
        tag.textContent = data.tag;
        support.textContent = data.support;
        unknown.textContent = data.unknown;
        foot.textContent = data.foot;
        renderPool();
        if (animate) pulse(evidenceView);
      } else {
        foot.textContent = "只看分数时，四个“满分”无法告诉你他是否独立完成。";
      }
    }

    cards.forEach(function (card) {
      on(card, "click", function () {
        person = card.getAttribute("data-mirror-person");
        if (mode === "score") {
          mode = "evidence";
          render(true);
        } else {
          render(true);
        }
      });
    });

    on(revealButton, "click", function () {
      mode = mode === "score" ? "evidence" : "score";
      render(true);
    });

    render(false);
  }

  function initM3(root) {
    var bank = qs("[data-dimension-bank]", root);
    var tabs = qsa("[role='tab'][data-dim]", bank);
    var panel = qs("[role='tabpanel']", bank);
    var codeEl = qs("[data-dim-code]", panel);
    var nameEl = qs("[data-dim-name]", panel);
    var questionEl = qs("[data-dim-question]", panel);
    var readEl = qs("[data-dim-read]", panel);
    var boundaryEl = qs("[data-dim-boundary]", panel);

    function select(code, focusTab, animate) {
      var item = Logic.DIMENSIONS[code];
      if (!item) return;
      tabs.forEach(function (tab) {
        var active = tab.getAttribute("data-dim") === code;
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.tabIndex = active ? 0 : -1;
        if (active) {
          panel.setAttribute("aria-labelledby", tab.id);
          if (focusTab) tab.focus();
        }
      });
      codeEl.textContent = item.code;
      nameEl.textContent = item.name;
      questionEl.textContent = item.question;
      readEl.textContent = item.read;
      boundaryEl.textContent = item.boundary;
      if (animate !== false) retriggerClass(panel, "is-swapping", 400);
    }

    tabs.forEach(function (tab, index) {
      on(tab, "click", function () {
        select(tab.getAttribute("data-dim"), false);
      });
      on(tab, "keydown", function (event) {
        var nextIndex = -1;
        if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = tabs.length - 1;

        if (nextIndex >= 0) {
          event.preventDefault();
          select(tabs[nextIndex].getAttribute("data-dim"), true);
        }
      });
    });

    select("K", false, false);

    // A/U 沙盘
    var lab = qs("[data-au-lab]", root);
    var pInput = qs("[data-au-p]", lab);
    var eInput = qs("[data-au-e]", lab);
    var alphaInput = qs("[data-au-alpha]", lab);
    var eligibleInput = qs("[data-au-eligible]", lab);
    var pOut = qs("[data-au-p-out]", lab);
    var eOut = qs("[data-au-e-out]", lab);
    var alphaOut = qs("[data-au-alpha-out]", lab);
    var ringA = qs("[data-au-ring-a]", lab);
    var ringU = qs("[data-au-ring-u]", lab);
    var dispA = qs("[data-au-a-display]", lab);
    var dispU = qs("[data-au-u-display]", lab);
    var dispGap = qs("[data-au-gap]", lab);
    var formula = qs("[data-au-formula]", lab);
    var result = qs("[data-au-result]", lab);
    var commitButton = qs("[data-au-commit]", lab);
    var resetButton = qs("[data-au-reset]", lab);
    var logEl = qs("[data-au-log]", lab);
    var gauge = qs(".au-gauge", lab);
    var state = { A: Logic.AU_DEFAULTS.A, U: Logic.AU_DEFAULTS.U };
    var logs = [];

    function readObservation() {
      return {
        P: Number(pInput.value),
        E: Number(eInput.value),
        alpha: Number(alphaInput.value),
        eligible: Boolean(eligibleInput.checked)
      };
    }

    function syncOutputs() {
      pOut.textContent = String(pInput.value);
      eOut.textContent = String(eInput.value);
      alphaOut.textContent = Number(alphaInput.value).toFixed(2);
    }

    function setGauge(A, U) {
      ringA.style.strokeDasharray = Math.max(0, A) + " 100";
      ringU.style.strokeDasharray = Math.max(0, U) + " 100";
      ringA.style.opacity = A > 0 ? "1" : "0.2";
      ringU.style.opacity = U > 0 ? "1" : "0.2";
      dispA.textContent = Logic.fixed(A, 1);
      dispU.textContent = Logic.fixed(U, 1);
      dispGap.textContent = Logic.fixed(Math.max(0, U - A), 1);
      gauge.setAttribute(
        "aria-label",
        "A 与 U 的圆环示意：当前 A 为 " + Logic.fixed(A, 1) + "，U 为 " + Logic.fixed(U, 1) + "，发挥余量 " + Logic.fixed(Math.max(0, U - A), 1) + "。"
      );
    }

    function renderLog() {
      logEl.replaceChildren();
      logs.slice(0, 4).forEach(function (line, index) {
        var li = document.createElement("li");
        li.textContent = line;
        if (index === 0) li.setAttribute("data-latest", "true");
        logEl.appendChild(li);
      });
    }

    function messageFor(res) {
      var caught = "";
      if (res.messages.length) caught = res.messages.join(" ");
      return caught + "（" + "A：" + Logic.fixed(res.prev.A, 1) + " → " + Logic.fixed(res.next.A, 1) + "；U：" + Logic.fixed(res.prev.U, 1) + " → " + Logic.fixed(res.next.U, 1) + "）";
    }

    function preview() {
      syncOutputs();
      var res = Logic.simulateAU(state, readObservation());
      formula.textContent =
        res.exprA +
        "\n" +
        res.exprU +
        "\n若记下：" +
        "A " +
        Logic.fixed(res.prev.A, 1) +
        " → " +
        Logic.fixed(res.next.A, 1) +
        " · U " +
        Logic.fixed(res.prev.U, 1) +
        " → " +
        Logic.fixed(res.next.U, 1);
    }

    function nowLabel() {
      try {
        return new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
      } catch (err) {
        return "";
      }
    }

    function resetLogs() {
      logs = ["起始：A " + Logic.fixed(state.A, 1) + " · U " + Logic.fixed(state.U, 1)];
      renderLog();
    }

    function onEdit() {
      preview();
      result.textContent = "参数已改动：按下「记下这一次」才会更新圆环。";
    }

    [pInput, eInput, alphaInput].forEach(function (input) {
      on(input, "input", onEdit);
    });
    on(eligibleInput, "change", onEdit);

    on(commitButton, "click", function () {
      var obs = readObservation();
      var res = Logic.simulateAU(state, obs);
      state = { A: res.next.A, U: res.next.U };
      setGauge(state.A, state.U);
      formula.textContent = res.exprA + "\n" + res.exprU;
      result.textContent = "已记下 — " + messageFor(res);
      logs.unshift(
        nowLabel() +
          " · P " +
          obs.P +
          " / E " +
          obs.E +
          " / α " +
          Logic.fixed(obs.alpha, 2) +
          " → A " +
          Logic.fixed(res.next.A, 1) +
          " · U " +
          Logic.fixed(res.next.U, 1) +
          (res.canExtend ? "" : "（未更新 U）")
      );
      logs = logs.slice(0, 5);
      renderLog();
      retriggerClass(lab, "is-swapping", 360);
    });

    on(resetButton, "click", function () {
      pInput.value = String(Logic.AU_DEFAULTS.P);
      eInput.value = String(Logic.AU_DEFAULTS.E);
      alphaInput.value = String(Logic.AU_DEFAULTS.alpha);
      eligibleInput.checked = Boolean(Logic.AU_DEFAULTS.eligible);
      state = { A: Logic.AU_DEFAULTS.A, U: Logic.AU_DEFAULTS.U };
      resetLogs();
      setGauge(state.A, state.U);
      preview();
      result.textContent = "已重置。拖动参数，再记下这一次。";
    });

    resetLogs();
    setGauge(state.A, state.U);
    preview();
    result.textContent = "拖动参数，再记下这一次。";
  }

  function initM4(root) {
    var lab = qs("[data-parallel-lab]", root);
    var cards = qsa("[data-case]", lab);
    var countEl = qs("[data-conv-count]", lab);
    var titleEl = qs("[data-conv-title]", lab);
    var copyEl = qs("[data-conv-copy]", lab);
    var counterButton = qs("[data-counter-toggle]", lab);
    var counterExample = qs("[data-counterexample]", lab);
    var convergenceLabel = qs(".convergence-label", lab);
    var selected = new Set();
    var counterOn = false;

    function render(animate) {
      var count = selected.size;
      var showCounter = counterOn && count === 4;
      lab.setAttribute("data-count", String(count));

      cards.forEach(function (card) {
        var active = selected.has(card.getAttribute("data-case"));
        card.setAttribute("aria-pressed", active ? "true" : "false");
      });

      countEl.textContent = String(count);
      var copy = showCounter ? Logic.CONVERGENCE_WITH_COUNTER : Logic.CONVERGENCE_COPY[count];
      titleEl.textContent = copy.title;
      copyEl.textContent = copy.copy;
      convergenceLabel.textContent = showCounter ? "反例让解释更精确 · 仍是疑点" : "并置后 · 仍只是疑点";
      counterButton.hidden = count !== 4;
      counterButton.setAttribute("aria-pressed", showCounter ? "true" : "false");
      counterButton.textContent = showCounter ? "收起这条反例" : "放进一条反例";
      counterExample.hidden = !showCounter;

      if (animate) {
        pulse(titleEl);
        pulse(copyEl);
      }
    }

    cards.forEach(function (card) {
      on(card, "click", function () {
        var id = card.getAttribute("data-case");
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        if (selected.size !== 4) counterOn = false;
        render(true);
      });
    });

    on(counterButton, "click", function () {
      if (selected.size !== 4) return;
      counterOn = !counterOn;
      render(true);
    });

    render(false);
  }

  function initM5(root) {
    var goalButtons = qsa("[data-goal]", root);
    var goalNote = qs("[data-goal-note]", root);
    var optionsBox = qs("[data-hour-options]", root);
    var insight = qs("[data-hour-insight]", root);
    var runningAnimations = [];
    var goal = "competition";

    function optionHTML(option) {
      return (
        '<div class="hour-option' +
        (option.isTop ? " is-top" : "") +
        '" data-option-id="' +
        escapeHTML(option.id) +
        '">' +
        '<div class="hour-rank">' +
        pad2(option.rank) +
        "</div>" +
        '<div class="hour-main">' +
        "<small>" +
        escapeHTML(option.tag) +
        (option.isTop ? " · 当前估算排前" : " · 候选") +
        "</small>" +
        "<strong>" +
        escapeHTML(option.title) +
        "</strong>" +
        "<p>" +
        escapeHTML(option.note) +
        "</p>" +
        "</div>" +
        '<div class="hour-meters">' +
        '<div class="hour-meter"><span>预计成长</span><div class="bar"><i style="width:' +
        (option.growth * 10).toFixed(0) +
        '%"></i></div><b>' +
        Logic.fixed(option.growth, 1) +
        "</b></div>" +
        '<div class="hour-meter cost"><span>预计投入</span><div class="bar"><i style="width:' +
        (option.cost * 10).toFixed(0) +
        '%"></i></div><b>' +
        Logic.fixed(option.cost, 1) +
        "</b></div>" +
        "</div>" +
        '<div class="hour-ratio">' +
        Logic.fixed(option.ratio, 2) +
        "<small>预期成长 ÷ 投入</small></div>" +
        "</div>"
      );
    }

    function render(nextGoal, animate) {
      if (!Logic.ONE_HOUR.goals[nextGoal]) return;
      goal = nextGoal;

      runningAnimations.forEach(function (animation) {
        try { animation.cancel(); } catch (err) {}
      });
      runningAnimations = [];

      var before = {};
      if (animate) {
        qsa(".hour-option", optionsBox).forEach(function (node) {
          before[node.getAttribute("data-option-id")] = node.getBoundingClientRect().top;
        });
      }

      var data = Logic.rankOneHour(goal);
      goalButtons.forEach(function (button) {
        var active = button.getAttribute("data-goal") === goal;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      goalNote.textContent = data.goalNote;
      insight.innerHTML = data.insight;
      optionsBox.innerHTML = data.ranked.map(optionHTML).join("");

      if (animate && !reduceMotion && typeof optionsBox.animate === "function") {
        qsa(".hour-option", optionsBox).forEach(function (node) {
          var id = node.getAttribute("data-option-id");
          if (!Object.prototype.hasOwnProperty.call(before, id)) return;
          var delta = before[id] - node.getBoundingClientRect().top;
          if (Math.abs(delta) > 2) {
            var animation = node.animate(
              [{ transform: "translateY(" + delta + "px)" }, { transform: "translateY(0)" }],
              { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
            );
            runningAnimations.push(animation);
          }
        });
      }
      pulse(goalNote);
      pulse(insight);
    }

    goalButtons.forEach(function (button) {
      on(button, "click", function () {
        render(button.getAttribute("data-goal"), true);
      });
    });

    render("competition", false);
  }

  function initM6(root) {
    var lab = qs("[data-wean-lab]", root);
    var stages = Logic.WEAN_STAGES;
    var range = qs("[data-wean-range]", lab);
    var ticks = qsa("[data-wean-step]", lab);
    var stageEl = qs("[data-wean-stage]", lab);
    var titleEl = qs("[data-wean-title]", lab);
    var captionEl = qs("[data-wean-caption]", lab);
    var aiEl = qs("[data-wean-ai]", lab);
    var studentEl = qs("[data-wean-student]", lab);
    var fill = qs("[data-support-fill]", lab);
    var gateButtons = qsa("[data-gate]", root);
    var gateResult = qs("[data-gate-result]", root);
    var currentStage = 0;

    function setStage(index, animate) {
      var safeIndex = Math.max(0, Math.min(stages.length - 1, index));
      var stage = stages[safeIndex];
      currentStage = safeIndex;
      range.value = String(safeIndex);
      range.setAttribute("aria-valuetext", stage.stage + "：" + stage.ai + " " + stage.student);
      ticks.forEach(function (button) {
        var active = Number(button.getAttribute("data-wean-step")) === safeIndex;
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      stageEl.textContent = stage.stage;
      titleEl.textContent = stage.title;
      captionEl.textContent = stage.caption;
      aiEl.textContent = stage.ai;
      studentEl.textContent = stage.student;
      fill.style.width = stage.support + "%";
      if (animate) retriggerClass(lab, "is-swapping", 400);
    }

    on(range, "input", function () {
      setStage(Number(range.value), true);
    });
    ticks.forEach(function (button) {
      on(button, "click", function () {
        setStage(Number(button.getAttribute("data-wean-step")), true);
      });
    });

    gateButtons.forEach(function (button) {
      on(button, "click", function () {
        var gate = button.getAttribute("data-gate");
        var data = Logic.GATE_DATA[gate];
        if (!data) return;
        gateButtons.forEach(function (other) {
          other.classList.toggle("is-active", other === button);
          other.setAttribute("aria-pressed", other === button ? "true" : "false");
        });
        gateResult.textContent = data.result;
        retriggerClass(gateResult, "is-swapping", 380);
      });
    });

    setStage(0, false);
  }

  function initRoomFeature(id, root) {
    if (id === "m1") initM1(root);
    else if (id === "m2") initM2(root);
    else if (id === "m3") initM3(root);
    else if (id === "m4") initM4(root);
    else if (id === "m5") initM5(root);
    else if (id === "m6") initM6(root);
  }

  function roomOriginFromTrigger(trigger) {
    if (trigger && typeof trigger.getBoundingClientRect === "function") {
      var rect = trigger.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(window.innerWidth, rect.left + rect.width / 2)),
        y: Math.max(0, Math.min(window.innerHeight, rect.top + rect.height / 2))
      };
    }
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }

  function safeRoomHistory(action, id, originalHref) {
    if (action === "replace-open" && roomHistoryMode === "none") return false;
    try {
      if (action === "push") {
        window.history.pushState({ hallRoom: id }, "", "#room-" + id);
        roomHistoryMode = "pushed";
        return true;
      }
      if (action === "replace-initial") {
        window.history.replaceState({ hallRoom: id }, "", originalHref || location.href);
        roomHistoryMode = "initial";
        return true;
      }
      if (action === "replace-open") {
        window.history.replaceState({ hallRoom: id }, "", "#room-" + id);
        if (roomHistoryMode !== "initial") roomHistoryMode = "pushed";
        return true;
      }
    } catch (err) {
      // file:// or a restricted embedding may reject history writes.
      // The room still opens and closes via the on-screen controls and Esc.
      roomHistoryMode = "none";
    }
    return false;
  }

  function renderRoom(id) {
    var meta = ROOM_META[id];
    var template = document.getElementById("tpl-" + id);
    if (!meta || !template) return false;
    currentRoom = id;
    roomPanel.setAttribute("data-room", id);
    roomInner.setAttribute("data-chapter", meta.name);
    lastSelection = null;
    roomCrumbNo.textContent = meta.no;
    roomCrumbName.textContent = meta.name;

    var fragment = template.content.cloneNode(true);
    var title = fragment.querySelector(".room-title");
    if (title) title.id = "roomTitle";
    cleanupRoomExtensions(roomInner);
    roomInner.replaceChildren(fragment);
    roomScroll.scrollTop = 0;

    initRoomFeature(id, roomInner);
    mountRoomExtensions(id, roomInner);

    var index = ROOM_ORDER.indexOf(id);
    var prev = ROOM_META[ROOM_ORDER[(index - 1 + ROOM_ORDER.length) % ROOM_ORDER.length]];
    var next = ROOM_META[ROOM_ORDER[(index + 1) % ROOM_ORDER.length]];
    roomPrev.setAttribute("aria-label", "上一室：" + prev.name);
    roomNext.setAttribute("aria-label", "下一室：" + next.name);
    roomPrev.title = "上一室：" + prev.name;
    roomNext.title = "下一室：" + next.name;
    return true;
  }

  function openRoomInternal(id, options) {
    options = options || {};
    if (!ROOM_META[id] || !document.getElementById("tpl-" + id)) return false;
    if (!roomLayer || !roomPanel) return false;

    var wasOpen = roomIsOpen;
    var wasClosing = roomClosing;
    window.clearTimeout(roomCloseTimer);
    if (roomSwitchAnimation) {
      try { roomSwitchAnimation.cancel(); } catch (err) {}
      roomSwitchAnimation = null;
    }
    roomClosing = false;
    hideSelectionCue();

    var origin = options.origin || roomOriginFromTrigger(options.trigger);
    roomPanel.style.setProperty("--origin-x", origin.x + "px");
    roomPanel.style.setProperty("--origin-y", origin.y + "px");

    if (!wasOpen) {
      if (!wasClosing && !options.fromHistory) lastFocusBeforeRoom = document.activeElement;
      roomLayer.hidden = false;
      roomLayer.style.pointerEvents = "";
      roomLayer.classList.remove("is-closing", "is-open");
    }

    if (!renderRoom(id)) return false;

    // Force style flush so that the door-zoom starts from the closed state.
    if (!wasOpen) void roomPanel.offsetWidth;
    roomLayer.classList.add("is-open");
    roomLayer.setAttribute("aria-hidden", "false");
    roomIsOpen = true;
    updateScrollLock();

    if (!wasOpen) {
      if (options.fromHistory) {
        roomHistoryMode = "pushed";
      } else if (options.initial) {
        safeRoomHistory("replace-initial", id, options.originalHref);
      } else {
        safeRoomHistory("push", id);
      }
    } else if (!options.fromHistory) {
      safeRoomHistory("replace-open", id);
    }

    if (wasOpen && !reduceMotion && typeof roomInner.animate === "function") {
      roomSwitchAnimation = roomInner.animate(
        [
          { opacity: 0, transform: "translateY(14px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: 360, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      );
    }

    window.setTimeout(function () {
      if (roomIsOpen && roomPanel) roomPanel.focus({ preventScroll: true });
    }, reduceMotion ? 0 : 120);

    emit("roomopen", { id: id });
    return true;
  }

  function hideRoomUi() {
    if (!roomIsOpen) return;
    roomIsOpen = false;
    roomClosing = true;
    roomLayer.classList.remove("is-open");
    roomLayer.classList.add("is-closing");
    roomLayer.style.pointerEvents = "none";
    roomLayer.setAttribute("aria-hidden", "true");
    updateScrollLock();
    hideSelectionCue();
    lastSelection = null;
    emit("roomclose", { id: currentRoom });
    currentRoom = null;

    window.clearTimeout(roomCloseTimer);
    roomCloseTimer = window.setTimeout(function () {
      if (!roomClosing || roomIsOpen) return;
      roomLayer.hidden = true;
      roomLayer.style.pointerEvents = "";
      roomLayer.classList.remove("is-closing");
      cleanupRoomExtensions(roomInner);
      roomInner.replaceChildren();
      roomClosing = false;
      focusRoomReturn();
    }, reduceMotion ? 0 : 520);
  }

  function focusRoomReturn() {
    if (lastFocusBeforeRoom && document.documentElement.contains(lastFocusBeforeRoom) &&
        typeof lastFocusBeforeRoom.focus === "function" &&
        lastFocusBeforeRoom.getClientRects().length > 0 &&
        !lastFocusBeforeRoom.closest("[hidden]")) {
      lastFocusBeforeRoom.focus({ preventScroll: true });
    }
  }

  function closeRoom(fromPop) {
    if (!roomIsOpen) return;
    var mode = roomHistoryMode;
    hideRoomUi();
    roomHistoryMode = null;

    if (!fromPop) {
      if (mode === "pushed" && window.history.state && window.history.state.hallRoom) {
        try { window.history.back(); } catch (err) {}
      } else if (mode === "initial") {
        try {
          window.history.replaceState(null, "", location.href.split("#")[0]);
        } catch (err) {}
      }
    }
  }

  function switchRoom(step) {
    if (!roomIsOpen || !currentRoom) return;
    var index = currentRoomIndex();
    var nextId = ROOM_ORDER[(index + step + ROOM_ORDER.length) % ROOM_ORDER.length];
    openRoomInternal(nextId, {});
  }

  function initRooms() {
    if (!roomLayer) return;

    // One delegated entry point for map doors, the module strip and API-agnostic triggers.
    document.addEventListener("click", function (event) {
      if (event.target.closest("#roomLayer")) return;
      var trigger = event.target.closest("[data-room]");
      if (!trigger) return;
      var id = trigger.getAttribute("data-room");
      if (!ROOM_META[id]) return;
      event.preventDefault();
      if (partnerIsOpen) return;
      openRoomInternal(id, { trigger: trigger });
    });

    roomLayer.addEventListener("click", function (event) {
      if (event.target.closest("[data-close-room]")) {
        event.preventDefault();
        closeRoom(false);
      }
    });

    on(roomPrev, "click", function () { switchRoom(-1); });
    on(roomNext, "click", function () { switchRoom(1); });

    window.addEventListener("popstate", function (event) {
      var state = event.state;
      var id = state && state.hallRoom;
      if (id && ROOM_META[id]) {
        if (!roomIsOpen) {
          openRoomInternal(id, { fromHistory: true });
        } else if (currentRoom !== id) {
          openRoomInternal(id, { fromHistory: true });
        }
      } else if (roomIsOpen) {
        closeRoom(true);
      }
    });

    var hashMatch = location.hash.match(/^#room-(m[1-6])$/);
    if (hashMatch && ROOM_META[hashMatch[1]]) {
      openRoomInternal(hashMatch[1], {
        initial: true,
        originalHref: location.href,
        origin: { x: window.innerWidth / 2, y: window.innerHeight / 2 }
      });
    }
  }

  /* =========================================================
     研究伙伴：选文、上下文、本地解释、质疑、笔记
     ========================================================= */

  var NOTES_KEY = "theoryHall.notes.v1";
  var SELECTION_LIMIT = 320;

  var partnerLayer = document.getElementById("partnerLayer");
  var partnerPanel = document.getElementById("partnerPanel");
  var partnerScroll = document.getElementById("partnerScroll");
  var partnerOpenBtn = document.getElementById("partnerOpen");
  var partnerCloseBtn = document.getElementById("partnerClose");
  var partnerCloseFoot = document.getElementById("partnerCloseFoot");
  var partnerReadTab = document.getElementById("partnerReadTab");
  var partnerNotesTab = document.getElementById("partnerNotesTab");
  var partnerRead = document.getElementById("partnerRead");
  var partnerNotes = document.getElementById("partnerNotes");
  var partnerEmpty = document.getElementById("partnerEmpty");
  var partnerReading = document.getElementById("partnerReading");
  var partnerQuote = document.getElementById("partnerQuote");
  var partnerLength = document.getElementById("partnerLength");
  var partnerWhere = document.getElementById("partnerWhere");
  var partnerContext = document.getElementById("partnerContext");
  var partnerGlossary = document.getElementById("partnerGlossary");
  var partnerHint = document.getElementById("partnerHint");
  var partnerPrompts = document.getElementById("partnerPrompts");
  var partnerDoubt = document.getElementById("partnerDoubt");
  var saveDoubtBtn = document.getElementById("saveDoubt");
  var saveState = document.getElementById("saveState");
  var notesList = document.getElementById("notesList");
  var notesCount = document.getElementById("notesCount");
  var exportNotesBtn = document.getElementById("exportNotes");
  var clearNotesBtn = document.getElementById("clearNotes");
  var selectionCue = document.getElementById("selectionCue");
  var selectionCueBtn = document.getElementById("selectionCueBtn");

  var partnerIsOpen = false;
  var partnerView = "read";
  var currentPartnerEntry = null;
  var lastPartnerFocus = null;
  var lastSelection = null;
  var lastRange = null;
  var selectionTimer = 0;
  var notes = [];
  var extraGlossary = [];

  function readStoredNotes() {
    try {
      var raw = window.localStorage.getItem(NOTES_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (note) {
        return note && typeof note.doubt === "string" && typeof note.selected === "string";
      });
    } catch (err) {
      return [];
    }
  }

  function writeStoredNotes() {
    try {
      window.localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
      return true;
    } catch (err) {
      return false;
    }
  }

  function updateNotesCount() {
    if (notesCount) notesCount.textContent = String(notes.length);
  }

  function formatNoteDate(iso) {
    var date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    try {
      return date.toLocaleString("zh-CN", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
    } catch (err) {
      return date.toISOString().slice(0, 16).replace("T", " ");
    }
  }

  function renderNotes() {
    if (!notesList) return;
    notesList.replaceChildren();
    updateNotesCount();
    if (!notes.length) {
      var empty = document.createElement("div");
      empty.className = "notes-empty";
      var strong = document.createElement("strong");
      strong.textContent = "还没有留下质疑。";
      empty.appendChild(strong);
      empty.appendChild(document.createTextNode("选一段原文，读一读，再把你的同意、反驳或还缺的证据写下来。它们只会保存在这个浏览器里。"));
      notesList.appendChild(empty);
      return;
    }

    notes.forEach(function (note) {
      var card = document.createElement("article");
      card.className = "note-card";
      card.setAttribute("data-note-id", note.id || "");

      var meta = document.createElement("div");
      meta.className = "note-card-meta";
      var left = document.createElement("span");
      left.textContent = formatNoteDate(note.createdAt) || "本机笔记";
      var right = document.createElement("span");
      if (Array.isArray(note.terms) && note.terms.length) right.textContent = "词条：" + note.terms.join(" · ");
      meta.appendChild(left);
      meta.appendChild(right);

      var quote = document.createElement("blockquote");
      quote.textContent = note.selected;
      card.appendChild(meta);
      card.appendChild(quote);

      var doubt = document.createElement("p");
      doubt.className = "note-card-doubt";
      doubt.textContent = note.doubt;
      card.appendChild(doubt);

      var where = document.createElement("p");
      where.className = "note-card-where";
      where.textContent = note.where || "";
      card.appendChild(where);

      if (note.before || note.after) {
        var details = document.createElement("details");
        var summary = document.createElement("summary");
        summary.textContent = "原文上下文";
        details.appendChild(summary);
        var context = document.createElement("p");
        context.className = "note-card-context";
        var before = document.createElement("span");
        before.textContent = (note.before ? "…" + note.before + " " : "");
        var mark = document.createElement("mark");
        mark.textContent = note.selected;
        var after = document.createElement("span");
        after.textContent = (note.after ? " " + note.after + "…" : "");
        context.appendChild(before);
        context.appendChild(mark);
        context.appendChild(after);
        details.appendChild(context);
        card.appendChild(details);
      }

      var editButton = document.createElement('button');
      editButton.type='button';editButton.className='v5-link';editButton.textContent='修改';
      editButton.onclick=function(){
        if(editButton.textContent==='修改'){
          var field=document.createElement('textarea');field.value=note.doubt;
          field.setAttribute('aria-label','修改质疑');doubt.replaceChildren(field);
          editButton.textContent='保存修改';field.focus();return;
        }
        var updated=doubt.querySelector('textarea').value.trim();
        if(!updated){showToast('请写下修改后的意见，或删除这条笔记。');return;}
        note.doubt=updated;showToast(writeStoredNotes()?'已在本机更新':'仅在当前页面更新');renderNotes();
      };
      card.appendChild(editButton);
      var deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "note-delete";
      deleteButton.setAttribute("data-delete-note", note.id || "");
      deleteButton.textContent = "删除这条";
      card.appendChild(deleteButton);
      notesList.appendChild(card);
    });
  }

  function nodeAllowedForPartner(node) {
    var el = nodeToElement(node);
    if (!el) return false;
    if (!el.closest("#experience, #roomInner, #homeExtensions")) return false;
    if (el.closest("button, a, input, textarea, select, label, [data-no-partner]")) return false;
    return true;
  }

  function allowedSelection(range) {
    return nodeAllowedForPartner(range.startContainer) && nodeAllowedForPartner(range.endContainer);
  }

  function contextBlockForRange(range) {
    var startEl = nodeToElement(range.startContainer);
    if (!startEl) return null;
    var block = startEl.closest("p, li, blockquote, figcaption, td, h1, h2, h3, h4, h5, h6, .equation");
    if (!block || !block.contains(range.endContainer)) {
      var common = nodeToElement(range.commonAncestorContainer);
      block = common || startEl;
    }
    return block;
  }

  function whereFromBlock(block) {
    var source = block && block.closest('[data-book-title]');
    if (source) return '研究底稿 v0.1 · ' + source.dataset.bookTitle;
    var chapterEl = block && block.closest("[data-chapter]");
    var chapter = chapterEl ? chapterEl.getAttribute("data-chapter") : "理论展馆";
    var local = block && block.closest(
      ".vision-panel, .growth-intro, .time-ledger article, .shift-notes article, .reframe-step, .room-exhibit, .room-pair, .room-concepts, .mirror-principle, .rewrite-grid, .two-views, .dimension-bank, .three-layers, .decision-note, .wean-gates, .loop-machine, .tests-machine, .boundary-grid article, .three-questions > div, .extension-section, .home-extension"
    );
    var heading = "";
    if (local) {
      var localHeading = local.querySelector("h3, h4, .step-kicker, .room-title");
      if (localHeading) heading = normalize(localHeading.textContent).slice(0, 72);
    }
    if (!heading && chapterEl) {
      var chapterHeading = chapterEl.querySelector(".room-title, h2, h3");
      if (chapterHeading) heading = normalize(chapterHeading.textContent).slice(0, 72);
    }
    return chapter + (heading ? " · " + heading : "");
  }

  function contextForRange(range, block) {
    if (!block) return null;
    var selected = normalize(range.toString());
    var before = "";
    var after = "";
    try {
      var pre = document.createRange();
      pre.selectNodeContents(block);
      pre.setEnd(range.startContainer, range.startOffset);
      before = normalize(pre.toString()).slice(-160);
    } catch (err) {
      before = "";
    }
    try {
      var post = document.createRange();
      post.selectNodeContents(block);
      post.setStart(range.endContainer, range.endOffset);
      after = normalize(post.toString()).slice(0, 160);
    } catch (err) {
      after = "";
    }
    return {
      selected: selected,
      before: before,
      after: after,
      where: whereFromBlock(block)
    };
  }

  function hideSelectionCue() {
    if (!selectionCue) return;
    selectionCue.hidden = true;
    selectionCue.style.left = "";
    selectionCue.style.top = "";
    lastRange = null;
  }

  function placeSelectionCue(rect) {
    if (!selectionCue) return;
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideSelectionCue();
      return;
    }
    if (rect.bottom < -8 || rect.top > window.innerHeight + 8) {
      hideSelectionCue();
      return;
    }
    selectionCue.hidden = false;
    if (window.innerWidth <= 720) {
      selectionCue.style.left = "";
      selectionCue.style.top = "";
      return;
    }
    var width = selectionCue.offsetWidth || 160;
    var height = selectionCue.offsetHeight || 40;
    var centerX = Logic.clamp(rect.left + rect.width / 2, width / 2 + 10, window.innerWidth - width / 2 - 10);
    var top = rect.top - height - 10;
    if (top < 80) top = Logic.clamp(rect.bottom + 10, 80, window.innerHeight - height - 12);
    selectionCue.style.left = Math.round(centerX - width / 2) + "px";
    selectionCue.style.top = Math.round(top) + "px";
  }

  function inspectSelection() {
    if (partnerIsOpen) return;
    var selection = window.getSelection ? window.getSelection() : null;
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      hideSelectionCue();
      return;
    }

    var range = selection.getRangeAt(0);
    if (!allowedSelection(range)) {
      hideSelectionCue();
      return;
    }

    var text = normalize(selection.toString());
    if (!text) {
      hideSelectionCue();
      return;
    }
    if (text.length > SELECTION_LIMIT) {
      hideSelectionCue();
      showToast("一次读一小段吧（最多 " + SELECTION_LIMIT + " 字），上下文会更清楚。");
      return;
    }

    var block = contextBlockForRange(range);
    var context = contextForRange(range, block);
    if (!context || !context.selected) {
      hideSelectionCue();
      return;
    }

    lastSelection = {
      selected: context.selected,
      before: context.before,
      after: context.after,
      where: context.where,
      createdAt: new Date().toISOString()
    };
    lastRange = range.cloneRange();
    placeSelectionCue(range.getBoundingClientRect());
  }

  function scheduleSelectionCheck(delay) {
    window.clearTimeout(selectionTimer);
    selectionTimer = window.setTimeout(inspectSelection, delay == null ? 120 : delay);
  }

  function buildContextFragment(entry) {
    var frag = document.createDocumentFragment();
    if (entry.before) frag.appendChild(document.createTextNode("…" + entry.before + " "));
    var mark = document.createElement("mark");
    mark.textContent = entry.selected;
    frag.appendChild(mark);
    if (entry.after) frag.appendChild(document.createTextNode(" " + entry.after + "…"));
    return frag;
  }

  function appendGlossaryCard(term, badgeText) {
    var card = document.createElement("div");
    card.className = "glossary-card";
    var h = document.createElement("h4");
    h.textContent = term.term;
    var badge = document.createElement("span");
    badge.textContent = badgeText;
    h.appendChild(badge);
    var body = document.createElement("p");
    body.textContent = term.read;
    var boundary = document.createElement("p");
    boundary.className = "glossary-boundary";
    var strong = document.createElement("strong");
    strong.textContent = "边界 · ";
    boundary.appendChild(strong);
    boundary.appendChild(document.createTextNode(term.boundary || "这条词条没有单独标注边界，请回到原文核对条件。"));
    card.appendChild(h);
    card.appendChild(body);
    card.appendChild(boundary);
    partnerGlossary.appendChild(card);
  }

  function renderGlossary(reading, contextTerms) {
    partnerGlossary.replaceChildren();
    if (!reading.terms.length) {
      var fallback = document.createElement("div");
      fallback.className = "glossary-card";
      var h4 = document.createElement("h4");
      h4.textContent = "这段文字暂未命中本地词条";
      var p = document.createElement("p");
      p.textContent = "研究伙伴不自由生成新观点。这里只保留原文上下文，并给出一条字面提示，方便你自己核查。";
      fallback.appendChild(h4);
      fallback.appendChild(p);
      partnerGlossary.appendChild(fallback);
      (contextTerms || []).forEach(function (term, index) {
        appendGlossaryCard(term, index === 0 ? "来自上下文的词条" : "来自上下文");
      });
      return;
    }

    reading.terms.forEach(function (term, index) {
      appendGlossaryCard(term, index === 0 ? "本地词条 · 最相关" : "本地词条");
    });
  }

  function loadPartnerReading(entry) {
    currentPartnerEntry = entry;
    var reading = Logic.buildLocalReading(entry.selected, extraGlossary);
    var contextTerms = [];
    if (!reading.terms.length) {
      var nearbyText = [entry.before || "", entry.selected, entry.after || ""].join(" ");
      var contextReading = Logic.buildLocalReading(nearbyText, extraGlossary);
      contextTerms = contextReading.terms;
    }

    partnerEmpty.hidden = true;
    partnerReading.hidden = false;
    partnerQuote.textContent = entry.selected;
    partnerLength.textContent = entry.selected.length + " 字";
    partnerWhere.textContent = "原文位置 · " + (entry.where || "理论展馆");
    partnerContext.replaceChildren(buildContextFragment(entry));
    renderGlossary(reading, contextTerms);
    partnerHint.textContent = reading.hint;

    partnerPrompts.replaceChildren();
    reading.prompts.forEach(function (prompt) {
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = prompt;
      on(button, "click", function () {
        var current = partnerDoubt.value.trim();
        partnerDoubt.value = current ? current + "\n" + prompt : prompt;
        partnerDoubt.focus();
        partnerDoubt.setSelectionRange(partnerDoubt.value.length, partnerDoubt.value.length);
      });
      partnerPrompts.appendChild(button);
    });

    partnerDoubt.value = "";
    saveState.textContent = "";
    currentPartnerEntryReading = reading;
  }

  var currentPartnerEntryReading = null;

  function loadPartnerEmpty() {
    currentPartnerEntry = null;
    currentPartnerEntryReading = null;
    partnerEmpty.hidden = false;
    partnerReading.hidden = true;
    partnerQuote.textContent = "";
    partnerContext.replaceChildren();
    partnerGlossary.replaceChildren();
    partnerPrompts.replaceChildren();
    partnerDoubt.value = "";
    saveState.textContent = "";
  }

  function setPartnerView(view) {
    partnerView = view === "notes" ? "notes" : "read";
    partnerRead.hidden = partnerView !== "read";
    partnerNotes.hidden = partnerView !== "notes";
    partnerReadTab.classList.toggle("is-active", partnerView === "read");
    partnerNotesTab.classList.toggle("is-active", partnerView === "notes");
    partnerReadTab.setAttribute("aria-pressed", partnerView === "read" ? "true" : "false");
    partnerNotesTab.setAttribute("aria-pressed", partnerView === "notes" ? "true" : "false");
    if (partnerScroll) partnerScroll.scrollTop = 0;
    if (partnerView === "notes") renderNotes();
  }

  function openPartner(entry) {
    if (!partnerLayer) return;
    hideSelectionCue();
    window.clearTimeout(selectionTimer);

    if (!partnerIsOpen) {
      window.clearTimeout(partnerCloseTimer);
      lastPartnerFocus = document.activeElement;
      partnerLayer.hidden = false;
      partnerLayer.style.pointerEvents = "";
      partnerLayer.classList.remove("is-closing");
      // ensure starting transform is rendered before adding is-open
      void partnerPanel.offsetWidth;
      partnerLayer.classList.add("is-open");
      partnerLayer.setAttribute("aria-hidden", "false");
      partnerIsOpen = true;
      updateScrollLock();
      window.setTimeout(function () {
        if (partnerIsOpen && partnerPanel) partnerPanel.focus({ preventScroll: true });
      }, reduceMotion ? 0 : 80);
      emit("partneropen", { hasSelection: Boolean(entry) });
    }

    if (entry && entry.selected) {
      loadPartnerReading(entry);
    } else {
      loadPartnerEmpty();
    }
    setPartnerView("read");
  }

  function hidePartnerUi() {
    if (!partnerIsOpen) return;
    partnerIsOpen = false;
    partnerLayer.classList.remove("is-open");
    partnerLayer.classList.add("is-closing");
    partnerLayer.style.pointerEvents = "none";
    partnerLayer.setAttribute("aria-hidden", "true");
    updateScrollLock();
    emit("partnerclose", {});
    window.clearTimeout(partnerCloseTimer);
    partnerCloseTimer = window.setTimeout(function () {
      if (partnerIsOpen) return;
      partnerLayer.hidden = true;
      partnerLayer.style.pointerEvents = "";
      partnerLayer.classList.remove("is-closing");
      var target = lastPartnerFocus;
      if (!target || !document.documentElement.contains(target) || target.closest("#selectionCue") ||
          target.closest("#roomLayer") || target.getClientRects().length === 0) {
        target = partnerOpenBtn;
      }
      if (target && typeof target.focus === "function") target.focus({ preventScroll: true });
    }, reduceMotion ? 0 : 520);
  }

  var partnerCloseTimer = 0;

  function closePartner() {
    hidePartnerUi();
  }

  function saveDoubt() {
    if (!currentPartnerEntry) return;
    var doubt = partnerDoubt.value.trim();
    if (!doubt) {
      saveState.textContent = "先写下一句质疑，再保存。";
      partnerDoubt.focus();
      return;
    }

    var note = {
      id: "n-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      createdAt: new Date().toISOString(),
      selected: currentPartnerEntry.selected,
      where: currentPartnerEntry.where || "",
      before: currentPartnerEntry.before || "",
      after: currentPartnerEntry.after || "",
      doubt: doubt,
      terms: currentPartnerEntryReading ? currentPartnerEntryReading.terms.map(function (term) { return term.term; }) : []
    };
    notes.unshift(note);
    var stored = writeStoredNotes();
    updateNotesCount();
    renderNotes();
    partnerDoubt.value = "";
    saveState.textContent = stored
      ? "已保存在本机 · " + formatNoteDate(note.createdAt)
      : "已留在当前页面；浏览器未允许本地存储，关闭后会丢失。";
    if (stored) showToast("质疑已保存在本机浏览器，没有发送到任何地方。");
  }

  function deleteNote(id) {
    var before = notes.length;
    notes = notes.filter(function (note) { return note.id !== id; });
    if (notes.length === before) return;
    writeStoredNotes();
    updateNotesCount();
    renderNotes();
    showToast("已从本机笔记中删除。");
  }

  function clearNotes() {
    if (!notes.length) return;
    var ok = true;
    try {
      ok = window.confirm("清空本机保存的 " + notes.length + " 条质疑？此操作不能撤销。");
    } catch (err) {
      ok = false;
    }
    if (!ok) return;
    notes = [];
    writeStoredNotes();
    updateNotesCount();
    renderNotes();
    showToast("本机质疑已清空。");
  }

  function exportNotes() {
    if (!notes.length) {
      showToast("还没有质疑可以导出。");
      return;
    }
    try {
      var payload = {
        exhibition: "理论展馆 · 首版 0.1",
        exportedAt: new Date().toISOString(),
        note: "由本机导出；内容只来自这位学习者在本页留下的话。",
        notes: notes
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = "理论展馆-我的质疑.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
    } catch (err) {
      showToast("当前浏览器未能导出。质疑仍保存在本机列表中。");
    }
  }

  function trapFocus(container, event) {
    var focusable = qsa(
      "a[href], area[href], button:not([disabled]), input:not([disabled]):not([type='hidden']), textarea:not([disabled]), select:not([disabled]), summary, iframe, object, embed, [contenteditable], [tabindex]:not([tabindex='-1'])",
      container
    ).filter(function (el) {
      return el.tabIndex >= 0 && el.getClientRects().length > 0 && !el.closest("[hidden]");
    });
    if (!focusable.length) {
      event.preventDefault();
      container.focus({ preventScroll: true });
      return;
    }
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === container || !container.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  function initPartner() {
    if (!partnerLayer) return;
    notes = readStoredNotes();
    updateNotesCount();
    renderNotes();

    on(partnerOpenBtn, "click", function () {
      if (partnerIsOpen) return;
      // Clicking the header button usually collapses the old selection.
      // Use the live selection when one exists, or the last captured passage
      // (still local to this view) so keyboard and mouse paths both work.
      var selection = window.getSelection ? window.getSelection() : null;
      var live = selection && !selection.isCollapsed ? normalize(selection.toString()) : "";
      if (live && selection.rangeCount) {
        var liveRange = selection.getRangeAt(0);
        if (live.length > SELECTION_LIMIT) {
          showToast("一次读一小段吧（最多 " + SELECTION_LIMIT + " 字），上下文会更清楚。");
          return;
        }
        if (allowedSelection(liveRange)) {
          var block = contextBlockForRange(liveRange);
          var context = block ? contextForRange(liveRange, block) : null;
          if (context && context.selected) {
            openPartner({
              selected: context.selected,
              before: context.before,
              after: context.after,
              where: context.where,
              createdAt: new Date().toISOString()
            });
            return;
          }
        }
      }
      if (window.v5AskVisible) window.v5AskVisible();
      else openPartner(lastSelection || null);
    });

    on(partnerCloseBtn, "click", closePartner);
    on(partnerCloseFoot, "click", closePartner);
    partnerLayer.addEventListener("click", function (event) {
      if (event.target.closest("[data-close-partner]")) closePartner();
    });

    on(partnerReadTab, "click", function () { setPartnerView("read"); });
    on(partnerNotesTab, "click", function () { setPartnerView("notes"); });
    on(saveDoubtBtn, "click", saveDoubt);
    on(exportNotesBtn, "click", exportNotes);
    on(clearNotesBtn, "click", clearNotes);
    on(notesList, "click", function (event) {
      var button = event.target.closest("[data-delete-note]");
      if (button) deleteNote(button.getAttribute("data-delete-note"));
    });

    // Selection cue: stored selection data does not depend on the browser keeping
    // the highlight alive while the cue button is pressed.
    on(selectionCueBtn, "click", function () {
      if (lastSelection) openPartner(lastSelection);
    });

    document.addEventListener("selectionchange", function () {
      if (partnerIsOpen) return;
      scheduleSelectionCheck(150);
    });
    document.addEventListener("pointerup", function () {
      if (!partnerIsOpen) scheduleSelectionCheck(25);
    });
    document.addEventListener("mouseup", function () {
      if (!partnerIsOpen) scheduleSelectionCheck(25);
    });
    document.addEventListener("touchend", function () {
      if (!partnerIsOpen) scheduleSelectionCheck(160);
    }, { passive: true });
    document.addEventListener("keyup", function (event) {
      if (partnerIsOpen) return;
      if (event.shiftKey || /^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/.test(event.key)) {
        scheduleSelectionCheck(40);
      }
    });

    window.addEventListener("scroll", function () {
      if (selectionCue.hidden || !lastRange) return;
      var rect = lastRange.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        hideSelectionCue();
        return;
      }
      placeSelectionCue(rect);
    }, { passive: true });

    window.addEventListener("resize", function () {
      if (!selectionCue.hidden && lastRange) placeSelectionCue(lastRange.getBoundingClientRect());
    });

    // Capture phase? Bubble is fine; if focus is inside an overlay, focus stays trapped there.
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        if (partnerIsOpen) {
          event.preventDefault();
          closePartner();
          return;
        }
        if (roomIsOpen) {
          event.preventDefault();
          closeRoom(false);
          return;
        }
      }
      if (event.key === "Tab") {
        if (partnerIsOpen) trapFocus(partnerPanel, event);
        else if (roomIsOpen) trapFocus(roomPanel, event);
      }
    });
  }

  /* =========================================================
     扩展接口：记录在本地，不自动加载外部脚本
     ========================================================= */

  var extensionListeners = {};
  var registeredExtensions = {};
  var registeredHomeSections = {};
  var extensionRoomSections = {};
  var initialized = false;
  var pendingApiRoom = null;

  function emit(eventName, detail) {
    (extensionListeners[eventName] || []).slice().forEach(function (handler) {
      try {
        handler(detail);
      } catch (err) {
        if (window.console) window.console.error("[TheoryHall] extension listener failed:", eventName, err);
      }
    });
  }

  function onTheoryEvent(eventName, handler) {
    if (typeof handler !== "function") return function () {};
    if (!extensionListeners[eventName]) extensionListeners[eventName] = [];
    extensionListeners[eventName].push(handler);
    return function () {
      var list = extensionListeners[eventName] || [];
      var index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
  }

  function normalizeGlossaryEntry(entry) {
    if (!entry || typeof entry.term !== "string" || !entry.term.trim()) return null;
    var aliases = Array.isArray(entry.aliases) ? entry.aliases.filter(function (alias) {
      return typeof alias === "string" && alias.trim();
    }) : [];
    return {
      term: entry.term.trim(),
      aliases: aliases,
      read: typeof entry.read === "string" && entry.read.trim()
        ? entry.read.trim()
        : "这是一条由本地扩展补充的词条；扩展没有写出解释，请回到原文核对。",
      boundary: typeof entry.boundary === "string" && entry.boundary.trim()
        ? entry.boundary.trim()
        : "扩展未提供边界说明。请检查它是否来自原稿，并保留不确定性。"
    };
  }

  function registerGlossary(entries) {
    if (!Array.isArray(entries)) return 0;
    var added = 0;
    entries.forEach(function (entry) {
      var normalized = normalizeGlossaryEntry(entry);
      if (!normalized) return;
      var exists = extraGlossary.some(function (existing) {
        return existing.term === normalized.term && existing.read === normalized.read;
      });
      if (!exists) {
        extraGlossary.push(normalized);
        added += 1;
      }
    });
    return added;
  }

  function createExtensionSection(section, kind) {
    if (!section || typeof section !== "object") return null;
    var wrapper = document.createElement("section");
    wrapper.className = kind === "room" ? "extension-section" : "home-extension";
    if (section.id) wrapper.setAttribute("data-extension-id", String(section.id));

    if (section.title) {
      var title = document.createElement(kind === "room" ? "h3" : "h3");
      title.textContent = String(section.title);
      wrapper.appendChild(title);
    }

    var body = document.createElement("div");
    body.className = "extension-body";
    if (section.body instanceof window.Node) body.appendChild(section.body);
    else if (typeof section.body === "string" && section.body.trim()) body.innerHTML = section.body;
    wrapper.appendChild(body);

    if (typeof section.mount === "function") {
      try {
        var cleanup = section.mount(body, api);
        if (typeof cleanup === "function") wrapper._theoryHallCleanup = cleanup;
      } catch (err) {
        if (window.console) window.console.error("[TheoryHall] extension section mount failed:", section.id, err);
      }
    }
    return wrapper;
  }

  function cleanupRoomExtensions(root) {
    qsa(".extension-section", root).forEach(function (node) {
      if (typeof node._theoryHallCleanup === "function") {
        try {
          node._theoryHallCleanup();
        } catch (err) {
          if (window.console) window.console.error("[TheoryHall] extension cleanup failed:", err);
        }
      }
    });
  }

  function registerRoomSection(moduleId, section) {
    if (!ROOM_META[moduleId] || !section || !section.id) return false;
    if (!extensionRoomSections[moduleId]) extensionRoomSections[moduleId] = [];
    var exists = extensionRoomSections[moduleId].some(function (existing) {
      return existing.id === section.id;
    });
    if (exists) return false;
    extensionRoomSections[moduleId].push(section);

    if (roomIsOpen && currentRoom === moduleId && roomInner) {
      var slot = qs("[data-extension-slot='" + moduleId + "']", roomInner);
      if (slot) {
        var liveNode = createExtensionSection(section, "room");
        if (liveNode) slot.appendChild(liveNode);
      }
    }
    return true;
  }

  function mountRoomExtensions(moduleId, root) {
    var sections = extensionRoomSections[moduleId] || [];
    if (!sections.length) return;
    var slot = qs("[data-extension-slot='" + moduleId + "']", root);
    if (!slot) return;
    sections.forEach(function (section) {
      var node = createExtensionSection(section, "room");
      if (node) slot.appendChild(node);
    });
  }

  function registerHomeSection(section) {
    var slot = document.getElementById("homeExtensions");
    if (!slot || !section || !section.id) return false;
    if (registeredHomeSections[section.id]) return false;
    registeredHomeSections[section.id] = section;
    var node = createExtensionSection(section, "home");
    if (node) slot.appendChild(node);
    return true;
  }

  function registerExtension(extension) {
    if (!extension || typeof extension.id !== "string" || !extension.id.trim()) {
      throw new TypeError("[TheoryHall] registerExtension 需要字符串 id。");
    }
    var id = extension.id.trim();
    if (registeredExtensions[id]) {
      if (window.console) window.console.warn("[TheoryHall] 扩展 id 已登记，已跳过：" + id);
      return false;
    }
    registeredExtensions[id] = true;

    if (extension.glossary) registerGlossary(extension.glossary);
    if (Array.isArray(extension.roomSections)) {
      extension.roomSections.forEach(function (section) {
        if (section && section.module) registerRoomSection(section.module, section);
      });
    }
    if (Array.isArray(extension.homeSections)) {
      extension.homeSections.forEach(function (section) {
        registerHomeSection(section);
      });
    }
    if (typeof extension.setup === "function") {
      try {
        extension.setup(api);
      } catch (err) {
        if (window.console) window.console.error("[TheoryHall] 扩展 setup 失败：" + id, err);
      }
    }
    emit("extension", { id: id });
    return true;
  }

  var api = {
    version: "0.1.0",
    localOnly: true,
    registerExtension: registerExtension,
    registerGlossary: registerGlossary,
    registerRoomSection: registerRoomSection,
    registerHomeSection: registerHomeSection,
    on: onTheoryEvent,
    openRoom: function (id) {
      if (!ROOM_META[id]) return false;
      if (!initialized) {
        pendingApiRoom = id;
        return false;
      }
      if (partnerIsOpen) return false;
      return openRoomInternal(id, {});
    },
    closeRoom: function () {
      closeRoom(false);
    },
    openPartner: function (entry) {
      if (!initialized) return false;
      openPartner(entry || null);
      return true;
    },
    closePartner: function () {
      closePartner();
    },
    getGlossary: function () {
      return Logic.allGlossary(extraGlossary).map(function (entry) {
        return {
          term: entry.term,
          aliases: (entry.aliases || []).slice(),
          read: entry.read,
          boundary: entry.boundary
        };
      });
    },
    getState: function () {
      return {
        roomOpen: roomIsOpen,
        currentRoom: currentRoom,
        partnerOpen: partnerIsOpen,
        notes: notes.length,
        extensionCount: Object.keys(registeredExtensions).length
      };
    }
  };

  window.TheoryHall = api;

  /* =========================================================
     BOOT
     ========================================================= */

  function init() {
    try {
      initChrome();
      initReveal();
      initLedger();
      initAtlas();
      initBackstage();
      initPartner();
      initRooms();
      initialized = true;
      if (pendingApiRoom && ROOM_META[pendingApiRoom]) {
        var queued = pendingApiRoom;
        pendingApiRoom = null;
        openRoomInternal(queued, {});
      }
      docEl.classList.add("is-ready");
    } catch (err) {
      // If a feature fails, leave readable content available rather than a blank page.
      docEl.classList.remove("js");
      if (window.console) window.console.error("[TheoryHall] init failed:", err);
      showToast("有一个本地互动未能初始化；正文仍可阅读。请刷新或查看浏览器控制台。", 6000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
