# -*- coding: utf-8 -*-
"""把抓取到的智学网数据导出成 Excel（.xlsx）或 CSV 压缩包。

Excel 用标准库 zipfile 直接写 OOXML，因此**不需要装 openpyxl** 也能导出。
"""

from __future__ import annotations

import io
import json
import re
import zipfile
from typing import Any, Dict, Iterable, List, Sequence
from xml.sax.saxutils import escape


# --------------------------------------------------------------------------
# 数据整形
# --------------------------------------------------------------------------
def _clean_html(text: Any) -> str:
    if text is None:
        return ""
    text = str(text)
    text = re.sub(r"<\s*br\s*/?\s*>", "\n", text, flags=re.I)
    text = re.sub(r"</\s*p\s*>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = (text.replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">")
                .replace("&amp;", "&").replace("&quot;", '"').replace("&#39;", "'"))
    text = re.sub(r"[ \t\u3000]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _fmt(value: Any) -> Any:
    if value is None:
        return ""
    if isinstance(value, float):
        if abs(value - round(value)) < 1e-9:
            return int(round(value))
        return round(value, 2)
    return value


def build_tables(data: Dict[str, Any]) -> List[Dict[str, Any]]:
    """把 collect() 的结果整理成若干张二维表。"""
    profile = data.get("profile") or {}
    exams = data.get("exams") or []
    homeworks = data.get("homeworks") or []

    info_rows = [
        ["姓名", profile.get("name", "")],
        ["身份", profile.get("roleName", "")],
        ["学校", profile.get("school", "")],
        ["年级", profile.get("grade", "")],
        ["班级", profile.get("clazz", "")],
        ["登录账号", profile.get("loginName", "")],
        ["准考证号", profile.get("code", "")],
        ["数据抓取时间", data.get("collectedAt", "")],
        ["考试场次", len(exams)],
        ["作业条数", len(homeworks)],
    ]

    overview: List[List[Any]] = [["考试名称", "考试时间", "学年", "总分", "满分", "得分率%",
                                  "班级排名", "年级排名", "班级人数", "年级人数",
                                  "班级等级", "年级等级", "科目数"]]
    scores: List[List[Any]] = [["考试名称", "考试时间", "科目", "得分", "满分", "得分率%",
                                "班级排名", "年级排名"]]
    details: List[List[Any]] = [["考试名称", "科目", "题号", "得分", "满分", "小问得分", "批改次数"]]
    sheet_images: List[List[Any]] = [["考试名称", "考试时间", "科目", "图片地址", "本地文件"]]
    errors: List[List[Any]] = [["考试名称", "科目", "题号", "题目", "你的答案", "正确答案",
                                "解析", "难度", "得分", "满分", "班级得分率%"]]
    trend_subjects: List[str] = []
    trend_rows: List[Dict[str, Any]] = []

    for exam in exams:
        total = exam.get("total") or {}
        rank = exam.get("rank") or {}
        overview.append([
            exam.get("examName", ""),
            (exam.get("examTime") or "").replace("T", " ")[:19],
            exam.get("academicYearName", ""),
            _fmt(total.get("score")),
            _fmt(total.get("fullScore")),
            _fmt(total.get("scoreRate")),
            _fmt(total.get("classRank") or rank.get("classRank")),
            _fmt(total.get("gradeRank") or rank.get("gradeRank")),
            _fmt(total.get("totalNum")),
            _fmt(total.get("gradeTotalNum")),
            total.get("classLevel") or "",
            total.get("gradeLevel") or "",
            len(exam.get("subjects") or []),
        ])
        subject_row: Dict[str, Any] = {}
        for subject in exam.get("subjects") or []:
            scores.append([
                exam.get("examName", ""),
                (exam.get("examTime") or "").replace("T", " ")[:10],
                subject.get("subject", ""),
                _fmt(subject.get("score")),
                _fmt(subject.get("fullScore")),
                _fmt(subject.get("scoreRate")),
                _fmt(subject.get("classRank")),
                _fmt(subject.get("gradeRank")),
            ])
            name = subject.get("subject") or ""
            if name and name not in trend_subjects:
                trend_subjects.append(name)
            if name:
                subject_row[name] = subject.get("score")
        trend_rows.append({"exam": exam, "values": subject_row})

        for paper in exam.get("papers") or []:
            for topic in paper.get("topics") or []:
                sub_scores = [s.get("score") for s in (topic.get("subTopics") or [])]
                marks = [m for s in (topic.get("subTopics") or [])
                         for m in (s.get("markingRecords") or [])]
                details.append([
                    exam.get("examName", ""),
                    paper.get("subject", ""),
                    _clean_html(topic.get("title"))[:120],
                    _fmt(topic.get("score")),
                    _fmt(topic.get("fullScore")),
                    # 小问得分：多小问的解答题靠这列才看得出"卡在哪一问"
                    " / ".join(str(_fmt(x)) for x in sub_scores),
                    len(marks) if marks else "",
                ])
            local_list = paper.get("imagesLocal") or []
            for idx, url in enumerate(paper.get("images") or []):
                sheet_images.append([
                    exam.get("examName", ""),
                    (exam.get("examTime") or "").replace("T", " ")[:10],
                    paper.get("subject", ""),
                    str(url),
                    local_list[idx] if idx < len(local_list) else "",
                ])
            for item in paper.get("errors") or []:
                errors.append([
                    exam.get("examName", ""),
                    item.get("subject") or paper.get("subject", ""),
                    _clean_html(item.get("number")),
                    _clean_html(item.get("content"))[:2000],
                    _clean_html(item.get("answer"))[:800],
                    _clean_html(item.get("standardAnswer"))[:800],
                    _clean_html(item.get("analysis"))[:2000],
                    _fmt(item.get("difficulty")),
                    _fmt(item.get("score")),
                    _fmt(item.get("fullScore")),
                    _fmt(item.get("classScoreRate")),
                ])

    trend: List[List[Any]] = [["考试名称", "考试时间"] + trend_subjects]
    for row in trend_rows:
        exam = row["exam"]
        line: List[Any] = [exam.get("examName", ""),
                           (exam.get("examTime") or "").replace("T", " ")[:10]]
        for subject in trend_subjects:
            line.append(_fmt(row["values"].get(subject, "")))
        trend.append(line)

    homework_rows: List[List[Any]] = [["作业名称", "科目", "发布时间", "得分", "满分", "得分率%", "题目数", "答对", "答错"]]
    homework_topics: List[List[Any]] = [["作业名称", "科目", "题号", "答案", "是否正确", "得分", "满分"]]
    for item in homeworks:
        subjects = item.get("subjects") or []
        topics = item.get("topics") or []
        if not subjects:
            homework_rows.append([item.get("title", ""), "", item.get("publishTime", ""),
                                  "", "", "", len(topics), "", ""])
            continue
        for sub in subjects:
            sub_topics = [t for t in topics if t.get("subject") == sub.get("subject")]
            right = sum(1 for t in sub_topics if t.get("correct") is True)
            wrong = sum(1 for t in sub_topics if t.get("correct") is False)
            got, full = _fmt(sub.get("score")), _fmt(sub.get("fullScore"))
            try:
                pct = round(float(got) / float(full) * 100, 1) if float(full) else ""
            except (TypeError, ValueError, ZeroDivisionError):
                pct = ""
            homework_rows.append([
                item.get("title", ""),
                sub.get("subject", ""),
                item.get("publishTime", ""),
                got,
                full,
                pct,
                len(sub_topics),
                right,
                wrong,
            ])
            for t in sub_topics:
                homework_topics.append([
                    item.get("title", ""),
                    sub.get("subject", ""),
                    t.get("number", ""),
                    t.get("answer", ""),
                    "对" if t.get("correct") is True else ("错" if t.get("correct") is False else ""),
                    _fmt(t.get("score")),
                    _fmt(t.get("fullScore")),
                ])

    tables = [
        {"name": "个人信息", "rows": info_rows, "widths": [16, 40]},
        {"name": "考试总览", "rows": overview, "widths": [38, 19, 14, 8, 8, 10, 10, 10, 10, 10, 10, 10, 8]},
        {"name": "各科成绩", "rows": scores, "widths": [38, 12, 10, 8, 8, 10, 10, 10]},
        {"name": "成绩趋势", "rows": trend, "widths": [38, 12] + [10] * len(trend_subjects)},
        {"name": "得分明细", "rows": details, "widths": [38, 10, 46, 8, 8, 14, 10]},
        {"name": "原卷地址", "rows": sheet_images, "widths": [38, 12, 10, 80, 60]},
        {"name": "错题本", "rows": errors, "widths": [32, 10, 8, 60, 26, 26, 60, 8, 8, 8, 12]},
        {"name": "作业总览", "rows": homework_rows, "widths": [46, 10, 18, 8, 8, 10, 8, 8, 8]},
        {"name": "作业明细", "rows": homework_topics, "widths": [46, 10, 8, 14, 10, 8, 8]},
    ]
    return [t for t in tables if len(t["rows"]) > 1 or t["name"] == "个人信息"]


# --------------------------------------------------------------------------
# XLSX 写出（纯标准库）
# --------------------------------------------------------------------------
_CONTENT_TYPES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
{sheets}
</Types>"""

_ROOT_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"""

_STYLES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3">
<font><sz val="11"/><name val="Microsoft YaHei"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font>
<font><b/><sz val="14"/><name val="Microsoft YaHei"/></font>
</fonts>
<fills count="3">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF2F6FEB"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>"""


def _col_name(index: int) -> str:
    name = ""
    index += 1
    while index:
        index, rem = divmod(index - 1, 26)
        name = chr(65 + rem) + name
    return name


def _cell(ref: str, value: Any, style: int) -> str:
    if value is None or value == "":
        return '<c r="%s" s="%d"/>' % (ref, style) if style else ""
    if isinstance(value, bool):
        value = "是" if value else "否"
    if isinstance(value, (int, float)):
        return '<c r="%s" s="%d"><v>%s</v></c>' % (ref, style, repr(value) if isinstance(value, float) else value)
    text = escape(str(value))
    return ('<c r="%s" s="%d" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>'
            % (ref, style, text))


def _sheet_xml(rows: Sequence[Sequence[Any]], widths: Sequence[int]) -> str:
    cols = ""
    if widths:
        cols = "<cols>" + "".join(
            '<col min="%d" max="%d" width="%d" customWidth="1"/>' % (i + 1, i + 1, max(6, w))
            for i, w in enumerate(widths)
        ) + "</cols>"
    body = []
    for r, row in enumerate(rows):
        cells = []
        for c, value in enumerate(row):
            style = 1 if r == 0 else 2
            cells.append(_cell("%s%d" % (_col_name(c), r + 1), _fmt(value), style))
        body.append('<row r="%d">%s</row>' % (r + 1, "".join(cells)))
    pane = ('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" '
            'activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>')
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            + pane + cols + "<sheetData>" + "".join(body) + "</sheetData></worksheet>")


