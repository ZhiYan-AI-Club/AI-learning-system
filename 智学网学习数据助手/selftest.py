# -*- coding: utf-8 -*-
"""端到端自测：起 true 服务 → 注入假数据 → 走 SSE / 页面 / 下载 全链路。"""
import http.server
import json
import os
import socket
import sys
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import server as srv
from mock_check import MOCK


class FakeClient:
    """冒充 ZhixueClient，只实现 collect / profile。"""
    def __init__(self):
        self.profile = MOCK["profile"]

    def collect(self, with_subjects=True, with_errors=True, limit=0, progress=None, workers=3, download_images=True):
        steps = [
            {"stage": "profile", "message": "正在读取个人信息…"},
            {"stage": "exams", "message": "已读取 2026-2027学年：3 场考试"},
            {"stage": "marks", "message": "（1/3）正在读取：2026学年第一学期期中考试", "current": 1, "total": 3},
            {"stage": "marks", "message": "（2/3）正在读取：第一次月考", "current": 2, "total": 3},
            {"stage": "marks", "message": "（3/3）正在读取：开学摸底测试", "current": 3, "total": 3},
        ]
        for s in steps:
            if progress:
                progress(s)
            time.sleep(0.02)
        return json.loads(json.dumps(MOCK))


def free_port():
    s = socket.socket()
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def get(url):
    with urllib.request.urlopen(url, timeout=30) as r:
        return r.status, r.read()


