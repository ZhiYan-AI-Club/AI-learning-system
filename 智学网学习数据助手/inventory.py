# -*- coding: utf-8 -*-
"""数据盘点：读一份 collect() 导出的 JSON，回答"我们到底有什么数据"。

用法：
    python inventory.py 智学网学习数据.json

不联网、不改任何东西，只做统计。看四件事：

  1. 字段覆盖率 —— 每个字段在"多少道题/多少场考试"里真的有值
  2. 空值 vs 缺字段 —— "接口没给这个字段" 和 "给了但是空" 是两回事
  3. 结构样本 —— 每个字段抄一份真实值出来看长什么样
  4. 理论缺口 —— 对照 理论现行口径.md，缺的是哪几样

设计原则：不猜。没有的字段就显示"缺字段"，不显示 0。
"""

from __future__ import annotations

import json
import os
import sys
from collections import Counter
from typing import Any, Dict, List

HERE = os.path.dirname(os.path.abspath(__file__))


def _walk_topics(data: Dict[str, Any]):
    """遍历 (考试, 科目, 题) 三元组。"""
    for exam in (data.get("exams") or []):
        for paper in (exam.get("papers") or []):
            yield exam, paper, None
            for topic in (paper.get("topics") or []):
                yield exam, paper, topic


def _present(container: Dict[str, Any], key: str) -> bool:
    """字段是否存在（区分"缺字段"与"值是空"）。"""
    return isinstance(container, dict) and key in container


def _has_value(container: Dict[str, Any], key: str) -> bool:
    if not _present(container, key):
        return False
    value = container.get(key)
    if value is None:
        return False
    if isinstance(value, (str, list, dict)) and not value:
        return False
    return True


def _sample(container: Dict[str, Any], key: str) -> str:
    if not _present(container, key):
        return "缺字段"
    value = container.get(key)
    text = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
    if not text:
        return "空"
    text = text.replace("\n", " ")
    return text[:110] + ("…" if len(text) > 110 else "")


