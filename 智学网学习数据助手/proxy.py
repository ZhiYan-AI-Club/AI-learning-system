# -*- coding: utf-8 -*-
"""把智学网官网「代理」到本机，让用户直接在**官网自己的页面**登录，登录状态自动被本机收下。

为什么这么做：
    智学网的登录涉及图形验证码 / 滑块 / 单点跳转，交给官网页面自己处理最省事、最不容易失效。
    但浏览器出于安全不允许网页跨站点读取 Cookie，而且关键的 JSESSIONID 是 HttpOnly 的，
    连 JS 都读不到。所以换个思路——**让登录请求经过我们自己**：

    浏览器 → http://127.0.0.1:8765/p/login.html
        → 本服务带着自己的 Cookie 罐去请求 https://www.zhixue.com/login.html
        → 官网返回的 Set-Cookie 被本服务收进罐子（HttpOnly 也无所谓，罐子在服务端）
        → 页面里指向 www.zhixue.com 的地址改写成 127.0.0.1，保证登录全程走本服务
    用户在代理出来的官网页面上正常登录 → 登录态留在本机的罐子里 → 直接用这个罐子调数据接口。

注意：这里不解析、不保存密码。密码由官网页面自己加密后提交，本服务只做透明转发。
"""

from __future__ import annotations

import http.client
import json
import re
import ssl
import threading
import time
import urllib.parse
from typing import Any, Dict, List, Optional, Tuple

UPSTREAM_HOST = "www.zhixue.com"
UPSTREAM_PORT = 443
# 单点登录（CAS）在另外两个域名上。第二阶段「拿票据换正式 Cookie」必须经过它，
# 所以它也要一起代理，否则登录永远只停在第一段。
UPSTREAM_SSO = "sso.zhixue.com"
UPSTREAM_CAS = "open.changyan.com"
# CAS 只认白名单里的 service，这里就是官网自己的取值
REAL_SERVICE = "https://www.zhixue.com:443/ssoservice.jsp"
LOCAL_PREFIX = "/p"
# 本地给单点登录留的路径前缀
SSO_PREFIX = "/sso"

# 从浏览器转发给上游时不要带的头（由我们重新构造）
DROP_REQUEST_HEADERS = {
    "host", "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailers", "transfer-encoding", "upgrade", "content-length",
    "accept-encoding", "cookie", "referer", "origin",
}

# 从上游返回给浏览器时不要带的头
DROP_RESPONSE_HEADERS = {
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailers", "transfer-encoding", "upgrade", "content-length",
    "content-encoding", "content-security-policy", "content-security-policy-report-only",
    "strict-transport-security", "set-cookie",
}

TEXTUAL = ("text/html", "application/json", "javascript", "text/plain", "text/css", "xml")


def _parse_set_cookie(value: str) -> Optional[Tuple[str, str]]:
    if not value:
        return None
    first, _, _rest = value.partition(";")
    name, sep, val = first.partition("=")
    name = name.strip()
    if not sep or not name:
        return None
    val = val.strip()
    if val.startswith('"') and val.endswith('"') and len(val) >= 2:
        val = val[1:-1]
    return name, val


