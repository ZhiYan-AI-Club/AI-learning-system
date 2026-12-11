# -*- coding: utf-8 -*-
"""本地网站服务：把智学网数据抓取包装成一个的网页。

启动方式：双击「启动.bat」，或命令行执行  python server.py
浏览器会自动打开 http://127.0.0.1:8765

所有数据只经过你自己的电脑：
  浏览器  <->  本机 127.0.0.1  <->  智学网
没有后端服务器，没有数据库，退出即清空。
"""

from __future__ import annotations

import json
import mimetypes
import os
import queue
import re
import socket
import sys
import threading
import time
import traceback
import urllib.parse
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, Optional

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import exporter  # noqa: E402
import proxy  # noqa: E402
from zx_client import ZhixueClient, ZhixueError  # noqa: E402

STATIC_DIR = os.path.join(HERE, "static")
HOST = "127.0.0.1"
DEFAULT_PORT = 8765
APP_NAME = "智学网学习数据助手"

_sessions: Dict[str, Dict[str, Any]] = {}
_sessions_lock = threading.Lock()
SESSION_TTL = 6 * 3600
# 浏览器端的会话 Cookie 名。登录状态靠它记住，刷新页面 / 重开标签都不会掉。
SESSION_COOKIE = "zx_sid"

# 让用户直接在官网页面上登录用的代理（全局一份，独立浏览器会话）
_proxy: Optional[proxy.UpstreamProxy] = None
_proxy_lock = threading.Lock()


def esc_html(text: str) -> str:
    return (str(text).replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace('"', "&quot;"))


def get_proxy() -> proxy.UpstreamProxy:
    global _proxy
    with _proxy_lock:
        if _proxy is None:
            _proxy = proxy.UpstreamProxy()
        return _proxy


def _new_session(client: ZhixueClient) -> str:
    sid = uuid.uuid4().hex
    with _sessions_lock:
        _sessions[sid] = {"client": client, "data": None, "created": time.time(), "busy": False}
    _gc_sessions()
    return sid


def _get_session(sid: str) -> Dict[str, Any]:
    with _sessions_lock:
        item = _sessions.get(sid)
    if not item:
        raise ZhixueError("页面会话已过期，请重新登录。", code="no_session")
    return item


def _sid_from_cookie(cookie_header: str) -> str:
    """从浏览器带上来的 Cookie 里取会话号。"""
    for chunk in (cookie_header or "").split(";"):
        name, sep, value = chunk.strip().partition("=")
        if sep and name == SESSION_COOKIE:
            return value.strip()
    return ""


def _gc_sessions() -> None:
    now = time.time()
    with _sessions_lock:
        for sid in [k for k, v in _sessions.items() if now - v["created"] > SESSION_TTL]:
            _sessions.pop(sid, None)