def build_xlsx(tables: List[Dict[str, Any]]) -> bytes:
    buffer = io.BytesIO()
    sheet_count = len(tables)
    overrides = "\n".join(
        '<Override PartName="/xl/worksheets/sheet%d.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' % (i + 1)
        for i in range(sheet_count)
    )
    workbook = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>']
    for i, table in enumerate(tables):
        workbook.append('<sheet name="%s" sheetId="%d" r:id="rId%d"/>'
                        % (escape(table["name"]), i + 1, i + 1))
    workbook.append("</sheets></workbook>")

    rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">']
    for i in range(sheet_count):
        rels.append('<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/'
                    '2006/relationships/worksheet" Target="worksheets/sheet%d.xml"/>' % (i + 1, i + 1))
    rels.append('<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/'
                '2006/relationships/styles" Target="styles.xml"/>' % (sheet_count + 1))
    rels.append("</Relationships>")

    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", _CONTENT_TYPES.format(sheets=overrides))
        zf.writestr("_rels/.rels", _ROOT_RELS)
        zf.writestr("xl/workbook.xml", "".join(workbook))
        zf.writestr("xl/_rels/workbook.xml.rels", "".join(rels))
        zf.writestr("xl/styles.xml", _STYLES)
        for i, table in enumerate(tables):
            zf.writestr("xl/worksheets/sheet%d.xml" % (i + 1),
                        _sheet_xml(table["rows"], table.get("widths") or []))
    return buffer.getvalue()


def build_csv_zip(tables: List[Dict[str, Any]]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for table in tables:
            lines = []
            for row in table["rows"]:
                cells = []
                for value in row:
                    text = "" if value is None else str(_fmt(value))
                    text = _clean_html(text).replace("\r", " ").replace("\n", " ")
                    if any(ch in text for ch in [",", '"', "\n"]):
                        text = '"' + text.replace('"', '""') + '"'
                    cells.append(text)
                lines.append(",".join(cells))
            # 加 BOM，Excel 直接双击打开不会乱码
            zf.writestr(table["name"] + ".csv", "\ufeff" + "\r\n".join(lines))
    return buffer.getvalue()


def safe_filename(text: str, suffix: str) -> str:
    base = re.sub(r'[\\/:*?"<>|\s]+', "_", (text or "智学网学习数据")).strip("_") or "智学网学习数据"
    return "%s_%s%s" % (base, __import__("time").strftime("%Y%m%d"), suffix)