class UpstreamProxy:
    """维护一份服务端 Cookie 罐，负责把请求转发到官网并改写响应。"""

    def __init__(self, timeout: int = 30):
        self.timeout = timeout
        # 按域名分开存：三个域名各自的会话互不相通，
        # 混在一起会把 SSO 的会话票据发到业务域名上，导致鉴权失败。
        self.cookies: Dict[str, Dict[str, str]] = {
            UPSTREAM_HOST: {}, UPSTREAM_SSO: {}, UPSTREAM_CAS: {},
        }
        self.lock = threading.Lock()
        self.history: List[Dict[str, Any]] = []
        self.last_status: Optional[int] = None

    # ---------------- Cookie 罐 ----------------
    def cookie_header(self, host: str = UPSTREAM_HOST) -> str:
        with self.lock:
            items = list(self.cookies.get(host, {}).items())
        return "; ".join("%s=%s" % (k, v) for k, v in items)

    def absorb(self, set_cookies: List[str], host: str = UPSTREAM_HOST) -> None:
        with self.lock:
            jar = self.cookies.setdefault(host, {})
            for raw in set_cookies:
                parsed = _parse_set_cookie(raw)
                if not parsed:
                    continue
                name, value = parsed
                lowered = raw.lower()
                if "max-age=0" in lowered or "expires=thu, 01 jan 1970" in lowered:
                    jar.pop(name, None)
                elif value:
                    jar[name] = value

    def cookie_dict(self, host: str = UPSTREAM_HOST) -> Dict[str, str]:
        with self.lock:
            return dict(self.cookies.get(host, {}))

    def has_session_cookie(self) -> bool:
        with self.lock:
            jar = self.cookies.get(UPSTREAM_HOST, {})
            return bool(jar.get("JSESSIONID") or jar.get("tlsysSessionId"))

    # ---------------- 转发 ----------------
    def forward(self, method: str, path: str, headers: Dict[str, str],
                body: Optional[bytes],
                host: str = UPSTREAM_HOST) -> Tuple[int, List[Tuple[str, str]], bytes]:
        upstream_headers = {}
        for key, value in headers.items():
            if key.lower() in DROP_REQUEST_HEADERS:
                continue
            upstream_headers[key] = value
        upstream_headers["Host"] = host
        upstream_headers["Accept-Encoding"] = "identity"
        upstream_headers["Referer"] = "https://%s/" % host
        upstream_headers["Origin"] = "https://%s" % host
        cookie = self.cookie_header(host)
        if cookie:
            upstream_headers["Cookie"] = cookie

        context = ssl.create_default_context()
        conn = http.client.HTTPSConnection(host, UPSTREAM_PORT,
                                           timeout=self.timeout, context=context)
        try:
            conn.request(method, path, body=body, headers=upstream_headers)
            resp = conn.getresponse()
            payload = resp.read() or b""
            status = resp.status
            pairs = resp.getheaders()
        except Exception as exc:  # 网络层错误
            self._record(path, 0, str(exc))
            raise
        finally:
            conn.close()

        set_cookies = [v for k, v in pairs if k.lower() == "set-cookie"]
        if set_cookies:
            self.absorb(set_cookies, host)
        self._record(path, status, "")
        return status, pairs, payload

    def _record(self, path: str, status: int, error: str) -> None:
        self.last_status = status
        self.history.append({"t": time.strftime("%H:%M:%S"), "path": path,
                             "status": status, "error": error})
        del self.history[:-40]

    def clear(self) -> None:
        with self.lock:
            for jar in self.cookies.values():
                jar.clear()
            self.history.clear()


# --------------------------------------------------------------------------
# 改写响应
# --------------------------------------------------------------------------
def rewrite_location(value: str, local_base: str) -> str:
    """把上游的跳转地址映射回本机。

    单点登录会带着 CAS 返回的结果跳到 www.zhixue.com，所以这里统一按
    「哪个上游域名 → 本地哪个前缀」来映射，不能只顾 www。

    注意上游有的地址带显式端口（https://www.zhixue.com:443/htm-vessel）。
    如果只剥掉域名、不剥掉 :443，会拼出 http://localhost:8768:443/htm-vessel
    这种非法地址，浏览器直接报 ERR_INVALID_REDIRECT。
    """
    if not value:
        return value
    for host, prefix in ((UPSTREAM_HOST, ""), (UPSTREAM_SSO, SSO_PREFIX),
                         (UPSTREAM_CAS, SSO_PREFIX)):
        for scheme in ("https://", "http://", "//"):
            for port in (":443", ":80", ""):
                origin = scheme + host + port
                if value.startswith(origin):
                    rest = value[len(origin):]
                    # 必须留在路径分隔符上，否则 www.zhixue.com:4430 之类会被误伤
                    if rest and not rest.startswith("/"):
                        continue
                    return local_base + prefix + rest
    if value.startswith("/") and not value.startswith("//"):
        return local_base + value
    return value


def valid_redirect(url: str) -> bool:
    """判断拼出来的跳转地址是否合法。

    典型事故：http://localhost:8768:443/htm-vessel —— 两个冒号，
    浏览器只会报 ERR_INVALID_REDIRECT，用户看到的就是白屏。
    这里用标准解析兜一层，宁可放弃跳转也不发出坏地址。
    """
    if not url or url.startswith("//"):
        return False
    try:
        parts = urllib.parse.urlsplit(url)
    except ValueError:
        return False
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return False
    try:
        if parts.port is not None and not (0 < parts.port < 65536):
            return False
    except ValueError:  # 端口非法（比如 "8768:443"）
        return False
    return True


def split_sso_path(path: str) -> Tuple[str, str]:
    """把本地 /sso/xxx 拆成 (上游域名, 上游路径)。

    /sso/sso_alpha/...  → sso.zhixue.com/sso_alpha/...
    /sso/sso/...        → open.changyan.com/sso/...
    其它                 → sso.zhixue.com/<原样>
    """
    rest = path[len(SSO_PREFIX):] or "/"
    if rest.startswith("/sso/") or rest == "/sso":
        return UPSTREAM_CAS, rest
    return UPSTREAM_SSO, rest