class Handler(BaseHTTPRequestHandler):
    server_version = "ZhixueHelper/1.0"
    protocol_version = "HTTP/1.1"

    # ---------------- 基础输出 ----------------
    def _send(self, code: int, body: bytes, content_type: str, extra: Optional[Dict[str, str]] = None,
              nosniff: bool = True) -> None:
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        # 本服务自己的页面/接口一律禁止嗅探；但代理过来的单点登录响应例外，
        # 原因见 _proxy_request 里的说明。
        if nosniff:
            self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _json(self, payload: Any, code: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self._send(code, body, "application/json; charset=utf-8")

    def _error(self, exc: Exception, code: int = 200) -> None:
        if isinstance(exc, ZhixueError):
            self._json(exc.to_dict(), code)
        else:
            self._json({"ok": False, "code": "internal", "message": "程序出错了：" + str(exc),
                        "detail": traceback.format_exc()[-1200:]}, code)

    def log_message(self, fmt: str, *args: Any) -> None:  # 安静一点
        if "--verbose" in sys.argv:
            sys.stderr.write("[%s] %s\n" % (time.strftime("%H:%M:%S"), fmt % args))

    # ---------------- 请求体 ----------------
    def handle_one_request(self) -> None:
        # 每条请求都要清掉上一次的 body 缓存。
        # keep-alive 下同一个 Handler 实例会连续处理多条请求，
        # 不清的话第 2 个 POST 会拿到第 1 个的 body，真正的体反而留在缓冲区里。
        self._raw_body = None
        try:
            super().handle_one_request()
        except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError):
            # 浏览器刷新 / 关标签 / 切页面时，客户端会直接掐断 keep-alive 连接。
            # 这不是错误，但 socketserver 会把它当异常打成一大段 traceback，
            # 用户看到黑窗口里刷出一堆报错会以为程序崩了 —— 静默关掉这条连接即可。
            self.close_connection = True

    def _read_body(self) -> bytes:
        """把请求体整段读掉，并缓存下来。

        HTTP/1.1 会复用同一条连接（keep-alive）。如果某个 POST 处理函数没把
        请求体读干净，剩下的字节会留在缓冲区里，被当成**下一条请求的请求行**，
        日志里就会出现 `Unsupported method ('{}GET')` 这种 501，
        紧接着前端那次真正的请求就失败了。
        所以凡是 POST 一律先把体读完，谁需要谁再自己解析。
        """
        if getattr(self, "_raw_body", None) is not None:
            return self._raw_body
        length = int(self.headers.get("Content-Length") or 0)
        self._raw_body = self.rfile.read(length) if length else b""
        return self._raw_body

    def _body(self) -> Dict[str, Any]:
        raw = self._read_body()
        if not raw:
            return {}
        ctype = (self.headers.get("Content-Type") or "").lower()
        try:
            if "application/json" in ctype:
                return json.loads(raw.decode("utf-8"))
            parsed = urllib.parse.parse_qs(raw.decode("utf-8"), keep_blank_values=True)
            return {k: v[0] for k, v in parsed.items()}
        except Exception:
            return {}

    # ---------------- 路由 ----------------
    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)
        try:
            if path in ("/", "/index.html"):
                return self._serve_file(os.path.join(HERE, "index.html"))
            if path.startswith("/static/"):
                target = os.path.normpath(os.path.join(STATIC_DIR, path[len("/static/"):]))
                if not target.startswith(STATIC_DIR):
                    return self._json({"ok": False, "message": "非法路径"}, 403)
                return self._serve_file(target)
            if path == "/api/health":
                return self._json({"ok": True, "app": APP_NAME, "version": "1.0"})
            if path == "/api/session":
                sid = self._resolve_sid((query.get("sid") or [""])[0])
                item = _sessions.get(sid)
                if not item:
                    return self._json({"ok": False, "code": "no_session", "message": "请先登录"})
                return self._json({"ok": True, "profile": item["client"].profile,
                                   "hasData": bool(item["data"])})
            if path == "/api/status":
                return self._status(query)
            if path == "/api/data":
                sid = self._resolve_sid((query.get("sid") or [""])[0])
                item = _get_session(sid)
                if not item.get("data"):
                    return self._json({"ok": False, "code": "no_data", "message": "还没有抓取到数据"})
                return self._json({"ok": True, "data": item["data"]})
            if path == "/api/collect/stream":
                return self._stream(query)
            if path == "/api/download":
                return self._download(query)
            if path == "/api/proxy/state":
                return self._proxy_state()
            if path == "/api/proxy/dump":
                return self._proxy_dump()
            if path == "/api/proxy/capture":
                return self._proxy_capture()
            if path.startswith(proxy.LOCAL_PREFIX + "/") or path == proxy.LOCAL_PREFIX:
                return self._proxy_request("GET")
            if path.startswith(proxy.SSO_PREFIX + "/") or path == proxy.SSO_PREFIX:
                return self._proxy_request("GET")
            # 兜底：根路径下属于智学网的地址也交给代理（登录页 AJAX 用的是绝对路径）
            if proxy.should_proxy(parsed.path + (("?" + parsed.query) if parsed.query else "")):
                return self._proxy_request("GET")
            return self._json({"ok": False, "message": "没有这个接口"}, 404)
        except ZhixueError as exc:
            self._error(exc)
        except Exception as exc:  # pragma: no cover
            self._error(exc)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        try:
            # 先把请求体读干净，避免残留字节污染 keep-alive 连接上的下一个请求。
            self._read_body()
            if path.startswith(proxy.LOCAL_PREFIX + "/") or path == proxy.LOCAL_PREFIX:
                return self._proxy_request("POST")
            if path.startswith(proxy.SSO_PREFIX + "/") or path == proxy.SSO_PREFIX:
                return self._proxy_request("POST")
            if path in ("/api/login/password", "/api/login/cookie", "/api/qr/create",
                        "/api/qr/status", "/api/logout", "/api/proxy/capture",
                        "/api/proxy/load"):
                pass  # 本服务自己的接口，先别交给代理
            elif proxy.should_proxy(path):
                return self._proxy_request("POST")
            if path == "/api/login/password":
                return self._login_password()
            if path == "/api/login/cookie":
                return self._login_cookie()
            if path == "/api/qr/create":
                return self._qr_create()
            if path == "/api/qr/status":
                return self._qr_status()
            if path == "/api/logout":
                return self._logout()
            if path == "/api/proxy/capture":
                return self._proxy_capture()
            if path == "/api/proxy/load":
                return self._proxy_load()
            return self._json({"ok": False, "message": "没有这个接口"}, 404)
        except ZhixueError as exc:
            self._error(exc)
        except Exception as exc:  # pragma: no cover
            self._error(exc)

    # ---------------- 静态文件 ----------------
    def _serve_file(self, path: str) -> None:
        if not os.path.isfile(path):
            return self._json({"ok": False, "message": "文件不存在"}, 404)
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        with open(path, "rb") as fh:
            body = fh.read()
        self._send(200, body, ctype)

    # ---------------- 会话 ----------------
    def _resolve_sid(self, explicit: str = "") -> str:
        """优先用请求里给的 sid；没有就用浏览器 Cookie 里的。

        这样刷新页面、重开标签都能认出已登录状态，不必手动再点一次。
        """
        if explicit and explicit in _sessions:
            return explicit
        return _sid_from_cookie(self.headers.get("Cookie", ""))

    def _send_login(self, sid: str, profile: Dict[str, Any]) -> None:
        """登录成功：把会话号写进浏览器 Cookie，之后刷新页面也能记住。"""
        body = json.dumps({"ok": True, "sid": sid, "profile": profile},
                          ensure_ascii=False).encode("utf-8")
        self._send(200, body, "application/json; charset=utf-8", {
            "Set-Cookie": "%s=%s; Path=/; Max-Age=%d; SameSite=Lax" % (SESSION_COOKIE, sid, SESSION_TTL),
        })

    def _status(self, query: Dict[str, list]) -> None:
        """页面一打开就问一次：我现在算是登录了吗？

        顺序：本机会话 → 代理罐子里已有的登录状态。
        """
        sid = self._resolve_sid((query.get("sid") or [""])[0])
        item = _sessions.get(sid)
        if item:
            return self._json({"ok": True, "loggedIn": True, "sid": sid,
                               "profile": item["client"].profile,
                               "hasData": bool(item.get("data"))})
        upstream = get_proxy()
        self._json({
            "ok": True,
            "loggedIn": False,
            "sid": "",
            "hasData": False,
            "proxyLoggedIn": upstream.has_session_cookie(),
        })

    # ---------------- 代理：在官网页面上登录 ----------------
    def _local_base(self) -> str:
        """对外地址。

        必须用 localhost 而不是 127.0.0.1：智学网单点登录（open.changyan.com）的
        service 白名单里放行了 localhost，但会拒绝 127.0.0.1。用 IP 的话登录页会卡在
        「服务不在白名单中」。
        """
        port = self.server.server_address[1]
        return "http://localhost:%d" % port

    def _proxy_request(self, method: str) -> None:
        """把 /p/xxx、/sso/xxx 或根路径下的 zx 地址透明转发到官网。

        登录页里的 AJAX 用的是绝对路径（如 /container/xxx），所以根路径也要接住，
        否则请求会落到本服务自己的路由上，登录流程就断了。

        单点登录单独走 /sso 前缀，会按路径分发到 sso.zhixue.com 或
        open.changyan.com —— 这两个域名不代理的话，第二段换票根本发不出去。
        """
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        host = proxy.UPSTREAM_HOST
        is_sso = path.startswith(proxy.SSO_PREFIX + "/") or path == proxy.SSO_PREFIX
        if is_sso:
            host, subpath = proxy.split_sso_path(path)
        elif path.startswith(proxy.LOCAL_PREFIX + "/") or path == proxy.LOCAL_PREFIX:
            subpath = path[len(proxy.LOCAL_PREFIX):] or "/"
        else:
            subpath = path or "/"
        if parsed.query:
            subpath += "?" + parsed.query
        # 单点登录的路径（/sso_alpha/...、/sso/...）不在业务白名单里，
        # 但它们已经靠 /sso 前缀判定过了，不能再走 should_proxy 卡一次。
        if not is_sso and not proxy.should_proxy(subpath):
            return self._json({"ok": False, "message": "这个地址不在代理范围内"}, 404)

        raw = self._read_body()
        body = raw if raw else None
        upstream = get_proxy()
        local_base = self._local_base()

        # 发到 CAS 之前，把回调地址从本机还原成线上地址（否则不在白名单里）
        subpath = proxy.restore_service(subpath, local_base)
        if body and local_base.encode() in body:
            body = body.replace(local_base.encode(), ("https://%s:443" % proxy.UPSTREAM_HOST).encode())

        # 换票这一步必须让 Set-Cookie 落进服务端罐子，而不是发给浏览器
        try:
            status, pairs, payload = upstream.forward(method, subpath, dict(self.headers),
                                                      body, host=host)
        except Exception as exc:
            page = ("<!doctype html><meta charset='utf-8'>"
                    "<body style='font-family:sans-serif;padding:40px;line-height:1.9'>"
                    "<h2>连不上智学网</h2><p>请检查网络后再试。</p>"
                    "<p style='color:#888'>%s</p>"
                    "<p><a href='javascript:history.back()'>返回</a></p></body>") % esc_html(str(exc))
            return self._send(502, page.encode("utf-8"), "text/html; charset=utf-8")

        headers = {(k or "").lower(): v for k, v in pairs}
        content_type = headers.get("content-type", "")
        rewritten = proxy.rewrite_location(headers.get("location", ""), local_base) \
            if headers.get("location") else ""
        # 最后一道保险：非法地址宁可丢掉 Location（让页面原地显示内容），
        # 也不要发给浏览器——否则只会得到一个 ERR_INVALID_REDIRECT 白屏。
        if rewritten and not proxy.valid_redirect(rewritten):
            rewritten = ""

        if proxy.looks_textual(content_type) and not rewritten:
            text, encoding = proxy.decoded_body(payload, content_type)
            if text:
                payload = proxy.rewrite_text(text, local_base, content_type).encode(encoding, "ignore")
            elif "charset=" not in content_type:
                content_type = (content_type + "; charset=utf-8") if content_type else "text/html; charset=utf-8"

        # 按小写去重：上游可能用 "location" 这种小写名，
        # 而我们要用 "Location" 覆盖它。直接往 dict 里塞会变成两个同名头，
        # 浏览器会报 ERR_RESPONSE_HEADERS_MULTIPLE_LOCATION 而拒绝跳转。
        out_headers: Dict[str, str] = {}
        seen = set()
        for key, value in pairs:
            lower = key.lower()
            if lower in proxy.DROP_RESPONSE_HEADERS or lower in seen:
                continue
            seen.add(lower)
            out_headers[key] = value
        if rewritten:
            # 先删掉上游原本的 Location（不论大小写），再放我们改写过的这一个
            for key in [k for k in out_headers if k.lower() == "location"]:
                out_headers.pop(key, None)
            out_headers["Location"] = rewritten
            # 跳转后要回到代理里，否则会跳出本机
            status = 302 if status in (301, 303, 307, 308) else status
        # 代理过来的响应一律不带 nosniff。
        #
        # 单点登录的接口（sso_alpha/login、v1/getCaptchaType 等）返回的是 text/plain，
        # 但官网是用 <script src="...&callback=jQuery..."> 这种 JSONP 方式加载的。
        # 一旦声明 nosniff，浏览器就拒绝把 text/plain 当脚本执行，
        # 控制台会报 "Refused to execute script"，结果是 _casUrl 永远为空、
        # 点「登录」完全没有反应。
        self._send(status, payload, content_type or "text/html; charset=utf-8",
                   out_headers, nosniff=False)

    def _proxy_state(self) -> None:
        upstream = get_proxy()
        cookies = upstream.cookie_dict()
        # 有 cookie 不等于登录成功，问一次官网才算数
        logged_in = False
        login_name = cookies.get("loginUserName") or ""
        if upstream.has_session_cookie():
            try:
                status, _pairs, payload = upstream.forward(
                    "GET", "/container/getCurrentUser", dict(self.headers), None)
                data = json.loads(payload.decode("utf-8", "ignore") or "{}")
                result = data.get("result")
                logged_in = isinstance(result, dict) and bool(result.get("role"))
                if logged_in:
                    login_name = result.get("name") or login_name
            except Exception:
                logged_in = False
        self._json({
            "ok": True,
            "hasCookie": upstream.has_session_cookie(),
            "loggedIn": logged_in,
            "loginName": login_name,
            "cookieNames": sorted(cookies.keys()),
            "history": upstream.history[-10:],
        })

    def _proxy_dump(self) -> None:
        """把服务端罐子里的 Cookie 原样导出（调试用，只监听本机）。"""
        self._json({"ok": True, "cookies": get_proxy().cookie_dict()})

    def _proxy_load(self) -> None:
        """导入 Cookie 到服务端罐子（调试用）。"""
        body = self._body()
        jar = body.get("cookies") or {}
        if not isinstance(jar, dict) or not jar:
            raise ZhixueError("要导入的 cookies 不能为空。", code="input")
        upstream = get_proxy()
        with upstream.lock:
            upstream.cookies[proxy.UPSTREAM_HOST].update({str(k): str(v) for k, v in jar.items()})
        self._json({"ok": True, "cookieNames": sorted(upstream.cookie_dict().keys())})

    def _proxy_capture(self) -> None:
        """把代理罐子里的登录状态变成正式会话。

        官网登录其实分两段：
          1) POST /edition/login  —— 校验账号密码，返回成功 + userId
          2) 拿到 SSO 票据 ST，POST /ssoservice.jsp 换成正式 Cookie
        我们的代理只转发了第 1 段，第 2 段原本由页面 JS 完成。
        页面被代理后，JS 里的跳转被我们拦掉了，第 2 段就漏了。
        所以这里补上：用罐子里已有的会话去换票据并落地。

        前端每次轮询 /api/proxy/state 时如果发现已登录会自动调这里，
        所以用户从官网登录回来**不需要点任何按钮**。
        """
        upstream = get_proxy()
        cookies = upstream.cookie_dict()
        if not cookies:
            raise ZhixueError(
                "还没有抓到登录状态。请先点「打开智学网登录页」，在那个窗口里登录成功后再回来。",
                code="no_cookie")

        # 先看看是不是已经真的登录了
        if not self._upstream_logged_in(upstream):
            # 没登录就补一次「票据落地」：拿 SSO 票据换正式 Cookie
            self._finish_sso(upstream)
            if not self._upstream_logged_in(upstream):
                raise ZhixueError(
                    "登录状态还没落地。请回到那个窗口，确认能看到智学网首页，再点一次；"
                    "如果一直不行，请改用「粘贴 Cookie」。",
                    code="not_logged_in")

        self._bind_upstream_client(upstream)

    @staticmethod
    def _upstream_logged_in(upstream: "proxy.UpstreamProxy") -> bool:
        try:
            _s, _p, payload = upstream.forward(
                "GET", "/container/getCurrentUser", {"User-Agent": "Mozilla/5.0"}, None)
            data = json.loads(payload.decode("utf-8", "ignore") or "{}")
            result = data.get("result")
            return isinstance(result, dict) and bool(result.get("role"))
        except Exception:
            return False

    @staticmethod
    def _finish_sso(upstream: "proxy.UpstreamProxy") -> None:
        """收尾：让服务端罐子里的会话彻底落地。

        正常路径下，浏览器会自己走完「换票 → loginSuccess → redirectIndex」，
        而且因为 serviceUrl 已经被改写成走本机，那些 Set-Cookie 全都进了服务端罐子。
        这里只是把最后两步再补一遍，防止某一步被浏览器拦掉（广告拦截 / 扩展）。
        """
        ua = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"}
        try:
            upstream.forward("GET", "/redirectIndex", dict(ua), None)
        except Exception:
            return
        try:
            upstream.forward("POST", "/loginSuccess/",
                             dict(ua, **{"Content-Type": "application/x-www-form-urlencoded"}),
                             b"userId=")
        except Exception:
            pass

    def _bind_upstream_client(self, upstream: "proxy.UpstreamProxy") -> None:
        client = ZhixueClient()
        cookies = upstream.cookie_dict()
        try:
            profile = client.login_cookie("; ".join("%s=%s" % kv for kv in cookies.items()))
        except ZhixueError as exc:
            # 不要把真实原因吞掉换成一句套话：之前这样写，害得
            # 「智学网其实已经返回成功」也被显示成「登录状态还不能用」。
            raise ZhixueError(
                "已经连上智学网，但读取账号信息失败：" + (exc.message or "未知原因"),
                code=exc.code or "not_logged_in",
                detail=exc.detail,
            )
        sid = _new_session(client)
        self._send_login(sid, profile)


    # ---------------- 登录 ----------------
    def _login_password(self) -> None:
        body = self._body()
        client = ZhixueClient()
        profile = client.login_password(body.get("account", ""), body.get("password", ""))
        sid = _new_session(client)
        self._send_login(sid, profile)


    def _login_cookie(self) -> None:
        body = self._body()
        client = ZhixueClient()
        profile = client.login_cookie(body.get("cookie", ""))
        sid = _new_session(client)
        self._send_login(sid, profile)


    def _qr_create(self) -> None:
        client = ZhixueClient()
        info = client.qr_create()
        sid = _new_session(client)
        self._json({"ok": True, "sid": sid, **info})

    def _qr_status(self) -> None:
        body = self._body()
        item = _get_session(self._resolve_sid(body.get("sid", "")))
        client: ZhixueClient = item["client"]
        status = client.qr_status(body.get("codeId", ""))
        if status["state"] == "success":
            profile = client.finish_qr_login(body.get("codeId", ""))
            item["created"] = time.time()
            return self._json({"ok": True, "state": "success", "profile": profile})
        self._json({"ok": True, **status})

    def _logout(self) -> None:
        body = self._body()
        with _sessions_lock:
            _sessions.pop(self._resolve_sid(body.get("sid", "")), None)
        body_bytes = json.dumps({"ok": True}).encode("utf-8")
        self._send(200, body_bytes, "application/json; charset=utf-8", {
            "Set-Cookie": "%s=; Path=/; Max-Age=0; SameSite=Lax" % SESSION_COOKIE,
        })

    # ---------------- 抓取（SSE 进度） ----------------
    def _stream(self, query: Dict[str, list]) -> None:
        sid = self._resolve_sid((query.get("sid") or [""])[0])
        item = _get_session(sid)
        with_data = (query.get("refresh") or ["0"])[0] in ("1", "true")
        client: ZhixueClient = item["client"]
        limit = int((query.get("limit") or ["0"])[0] or 0)
        with_details = (query.get("details") or ["1"])[0] not in ("0", "false")
        errors = (query.get("errors") or ["1"])[0] not in ("0", "false")
        try:
            workers = max(1, min(int((query.get("workers") or ["3"])[0] or 3), 6))
        except ValueError:
            workers = 3

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-transform")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        self.close_connection = True

        def send_event(payload: Dict[str, Any]) -> bool:
            try:
                self.wfile.write(("data: " + json.dumps(payload, ensure_ascii=False) + "\n\n").encode("utf-8"))
                self.wfile.flush()
                return True
            except (BrokenPipeError, ConnectionResetError):
                return False

        if item["data"] and not with_data:
            send_event({"stage": "done", "message": "已使用本次会话的数据", "cached": True})
            return

        if item.get("busy"):
            send_event({"stage": "error", "message": "上一次抓取还在进行，请稍等。"})
            return
        item["busy"] = True
        started = time.time()
        try:
            send_event({"stage": "start", "message": "开始读取，请保持页面打开…"})
            data = client.collect(
                with_subjects=with_details,
                with_errors=errors,
                limit=limit,
                progress=lambda p: send_event(p),
                workers=workers,
                download_images=True,
            )
            item["data"] = data
            seconds = round(time.time() - started)
            send_event({"stage": "done", "message": "读取完成，用时 %d 秒" % seconds, "summary": {
                "exams": len(data.get("exams") or []),
                "homeworks": len(data.get("homeworks") or []),
                "seconds": seconds,
                "workers": workers,
            }})
        except ZhixueError as exc:
            send_event({"stage": "error", "message": exc.message, "detail": exc.detail, "code": exc.code})
        except Exception as exc:  # pragma: no cover
            send_event({"stage": "error", "message": "抓取失败：" + str(exc),
                        "detail": traceback.format_exc()[-900:]})
        finally:
            item["busy"] = False

    # ---------------- 导出 ----------------
    def _download(self, query: Dict[str, list]) -> None:
        sid = self._resolve_sid((query.get("sid") or [""])[0])
        fmt = (query.get("format") or ["xlsx"])[0]
        item = _get_session(sid)
        data = item.get("data")
        if not data:
            raise ZhixueError("还没有抓取到数据，请先点「开始读取」。", code="no_data")
        name = (data.get("profile") or {}).get("name") or "智学网学习数据"
        if fmt == "json":
            # 原始数据原样落盘：给"盘点"用。
            # Excel 是给人看的，JSON 是给脚本读的 —— 盘点要统计字段有没有值，
            # 只有原始结构才做得到（表格里空单元格分不清"没这个字段"和"值是空"）。
            body = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
            filename = exporter.safe_filename(name, ".json")
            ctype = "application/json; charset=utf-8"
        elif fmt == "csv":
            tables = exporter.build_tables(data)
            body = exporter.build_csv_zip(tables)
            filename = exporter.safe_filename(name, "_CSV.zip")
            ctype = "application/zip"
        else:
            tables = exporter.build_tables(data)
            body = exporter.build_xlsx(tables)
            filename = exporter.safe_filename(name, ".xlsx")
            ctype = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        quoted = urllib.parse.quote(filename)
        self._send(200, body, ctype, {
            "Content-Disposition": "attachment; filename=\"data%s\"; filename*=UTF-8''%s"
                                   % (os.path.splitext(filename)[1], quoted),
        })


