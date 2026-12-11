# -*- coding: utf-8 -*-
"""智学网（zhixue.com）数据客户端。

只用 Python 标准库实现，双击即可运行，不需要安装任何第三方库。

登录方式（全部在本地完成，不经过任何第三方服务器）：
  1. 扫码登录  —— 最省事，用手机智学网 App / 微信扫一扫即可（推荐）
  2. 账号密码  —— 逆向自官网登录页（SSO + RSA/RC4），若官网改版会失效
  3. Cookie    —— 从自己浏览器里复制，最稳定

抓取的数据：
  * 学生信息（姓名、学校、班级、年级）
  * 全部考试列表（按学年分页）
  * 每次考试的各科成绩、总分、班级排名 / 年级排名
  * 单科得分明细（各题得分）
  * 错题本（题目、答案、解析）
  * 作业列表

接口来源参考（公开实现）：
  https://github.com/anwenhu/zhixuewang-python
  https://github.com/immoses648/zhixue_webapi
"""

from __future__ import annotations

import base64
import hashlib
import http.cookiejar
import json
import os
import random
import re
import ssl
import string
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple

BASE_URL = "https://www.zhixue.com"
APP_BASE = "https://mhw.zhixue.com"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)

# 官网登录页 rc4.js 内的固定密钥，用于 /edition/login 接口
RC4_SECRET = b"iflytzhixueweb"


class ZhixueError(Exception):
    """带用户可读中文提示的异常。"""

    def __init__(self, message: str, code: str = "error", detail: str = ""):
        super().__init__(message)
        self.message = message
        self.code = code
        self.detail = detail

    def to_dict(self) -> Dict[str, str]:
        return {"ok": False, "code": self.code, "message": self.message, "detail": self.detail}


# --------------------------------------------------------------------------
# 基础工具
# --------------------------------------------------------------------------
def _rc4_hex(plain: str, key: bytes = RC4_SECRET) -> str:
    s = list(range(256))
    j = 0
    for i in range(256):
        j = (j + s[i] + key[i % len(key)]) % 256
        s[i], s[j] = s[j], s[i]
    out = bytearray()
    i = j = 0
    for ch in plain.encode("utf-8"):
        i = (i + 1) % 256
        j = (j + s[i]) % 256
        s[i], s[j] = s[j], s[i]
        out.append(ch ^ s[(s[i] + s[j]) % 256])
    return out.hex()


def _md5(text: str) -> str:
    return hashlib.md5(text.encode("utf-8")).hexdigest()


def _jsonp_to_json(text: str) -> Optional[Any]:
    text = (text or "").strip()
    if not text:
        return None
    start, end = text.find("("), text.rfind(")")
    if start >= 0 and end > start:
        text = text[start + 1:end]
    text = text.replace("\\", "") if "\\\n" in text else text
    try:
        return json.loads(text)
    except Exception:
        # 官网 jsonp 会把换行转义成 "\<换行>"，需要先还原
        cleaned = re.sub(r"\\\s*\n", " ", text)
        try:
            return json.loads(cleaned)
        except Exception:
            return None


def _rand_device_id() -> str:
    return str(uuid.uuid4())


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        return None


def _build_opener(cookie_jar: http.cookiejar.CookieJar, follow: bool = True):
    handlers = [urllib.request.HTTPCookieProcessor(cookie_jar)]
    handlers.append(urllib.request.HTTPSHandler(context=ssl.create_default_context()))
    if not follow:
        handlers.append(_NoRedirect())
    return urllib.request.build_opener(*handlers)