def main() -> int:
    if len(sys.argv) < 2:
        print("用法: python inventory.py <导出的JSON>")
        return 2
    path = sys.argv[1]
    with open(path, "r", encoding="utf-8") as fh:
        data = json.load(fh)

    profile = data.get("profile") or {}
    exams = data.get("exams") or []
    homeworks = data.get("homeworks") or []

    print("=" * 74)
    print("  数据盘点")
    print("=" * 74)
    print("  文件     %s" % path)
    print("  姓名     %s" % (profile.get("name") or "?"))
    print("  账号     %s" % (profile.get("loginName") or "?"))
    print("  抓取于   %s" % (data.get("collectedAt") or "?"))
    print("  考试 %d 场 | 作业 %d 条" % (len(exams), len(homeworks)))

    # ---------- 考试级 ----------
    print("\n" + "-" * 74)
    print("一、考试级字段（分母 = %d 场）" % len(exams))
    print("-" * 74)
    print("  %-26s %-10s %-8s %s" % ("字段", "有值", "覆盖率", "样本"))
    exam_fields = [
        "examName", "examTime", "examType", "isFinal",
        "total", "rank", "subjects", "papers", "error",
    ]
    for key in exam_fields:
        hit = sum(1 for e in exams if _has_value(e, key))
        rate = ("%.0f%%" % (hit * 100.0 / len(exams))) if exams else "—"
        sample = next((_sample(e, key) for e in exams if _has_value(e, key)), "缺字段")
        print("  %-26s %-10s %-8s %s" % (key, "%d/%d" % (hit, len(exams)), rate, sample))

    # ---------- 科目级 ----------
    papers = [p for e in exams for p in (e.get("papers") or [])]
    print("\n" + "-" * 74)
    print("二、科目级字段（分母 = %d 个科目卷）" % len(papers))
    print("-" * 74)
    print("  %-26s %-10s %-8s %s" % ("字段", "有值", "覆盖率", "样本"))
    for key in ["subject", "score", "fullScore", "scoreRate", "images", "imagesLocal", "topics", "errors"]:
        hit = sum(1 for p in papers if _has_value(p, key))
        rate = ("%.0f%%" % (hit * 100.0 / len(papers))) if papers else "—"
        sample = next((_sample(p, key) for p in papers if _has_value(p, key)), "缺字段")
        print("  %-26s %-10s %-8s %s" % (key, "%d/%d" % (hit, len(papers)), rate, sample))

    # ---------- 题目级 ----------
    topics = [t for e in exams for p in (e.get("papers") or []) for t in (p.get("topics") or [])]
    errors = [x for e in exams for p in (e.get("papers") or []) for x in (p.get("errors") or [])]
    print("\n" + "-" * 74)
    print("三、题目级字段（分母 = %d 道题）" % len(topics))
    print("-" * 74)
    print("  %-26s %-10s %-8s %s" % ("字段", "有值", "覆盖率", "样本"))
    for key in ["title", "score", "fullScore", "subTopics"]:
        hit = sum(1 for t in topics if _has_value(t, key))
        rate = ("%.0f%%" % (hit * 100.0 / len(topics))) if topics else "—"
        sample = next((_sample(t, key) for t in topics if _has_value(t, key)), "缺字段")
        print("  %-26s %-10s %-8s %s" % (key, "%d/%d" % (hit, len(topics)), rate, sample))

    # 批改记录单独统计（这是最不确定的一个）
    marked_questions = 0
    marking_total = 0
    multi_marked = 0
    for t in topics:
        n = sum(len(s.get("markingRecords") or []) for s in (t.get("subTopics") or []))
        if n:
            marked_questions += 1
            marking_total += n
            if n > 1:
                multi_marked += 1
    print("  %-26s %d 道题带批改记录，共 %d 条；其中 %d 道题被批改过多次"
          % ("teacherMarkingRecords", marked_questions, marking_total, multi_marked))

    # ---------- 错题级 ----------
    print("\n" + "-" * 74)
    print("四、错题字段（分母 = %d 条）" % len(errors))
    print("-" * 74)
    print("  %-26s %-10s %-8s %s" % ("字段", "有值", "覆盖率", "样本"))
    for key in ["content", "answer", "standardAnswer", "analysis", "difficulty", "classScoreRate"]:
        hit = sum(1 for x in errors if _has_value(x, key))
        rate = ("%.0f%%" % (hit * 100.0 / len(errors))) if errors else "—"
        sample = next((_sample(x, key) for x in errors if _has_value(x, key)), "缺字段")
        print("  %-26s %-10s %-8s %s" % (key, "%d/%d" % (hit, len(errors)), rate, sample))

    # ---------- 理论缺口对照 ----------
    print("\n" + "-" * 74)
    print("五、对照 理论现行口径.md 的缺口")
    print("-" * 74)
    img_count = sum(1 for p in papers if _has_value(p, "images"))
    ans_count = sum(1 for x in errors if _has_value(x, "standardAnswer"))
    answered_all = sum(1 for t in topics if _has_value(t, "standardAnswer"))

    checks = [
        ("学生过程（答题卡图）", img_count > 0,
         "%d 个科目卷有图" % img_count if img_count else "全无 —— 过程审阅没有原料"),
        ("官方标准答案（一级兜底）", answered_all > 0 or ans_count > 0,
         "%d 道题有（仅错题 %d 条）" % (max(answered_all, ans_count), ans_count)
         if (answered_all or ans_count) else "全无 —— 只能走二级/三级兜底"),
        ("题干（做对的题也要）", len(topics) > 0 and len(errors) == 0,
         "错题 %d 条有题干，其余 %d 道题没有" % (len(errors), len(topics) - len(errors))),
        ("官方知识点", _present(data, "knowledgePoints"),
         "缺字段 —— 需单独接 getExamPointsAndScoringAbility"),
        ("逐题得分（对错事实）", len(topics) > 0, "%d 道题有得分" % len(topics)),
        ("批改次数（同一处丢过几次）", marking_total > 0,
         "%d 条记录" % marking_total if marking_total else "全无"),
    ]
    for name, ok, detail in checks:
        print("  [%s] %-24s %s" % ("✓" if ok else "✗", name, detail))

    # ---------- 学校能力差异提示 ----------
    print("\n" + "-" * 74)
    print("六、覆盖率过低（<50%）的字段 —— 可能是学校没开，不是程序坏了")
    print("-" * 74)
    low = []
    for key in ["images", "topics", "errors"]:
        hit = sum(1 for p in papers if _has_value(p, key))
        if papers and hit * 2 < len(papers):
            low.append("%s %d/%d" % (key, hit, len(papers)))
    print("  " + ("、".join(low) if low else "无"))

    print("\n" + "=" * 74)
    print("  盘点结束。把这张表发我，就能定下一步接什么。")
    print("=" * 74)
    return 0


if __name__ == "__main__":
    sys.exit(main())