# CAS 的参数名里凡是「回调地址」都要还原成线上地址
_SERVICE_KEYS = ("service", "loginRedirectUrl", "serviceUrl", "customLogoutUrl")


def restore_service(path: str, local_base: str) -> str:
    """把请求里的本地回调地址换回线上地址。

    为什么要多这一步：
        CAS 只允许白名单里的 service，也就是
            https://www.zhixue.com:443/ssoservice.jsp
        而我们为了让「换票」这一步的 Set-Cookie 落进服务端罐子，
        必须让浏览器把票据 POST 到本机 /ssoservice.jsp。
        两边冲突，所以：**浏览器看到的是本机地址，发到 CAS 前再还原成线上地址**。
        票据在 CAS 那边绑定的是线上 service，因此换票仍然有效。
    """
    if not path or "?" not in path:
        return path

    head, _sep, query = path.partition("?")
    # 先把整段参数解开再判断：回调地址通常是整体编码过的
    # （service=http%3A%2F%2Flocalhost%3A8768%2Fssoservice.jsp），
    # 按明文匹配 local_base 会一个都匹配不到。
    try:
        plain = urllib.parse.unquote(query)
    except Exception:
        return path
    if local_base not in plain:
        return path

    restored = []
    for chunk in plain.split("&"):
        key, eq, value = chunk.partition("=")
        if eq and key in _SERVICE_KEYS and local_base in value:
            value = value.replace(local_base, "https://" + UPSTREAM_HOST + ":443")
            # 外层是 query，内层 URL 要再编码一次
            restored.append(key + "=" + urllib.parse.quote(value, safe=""))
        elif eq:
            restored.append(key + "=" + urllib.parse.quote(value, safe=""))
        else:
            restored.append(key)
    return head + "?" + "&".join(restored)


def looks_like_json(text: str) -> bool:
    """智学网常把 JSON 声明成 text/plain，只能看内容判断。"""
    head = text.lstrip()[:1]
    if head not in ("{", "["):
        return False
    tail = text.rstrip()[-1:]
    return tail in ("}", "]")


# 注入到登录页最前面的脚本。
#
# 为什么要这么做：
#   官网登录页有一段自动跳转逻辑（第 165-169 行）：
#       var isJump = getCookie('isJump')
#       if (isJump == '' || isJump != 'true') {
#         document.cookie = 'isJump=true'
#         window.location.href = ssoAcUrl + '?service=' + encodeURIComponent(location.href)
#       }
#   而 ssoAcUrl 的取值是（第 158 行）：
#       if (theUrl.indexOf('localhost') > -1) ssoAcUrl = '//test-open.changyan.com/sso/ac'
#       else                                   ssoAcUrl = '//open.changyan.com/sso/ac'
#
#   我们把登录页代理到 localhost 后，这段逻辑会：
#     1. 因为地址里有 localhost，跳去**测试环境**的 SSO
#     2. 测试环境不认 localhost，返回「服务不在白名单中」
#     3. 页面再跳回来 → 无限循环，用户看到的就是「跳转失败 / 白屏」
#
#   预先把这个标记设成 true，页面就不会执行那一次跳转，
#   而是稳稳地停在登录框上等用户输入。
#
# 顺带注入一个探针：登录动作一完成就告诉父窗口，方便本地服务立刻接管。
INJECT_SCRIPT = """<script>
(function () {
  try { document.cookie = 'isJump=true; path=/'; } catch (e) {}
  // 登录接口一返回成功，立刻挂个信号，父页面 2 秒轮询会读到
  var _open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) {
    try {
      if (u && u.indexOf('edition/login') > -1) {
        this.addEventListener('load', function () {
          try {
            var d = JSON.parse(this.responseText);
            if (d && d.result === 'success') {
              window.__ZX_LOCAL_LOGIN_OK__ = true;
              try { document.title = '[已登录] ' + document.title; } catch (e) {}
            }
          } catch (e) {}
        });
      }
    } catch (e) {}
    return _open.apply(this, arguments);
  };
})();
</script>"""


def inject_guard(html: str) -> str:
    """把防跳转脚本插到 <head> 最前面，越早越好。

    只有**真正的 HTML 文档**才注入。cas 的 /ssoservice.jsp 虽然声明成 text/html，
    但正文必须原样是 "success" / "nop"——官网前端就是拿这个字符串判断换票是否成功，
    多插一行脚本会让登录直接判定失败。
    """
    if not html:
        return html
    lowered = html.lower()
    if "<html" not in lowered and "<head" not in lowered and "<body" not in lowered:
        return html
    idx = lowered.find("<head>")
    if idx >= 0:
        return html[:idx + 6] + INJECT_SCRIPT + html[idx + 6:]
    return INJECT_SCRIPT + html


