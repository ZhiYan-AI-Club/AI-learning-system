/*
 * 理论展馆 · 扩展接口示例（默认未加载）
 * 复制本文件或参照它编写完整版扩展；只在本地加载，不发起网络请求。
 * 用法：在 index.html 的 extensions/manifest.js 之前加入本文件的 <script>。
 */
(function () {
  "use strict";
  if (!window.TheoryHall) throw new Error("请先加载 app.js，再加载扩展。");

  window.TheoryHall.registerExtension({
    id: "example-full-version",

    // 新增的词条会立即进入“研究伙伴”的本地匹配。
    // 注意：hints 只按字面规则触发，不调用在线模型，也不生成自由回答。
    glossary: [
      {
        term: "过程证据",
        aliases: ["完成来源", "原始作答过程"],
        read: "保留作答来源、完成条件、提示位置与未知项的本地材料。它让“这一次满分能说明什么”变得可核对。",
        boundary: "记录不完整时保留未知；不能用字迹、分数或提交时间补猜。"
      }
    ],

    // 追加到六间展厅的内容。body 是本地可信 HTML 字符串；
    // mount(container, api) 用于挂接自定义交互，可返回清理函数。
    roomSections: [
      {
        module: "m2",
        id: "m2-full-reading",
        title: "完整阅读 · 过程观察",
        body: "<p>这一段可以替换为验收合入的完整原文。原文段落会自动成为“研究伙伴”的可选文本。</p>"
      },
      {
        module: "m3",
        id: "m3-extension-demo",
        title: "扩展示例 · 一个本地小交互",
        mount: function (container, api) {
          var button = document.createElement("button");
          button.type = "button";
          button.className = "btn btn-solid";
          button.textContent = "读取本地扩展状态";
          var output = document.createElement("p");
          output.className = "fine";
          button.addEventListener("click", function () {
            output.textContent = "当前共有 " + api.getGlossary().length + " 条本地词条。";
          });
          container.appendChild(button);
          container.appendChild(output);
          return function () {
            // 展厅关闭或切换时，由展馆调用清理函数。
            output.textContent = "";
          };
        }
      }
    ],

    // 追加到全景之后、页脚之前的本地内容；里面的普通文字也支持圈选研究。
    homeSections: [
      {
        id: "full-sources",
        title: "完整原文与逐项出处（示例槽位）",
        body: "<p>验收合入时，可把逐项出处与原文索引挂在这里。不要在正文加载完成前 fetch 外部文件；请用本地脚本注册数据。</p>"
      }
    ],

    setup: function (api) {
      // 可监听：roomopen / roomclose / partneropen / partnerclose / extension。
      // 例：api.on("roomopen", function (detail) { ... });
      void api;
    }
  });
})();