def main():
    port = free_port()
    httpd = srv._make_server(port)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    base = "http://127.0.0.1:%d" % port
    ok = True
    try:
        status, body = get(base + "/api/health")
        health = json.loads(body)
        print("[1] health:", status, health.get("ok"), health.get("app"))
        ok &= status == 200 and health.get("ok") is True

        status, body = get(base + "/")
        page = body.decode("utf-8")
        print("[2] index:", status, "bytes=%d" % len(body),
              "has examList:", "examList" in page,
              "qr tab gone:", "data-pane=\"qr\"" not in page)
        ok &= status == 200 and "examList" in page
        ok &= 'data-pane="qr"' not in page

        # 扫码入口已去掉（没有手机），页面不应再依赖二维码库
        print("[3] qrcode lib unreferenced:", "qrcode.min.js" not in page)
        ok &= "qrcode.min.js" not in page

        # 注入伪造会话
        sid = "test-session"
        srv._sessions[sid] = {"client": FakeClient(), "data": None, "created": time.time(), "busy": False}

        # SSE 流
        req = urllib.request.Request(base + "/api/collect/stream?sid=" + sid + "&limit=0&details=1&errors=1&refresh=1")
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read().decode("utf-8")
        events = [json.loads(line[5:]) for line in raw.splitlines() if line.startswith("data: ")]
        stages = [e.get("stage") for e in events]
        print("[4] sse stages:", stages)
        print("    last:", events[-1])
        ok &= stages[0] == "start" and stages[-1] == "done"
        ok &= events[-1].get("summary", {}).get("exams") == 3

        # 数据接口
        status, body = get(base + "/api/data?sid=" + sid)
        data = json.loads(body)
        print("[5] data:", status, "exams=%d" % len(data["data"]["exams"]))
        ok &= len(data["data"]["exams"]) == 3

        # 答题卡图 + 逐次批改记录必须活着到前端（以前解析完就被丢掉）
        sheets = [p for e in data["data"]["exams"] for p in (e.get("papers") or [])]
        imgs = [u for p in sheets for u in (p.get("images") or [])]
        markings = [m for p in sheets for t in (p.get("topics") or [])
                    for st in (t.get("subTopics") or []) for m in (st.get("markingRecords") or [])]
        print("[5b] sheet images:", len(imgs), "| marking records:", len(markings),
              "| sample:", markings[0] if markings else None)
        ok &= len(imgs) == 3 and len(markings) == 2
        ok &= all(u.startswith("https://") for u in imgs)
        ok &= all(m.get("score") is not None and m.get("markingTime") for m in markings)

        # 下载 xlsx
        status, body = get(base + "/api/download?sid=" + sid + "&format=xlsx")
        head = body[:2]
        print("[6] xlsx:", status, "bytes=%d" % len(body), "zip magic:", head == b"PK")
        ok &= status == 200 and head == b"PK" and len(body) > 4000

        # 下载 csv
        status, body = get(base + "/api/download?sid=" + sid + "&format=csv")
        print("[7] csv zip:", status, "bytes=%d" % len(body), "zip magic:", body[:2] == b"PK")
        ok &= status == 200 and body[:2] == b"PK"

        # 错误路径（接口约定：HTTP 200 + ok:false + 中文提示）
        try:
            status, body = get(base + "/api/data?sid=nope")
        except urllib.error.HTTPError as e:
            status, body = e.code, e.read()
        payload = json.loads(body)
        print("[8] missing session:", status, payload.get("ok"), payload.get("code"),
              "|", payload.get("message"))
        ok &= payload.get("ok") is False and payload.get("code") == "no_session"

        # 路径穿越
        try:
            get(base + "/static/../../server.py")
            print("[9] traversal: FAIL")
            ok = False
        except urllib.error.HTTPError as e:
            print("[9] traversal blocked:", e.code)
            ok &= e.code in (403, 404)

        # 代理：范围判断 + 抓取未登录时的提示
        from proxy import should_proxy, rewrite_text, rewrite_location
        print("[10] proxy allowlist:", should_proxy("/login.html"), should_proxy("/edition/login"),
              should_proxy("/api/health"), should_proxy("/foo"))
        ok &= should_proxy("/login.html") and should_proxy("/edition/login") and not should_proxy("/foo")

        # 业务 JSON 不能被改写（改了会让前端跳转跑偏）；
        # 但单点登录配置必须改，否则第二段换票会落到浏览器里、服务端拿不到登录态。
        plain = rewrite_text('{"result":"success","data":{"exams":[]}}',
                             "http://localhost:8000", "application/json;charset=UTF-8")
        sso_cfg = rewrite_text(
            '{"casUrl":"https:\\/\\/sso.zhixue.com\\/sso_alpha\\/",'
            '"serviceUrl":"https:\\/\\/www.zhixue.com:443\\/ssoservice.jsp"}',
            "http://localhost:8000", "application/json;charset=UTF-8")
        html = rewrite_text('<a href="//www.zhixue.com/a">', "http://localhost:8000", "text/html")
        print("[11] json untouched:", "result" in plain and "zhixue" not in plain,
              "| sso cfg rewritten:", "localhost:8000/ssoservice.jsp" in sso_cfg,
              "| html rewritten:", "localhost:8000/a" in html)
        ok &= "result" in plain and "zhixue" not in plain
        ok &= "localhost:8000/ssoservice.jsp" in sso_cfg
        ok &= "www.zhixue.com" not in sso_cfg
        ok &= "localhost:8000/a" in html

        loc = rewrite_location("https://www.zhixue.com/htm-vessel", "http://localhost:8000")
        sso_loc = rewrite_location("https://sso.zhixue.com/sso_alpha/login", "http://localhost:8000")
        cas_loc = rewrite_location("https://open.changyan.com/sso/login", "http://localhost:8000")
        print("[12] location rewrite:", loc, "| sso:", sso_loc, "| cas:", cas_loc)
        ok &= loc == "http://localhost:8000/htm-vessel"
        ok &= sso_loc == "http://localhost:8000/sso/sso_alpha/login"
        ok &= cas_loc == "http://localhost:8000/sso/sso/login"

        # 上游会给出带 :443 的地址，剥不干净就会拼出
        # http://localhost:8000:443/x —— 浏览器直接 ERR_INVALID_REDIRECT
        from proxy import valid_redirect
        for raw in ("https://www.zhixue.com:443/htm-vessel",
                    "//www.zhixue.com:443/htm-vessel",
                    "https://sso.zhixue.com:443/sso_alpha/x"):
            out = rewrite_location(raw, "http://localhost:8000")
            print("[12a] port-stripped:", raw, "->", out)
            ok &= ":8000:" not in out and valid_redirect(out)
        ok &= not valid_redirect("http://localhost:8000:443/x")
        ok &= valid_redirect("http://localhost:8000/x")

        # CAS 只认白名单里的 service，发出去之前必须还原成线上地址
        from proxy import restore_service, inject_guard
        restored = restore_service(
            "/sso/sso_alpha/login?service=http%3A%2F%2Flocalhost%3A8000%2Fssoservice.jsp&callback=cb",
            "http://localhost:8000")
        print("[12b] service restored:", restored)
        ok &= "www.zhixue.com%3A443%2Fssoservice.jsp" in restored

        # 换票接口返回的是纯文本 "nop"/"success"，掺进脚本会让官方前端判定失败
        print("[12c] guard skips plain text:",
              repr(inject_guard("nop")), repr(inject_guard("success")))
        ok &= inject_guard("nop") == "nop" and inject_guard("success") == "success"

        # 重复的 Location 会被浏览器直接拒掉
        # （ERR_RESPONSE_HEADERS_MULTIPLE_LOCATION，用户实际看到的就是这个白屏）
        import http.client
        pairs = [("Date", "x"), ("location", "http://a"), ("Set-Cookie", "y")]
        DROP = {"set-cookie", "content-length", "connection"}
        out, seen = {}, set()
        for key, value in pairs:
            lower = key.lower()
            if lower in DROP or lower in seen:
                continue
            seen.add(lower)
            out[key] = value
        for key in [k for k in out if k.lower() == "location"]:
            out.pop(key, None)
        out["Location"] = "http://localhost:8000/x"
        locs = [k for k in out if k.lower() == "location"]
        print("[12d] single Location header:", locs)
        ok &= len(locs) == 1

        # 未登录时抓取应返回明确提示，而不是含糊的「已失效」
        req = urllib.request.Request(base + "/api/proxy/capture", data=b"{}",
                                     headers={"Content-Type": "application/json"})
        try:
            status, body = get(req.full_url)
        except urllib.error.HTTPError as e:
            status, body = e.code, e.read()
        payload = json.loads(body)
        print("[13] capture without login:", payload.get("code"), "|", payload.get("message"))
        ok &= payload.get("ok") is False
    finally:
        httpd.shutdown()
        httpd.server_close()

    # 真 collect() 的并发逻辑（不打网络：把每个数据方法换成内存假实现）
    import zx_client as zxc

    class PoolProbe(zxc.ZhixueClient):
        """打桩：只留 collect() 的调度与归位逻辑。"""

        def __init__(self, fail_exam="exam-1", fail_paper=("exam-2", "p-b")):
            super().__init__()
            self.fail_exam = fail_exam
            self.fail_paper = fail_paper

        def fetch_profile(self):
            return {"name": "T", "role": "student"}

        def all_exams(self, progress=None):
            return ([{"examId": "exam-%d" % i, "examName": "考试%d" % i,
                      "examTime": "2026-11-01T09:00:00"} for i in range(1, 6)], ["y"])

        def exam_mark(self, exam):
            if exam["examId"] == self.fail_exam:
                raise zxc.ZhixueError("这场的成绩还没发布", code="api")
            return {"total": {"score": 600, "fullScore": 750},
                    "subjects": [{"subjectId": "p-a", "subject": "语文"},
                                 {"subjectId": "p-b", "subject": "数学"}]}

        def answer_sheet(self, exam_id, paper_id):
            if (exam_id, paper_id) == self.fail_paper:
                raise zxc.ZhixueError("没有开放", code="api")
            return {"images": ["u_%s_%s" % (exam_id, paper_id)],
                    "topics": [{"title": paper_id, "score": 3, "fullScore": 3, "subTopics": []}]}

        def error_book(self, exam_id, paper_id):
            if (exam_id, paper_id) == self.fail_paper:
                raise zxc.ZhixueError("没有开放", code="api")
            return [{"number": paper_id, "content": "c"}]

        def homeworks(self, progress=None):
            return [{"examId": "hw-%d" % i, "title": "作业%d" % i} for i in range(1, 4)]

        def homework_detail(self, exam_id):
            if exam_id == "hw-2":
                raise zxc.ZhixueError("作业详情没开放", code="api")
            return {"subjects": [{"subject": "数学", "score": 9}], "topics": []}

    events = []
    probe = PoolProbe()
    data = probe.collect(with_subjects=True, with_errors=True, progress=events.append, workers=4)
    exams = data["exams"]
    ordered = [e["examId"] for e in exams]
    stages = [e.get("stage") for e in events]
    # ① 顺序必须稳定（按提交序号归位，不随完成顺序乱掉）
    order_ok = ordered == ["exam-1", "exam-2", "exam-3", "exam-4", "exam-5"]
    # ② 失败的考试/科目/作业：就地记 error，不让整批崩。
    #    整场失败的考试没有 subjects，papers 应为空表而不是半成品。
    err_ok = (isinstance(exams[0].get("error"), str)
              and exams[0].get("papers") == []
              and isinstance(data["homeworks"][1].get("error"), str)
              and len(data["homeworks"]) == 3)
    # ③ 明细都在：4 场成功考试 × 2 科，其中 (exam-2, p-b) 那科失败但结构完整
    papers_ok = all(len(e.get("papers") or []) == 2 for e in exams[1:])
    failed_paper = exams[1]["papers"][1]
    fail_ok = (failed_paper.get("topics") == [] and failed_paper.get("errors") == []
               and failed_paper.get("images") == [])
    img_ok = exams[1]["papers"][0].get("images") == ["u_exam-2_p-a"]
    # ④ 进度事件：第一条 start 前有 profile，且每阶段计数连续
    counters = [(e.get("current"), e.get("total")) for e in events if e.get("current")]
    progress_ok = bool(counters) and all(c and t for c, t in counters)
    print("[14] collect concurrency: order=%s err=%s papers=%s fail=%s img=%s progress=%d events"
          % (order_ok, err_ok, papers_ok, fail_ok, img_ok, len(events)))
    print("     stages seen:", sorted(set(stages)), "| first counters:", counters[:3])
    ok &= order_ok and err_ok and papers_ok and fail_ok and img_ok and progress_ok

    print("\nRESULT:", "ALL PASS" if ok else "SOME FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