# --------------------------------------------------------------------------
# 客户端
# --------------------------------------------------------------------------
class ZhixueClient:
    """一个账号对应一个实例。

    collect() 会开线程并发请求，读路径做了并发防护：
    XToken 缓存有锁；CookieJar 自带锁；urllib opener 无共享可变状态。
    登录（login_* / qr_*）仍请在单线程下使用。
    """

    def __init__(self, timeout: int = 25):
        self.timeout = timeout
        self.jar = http.cookiejar.CookieJar()
        self.opener = _build_opener(self.jar)
        self.device_id = _rand_device_id()
        self.role = ""
        self.profile: Dict[str, Any] = {}
        self._token = {"value": "", "time": 0.0}
        # XToken 缓存锁：collect() 开线程并发请求时，"查缓存→取新token→写缓存"要互斥，
        # 否则 N 个线程同时发现缓存过期，就会同时去打 /addon/error/book/index N 次。
        self._token_lock = threading.Lock()
        # collect() 里设置的答题卡图落盘根目录；"" 表示不下载
        self._img_root = ""

    # ---------------- 底层请求 ----------------
    def _cookie(self, name: str) -> str:
        for c in self.jar:
            if c.name == name:
                return c.value or ""
        return ""

    def _request(
        self,
        url: str,
        params: Optional[Dict[str, Any]] = None,
        data: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
        raw: bool = False,
        follow: bool = True,
    ) -> str:
        if params:
            sep = "&" if "?" in url else "?"
            url = url + sep + urllib.parse.urlencode(params, doseq=True)
        body = urllib.parse.urlencode(data, doseq=True).encode("utf-8") if data is not None else None
        hdrs = {
            "User-Agent": UA,
            "Accept": "application/json, text/javascript, text/html, */*; q=0.01",
            "Accept-Language": "zh-CN,zh;q=0.9",
            "Referer": BASE_URL + "/",
            "Origin": BASE_URL,
            "X-Requested-With": "XMLHttpRequest",
        }
        if body is not None:
            hdrs["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
        if headers:
            hdrs.update({k: v for k, v in headers.items() if v is not None})
        req = urllib.request.Request(url, data=body, headers=hdrs)
        opener = self.opener if follow else _build_opener(self.jar, follow=False)
        try:
            resp = opener.open(req, timeout=self.timeout)
            payload = resp.read()
        except urllib.error.HTTPError as exc:
            payload = exc.read() or b""
            if exc.code in (301, 302, 303, 307, 308):
                return payload.decode("utf-8", "ignore")
            raise ZhixueError(
                "智学网返回了错误（HTTP %s），请稍后重试。" % exc.code,
                code="http_%s" % exc.code,
                detail=payload.decode("utf-8", "ignore")[:300],
            )
        except urllib.error.URLError as exc:
            raise ZhixueError(
                "无法连接智学网，请检查网络（是否需要校园网 / 代理）。",
                code="network",
                detail=str(exc.reason),
            )
        except Exception as exc:  # pragma: no cover - 兜底
            raise ZhixueError("网络请求失败：" + str(exc), code="network", detail=str(exc))
        text = payload.decode("utf-8", "ignore")
        return text

    def _api(
        self,
        path: str,
        params: Optional[Dict[str, Any]] = None,
        need_token: bool = True,
        data: Optional[Dict[str, Any]] = None,
        extra_headers: Optional[Dict[str, str]] = None,
        with_xtoken: bool = True,
    ) -> Any:
        headers: Dict[str, str] = {"Referer": BASE_URL + "/zhixuebao/"}
        if need_token:
            headers.update(self.auth_header())
        if extra_headers:
            headers.update(extra_headers)
        # 新版数据接口（/zhixuebao/report/*）必须带 XToken，
        # 不带就是 400 或 -3「必传参数缺失」。
        if with_xtoken and path not in ("/addon/error/book/index",):
            token = self.get_xtoken()
            if token:
                headers["XToken"] = token
        text = self._request(path if path.startswith("http") else BASE_URL + path, params=params,
                             data=data, headers=headers)
        try:
            payload = json.loads(text)
        except Exception:
            raise ZhixueError(
                "智学网返回的数据看不懂，可能登录已失效。",
                code="bad_json",
                detail=text[:300],
            )
        if isinstance(payload, dict) and "errorCode" in payload:
            # 智学网的「成功」既可能是 0，也可能是 200（多数业务接口用 200）。
            # 早先只认 0，导致每一份成功响应都被当失败抛出，
            # 登录明明成功却提示「登录状态已失效」。
            code = payload.get("errorCode")
            if code not in (0, 200, "0", "200", None):
                info = payload.get("errorInfo") or "未知错误"
                if str(code) in ("3002", "-200", "-1"):
                    raise ZhixueError("登录状态已失效，请重新登录。", code="expired", detail=str(info))
                raise ZhixueError("智学网提示：" + str(info), code="api", detail=json.dumps(payload, ensure_ascii=False)[:400])
        return payload

    @staticmethod
    def auth_header(xtoken: str = "") -> Dict[str, str]:
        guid = str(uuid.uuid4())
        ts = str(int(time.time() * 1000))
        token = _md5(guid + ts + "iflytek!@#123student")
        header = {
            "authbizcode": "0001",
            "authguid": guid,
            "authtimestamp": ts,
            "authtoken": token,
        }
        if xtoken:
            header["XToken"] = xtoken
        return header

    def get_xtoken(self, force: bool = False) -> str:
        """取新版接口必须的 XToken。

        来源是 /addon/error/book/index（官网新前端就是从这儿拿的），
        不是 /container/app/token/getToken —— 后者现在固定返回
        3002「未登录或登录失效」，拿不到东西。

        这个 token 是 JWT，带 exp，所以缓存 6 分钟就重新取一次。
        """
        with self._token_lock:
            now = time.time()
            if not force and self._token["value"] and now - self._token["time"] < 360:
                return self._token["value"]
            payload = self._api("/addon/error/book/index", need_token=True, with_xtoken=False,
                                extra_headers={"Referer": BASE_URL + "/htm-vessel/"})
            token = (payload or {}).get("result")
            if not isinstance(token, str) or not token:
                raise ZhixueError(
                    "获取访问令牌失败（XToken），登录可能已失效，请重新登录。",
                    code="token",
                    detail=json.dumps(payload, ensure_ascii=False)[:300],
                )
            self._token = {"value": token, "time": now}
            return token

    def signed_headers(self) -> Dict[str, str]:
        header = self.auth_header(self.get_xtoken())
        return header

    # ---------------- 登录：扫码 ----------------
    def qr_create(self) -> Dict[str, str]:
        """申请一个登录二维码。返回 codeId 与要编码进二维码的 URL。"""
        text = self._request(
            BASE_URL + "/edition/code/create",
            data={"deviceId": self.device_id},
            headers={"Referer": BASE_URL + "/login.html", "X-Requested-With": "XMLHttpRequest"},
        )
        payload = _jsonp_to_json(text) or {}
        if payload.get("result") != "success":
            raise ZhixueError(
                "无法生成登录二维码，请改用账号密码登录。" + (payload.get("message") or ""),
                code="qr_create",
                detail=text[:300],
            )
        data = payload.get("data") or {}
        code_id = data.get("codeId") or ""
        home_index = data.get("homeIndex") or "/htm-vessel"
        redirect_url = BASE_URL + home_index
        login_url = "%s/edition/code/login?deviceId=%s&codeId=%s&from=zhixue_web_login&redirectUrl=%s" % (
            BASE_URL, self.device_id, code_id, redirect_url,
        )
        # 官网把这段 URL 再 Base64 后放进二维码
        qr_text = base64.b64encode(login_url.encode("utf-8")).decode("ascii")
        return {
            "codeId": code_id,
            "qrText": qr_text,
            "loginUrl": login_url,
            "expireSeconds": "180",
        }

    def qr_status(self, code_id: str) -> Dict[str, Any]:
        text = self._request(
            BASE_URL + "/edition/code/status",
            data={"deviceId": self.device_id, "codeId": code_id},
            headers={"Referer": BASE_URL + "/login.html", "X-Requested-With": "XMLHttpRequest"},
        )
        payload = _jsonp_to_json(text) or {}
        data = (payload.get("data") or {}) if payload.get("result") == "success" else {}
        status = data.get("status")
        # 0 已失效；1 未扫码/待确认；2 登录成功；3 锁定；4 引流
        mapping = {0: "expired", 1: "waiting", 2: "success", 3: "locked", 4: "redirect"}
        return {
            "raw": status,
            "state": mapping.get(status, "waiting" if status is None else "unknown"),
            "userId": data.get("userId"),
            "ticket": data.get("ticket"),
        }

    def finish_qr_login(self, code_id: str) -> Dict[str, Any]:
        """扫码确认后，用同一会话拉取用户资料完成登录。"""
        try:
            self._request(BASE_URL + "/redirectIndex", headers={"Referer": BASE_URL + "/login.html"})
        except ZhixueError:
            pass
        return self._finish_login()

    # ---------------- 登录：账号密码 ----------------
    def login_password(self, account: str, password: str) -> Dict[str, Any]:
        """账号密码登录。

        走的就是智学网官网登录页自己用的那个接口：
            POST /edition/login?from=web_login
            loginName=<账号>
            password=<密码 RC4 加密后的十六进制>
            description=encrypt
        密码用官网 rc4.js 里的固定密钥加密，本地完成，不发送明文。
        """
        account = (account or "").strip()
        if not account or not password:
            raise ZhixueError("账号和密码都要填哦。", code="input")

        # 先访问登录页，拿到必需的会话 Cookie（JSESSIONID / tlsysSessionId）
        self._request(BASE_URL + "/login.html", headers={"Referer": BASE_URL + "/"})

        payload = {
            "loginName": account,
            "password": _rc4_hex(password),
            "description": "encrypt",
        }
        text = self._request(
            BASE_URL + "/edition/login",
            params={"from": "web_login"},
            data=payload,
            headers={"Referer": BASE_URL + "/login.html", "X-Requested-With": "XMLHttpRequest"},
        )
        try:
            result = json.loads(text)
        except Exception:
            raise ZhixueError("登录接口返回异常，请稍后重试或改用扫码登录。",
                              code="login_bad_json", detail=text[:300])

        message = str(result.get("message") or "")
        if result.get("result") != "success":
            raise ZhixueError(_friendly_login_error(message), code="login_failed", detail=message)

        # 登录成功后补完单点登录，把身份写进 zhixue.com 的会话
        self._post_login(result)
        return self._finish_login()

    def _post_login(self, result: Dict[str, Any]) -> None:
        data = result.get("data") or {}
        user_id = data.get("userId") or ""
        try:
            self._request(BASE_URL + "/loginSuccess/", data={"userId": user_id},
                          headers={"Referer": BASE_URL + "/login.html"})
        except ZhixueError:
            pass
        for path in ("/loginState/", "/redirectIndex"):
            try:
                self._request(BASE_URL + path, headers={"Referer": BASE_URL + "/login.html"})
            except ZhixueError:
                pass

    def _finish_login(self) -> Dict[str, Any]:
        self.profile = self.fetch_profile()
        self.role = self.profile.get("role") or ""
        return self.profile

    # ---------------- 登录：Cookie ----------------
    def login_cookie(self, cookie_text: str) -> Dict[str, Any]:
        cookies = parse_cookie_string(cookie_text)
        if not cookies:
            raise ZhixueError(
                "没能从这段内容里识别出 Cookie，请确认复制的是完整的一行 Cookie。",
                code="cookie_empty",
            )
        if not (cookies.get("loginUserName") or cookies.get("JSESSIONID") or cookies.get("tlsysSessionId")):
            raise ZhixueError(
                "Cookie 里缺少关键字段（loginUserName / JSESSIONID），请重新复制。",
                code="cookie_missing",
            )
        for name, value in cookies.items():
            for domain in (".zhixue.com", "www.zhixue.com", "mhw.zhixue.com", "sso.zhixue.com"):
                self.jar.set_cookie(http.cookiejar.Cookie(
                    version=0, name=name, value=value, port=None, port_specified=False,
                    domain=domain, domain_specified=domain.startswith("."),
                    domain_initial_dot=domain.startswith("."), path="/", path_specified=True,
                    secure=True, expires=None, discard=True, comment=None, comment_url=None,
                    rest={"HttpOnly": None}, rfc2109=False,
                ))
        # uname 是官网自己维护的登录账号字段
        if cookies.get("loginUserName") and not cookies.get("uname"):
            uname = base64.b64encode(cookies["loginUserName"].encode("utf-8")).decode("ascii")
            self.jar.set_cookie(http.cookiejar.Cookie(
                version=0, name="uname", value=uname, port=None, port_specified=False,
                domain="www.zhixue.com", domain_specified=False, domain_initial_dot=False,
                path="/", path_specified=True, secure=True, expires=None, discard=True,
                comment=None, comment_url=None, rest={"HttpOnly": None}, rfc2109=False,
            ))
        self.profile = self.fetch_profile()
        self.role = self.profile.get("role") or ""
        return self.profile

    # ---------------- 账号信息 ----------------
    def fetch_profile(self) -> Dict[str, Any]:
        payload = self._api("/container/getCurrentUser", need_token=False)
        result = (payload or {}).get("result")
        if not isinstance(result, dict):
            raise ZhixueError(
                "登录状态无效或已过期，请重新登录。",
                code="not_logged_in",
                detail=json.dumps(payload, ensure_ascii=False)[:300],
            )
        role = result.get("role") or "student"
        info: Dict[str, Any] = {
            "role": role,
            "roleName": {"student": "学生", "teacher": "老师", "parent": "家长"}.get(role, role),
            "userId": result.get("id") or result.get("userId") or "",
            "name": result.get("name") or "",
            "avatar": result.get("avatar") or "",
            "school": "",
            "grade": "",
            "clazz": "",
            "loginName": self._cookie("loginUserName") or result.get("loginName") or "",
        }
        if role == "student":
            try:
                student = self._api("/container/container/student/account/", need_token=False).get("student") or {}
                clazz = student.get("clazz") or {}
                division = clazz.get("division") or {}
                grade = division.get("grade") or {}
                phase = grade.get("phase") or {}
                info.update({
                    "userId": student.get("id") or info["userId"],
                    "name": student.get("name") or info["name"],
                    "avatar": student.get("avatar") or info["avatar"],
                    "school": (division.get("school") or {}).get("name") or "",
                    "grade": grade.get("name") or "",
                    "phase": phase.get("name") or "",
                    "clazz": clazz.get("name") or "",
                    "code": student.get("code") or "",
                })
            except ZhixueError:
                pass
        return info

    # ---------------- 考试列表（新版接口） ----------------
    def all_exams(self, progress: Optional[Callable[[str], None]] = None) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
        """拉全部考试。

        注意：旧版那两个接口已经下线（服务器直接 400）——
            /zhixuebao/base/common/academicYear
            /zhixuebao/report/exam/getUserExamList
        新版改用 /zhixuebao/report/getPageExamList，不再按学年分段。
        """
        exams: List[Dict[str, Any]] = []
        seen = set()
        page = 1
        while page <= 40:
            payload = self._api(
                "/zhixuebao/report/getPageExamList",
                params={"pageIndex": page, "pageSize": 50},
            )
            result = (payload or {}).get("result") or {}
            rows = result.get("examInfoList") or []
            for row in rows:
                exam_id = row.get("examId") or ""
                if not exam_id or exam_id in seen:
                    continue
                seen.add(exam_id)
                exams.append({
                    "examId": exam_id,
                    "examName": row.get("examName") or "",
                    "examTime": _ts(row.get("examCreateDateTime")),
                    "examType": row.get("examType") or "",
                    "isFinal": bool(row.get("isFinal")),
                    "totalScore": _num(row.get("score")),
                    "standardTotalScore": _num(row.get("standardTotalScore")),
                    "academicYearName": "",
                    "academicYearBegin": "",
                    "academicYearEnd": "",
                })
            if progress and rows:
                progress("已读取 %d 场考试" % len(exams))
            if not result.get("hasNextPage") or not rows:
                break
            page += 1
        exams.sort(key=lambda e: (e.get("examTime") or ""), reverse=True)
        return exams, []

    # ---------------- 成绩 ----------------
    def exam_report(self, exam_id: str) -> Dict[str, Any]:
        payload = self._api("/zhixuebao/report/exam/getReportMain", params={"examId": exam_id})
        return (payload or {}).get("result") or {}

    def exam_mark(self, exam: Dict[str, Any]) -> Dict[str, Any]:
        """返回 {"subjects":[{name,score,fullScore,rank}], "total":{...}, "rank":{...}}"""
        report = self.exam_report(exam["examId"])
        subjects = []
        for paper in report.get("paperList") or []:
            subjects.append({
                "subjectId": paper.get("paperId") or "",
                "subject": paper.get("subjectName") or "",
                "subjectCode": paper.get("subjectCode") or "",
                "score": _num(paper.get("userScore")),
                "fullScore": _num(paper.get("standardScore")),
                "classRank": _num(paper.get("classRank")),
                "gradeRank": _num(paper.get("gradeRank")),
                "scoreRate": _rate(paper.get("userScore"), paper.get("standardScore")),
            })
        total = report.get("totalScore") or {}
        # 单科考试（周练/单元测）没有 totalScore 字段，只有 paperList 里那一科，
        # 直接取总分就会得到 0。这种情况用各科分数累加顶上。
        if not total and subjects:
            sum_score = sum(s["score"] for s in subjects)
            sum_full = sum(s["fullScore"] for s in subjects)
            total = {
                "userScore": sum_score,
                "standardScore": sum_full,
                "subjectName": "总分",
            }
        result = {
            "subjects": subjects,
            "total": {
                "score": _num(total.get("userScore")),
                "fullScore": _num(total.get("standardScore")),
                "classRank": _num(total.get("classRank")),
                "gradeRank": _num(total.get("gradeRank")),
                "scoreRate": _rate(total.get("userScore"), total.get("standardScore")),
            },
        }
        # 排名/人数：直接名次接口多数学校关掉了，用 getLevelTrend 的等级与人数
        try:
            rank = self.exam_rank(exam["examId"])
            result["rank"] = rank
            result["total"]["totalNum"] = rank.get("totalNum") or 0
            result["total"]["gradeTotalNum"] = rank.get("gradeTotalNum") or 0
            result["total"]["classLevel"] = (rank.get("class") or {}).get("level") or ""
            result["total"]["gradeLevel"] = (rank.get("grade") or {}).get("level") or ""
            result["total"]["levelTitle"] = (rank.get("grade") or {}).get("title") or ""
            if not result["total"]["classRank"]:
                result["total"]["classRank"] = rank.get("classRank")
            if not result["total"]["gradeRank"]:
                result["total"]["gradeRank"] = rank.get("gradeRank")
        except ZhixueError:
            result["rank"] = {}
        return result

    def exam_rank(self, exam_id: str, begin: str = "", end: str = "", paper_id: str = "") -> Dict[str, Any]:
        """班级/年级的参考人数与等级。

        直接名次接口（getScoreGap / getScoreDistribution）多数学校是关掉的，
        会返回 1111「没有权限访问」。但 getLevelTrend 一定给：
            list[0] = 班级维度（tag.code == 'clazz'）
            list[1] = 年级维度（tag.code == 'grade'）
        每块里有 totalNum（参考人数）、level（A/B/C 等）、title（评价）。
        """
        rank: Dict[str, Any] = {}
        try:
            payload = self._api("/zhixuebao/report/exam/getLevelTrend", params={"examId": exam_id})
            blocks = ((payload or {}).get("result") or {}).get("list") or []
            for block in blocks:
                tag = (block.get("tag") or {}).get("code") or ""
                data_list = block.get("dataList") or []
                entry: Dict[str, Any] = {
                    "totalNum": int(_num(block.get("totalNum")) or 0),
                    "level": "",
                    "title": block.get("title") or "",
                }
                for d in data_list:
                    if d.get("id") == exam_id or not entry.get("level"):
                        entry["level"] = d.get("level") or ""
                        entry["dateDisp"] = d.get("dateDisp") or ""
                        if d.get("id") == exam_id:
                            break
                if tag == "clazz":
                    rank["class"] = entry
                    rank["totalNum"] = entry["totalNum"]
                elif tag == "grade":
                    rank["grade"] = entry
                    rank["gradeTotalNum"] = entry["totalNum"]
        except ZhixueError:
            pass
        return rank

    def answer_sheet(self, exam_id: str, paper_id: str) -> Dict[str, Any]:
        """单科原卷（答题卡图）+ 逐题得分明细。

        这个接口一次给三样东西，以前只用了第三样的一半：

            result["sheetImages"]  答题卡/原卷图片 URL 数组  ← 过程证据，必须留下
            result["sheetDatas"]   JSON 字符串
              .userAnswerRecordDTO.answerRecordDetails[]:
                dispTitle / score / standardScore        题目、得分、满分
                subTopics[].score                        小问得分
                subTopics[].teacherMarkingRecords[]      逐次批改记录（同一题批过几次、每次几分）
        """
        payload = self._api("/zhixuebao/report/checksheet/", params={"examId": exam_id, "paperId": paper_id})
        result = (payload or {}).get("result")
        if not isinstance(result, dict):
            return {"images": [], "topics": []}
        images: List[str] = []
        try:
            raw_images = json.loads(result.get("sheetImages") or "[]")
            if isinstance(raw_images, list):
                images = [str(u) for u in raw_images if u]
        except Exception:
            images = []
        topics = []
        try:
            datas = json.loads(result.get("sheetDatas") or "{}")
            details = ((datas.get("userAnswerRecordDTO") or {}).get("answerRecordDetails")) or []
            for item in details:
                sub_topics = []
                for sub in (item.get("subTopics") or []):
                    marking = []
                    for rec in (sub.get("teacherMarkingRecords") or []):
                        marking.append({
                            "score": _num(rec.get("score")),
                            # 毫秒时间戳 → 可读时间；批改过几次是"同一处反复扣分"的直接证据
                            "markingTime": _ts(rec.get("markingTime")),
                        })
                    sub_topics.append({
                        "score": _num(sub.get("score")),
                        "markingRecords": marking,
                    })
                topics.append({
                    "title": item.get("dispTitle") or "",
                    "score": _num(item.get("score")),
                    "fullScore": _num(item.get("standardScore")),
                    "subTopics": sub_topics,
                })
        except Exception:
            pass
        return {"images": images, "topics": topics}

    def error_book(self, exam_id: str, paper_id: str) -> List[Dict[str, Any]]:
        try:
            payload = self._api("/zhixuebao/report/paper/getLostTopicAndAnalysis",
                                params={"examId": exam_id, "paperId": paper_id})
        except ZhixueError:
            return []
        result = (payload or {}).get("result")
        if not isinstance(result, dict):
            return []
        topics = []
        for item in ((result.get("wrongTopicAnalysis") or {}).get("topicList") or []):
            topics.append({
                "subject": item.get("paperName") or "",
                "number": item.get("disTitleNumber") or "",
                "content": item.get("contentHtml") or "",
                "answer": item.get("answerHtml") or "",
                "analysis": item.get("analysisHtml") or "",
                "standardAnswer": item.get("standardAnswer") or "",
                "score": _num(item.get("score")),
                "fullScore": _num(item.get("standardScore")),
                "difficulty": _num(item.get("difficultyValue")),
                "classScoreRate": _num(item.get("classScoreRate")),
            })
        return topics

    # ---------------- 作业 ----------------
    def homeworks(self, progress: Optional[Callable[[str], None]] = None) -> List[Dict[str, Any]]:
        """作业列表（官网「成绩报告 → 作业报告」用的那套接口）。

        三个坑，缺一个就 0 条：
          1. 走 www.zhixue.com 的 /zhixuebao/report/exam/getUserExamList，不是 mhw
          2. 必须带 reportType=homework
          3. **绝对不能带 startSchoolYear / endSchoolYear** —— 带了服务端直接返回空

        页面上选了学年后也有数据，是因为它把学年塞进了 getUserExamList 之外的
        前置查询；这里不传学年反而能拿到全部。
        """
        rows: List[Dict[str, Any]] = []
        seen = set()
        page = 1
        while page <= 40:
            payload = self._api(
                "/zhixuebao/report/exam/getUserExamList",
                params={
                    "reportType": "homework",
                    "pageIndex": page,
                    "pageSize": 50,
                    "searchName": "",
                    "subjectCode": "",
                },
            )
            result = (payload or {}).get("result") or {}
            batch = result.get("examList") or []
            for item in batch:
                exam_id = item.get("examId") or ""
                if not exam_id or exam_id in seen:
                    continue
                seen.add(exam_id)
                rows.append({
                    "examId": exam_id,
                    "title": item.get("examName") or "",
                    "examType": item.get("examType") or "homework",
                    "publishTime": _ts(item.get("examCreateDateTime")),
                    "score": _num(item.get("score")),
                    "fullScore": _num(item.get("standardTotalScore")),
                    "hasReport": bool(item.get("hasExamReport")),
                })
            if progress and batch:
                progress("已读取 %d 条作业" % len(rows))
            if not result.get("hasNextPage") or not batch:
                break
            page += 1
        rows.sort(key=lambda h: (h.get("publishTime") or ""), reverse=True)
        return rows

    def homework_detail(self, exam_id: str) -> Dict[str, Any]:
        """单条作业：各科得分 + 逐题作答。

        作业和考试共用 checksheet，逐题数据在
        sheetDatas.userAnswerRecordDTO.answerRecordDetails 里。
        """
        detail: Dict[str, Any] = {"examId": exam_id, "subjects": [], "scores": {}, "topics": []}
        try:
            main = self._api("/zhixuebao/report/exam/getReportMain",
                             params={"examId": exam_id, "reportType": "homework"})
        except ZhixueError:
            return detail
        papers = ((main or {}).get("result") or {}).get("paperList") or []
        for paper in papers:
            subject = paper.get("subjectName") or paper.get("title") or ""
            pid = paper.get("paperId") or ""
            score = _num(paper.get("userScore"))
            full = _num(paper.get("standardScore"))
            detail["subjects"].append({
                "subject": subject,
                "subjectCode": paper.get("subjectCode") or "",
                "paperId": pid,
                "score": score,
                "fullScore": full,
            })
            detail["scores"][subject] = score
            if not pid:
                continue
            try:
                sheet = self._api("/zhixuebao/report/checksheet/",
                                   params={"examId": exam_id, "paperId": pid,
                                           "reportType": "homework"})
            except ZhixueError:
                continue
            result = (sheet or {}).get("result") or {}
            try:
                datas = json.loads(result.get("sheetDatas") or "{}")
            except Exception:
                datas = {}
            records = ((datas.get("userAnswerRecordDTO") or {}).get("answerRecordDetails")) or []
            for item in records:
                detail["topics"].append({
                    "subject": subject,
                    "subjectCode": item.get("subjectCode") or "",
                    "number": item.get("topicNumber") or item.get("dispTitle") or "",
                    "dispTitle": item.get("dispTitle") or "",
                    "answer": item.get("answer") or "",
                    "correct": item.get("isCorrect"),
                    "score": _num(item.get("score")),
                    "fullScore": _num(item.get("standardScore")),
                    "topicTypeId": item.get("topicTypeId") or "",
                })
        return detail

    # ---------------- 一次性抓完整份数据 ----------------
    # ---------------- 答题卡图下载 ----------------
    def _download_image(self, url: str, path: str) -> str:
        """下载一张答题卡图到本地，成功返回本地路径，失败返回空串。

        图床是带签名的 OSS 直链，实测签名约 40 分钟过期：
            https://zhixue-sc.oss-cn-hangzhou.aliyuncs.com/...?Expires=...&Signature=...
        GET + UA 即可取到（HEAD 反而 403）。所以必须**在抓取的当场**下载，
        隔天再拿 JSON 里的 URL 已经是 403。失败不抛异常——图丢了不该影响整批数据。
        """
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with self.opener.open(req, timeout=self.timeout) as resp:
                body = resp.read()
            if not body:
                return ""
            os.makedirs(os.path.dirname(path), exist_ok=True)
            # 已存在且大小一致就跳过（断点续抓友好）
            if os.path.exists(path) and os.path.getsize(path) == len(body):
                return path
            with open(path, "wb") as fh:
                fh.write(body)
            return path
        except Exception:
            return ""

    # ---------------- 并发抓取的工作函数 ----------------
    def _exam_record(self, exam: Dict[str, Any]) -> Dict[str, Any]:
        """线程池工作函数：单场考试的成绩主体。

        异常就地记为 record["error"]，绝不让单个失败打断整批。
        """
        record = dict(exam)
        try:
            record.update(self.exam_mark(exam))
        except ZhixueError as exc:
            record["error"] = exc.message
        except Exception as exc:  # pragma: no cover
            record["error"] = str(exc)
        return record

    def _paper_detail(self, exam_id: str, paper: Dict[str, Any], with_errors: bool) -> None:
        """线程池工作函数：单科逐题得分 + 答题卡图 + 错题本，直接写进 paper。

        答题卡图是"学生的过程"本身。URL 是约 40 分钟过期的签名直链，
        所以只要开了下载就在这里当场落盘（imagesLocal），
        URL 原样保留在 images 里，下游下载失败还有据可查。
        """
        try:
            sheet = self.answer_sheet(exam_id, paper["subjectId"])
            paper["topics"] = sheet.get("topics") or []
            paper["images"] = sheet.get("images") or []
        except Exception:
            paper["topics"] = []
            paper["images"] = []
        if self._img_root and paper.get("images"):
            local = []
            for idx, url in enumerate(paper["images"]):
                path = os.path.join(
                    self._img_root,
                    "%s_%d.jpg" % (paper.get("subjectId") or "paper", idx + 1))
                saved = self._download_image(url, path)
                if saved:
                    local.append(saved)
            paper["imagesLocal"] = local
        if with_errors:
            try:
                paper["errors"] = self.error_book(exam_id, paper["subjectId"])
            except Exception:
                paper["errors"] = []

    def _homework_record(self, hw: Dict[str, Any]) -> Dict[str, Any]:
        """线程池工作函数：单条作业详情。异常就地记为 error。"""
        record = dict(hw)
        try:
            record.update(self.homework_detail(hw["examId"]))
        except ZhixueError as exc:
            record["error"] = exc.message
        except Exception as exc:  # pragma: no cover
            record["error"] = str(exc)
        return record

    # ---------------- 一次性抓完整份数据（有限并发） ----------------
    def collect(
        self,
        with_subjects: bool = True,
        with_errors: bool = True,
        limit: int = 0,
        progress: Optional[Callable[[Dict[str, Any]], None]] = None,
        workers: int = 3,
        download_images: bool = True,
    ) -> Dict[str, Any]:
        """整份抓取。

        为什么不再串行：一场考试要发 2 + 科目数×2 个请求，
        几十场考试就是几百个请求排队，纯串行要几分钟。
        现在按 workers（默认 3，上限 6）并发；档位太高容易触发平台风控，
        所以默认值取「官网自己加载一份成绩报告时的并发量」量级。
        """
        def emit(stage: str, message: str, **extra: Any) -> None:
            if progress:
                payload = {"stage": stage, "message": message}
                payload.update(extra)
                progress(payload)

        try:
            workers = max(1, min(int(workers), 6))
        except (TypeError, ValueError):
            workers = 3

        emit("profile", "正在读取个人信息…")
        if not self.profile:
            self.profile = self.fetch_profile()
        emit("exams", "正在读取考试列表…")
        exams, years = self.all_exams(progress=lambda m: emit("exams", m))
        if limit and limit > 0:
            exams = exams[:limit]
        emit("exams", "共 %d 场考试，开 %d 线并发读取…" % (len(exams), workers),
             total=len(exams))

        # 答题卡图落盘目录：data/<姓名>/，图必须当场下载（签名直链约 40 分钟过期）
        self._img_root = ""
        if download_images:
            safe = re.sub(r'[\\/:*?"<>|\s]+', "_",
                          (self.profile.get("name") or "student").strip()) or "student"
            self._img_root = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                          "data", safe)

        # 并发下"完成顺序"不再等于"提交顺序"，
        # 所以统一用计数器发进度，结果按提交时的序号归位，保证输出顺序稳定。
        counter = {"done": 0}
        clock = threading.Lock()

        def tick(stage: str, what: str, total: int, name: str = "") -> None:
            with clock:
                counter["done"] += 1
                n = counter["done"]
            suffix = ("：%s" % name) if name else ""
            emit(stage, "（%d/%d）%s%s" % (n, total, what, suffix), current=n, total=total)

        detailed: List[Dict[str, Any]] = []
        with ThreadPoolExecutor(max_workers=workers) as pool:
            # 第一阶段：每场考试的成绩主体（各科分 + 总分 + 排名）
            slot: Dict[int, Dict[str, Any]] = {}
            futs = {pool.submit(self._exam_record, exam): i for i, exam in enumerate(exams)}
            for fut in as_completed(futs):
                i = futs[fut]
                slot[i] = fut.result()
                tick("marks", "读取成绩", len(exams), slot[i].get("examName") or "")
            detailed = [slot[i] for i in sorted(slot)]

            # 第二阶段：逐科明细（逐题得分 + 答题卡 + 错题本）
            # 把所有 (考试, 科目) 摊平成一张任务表再统一并发，
            # 避免"某一场考试科目特别多"时线程空闲。
            if with_subjects:
                paper_tasks: List[Tuple[int, int, Dict[str, Any]]] = []
                for i, record in enumerate(detailed):
                    papers: List[Dict[str, Any]] = []
                    for j, subject in enumerate(record.get("subjects") or []):
                        paper: Dict[str, Any] = dict(subject)
                        papers.append(paper)
                        paper_tasks.append((i, j, paper))
                    record["papers"] = papers
                if paper_tasks:
                    pfuts = {}
                    for (pi, _pj, paper) in paper_tasks:
                        fut = pool.submit(self._paper_detail, exams[pi]["examId"], paper, with_errors)
                        pfuts[fut] = (pi, paper)
                    for fut in as_completed(pfuts):
                        pi, paper = pfuts[fut]
                        fut.result()
                        tick("marks", "读取明细", len(paper_tasks),
                             "%s·%s" % (exams[pi].get("examName") or "", paper.get("subject") or ""))

        # 第三阶段：作业
        emit("homework", "正在读取作业列表…")
        homework_rows = self.homeworks(progress=lambda m: emit("homework", m))
        homeworks: List[Dict[str, Any]] = []
        if homework_rows:
            counter["done"] = 0
            with ThreadPoolExecutor(max_workers=workers) as pool:
                hslot: Dict[int, Dict[str, Any]] = {}
                hfuts = {pool.submit(self._homework_record, hw): i
                         for i, hw in enumerate(homework_rows)}
                for fut in as_completed(hfuts):
                    i = hfuts[fut]
                    hslot[i] = fut.result()
                    tick("homework", "读取作业", len(homework_rows), hslot[i].get("title") or "")
            homeworks = [hslot[i] for i in sorted(hslot)]
        emit("done", "全部读取完成")
        return {
            "ok": True,
            "profile": self.profile,
            "years": years,
            "exams": detailed,
            "homeworks": homeworks,
            "collectedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        }


def _friendly_login_error(message: str) -> str:
    """把智学网返回的英文/生硬提示翻成小白看得懂的话。"""
    msg = (message or "").strip()
    table = {
        "账号或密码错误，请点击登录遇到问题解决": "账号或密码不正确，请检查后重试（初始密码通常是 111111）。",
        "账号或密码错误": "账号或密码不正确，请检查后重试。",
        "needValidName": "这个账号是学生账号，需要额外验证真实姓名，请改用「手机扫码」登录。",
        "riskPassword": "你的密码太弱，智学网要求先改密码，请到官网改完再来。",
        "riskAccount": "账号存在异常登录风险，请到官网验证身份后再来。",
        "freezeAccount": "账号被冻结了，请到官网按提示解冻。",
        "redirectAccount": "这个账号已被引导到其它登录入口，请改用「手机扫码」登录。",
    }
    if msg in table:
        return table[msg]
    low = msg.lower()
    if "password" in low and "error" in low:
        return "账号或密码不正确，请检查后重试。"
    if "captcha" in low or "验证码" in msg:
        return "需要输入验证码，请改用「手机扫码」登录。"
    if not msg:
        return "登录失败，请稍后重试，或改用「手机扫码」登录。"
    return "登录失败：" + msg + "（如反复失败，请改用「手机扫码」登录）"


# --------------------------------------------------------------------------
# 小工具
# --------------------------------------------------------------------------
def _num(value: Any) -> float:
    try:
        if value in (None, "", "-", "--"):
            return 0.0
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _rate(score: Any, full: Any) -> float:
    s, f = _num(score), _num(full)
    if not f:
        return 0.0
    return round(s / f * 100, 1)


def _ts(value: Any) -> str:
    try:
        ts = float(value)
    except (TypeError, ValueError):
        return ""
    if ts > 1e12:
        ts = ts / 1000.0
    return time.strftime("%Y-%m-%d %H:%M", time.localtime(ts))


def parse_cookie_string(text: str) -> Dict[str, str]:
    """把浏览器复制的 Cookie 串解析成字典（兼容 'a=1; b=2' 与 'a=1\\nb=2'）。"""
    cookies: Dict[str, str] = {}
    if not text:
        return cookies
    text = text.strip()
    if text.lower().startswith("cookie:"):
        text = text[7:]
    for chunk in re.split(r"[;\n\r]+", text):
        if not chunk or "=" not in chunk:
            continue
        name, _, value = chunk.partition("=")
        name = name.strip()
        value = value.strip().strip('"')
        if name and name.lower() not in ("path", "domain", "expires", "max-age", "samesite", "secure",
                                         "httponly", "priority"):
            cookies[name] = value
    return cookies