def rewrite_text(text: str, local_base: str, content_type: str = "") -> str:
    """把页面里写死的官网地址换成走本服务的地址。

    大部分 JSON 响应（登录状态、成绩数据）里的官网地址原样保留，
    但 **单点登录的配置** 必须改写，否则登录会半途而废：

        GET /login/getServiceUrl
        -> {"casUrl":"https://sso.zhixue.com/sso_alpha/",
            "serviceUrl":"https://www.zhixue.com:443/ssoservice.jsp"}

    官网登录分两段，第二段「拿 ST 票据去 serviceUrl 换正式 Cookie」用的就是这个
    serviceUrl。如果不改写，浏览器会把票据提交到**真正的** www.zhixue.com，
    登录态就落在浏览器自己的 Cookie 里，我们服务端的罐子永远拿不到，
    结果就是「第一段成功、第二段丢失」。
    """
    ctype = (content_type or "").lower()
    is_json = "json" in ctype or looks_like_json(text)

    if is_json:
        # 只改写单点登录配置里的地址，其余 JSON 原样返回
        if "serviceUrl" in text or "casUrl" in text:
            # 智学网返回的 JSON 里斜杠是转义的（https:\/\/www.zhixue.com），
            # 直接按 "https://" 匹配会一个都匹配不到，所以先还原再匹配。
            text = text.replace("\\/", "/")
            text = text.replace("https://" + UPSTREAM_HOST + ":443", local_base)
            text = text.replace("https://" + UPSTREAM_HOST, local_base)
            text = text.replace("https://" + UPSTREAM_SSO, local_base + SSO_PREFIX)
            text = text.replace("https://" + UPSTREAM_CAS, local_base + SSO_PREFIX)
        return text

    is_html = "html" in ctype or "<html" in text[:2000].lower()
    # 带显式端口的写法要先替换，否则会残留 :443，
    # 拼出 http://localhost:8768:443/... 这种非法地址。
    text = text.replace("https://" + UPSTREAM_HOST + ":443", local_base)
    text = text.replace("//" + UPSTREAM_HOST + ":443", local_base)
    text = text.replace("https://" + UPSTREAM_SSO + ":443", local_base + SSO_PREFIX)
    text = text.replace("//" + UPSTREAM_SSO + ":443", local_base + SSO_PREFIX)
    text = text.replace("https://" + UPSTREAM_CAS + ":443", local_base + SSO_PREFIX)
    text = text.replace("//" + UPSTREAM_CAS + ":443", local_base + SSO_PREFIX)

    text = text.replace("https://" + UPSTREAM_HOST, local_base)
    text = text.replace("//" + UPSTREAM_HOST + "/", local_base + "/")
    text = text.replace("https://" + UPSTREAM_SSO, local_base + SSO_PREFIX)
    text = text.replace("//" + UPSTREAM_SSO + "/", local_base + SSO_PREFIX + "/")
    text = text.replace("https://" + UPSTREAM_CAS, local_base + SSO_PREFIX)
    text = text.replace("//" + UPSTREAM_CAS + "/", local_base + SSO_PREFIX + "/")
    if is_html:
        text = inject_guard(text)
    return text


def looks_textual(content_type: str) -> bool:
    ctype = (content_type or "").lower()
    return any(token in ctype for token in TEXTUAL)


def decoded_body(payload: bytes, content_type: str) -> Tuple[str, str]:
    """返回 (文本, 编码名)。非文本内容返回空文本。"""
    if not payload:
        return "", "utf-8"
    match = re.search(r"charset=([\w\-]+)", content_type or "", re.I)
    encoding = match.group(1) if match else "utf-8"
    try:
        return payload.decode(encoding, "ignore"), encoding
    except LookupError:
        return payload.decode("utf-8", "ignore"), "utf-8"


def should_proxy(subpath: str) -> bool:
    """只代理登录与数据必要的路径，避免把全站都扛下来。"""
    if subpath.startswith(SSO_PREFIX + "/") or subpath == SSO_PREFIX:
        return True  # 单点登录整段都归我们转
    path = subpath.split("?", 1)[0]
    allowed = (
        "/login.html", "/login/", "/loginState/", "/loginSuccess/", "/login",
        "/edition/", "/redirectIndex", "/ssoservice.jsp", "/weakPwdLogin",
        "/tlsysapp", "/favicon.ico", "/htm-vessel", "/htm-container-web",
        "/container/", "/zhixuebao/", "/userBehavior/", "/static/",
        "/edition/code/", "/edition/login", "/common/",
    )
    return any(path == item or path.startswith(item) for item in allowed)