def _port_free(port: int) -> bool:
    """Windows 上必须用 SO_EXCLUSIVEADDRUSE，否则会和别的程序『共享』端口，
    请求被别的程序接走，页面就会异常。"""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        else:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((HOST, port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def _pick_port(preferred: int = DEFAULT_PORT) -> int:
    candidates = [preferred] + list(range(preferred + 1, preferred + 41))
    for port in candidates:
        if _port_free(port):
            return port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((HOST, 0))
        return sock.getsockname()[1]


def _make_server(port: int) -> ThreadingHTTPServer:
    class _Server(ThreadingHTTPServer):
        allow_reuse_address = False

        def server_bind(self):  # 不设置 SO_REUSEADDR，避免端口被抢占
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1) \
                if hasattr(socket, "SO_EXCLUSIVEADDRUSE") else None
            socket.socket.bind(self.socket, self.server_address)

    return _Server((HOST, port), Handler)


def main() -> None:
    port = _pick_port(DEFAULT_PORT)
    # 用 localhost 打开：智学网单点登录只放行 localhost，不接受 127.0.0.1
    url = "http://localhost:%d/" % port
    server = _make_server(port)
    server.daemon_threads = True
    print("=" * 58)
    print("  %s 已启动" % APP_NAME)
    print("  请在浏览器打开：%s" % url)
    print("  （地址要用 localhost，不要改成 127.0.0.1）")
    print("  关闭这个黑色窗口就会停止运行（数据不会留在电脑里）")
    print("=" * 58)
    if "--no-browser" not in sys.argv:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止。")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
