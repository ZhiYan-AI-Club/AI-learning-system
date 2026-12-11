# -*- coding: utf-8 -*-
"""用一份假数据跑通「读取 → 展示 → 导出」整条链路（不影响真实接口）。"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import exporter

MOCK = {
    "ok": True,
    "collectedAt": "2026-11-21 13:30:00",
    "profile": {
        "role": "student", "roleName": "学生", "name": "张三",
        "school": "某某市第一中学", "grade": "高二", "clazz": "3班",
        "loginName": "13800000000", "code": "20250301", "userId": "u-001",
    },
    "years": [{"name": "2026-2027学年", "begin": "2026-09-01", "end": "2027-08-31"}],
    "exams": [
        {
            "examId": "e1", "examName": "2026学年第一学期期中考试", "examTime": "2026-11-10T09:00:00",
            "academicYearName": "2026-2027学年",
            "total": {"score": 612, "fullScore": 750, "scoreRate": 81.6, "classRank": 7, "gradeRank": 96},
            "rank": {"totalNum": 820, "classRank": 7},
            "subjects": [
                {"subjectId": "p1", "subject": "语文", "score": 118, "fullScore": 150, "scoreRate": 78.7, "classRank": 9},
                {"subjectId": "p2", "subject": "数学", "score": 132, "fullScore": 150, "scoreRate": 88.0, "classRank": 3},
                {"subjectId": "p3", "subject": "英语", "score": 121, "fullScore": 150, "scoreRate": 80.7, "classRank": 6},
                {"subjectId": "p4", "subject": "物理", "score": 78, "fullScore": 100, "scoreRate": 78.0, "classRank": 11},
                {"subjectId": "p5", "subject": "化学", "score": 83, "fullScore": 100, "scoreRate": 83.0, "classRank": 5},
                {"subjectId": "p6", "subject": "生物", "score": 80, "fullScore": 100, "scoreRate": 80.0, "classRank": 8},
            ],
            "papers": [
                {"subjectId": "p1", "subject": "语文",
                 "images": ["https://static.zhixue.com/sheet/p1-1.png",
                            "https://static.zhixue.com/sheet/p1-2.png"],
                 "topics": [{"title": "1", "score": 3, "fullScore": 3, "subTopics": []},
                            {"title": "2", "score": 0, "fullScore": 3, "subTopics": []},
                            {"title": "12", "score": 4, "fullScore": 6, "subTopics": []}],
                 "errors": [{"subject": "语文", "number": "2", "content": "下列词语中加点字的读音全都正确的一项是（  ）",
                             "answer": "B", "standardAnswer": "C", "analysis": "A项“棱角”读 léng；B项“颠簸”读 bǒ；故选 C。",
                             "score": 0, "fullScore": 3, "difficulty": 0.62, "classScoreRate": 71.2}]},
                {"subjectId": "p2", "subject": "数学",
                 "images": ["https://static.zhixue.com/sheet/p2-1.png"],
                 "topics": [{"title": "17", "score": 12, "fullScore": 12, "subTopics": []},
                            {"title": "21", "score": 6, "fullScore": 12,
                             # 同一道题被批改过两次：先给 3 分，改判 6 分
                             "subTopics": [{"score": 3, "markingRecords": [
                                 {"score": 3, "markingTime": "2026-10-20 15:02"},
                                 {"score": 6, "markingTime": "2026-10-21 09:31"}]}]}],
                 "errors": [{"subject": "数学", "number": "21", "content": "已知函数 f(x)=x³-3x²+2，求其在区间 [-1,3] 上的最大值与最小值。",
                             "answer": "最大值为 2，最小值为 -2", "standardAnswer": "最大值为 2，最小值为 -18",
                             "analysis": "先求导 f'(x)=3x²-6x=3x(x-2)，驻点为 0 与 2，代入比较端点值得最小值 -18。",
                             "score": 6, "fullScore": 12, "difficulty": 0.48, "classScoreRate": 44.5}]},
            ],
        },
        {
            "examId": "e2", "examName": "第一次月考", "examTime": "2026-10-08T14:00:00",
            "academicYearName": "2026-2027学年",
            "total": {"score": 588, "fullScore": 750, "scoreRate": 78.4, "classRank": 12, "gradeRank": 154},
            "rank": {"totalNum": 820},
            "subjects": [
                {"subjectId": "p1", "subject": "语文", "score": 110, "fullScore": 150, "scoreRate": 73.3},
                {"subjectId": "p2", "subject": "数学", "score": 125, "fullScore": 150, "scoreRate": 83.3},
                {"subjectId": "p3", "subject": "英语", "score": 116, "fullScore": 150, "scoreRate": 77.3},
                {"subjectId": "p4", "subject": "物理", "score": 72, "fullScore": 100, "scoreRate": 72.0},
                {"subjectId": "p5", "subject": "化学", "score": 85, "fullScore": 100, "scoreRate": 85.0},
                {"subjectId": "p6", "subject": "生物", "score": 80, "fullScore": 100, "scoreRate": 80.0},
            ],
            "papers": [],
        },
        {
            "examId": "e3", "examName": "开学摸底测试", "examTime": "2026-09-02T08:30:00",
            "academicYearName": "2026-2027学年",
            "total": {"score": 560, "fullScore": 750, "scoreRate": 74.7},
            "rank": {},
            "subjects": [{"subjectId": "p1", "subject": "语文", "score": 105, "fullScore": 150, "scoreRate": 70.0}],
            "papers": [],
            "error": "这场考试的成绩还没有发布",
        },
    ],
    "homeworks": [
        {"id": "h1", "title": "《赤壁赋》课文默写", "type": "自由出题", "createTime": "2026-11-18 20:00",
         "endTime": "2026-11-22 22:00", "finished": False},
        {"id": "h2", "title": "圆锥曲线综合练习（20题）", "type": "题库练习", "createTime": "2026-11-17 16:00",
         "endTime": "2026-11-21 23:59", "finished": True},
    ],
}


def main():
    import tempfile
    tables = exporter.build_tables(MOCK)
    print("tables:")
    for t in tables:
        print("  %-6s rows=%d cols=%d" % (t["name"], len(t["rows"]), len(t["rows"][0])))
    xlsx = exporter.build_xlsx(tables)
    out_dir = os.environ.get("ZX_OUT") or tempfile.gettempdir()
    path = os.path.join(out_dir, "智学网示例导出.xlsx")
    with open(path, "wb") as fh:
        fh.write(xlsx)
    print("xlsx bytes:", len(xlsx), "->", path)
    zipped = exporter.build_csv_zip(tables)
    print("csv zip bytes:", len(zipped))
    return MOCK


if __name__ == "__main__":
    main()
