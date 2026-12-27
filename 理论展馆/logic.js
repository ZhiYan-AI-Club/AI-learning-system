/*!
 * 理论展馆 · 本地理论逻辑（首版）
 * 纯函数 + 随页面打包的本地内容；不联网，不调用在线模型。
 * 浏览器中挂载为 window.TheoryHallLogic；Node 自检可直接 require。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TheoryHallLogic = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function round(value, digits) {
    var factor = Math.pow(10, digits == null ? 1 : digits);
    return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
  }

  function fixed(value, digits) {
    return Number(value).toFixed(digits == null ? 1 : digits);
  }

  /* ---------- 开场：一小时的选择 ---------- */

  var HERO_OUTCOMES = {
    more: "十道题都算完了。要是每次都漏了验根，你会在哪一步停下来？",
    copy: "解析最后写着“验根”。合上答案再做一遍，你还会写下这一步吗？",
    probe: "把 2 代回原式，分母变成了 0。前面算得没错，但这个方程无解。"
  };

  /* ---------- 成长七方向 ---------- */

  var GROWTH_DIRECTIONS = [
    {
      name: "知识增长",
      question: "原本不知道的概念或方法，现在能否理解和使用？"
    },
    {
      name: "能力提升",
      question: "原本无法独立完成的任务，现在能完成到哪一步？"
    },
    {
      name: "迁移提升",
      question: "换一种表述、结构或应用场景，原有知识还能否派上用场？"
    },
    {
      name: "表现改善",
      question: "已具备的能力，能否在可比条件下更充分、更稳定地发挥？"
    },
    {
      name: "认知成长",
      question: "能否说清自己哪里有把握、哪里不确定、判断依据是什么？"
    },
    {
      name: "自主成长",
      question: "能否自己发现问题、选择策略、执行并根据结果调整？"
    },
    {
      name: "现实成果",
      question: "多次可比考试、实际任务和现实问题中的表现有没有改善？"
    }
  ];

  /* ---------- 重新审视学习：五道镜片 ---------- */

  var LENS_DATA = [
    {
      tag: "时间",
      title: "一小时后，你学会了什么？",
      caption: "明天独立再做一次，看看哪一步不再需要提示。",
      formula: "事后：实际有效成长 ÷ 总时间"
    },
    {
      tag: "过程",
      title: "同一份满分，同一种过程？",
      caption: "分数遮住过程。先核对完成来源、条件与提示。",
      formula: "甲 独立 · 乙 调整 · 丙 受助 · 丁 照录"
    },
    {
      tag: "反馈",
      title: "AI 的判断有依据吗？",
      caption: "可核验、可执行、可反驳；证据变了，判断也要能撤回。",
      formula: "原话 → 现象 → 候选解释 → 仍未知"
    },
    {
      tag: "决策",
      title: "下一小时练什么？",
      caption: "不是把最弱放第一，而是比较预期成长与投入，并写明不确定性。",
      formula: "事前：预期有效成长 ÷ 预期投入成本"
    },
    {
      tag: "自主",
      title: "谁来做最后的判断？",
      caption: "慢慢减少提示，看看自己能不能发现问题。",
      formula: "有提示 → 无提示 → 隔几天再试"
    }
  ];

  /* ---------- 房间 01 · 过程检修台 ---------- */

  var PROCESS_STEPS = [
    {
      title: "积累知识与经验",
      copy: "知道要读地图、知道打车与地铁怎么运转，也记得过去有没有类似经历。知识与经验是原材料，但「拥有」不等于「需要时能想起」。",
      ask: "我拥有哪些相关经验？"
    },
    {
      title: "理解当前情境",
      copy: "早上 8 点、9 点发车、陌生城市、酒店大堂。先看懂眼前到底在问什么，以及哪些条件会变。",
      ask: "我读懂了情境里的哪些条件？"
    },
    {
      title: "识别与提取相关知识",
      copy: "意识到这里该比较路线与时间，知道哪些信息可能改变选择。能说出方法名称，和能在题里认出该用它，是两件事。",
      ask: "我认出这里该用什么了吗？"
    },
    {
      title: "组织、组合或重构",
      copy: "把等车、车程、换乘、安检、找站台放进同一条时间线。老师一讲就懂、自己做不出，常常是这一步被老师代做了。",
      ask: "我把条件组织成一条可行路径了吗？"
    },
    {
      title: "执行步骤",
      copy: "按选定的路径算对时间、按路线出发。给定方法后能否做到，和能否自己选出方法，是不同的问题。",
      ask: "给定方法后，我能做到哪一步？"
    },
    {
      title: "监控、检查与调整",
      copy: "中途发现来不及，或遇到地铁临时停运，就回头检查、重算或改道。检查可能发生在任何一步。",
      ask: "我中途停下来检查了吗？检查后有没有调整？"
    },
    {
      title: "产生实际结果",
      copy: "赶上或错过火车。结果只是过程的最后一张快照；只看它，可能遮住中间的差异。",
      ask: "结果之外，还有哪些同时发生的差异？"
    },
    {
      title: "根据反馈改变下一次行动",
      copy: "让这一次的结果真正改变下一次：预留多少余量、查哪些信息、选哪条路线。停在「错了」或「懂了」，都还没有走完。",
      ask: "这一次反馈，真的改变了下一次行动吗？"
    }
  ];

  var PROCESS_SCENARIOS = {
    stuck: {
      story: "先别把「做不出」归成不努力。可能是识别方法或组织信息的环节被老师代做了；下一次把这些环节分开观察。",
      focus: [2, 3]
    },
    late: {
      story: "只看「迟到」，分不出是漏算换乘、遇到临时停运，还是执行太慢。沿着过程走一遍，再决定该改哪一步。",
      focus: [3, 4, 5]
    },
    review: {
      story: "复盘不是再看一眼答案。从结果退回去，找最早能确认的缺口，再让这一次反馈改变下一次行动。",
      focus: [5, 7]
    }
  };

  /* ---------- 房间 02 · 四份满分 ---------- */

  var MIRROR_PEOPLE = {
    A: {
      seal: "甲",
      name: "独立识别方法并完整推导",
      tag: "独立完成 · 完整过程",
      timeline: ["识别方法", "完整推导", "独立完成"],
      support: "有条件依据时，支持这一次独立完成。仍不能外推到所有题、所有时间。",
      unknown: "仍然未知：换一种题型，是否也能自己认出并走完？",
      foot: "甲支持「这一次独立完成」，但下一次仍需新证据。"
    },
    B: {
      seal: "乙",
      name: "多次尝试后独立找到路径",
      tag: "独立完成 · 保留调整过程",
      timeline: ["尝试 1：受阻", "调整", "找到路径"],
      support: "同样支持这一次独立完成；保留下来的尝试，还可用于观察调整过程。",
      unknown: "仍然未知：卡住的是哪类组合？调整靠的是什么线索？",
      foot: "乙也支持独立完成——不要因为「走了弯路」就把调整过程抹掉。"
    },
    C: {
      seal: "丙",
      name: "在提示后完成",
      tag: "受助完成 · 提示位置待核",
      timeline: ["某一步收到提示", "接上推导", "完成"],
      support: "要分清提示出现在哪一步、提供了什么信息。现在不能直接说独立完成。",
      unknown: "仍然未知：去掉提示后，哪一步能自己想起？",
      foot: "丙的满分要先拆清提示：出现在哪一步？提供了什么信息？"
    },
    D: {
      seal: "丁",
      name: "照录参考答案",
      tag: "来源不明 · 只能核对纸面",
      timeline: ["参考来源", "照录", "纸面结果"],
      support: "可以核对纸面逻辑；既不能证明独立会做，也不能证明不会。",
      unknown: "仍然未知：换一组材料，能否自己选择并执行方法？",
      foot: "丁的满分只能核对纸面，不能证明独立，也不能证明不会。"
    }
  };

  /* ---------- 房间 03 · 五维候选视角 ---------- */

  var DIMENSIONS = {
    K: {
      code: "K",
      name: "知识识别",
      question: "能意识到这里该用什么吗？",
      read: "能认出情境、提取完整方法；不是只说出方法名称。",
      boundary: "旧稿中的查漏状态、历史加权正确率，不等于同一件事。"
    },
    A: {
      code: "A",
      name: "实际发挥",
      question: "知道方法后，通常能做到什么程度？",
      read: "关注给定方法后的执行与典型表现，拟结合任务难度和过程分估计。",
      boundary: "「自己选出方法」与「给定方法后执行」必须分开看；一次正确率不够。"
    },
    T: {
      code: "T",
      name: "迁移重组",
      question: "换一个情境，还能想出办法吗？",
      read: "关注跨界组合、结构重构、调用其他情境的知识。",
      boundary: "陌生性相对于个人历史；难题本身不是迁移证据。算子冻结。"
    },
    Q: {
      code: "Q",
      name: "元认知",
      question: "能发现自己如何思考，并调整吗？",
      read: "计划、监控、反思和调整；留待专门的自愿对话与后续行为核查。",
      boundary: "不用涂改或普通聊天代替；研究意见不自动成为 Q 的测量记录。"
    },
    S: {
      code: "S",
      name: "稳定性",
      question: "相近条件下能否持续发挥？",
      read: "比较跨次表现，先统一预测与观察尺度。",
      boundary: "要分开题难、时间、评分、模型误差和实际波动。"
    }
  };

  /* ---------- A/U 沙盘：公开参数的演示模型 ---------- */

  var AU_DEFAULTS = {
    A: 54,
    U: 72,
    P: 68,
    E: 60,
    alpha: 0.35,
    eligible: false
  };

  // 仅用于演示「满足条件才更新 U」的原理，不是原稿参数。
  var AU_U_BETA = 0.5;

  /**
   * 一次作答记录对 A/U 的演示性更新。
   * 严格保留原文约束：0 ≤ A ≤ U；U 只增不减。
   * U 的更新资格由调用者以 eligible 开关示意；原稿条件与参数更复杂。
   */
  function simulateAU(state, observation) {
    var prev = {
      A: Number(state.A),
      U: Number(state.U)
    };
    var P = clamp(Number(observation.P), 0, 100);
    var E = clamp(Number(observation.E), 0, 100);
    var alpha = Math.max(0.01, Number(observation.alpha));
    var eligible = Boolean(observation.eligible);
    var delta = P - E;
    var rawA = prev.A + alpha * delta;
    var canExtend = eligible && delta > 0;
    var rawU = canExtend ? prev.U + AU_U_BETA * delta : prev.U;
    var nextU = clamp(rawU, prev.U, 100);
    var nextA = clamp(rawA, 0, nextU);
    var clamped = "none";

    if (rawA > nextU) clamped = "upper";
    else if (rawA < 0) clamped = "lower";

    var exprA = "A ← " + fixed(prev.A) + " + " + fixed(alpha, 2) + " × (" + fixed(P) + " − " + fixed(E) + ") = " + fixed(rawA);
    var exprU;

    if (canExtend) {
      exprU = "U ← " + fixed(prev.U) + " + " + fixed(AU_U_BETA, 2) + " × (" + fixed(P) + " − " + fixed(E) + ") = " + fixed(rawU) + "（演示 β）";
    } else if (eligible) {
      exprU = "U 不变：本次没有超过预期，不符合更新条件（示意）。";
    } else {
      exprU = "U 不变：只有达标的拓展尝试才允许更新（示意）。";
    }

    var messages = [];
    if (clamped === "upper") {
      messages.push("A 的原始结果 " + fixed(rawA) + " 越过 U，被约束截在 " + fixed(nextU) + "。");
    }
    if (clamped === "lower") {
      messages.push("A 的原始结果 " + fixed(rawA) + " 低于 0，被截在下界。");
    }
    if (canExtend && rawU >= 100) {
      messages.push("U 已到演示刻度的上界 100。");
    }
    if (!canExtend) {
      messages.push("这一次只试算 A，没有抬高 U。");
    }
    if (delta === 0) {
      messages.push("P 与 E 相同，差值为 0，两个估计都不变。");
    }
    if (nextA <= nextU && clamped === "none") {
      messages.push("约束成立：0 ≤ A ≤ U。");
    }

    return {
      prev: prev,
      next: { A: round(nextA, 2), U: round(nextU, 2) },
      rawA: round(rawA, 2),
      rawU: round(rawU, 2),
      delta: delta,
      canExtend: canExtend,
      done: true,
      clamped: clamped,
      messages: messages,
      exprA: exprA,
      exprU: exprU,
      gap: round(nextU - nextA, 2)
    };
  }

  /* ---------- 房间 04 · 并置台 ---------- */

  var CONVERGENCE_COPY = {
    0: {
      title: "四道错题，散落在四章。",
      copy: "选入同一条思路的片段。相似的结果，不等于共同的原因。"
    },
    1: {
      title: "只有一条线索。",
      copy: "先别把一个题目里的缺口，变成这个人的标签。"
    },
    2: {
      title: "还只是散落的错题。",
      copy: "并置让我们看见相似，但还没有排除其他解释。"
    },
    3: {
      title: "开始像一条线索。",
      copy: "再看一次：缺少的是同一步核查，还是同一个知识前提？"
    },
    4: {
      title: "候选问题：得到候选结果之后，是否重新核对了原始约束？",
      copy: "这是可以被新证据推翻的疑点，不是对思维根源的判定。"
    }
  };

  var CONVERGENCE_WITH_COUNTER = {
    title: "把问题问得更精确。",
    copy: "不是「每次都验根」，而是：当候选结果可能越过原始限制时，能否主动复核？"
  };

  /* ---------- 房间 05 · 一小时优先价值演示 ---------- */

  var ONE_HOUR = {
    goals: {
      competition: {
        label: "竞赛冲刺",
        short: "拓展能力前沿",
        note: "若目标就是竞赛，并且极难题正好是目标赛事的高频结构，才值得支付长期投入。"
      },
      stability: {
        label: "单元稳分",
        short: "把已有能力发挥出来",
        note: "若考试临近，跨章核查与熟练内容的作用，要由具体缺口和时间条件决定。"
      },
      transfer: {
        label: "跨章迁移",
        short: "换情境，仍能派上用场",
        note: "若目标是换情境仍能用，跨章核查可能影响更多任务，但需要独立任务复核。"
      }
    },
    options: {
      hard: {
        title: "挑战一道极难竞赛题",
        tag: "拓展前沿",
        note: "可能拓展能力前沿，却需要长期投入；一次命中不等于真实上限。",
        values: {
          competition: { growth: 9.2, cost: 7.2 },
          stability: { growth: 2.8, cost: 7.2 },
          transfer: { growth: 3.3, cost: 7.2 }
        }
      },
      drill: {
        title: "重刷已经熟练的基础题",
        tag: "低阻力重复",
        note: "容易完成，能带来流畅感；新增真实成长可能较小。",
        values: {
          competition: { growth: 2.0, cost: 2.0 },
          stability: { growth: 3.4, cost: 2.0 },
          transfer: { growth: 2.0, cost: 2.0 }
        }
      },
      constraints: {
        title: "跨章并置：约束遗漏的成功与失败",
        tag: "跨任务带动",
        note: "若疑点成立，可能影响多类任务；若仅在提示下有效，就要缩小主张。",
        values: {
          competition: { growth: 6.1, cost: 5.0 },
          stability: { growth: 8.2, cost: 4.6 },
          transfer: { growth: 9.2, cost: 4.6 }
        }
      }
    },
    insights: {
      competition: "在「竞赛冲刺」下，极难题的预期成长更高，但投入也大。<strong>它不是所有人的默认选项。</strong>",
      stability: "在「单元稳分」下，跨章并置排在前面；重刷熟练题紧随其后。<strong>排序仍取决于具体缺口、时间和证据。</strong>",
      transfer: "在「跨章迁移」下，跨章并置排在前面。<strong>它的收益仍需独立任务与延迟复查来检验。</strong>"
    }
  };

  function rankOneHour(goal) {
    if (!Object.prototype.hasOwnProperty.call(ONE_HOUR.goals, goal)) goal = "competition";
    var ranked = Object.keys(ONE_HOUR.options).map(function (id) {
      var option = ONE_HOUR.options[id];
      var value = option.values[goal];
      return {
        id: id,
        title: option.title,
        tag: option.tag,
        note: option.note,
        growth: value.growth,
        cost: value.cost,
        ratio: round(value.growth / value.cost, 2)
      };
    });

    ranked.sort(function (a, b) {
      return b.ratio - a.ratio || b.growth - a.growth;
    });

    ranked.forEach(function (option, index) {
      option.rank = index + 1;
      option.isTop = index === 0;
    });

    return {
      goal: goal,
      goalLabel: ONE_HOUR.goals[goal].label,
      goalNote: ONE_HOUR.goals[goal].note,
      insight: ONE_HOUR.insights[goal],
      ranked: ranked,
      topId: ranked[0].id,
      isDemo: true
    };
  }

  /* ---------- 房间 06 · 撤除扶手 ---------- */

  var WEAN_STAGES = [
    {
      stage: "1.0",
      title: "指出具体位置、现象及候选分类",
      caption: "AI 站在旁边，先把材料指给人看。",
      ai: "指出具体位置、现象及候选分类。",
      student: "核对证据，判断是否认同。",
      support: 82
    },
    {
      stage: "1.1",
      title: "只说几道题有共同点",
      caption: "少说一点，把寻找共同点的动作交出去。",
      ai: "只说有几道题存在共同点，不直接命名。",
      student: "自己寻找共同点。",
      support: 66
    },
    {
      stage: "1.2",
      title: "摆出两组材料，不指出差别",
      caption: "材料还在桌上，结论不再替学生写好。",
      ai: "摆出两组材料，不指出差别。",
      student: "自己对照差异。",
      support: 49
    },
    {
      stage: "1.3",
      title: "只给历史记录",
      caption: "把解释权也递过去，不再先下框架。",
      ai: "只给历史记录，不先给解释。",
      student: "自己解释现象。",
      support: 33
    },
    {
      stage: "2.0",
      title: "提出问题",
      caption: "从给答案退到提问，把回答、决定与调整交还。",
      ai: "提出问题。",
      student: "自己回答、决定并调整。",
      support: 18
    },
    {
      stage: "成熟",
      title: "减少主动介入，按需保留记录",
      caption: "不是不用工具，而是知道何时使用、何时不采纳。",
      ai: "减少主动介入，按需保留记录。",
      student: "独立发现、反思、实践和复核。",
      support: 6
    }
  ];

  var GATE_DATA = {
    assist: {
      label: "辅助时",
      result: "AI 在场时完成，只说明这一次有支持。不能据此认定已经独立。"
    },
    recent: {
      label: "近期无辅助",
      result: "刚撤去提示就做成，可能是记住了提示，或题更简单。要记录条件与总用时。"
    },
    delayed: {
      label: "延迟无辅助",
      result: "间隔一段时间后再做，才多了一点保持的证据；仍需看是否用了别的支持。"
    },
    novel: {
      label: "陌生任务",
      result: "换到陌生任务还能主动发现、解释并修正，才更接近可迁移的自主行动。"
    }
  };

  /* ---------- 展馆背面 ---------- */

  var LOOP_BRANCHES = {
    keep: "改善保持：减少该项投入与提示，把时间还给下一项。",
    none: "没有改善：回查观察、解释、练法和环境条件。",
    unknown: "证据不足：保留未知，先找能区分解释的材料。"
  };

  var TEST_TABS = {
    process: {
      label: "读懂过程？",
      question: "AI 读懂过程了吗？",
      bad: "知道分数后能解释扣分。",
      good: "隐去分数，对照正确异解、真正缺步、残缺材料和独立人工判据。"
    },
    explain: {
      label: "解释能区分？",
      question: "能力解释能区分吗？",
      bad: "给一个错误取了维度名称。",
      good: "自主选方法、给定方法执行、熟悉与陌生组合分别观察。"
    },
    predict: {
      label: "能预测下一次？",
      question: "有助于预测下一次吗？",
      bad: "可以拟合旧记录。",
      good: "按时间留出新任务，同历史平均、同类遗漏率等简单方法比较。"
    },
    benefit: {
      label: "学生受益了吗？",
      question: "学生因此受益了吗？",
      bad: "有 AI 时做得更好，或一次考试提分。",
      good: "比较额外用时、同类问题、独立迁移、延迟保持、自主调整及多次真实成绩。"
    }
  };

  /* ---------- 研究伙伴的本地词条 ---------- */

  var BASE_GLOSSARY = [
    {
      term: "学习时间收益",
      aliases: ["实际获得的有效成长", "有效成长 ÷ 投入的总时间", "事后时间收益"],
      read: "事后回看：实际获得的有效成长 ÷ 投入的总时间。这是价值取向的简写，不是可直接相加的统一成长单位。",
      boundary: "先说清多长时间内、对谁、相较于什么方案、观察哪种改变。真实成绩仍重要，但不能只凭一次分数判断长期价值。"
    },
    {
      term: "总成本",
      aliases: ["投入的总时间", "时间账", "维护档案", "隐性成本", "总时间成本"],
      read: "包括找方向、整理资料、记录错题、查找原因、练习、复核、与 AI 沟通及纠正 AI 的时间，也包括重复已会内容和因错误归因走弯路的时间。",
      boundary: "同一段时间不重复计算。系统每天省 15 分钟整理、却新增 20 分钟维护，单看这两项是净增 5 分钟——不能仅凭「整理更快」声称省时。"
    },
    {
      term: "成长七方向",
      aliases: ["七类成长", "成长七问", "知识增长", "能力提升", "迁移提升", "表现改善", "认知成长", "现实成果"],
      read: "知识增长、能力提升、迁移提升、表现改善、认知成长、自主成长、现实成果。它们提醒我们：成长不止是一种刻度。",
      boundary: "七类划分是本轮归纳，不同形式的成长未必能相加；短期与长期结果也可能不同。"
    },
    {
      term: "学习结构",
      aliases: ["学习结构", "过程检修台", "识别与提取", "组织与重构"],
      read: "模块一。拥有知识、能在需要时想起、能组合、能执行到底、能反复做到，是不同问题。它要产出一张能用来提问的过程图。",
      boundary: "过程图不是固定认知顺序；检查可能发生在任何一步，执行中也可能回头重选方法。"
    },
    {
      term: "过程观察",
      aliases: ["过程观察", "完成来源", "完成条件", "同文不同来源"],
      read: "模块二。在结果之外记录完成来源、完成条件、提示位置和未知项；同样是满分，甲、乙、丙、丁能支持的结论不同。",
      boundary: "提示可能只解决一步；较长的路径也可能更适合本人。未知就保留未知，不能靠字迹、分数或提交时间猜测。"
    },
    {
      term: "镜子原则",
      aliases: ["不做裁判，做镜子", "镜子原则", "可核验、可执行、可反驳", "可核验", "可执行", "可反驳", "反馈"],
      read: "AI 不做裁判，做镜子：反馈要可核验、可执行、可反驳。先指出材料与位置；学生提出新证据时，要能撤回错误描述及相关推断。",
      boundary: "按顺序分清原始事实、现象描述、候选解释、其他解释和仍然未知的部分。反馈不能超过证据，也不能替人决定下一步。"
    },
    {
      term: "对题也审",
      aliases: ["对题也审", "验根", "正确异解", "不显式验根"],
      read: "答对也可能是线索缺失的地方。若变形已经保证分母不为零，没写「验根」也可能正确；若另一道题里学生主动排除无效根，那也是正面线索。",
      boundary: "是否有缺口要看原推导，不能只看有没有出现「验根」二字；只收错题，会把这两类线索都丢掉。"
    },
    {
      term: "能力模型",
      aliases: ["能力模型", "知识结构", "能力结构"],
      read: "模块三。知识结构问「知道什么」，能力结构问「在情境中怎样识别、组织、使用和调整知识」。",
      boundary: "对基础知识已较充分的人，继续细分知识点可能仍解释不了瓶颈。暂不输出个人五维评分。"
    },
    {
      term: "五维候选视角",
      aliases: ["五个候选研究视角", "知识识别", "实际发挥", "迁移重组", "元认知", "稳定性"],
      read: "K 知识识别、A 实际发挥、T 迁移重组、Q 元认知、S 稳定性——五个候选研究视角，用来描述差异，不是五个已测得的个人属性。",
      boundary: "同一个字母在不同版本里问过不同问题。单题 K/T/S 现象分类不等于测得三种个人属性；证据不足时可合并、暂缓或放弃假设。"
    },
    {
      term: "A/U 模型",
      aliases: ["A/U", "A/U 模型", "能力前沿", "典型实际发挥", "发挥余量", "λ_A", "λ_U", "A ≤ U", "过程分"],
      read: "A 是典型实际发挥，U 是能力前沿的候选估计；模型把题目难度换到档位坐标，用过程分 P 与期望过程分 E 的差调整 A。",
      boundary: "U 是辅助估计量，不是第六维。A ≤ U 是设计约束，不能证明估计有效。历史最高分、真实能力上限和未来潜力不能互换。"
    },
    {
      term: "竞争解释",
      aliases: ["竞争解释", "三类解释", "简单历史表现"],
      read: "同一份证据至少要容许三类解释竞争：简单历史表现已经够用；五个视角分别有额外信息；部分视角存在层次或受情境调节。",
      boundary: "无法区分时，应允许合并、暂缓或放弃部分假设；单题编码不等于已经测得个人属性。"
    },
    {
      term: "问题定位",
      aliases: ["问题定位", "并置台", "错误现象", "直接原因", "思维根源"],
      read: "模块四。从一道错题走向一个具体到能被新证据推翻的问题。三层是错误现象、直接原因、思维根源。",
      boundary: "AI 可以帮助调取记录，但不能凭相似文字自动认定共同根源；思维根源允许暂时未知。"
    },
    {
      term: "成功反例",
      aliases: ["成功反例", "独立做到的题", "其实不必另查的题"],
      read: "独立做到的题、提示后能完成的题、其实无需该步骤的题，都能限制过度归因。",
      boundary: "反例让问题更精确。只收错题、只记失败，会把能推翻解释的线索一起丢掉。"
    },
    {
      term: "定点突破",
      aliases: ["定点突破", "时间优化", "下一小时", "针对性实践"],
      read: "模块五。围绕一个可能影响多类任务的具体问题，用少量但足够的练习核查与改善，再换独立任务、间隔复查。",
      boundary: "若改善保持，降低投入并释放时间；若未改善，回查解释、练法和任务条件。不能据此自动开出训练方案。"
    },
    {
      term: "事前优先价值",
      aliases: ["事前优先价值", "预期有效成长", "预期投入成本", "优先价值"],
      read: "某项学习活动的优先价值 ≈ 预期有效成长 ÷ 预期投入成本。与事后时间收益不同，它比较的是尚未发生的变化。",
      boundary: "现阶段没有定好的权重或可直接执行的排序公式。目标、证据、意愿与不确定性都要进入选择。"
    },
    {
      term: "自主成长",
      aliases: ["自主成长", "撤除阶梯", "撤除扶手", "把判断权交给学生"],
      read: "模块六。AI 逐渐后退：从指出具体位置，到只给记录，到提出问题；学习者保留判断、选择、决定、反驳和评价的权利。",
      boundary: "撤除的是代做和强提示。撤除节奏与成效仍待检验；一次避错也可能是刚记住提示或题更简单。"
    },
    {
      term: "研究伙伴",
      aliases: ["研究伙伴", "研究入口", "按需解释材料"],
      read: "按需解释材料、保留原文上下文与质疑、区分本人原话与 AI 整理。这里只使用本地词条和字面规则，不调用在线模型。",
      boundary: "研究意见不自动变成学习数据或 Q 的测量记录；你的质疑只保存在本机浏览器。"
    },
    {
      term: "本地模式",
      aliases: ["无在线模型", "不调用在线模型", "不联网", "本地运行", "本地词条"],
      read: "研究伙伴只使用随页面打包的词条、字面规则与本机质疑记录：不发起网络请求，也不调用在线模型。",
      boundary: "它不会自由生成观点，字面提示也不等于对你选段的语义判断。笔记只保存在这台设备的浏览器里。"
    },
    {
      term: "降维打击",
      aliases: ["降维打击", "反馈成本", "降低反馈成本"],
      read: "让过去需要大量人力才能获得的细致反馈，成为更多学习者有机会使用的日常工具。降低反馈成本，是这一愿景的解释。",
      boundary: "它不是效果保证。「有 AI」不等于「会变强」；成本下降只是可能，仍需逐人检验。"
    },
    {
      term: "三个层次",
      aliases: ["三个层次", "教育愿景", "理论体系", "当前实践"],
      read: "教育愿景、理论体系与当前实践不能混写。五维是候选解释工具，数学算子是表达工具，实验负责检验它们。",
      boundary: "某个工具未通过，可以更换工具，继续追问原来的教育问题。"
    },
    {
      term: "保留未知",
      aliases: ["保留未知", "仍然未知", "暂时未知", "允许暂时没有结论"],
      read: "没有足够证据时不补成判断：把未知写明，先找能区分解释的材料。",
      boundary: "未知不是拖延的借口，也不是空白标签；它告诉下一室，缺少的究竟是哪一类证据。"
    }
  ];

  var SIGNAL_RULES = [
    {
      id: "strong",
      words: ["一定", "必然", "总是", "永远", "全部", "唯一", "保证", "绝对", "彻底"],
      hint: "这里出现了较强的断言。可以追问：它在什么条件下成立？有没有反例？"
    },
    {
      id: "cautious",
      words: ["可能", "也许", "或许", "候选", "假设", "尚待", "待检验", "暂时", "未知", "未必"],
      hint: "这段为不确定性留了位置。读的时候，不要把「可能」「候选」当成「已经证明」。"
    },
    {
      id: "inference",
      words: ["因此", "所以", "说明", "表明", "导致", "意味着"],
      hint: "留意从前提到结论这一步：现有证据是否足够支持？有没有其他解释？"
    }
  ];

  // 不是“语义理解”，只是按标点和字面结构给出的阅读脚手架。
  var READING_FRAMES = [
    {
      id: "contrast",
      test: /不是[^。；]{0,18}而是|不等于|不同于|相对于|与.{0,12}不同|而非/,
      text: "这是对比句。先分别写出两边各自指什么、各自在什么条件下成立，再检查它有没有漏掉中间情况。"
    },
    {
      id: "condition",
      test: /如果|若|只有|除非|在.{0,20}条件下|当.{0,16}时/,
      text: "这是条件句。先写出触发条件，再找条件之外的反例：换一个时间、对象或资源，它还成立吗？"
    },
    {
      id: "example",
      test: /例如|比如|例：|例子|举个例子/,
      text: "这是一个例子。先回到它要说明的概念，再问：它在哪些方面相似？在哪些方面并不相似？"
    },
    {
      id: "steps",
      test: /→|首先|其次|最后|第一|第二/,
      text: "这里有步骤或并列关系。试着把每一步缩成可以观察、可以核验的动作。"
    },
    {
      id: "evidence",
      test: /证据|记录|观察|研究表明|材料|回放/,
      text: "这涉及证据。先分清观察到了什么、结论想说到哪一步，以及中间还缺哪条对照。"
    }
  ];

  function allGlossary(extra) {
    var extraList = Array.isArray(extra) ? extra : [];
    return BASE_GLOSSARY.concat(extraList);
  }

  function matchGlossary(text, extra) {
    var haystack = String(text || "").replace(/\s+/g, " ").trim();
    if (!haystack) return [];

    var matches = [];
    allGlossary(extra).forEach(function (entry) {
      if (!entry || !entry.term) return;
      var words = [entry.term].concat(Array.isArray(entry.aliases) ? entry.aliases : []);
      var hit = "";
      words.forEach(function (word) {
        if (word && haystack.indexOf(word) !== -1 && word.length > hit.length) hit = word;
      });
      if (hit) {
        matches.push({
          term: entry.term,
          hit: hit,
          read: entry.read || "",
          boundary: entry.boundary || "",
          score: hit.length + (haystack.indexOf(entry.term) !== -1 ? 0.5 : 0)
        });
      }
    });

    matches.sort(function (a, b) {
      return b.score - a.score;
    });

    var seen = {};
    return matches.filter(function (entry) {
      if (seen[entry.term]) return false;
      seen[entry.term] = true;
      return true;
    }).slice(0, 3);
  }

  function buildLocalReading(text, extra) {
    var haystack = String(text || "").replace(/\s+/g, " ").trim();
    var terms = matchGlossary(haystack, extra);
    var signals = [];
    var prompts = [];
    var frame = null;

    SIGNAL_RULES.forEach(function (rule) {
      var hit = rule.words.some(function (word) {
        return haystack.indexOf(word) !== -1;
      });
      if (hit) {
        signals.push({ id: rule.id, hint: rule.hint });
      }
    });

    READING_FRAMES.forEach(function (rule) {
      if (!frame && rule.test.test(haystack)) frame = rule;
    });

    if (terms.length) {
      prompts.push("把「" + terms[0].term + "」放回上下文，它在这里具体指什么？");
    } else {
      prompts.push("这句话的前提和所指，在上下文里是什么？");
    }

    var hasStrong = signals.some(function (signal) { return signal.id === "strong"; });
    var hasCautious = signals.some(function (signal) { return signal.id === "cautious"; });
    if (hasStrong) prompts.push("这个强断言需要什么证据才成立？");
    if (hasCautious) prompts.push("这里的「可能」与「已经证明」差在哪里？");
    prompts.push("什么新证据会让我修改判断？");
    prompts.push("这句话有没有被推广到它并不适用的条件？");

    prompts = prompts.filter(function (prompt, index, list) {
      return list.indexOf(prompt) === index;
    }).slice(0, 3);

    var hintParts = [];
    if (signals.length) {
      hintParts.push(signals.slice(0, 2).map(function (signal) { return signal.hint; }).join(" "));
    }
    if (frame) {
      hintParts.push(frame.text);
    }
    if (!hintParts.length) {
      hintParts.push("先核对这句话的上下文、条件与所指。研究伙伴只做本地词条匹配和字面提示，不替你下结论。");
    } else {
      hintParts.push("以上只是字面/结构提示，不是模型对内容的判断。");
    }

    var hint = hintParts.join(" ");

    return {
      terms: terms,
      signals: signals,
      frame: frame ? frame.id : null,
      prompts: prompts,
      hint: hint,
      noOnlineModel: true,
      localOnly: true
    };
  }

  return {
    version: "0.1.0",
    clamp: clamp,
    round: round,
    fixed: fixed,
    HERO_OUTCOMES: HERO_OUTCOMES,
    GROWTH_DIRECTIONS: GROWTH_DIRECTIONS,
    LENS_DATA: LENS_DATA,
    PROCESS_STEPS: PROCESS_STEPS,
    PROCESS_SCENARIOS: PROCESS_SCENARIOS,
    MIRROR_PEOPLE: MIRROR_PEOPLE,
    DIMENSIONS: DIMENSIONS,
    AU_DEFAULTS: AU_DEFAULTS,
    AU_U_BETA: AU_U_BETA,
    simulateAU: simulateAU,
    CONVERGENCE_COPY: CONVERGENCE_COPY,
    CONVERGENCE_WITH_COUNTER: CONVERGENCE_WITH_COUNTER,
    ONE_HOUR: ONE_HOUR,
    rankOneHour: rankOneHour,
    WEAN_STAGES: WEAN_STAGES,
    GATE_DATA: GATE_DATA,
    LOOP_BRANCHES: LOOP_BRANCHES,
    TEST_TABS: TEST_TABS,
    BASE_GLOSSARY: BASE_GLOSSARY,
    SIGNAL_RULES: SIGNAL_RULES,
    READING_FRAMES: READING_FRAMES,
    allGlossary: allGlossary,
    matchGlossary: matchGlossary,
    buildLocalReading: buildLocalReading
  };
});
