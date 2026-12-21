(function () {
  "use strict";
  var PLUGIN_ID = "found-phone";
  var APP_ID = "found-phone-home";
  var ROOT_CLASS = "roche-plugin-found-phone";
  var STYLE_ID = "roche-plugin-found-phone-style";
  var STORAGE_KEY = "state_v1";

  var AVATAR_PALETTE = ["#7CA3C4","#8FBF9F","#E2B86B","#D9958F","#9E95C9","#6FAFB0","#C9A27E","#8E8E93"];
  var COVER_PALETTE = [
    "linear-gradient(135deg,#DCE8F2 0%,#F7F4EA 100%)",
    "linear-gradient(135deg,#E2F1E7 0%,#FAF5DC 100%)",
    "linear-gradient(135deg,#E8E3F3 0%,#F9EFEA 100%)",
    "linear-gradient(135deg,#F5E8DC 0%,#E3EEF5 100%)"
  ];
  var TEMPLATES = [
    { id: "wechat", label: "微信" },
    { id: "kakao", label: "韩系Kakao" },
    { id: "imessage", label: "iMessage" },
    { id: "minimal", label: "极简黑白" }
  ];

  var _seq = 1;
  function uid(p) { _seq += 1; return (p || "id") + "_" + Date.now() + "_" + _seq + "_" + Math.floor(Math.random() * 10000); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function fmtClock(ts) { var d = new Date(ts || Date.now()); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
  function fmtDateShort(ts) { var d = new Date(ts || Date.now()); return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + fmtClock(ts); }
  function hashIdx(id, len) { var s = String(id || "x"), sum = 0; for (var i = 0; i < s.length; i++) sum += s.charCodeAt(i); return sum % len; }
  function colorForId(id) { return AVATAR_PALETTE[hashIdx(id, AVATAR_PALETTE.length)]; }
  function coverForId(id) { return COVER_PALETTE[hashIdx(id, COVER_PALETTE.length)]; }
  function extractUrl(res, keys) {
    if (!res) return "";
    if (typeof res === "string") return res;
    for (var i = 0; i < keys.length; i++) if (res[keys[i]]) return res[keys[i]];
    return (res.images && res.images[0]) || "";
  }

  function newChapter(title) {
    return {
      id: uid("ch"),
      title: (title || "").trim() || "第1章",
      singleChat: { peerId: "", messages: [] },
      groupChat: { name: "群聊", messages: [] },
      moments: []
    };
  }
  function newProject(title, tpl) {
    var ch = newChapter("第1章");
    return {
      id: uid("proj"),
      title: (title || "").trim() || "未命名捡手机作品",
      updatedAt: Date.now(),
      template: tpl || "wechat",
      activeChapterId: ch.id,
      characters: [],
      chapters: [ch]
    };
  }
  function defaultState() {
    var p = newProject("未命名捡手机作品", "wechat");
    return {
      version: 1,
      activeProjectId: p.id,
      settings: { useMemory: true, useWorldbook: true, useRecentChat: true, bilingual: false, customStyle: "" },
      projects: [p]
    };
  }
  function normalizeState(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.projects) || !raw.projects.length) return defaultState();
    var d = defaultState();
    return { version: 1, activeProjectId: raw.activeProjectId || raw.projects[0].id, settings: Object.assign({}, d.settings, raw.settings || {}), projects: raw.projects };
  }

  function parseJsonBlock(raw) {
    var s = String(raw || "").trim();
    if (!s) return null;
    try { return JSON.parse(s); } catch (e1) {}
    var m = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (m) { try { return JSON.parse(m[1].trim()); } catch (e2) {} }
    var i1 = s.indexOf("{"), i2 = s.lastIndexOf("}");
    if (i1 >= 0 && i2 > i1) { try { return JSON.parse(s.slice(i1, i2 + 1)); } catch (e3) {} }
    return null;
  }
  function wrapText(ctx, text, maxW) {
    var out = [], paras = String(text || "").split("\n");
    for (var p = 0; p < paras.length; p++) {
      var line = "", chars = paras[p];
      for (var i = 0; i < chars.length; i++) {
        var t = line + chars[i];
        if (ctx.measureText(t).width > maxW && line) { out.push(line); line = chars[i]; } else line = t;
      }
      out.push(line);
    }
    return out;
  }
  function avHtml(c, fb) {
    var nm = (c && (c.handle || c.name)) || fb || "?";
    var ch = esc(String(nm).slice(0, 1));
    var bg = (c && c.color) || colorForId(c ? c.id : nm);
    return '<div class="fp-av" style="background:' + bg + ';">' + ((c && c.avatar) ? '<img src="' + esc(c.avatar) + '" alt="' + ch + '">' : ch) + '</div>';
  }

  function buildStyles() {
    var r = "." + ROOT_CLASS;
    return [
      r + "{display:flex;flex-direction:column;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;background:#FAF9F5;color:#263038;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;font-size:14px;line-height:1.45;position:relative;}",
      r + " *," + r + " *::before," + r + " *::after{box-sizing:border-box;}",
      r + " [hidden]{display:none!important;}",
      r + " .fp-head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px 10px;border-bottom:1px solid #E3EAEF;background:#FAF9F5;}",
      r + " .fp-hl{display:flex;align-items:center;gap:8px;min-width:0;}",
      r + " .fp-tw{display:flex;flex-direction:column;min-width:0;}",
      r + " .fp-t{margin:0;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      r + " .fp-sub{font-size:11px;color:#6E7B85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      r + " .fp-ha{display:flex;align-items:center;gap:6px;flex-shrink:0;}",
      r + " .fp-ibtn{width:34px;height:34px;border:1px solid #E3EAEF;background:#FFF;color:#263038;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;font-size:16px;cursor:pointer;flex-shrink:0;}",
      r + " .fp-pill{border:1px solid #E3EAEF;background:#FFF;color:#263038;padding:6px 11px;border-radius:999px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;}",
      r + " .fp-pill.primary{background:#5B8DB8;border-color:#5B8DB8;color:#FFF;}",
      r + " .fp-pill.accent{background:#FFF4B8;border-color:#EDD87A;color:#5B4A00;}",
      r + " .fp-pill.green{background:#DDF3E4;border-color:#B4E2C4;color:#1C5C34;}",
      r + " .fp-pill.danger{background:#FDECEC;border-color:#F5C2C2;color:#B42318;}",
      r + " .fp-status{margin:8px 12px 0;padding:7px 11px;border-radius:9px;background:#FFF4B8;color:#5B4A00;font-size:12px;border:1px solid #EDD87A;}",
      r + " .fp-main{flex:1 1 auto;min-height:0;overflow-y:auto;padding:10px 12px 18px;-webkit-overflow-scrolling:touch;}",
      r + " .fp-seg{display:flex;background:#EDF1F5;border-radius:10px;padding:3px;gap:3px;margin-bottom:10px;}",
      r + " .fp-seg button{flex:1;border:none;background:transparent;color:#5C6B77;padding:6px 4px;border-radius:8px;font-size:12.5px;font-weight:600;cursor:pointer;}",
      r + " .fp-seg button.active{background:#FFF;color:#263038;box-shadow:0 1px 2px rgba(0,0,0,.06);}",
      r + " .fp-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;}",
      r + " .fp-tpls{display:flex;gap:4px;flex-wrap:wrap;}",
      r + " .fp-tpl{border:1px solid #DDE5EC;background:#FFF;color:#4A5A67;padding:4px 9px;border-radius:999px;font-size:11.5px;cursor:pointer;}",
      r + " .fp-tpl.active{background:#263038;border-color:#263038;color:#FFF;}",
      r + " .fp-phone{border:1px solid #DFE6EC;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;min-height:360px;background:#EDEDED;}",
      r + " .fp-phone.skin-kakao{background:#BACEE0;}",
      r + " .fp-phone.skin-imessage{background:#FFF;}",
      r + " .fp-phone.skin-minimal{background:#FAFAFA;}",
      r + " .fp-ptop{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;font-weight:700;font-size:14px;background:rgba(255,255,255,.92);border-bottom:1px solid rgba(0,0,0,.06);}",
      r + " .fp-phone.skin-kakao .fp-ptop{background:#A9BDCE;color:#1E272E;}",
      r + " .fp-phone.skin-imessage .fp-ptop{background:#F7F7F8;}",
      r + " .fp-phone.skin-minimal .fp-ptop{background:#FFF;border-bottom-color:#E5E5E5;}",
      r + " .fp-msgs{flex:1;padding:12px 10px;display:flex;flex-direction:column;gap:10px;max-height:440px;overflow-y:auto;}",
      r + " .fp-empty{text-align:center;color:#6E7B85;font-size:12.5px;padding:30px 14px;line-height:1.7;}",
      r + " .fp-sys{align-self:center;font-size:11px;color:#666;background:rgba(0,0,0,.07);padding:3px 10px;border-radius:999px;}",
      r + " .fp-row{display:flex;align-items:flex-start;gap:8px;}",
      r + " .fp-row.me{flex-direction:row-reverse;}",
      r + " .fp-av{width:34px;height:34px;border-radius:8px;flex-shrink:0;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;color:#FFF;font-weight:700;font-size:13px;}",
      r + " .fp-phone.skin-kakao .fp-av{border-radius:13px;}",
      r + " .fp-phone.skin-imessage .fp-av," + r + " .fp-phone.skin-minimal .fp-av{border-radius:50%;}",
      r + " .fp-av img{width:100%;height:100%;object-fit:cover;}",
      r + " .fp-col{display:flex;flex-direction:column;max-width:74%;min-width:0;}",
      r + " .fp-row.me .fp-col{align-items:flex-end;}",
      r + " .fp-nm{font-size:11px;color:#5C6B77;margin-bottom:2px;}",
      r + " .fp-bl{display:flex;align-items:flex-end;gap:5px;}",
      r + " .fp-row.me .fp-bl{flex-direction:row-reverse;}",
      r + " .fp-bub{padding:8px 11px;border-radius:10px;font-size:13.5px;line-height:1.48;word-break:break-word;white-space:pre-wrap;background:#FFF;color:#1F2329;}",
      r + " .fp-row.me .fp-bub{background:#95EC69;color:#111;}",
      r + " .fp-phone.skin-kakao .fp-row.me .fp-bub{background:#FEE500;color:#191919;}",
      r + " .fp-phone.skin-imessage .fp-bub{background:#E9E9EB;border-radius:16px;}",
      r + " .fp-phone.skin-imessage .fp-row.me .fp-bub{background:#007AFF;color:#FFF;}",
      r + " .fp-phone.skin-minimal .fp-bub{background:#FFF;border:1px solid #E5E5E5;border-radius:6px;}",
      r + " .fp-phone.skin-minimal .fp-row.me .fp-bub{background:#1A1A1A;border-color:#1A1A1A;color:#FFF;}",
      r + " .fp-tr{margin-top:4px;padding-top:4px;border-top:1px dashed rgba(0,0,0,.15);font-size:12px;opacity:.85;}",
      r + " .fp-meta{font-size:10px;color:#667580;white-space:nowrap;}",
      r + " .fp-img{max-width:190px;border-radius:8px;display:block;cursor:pointer;}",
      r + " .fp-vbtn{border:none;background:transparent;color:inherit;display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-size:13px;padding:0;}",
      r + " .fp-vtxt{margin-top:4px;font-size:12px;opacity:.88;}",
      r + " .fp-comp{background:#F7F8FA;border-top:1px solid rgba(0,0,0,.08);padding:8px 10px;display:flex;flex-direction:column;gap:6px;}",
      r + " .fp-crow{display:flex;gap:6px;align-items:center;}",
      r + " .fp-sel," + r + " .fp-inp," + r + " .fp-ta{width:100%;border:1px solid #D8E0E8;border-radius:9px;padding:7px 10px;font-size:13px;background:#FFF;color:#263038;outline:none;font-family:inherit;}",
      r + " .fp-ta{min-height:74px;resize:vertical;line-height:1.5;}",
      r + " .fp-cover{height:145px;background-size:cover;background-position:center;display:flex;align-items:flex-end;justify-content:flex-end;padding:12px;}",
      r + " .fp-mm{background:#FFF;border-bottom:1px solid #EBEEF2;padding:12px;display:flex;gap:10px;}",
      r + " .fp-mm-b{flex:1;min-width:0;}",
      r + " .fp-mm-a{font-weight:700;color:#576B95;font-size:13.5px;margin-bottom:4px;}",
      r + " .fp-mm-t{font-size:13.5px;white-space:pre-wrap;margin-bottom:6px;}",
      r + " .fp-mm-img{max-width:100%;max-height:200px;border-radius:8px;margin-bottom:6px;display:block;cursor:pointer;}",
      r + " .fp-mm-f{font-size:11px;color:#8A949E;display:flex;justify-content:space-between;align-items:center;}",
      r + " .fp-mm-c{margin-top:6px;background:#F5F6F8;border-radius:6px;padding:6px 8px;font-size:12px;}",
      r + " .fp-sec{background:#FFF;border:1px solid #E3EAEF;border-radius:12px;padding:12px;margin-bottom:10px;}",
      r + " .fp-sh{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;}",
      r + " .fp-st{margin:0;font-size:14px;font-weight:700;}",
      r + " .fp-li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid #EEF2F5;}",
      r + " .fp-li:last-child{border-bottom:none;padding-bottom:0;}",
      r + " .fp-lm{display:flex;align-items:center;gap:9px;min-width:0;flex:1;}",
      r + " .fp-info{min-width:0;flex:1;}",
      r + " .fp-it{font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      r + " .fp-is{font-size:11.5px;color:#6E7B85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      r + " .fp-bdg{font-size:10.5px;padding:1px 6px;border-radius:999px;background:#EDF3F8;color:#3F6C94;margin-left:4px;}",
      r + " .fp-fld{margin-bottom:10px;}",
      r + " .fp-fld label{display:block;font-size:12px;font-weight:600;color:#4A5A67;margin-bottom:4px;}",
      r + " .fp-chk{display:flex;align-items:center;gap:7px;font-size:12.5px;margin-bottom:8px;cursor:pointer;}",
      r + " .fp-tabs{flex:0 0 auto;display:flex;border-top:1px solid #E3EAEF;background:#FFF;padding:5px 4px 6px;}",
      r + " .fp-tab{flex:1;border:none;background:transparent;color:#73828E;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11px;padding:4px 0;cursor:pointer;}",
      r + " .fp-tab.active{color:#5B8DB8;font-weight:700;}",
      r + " .fp-mask{position:absolute;inset:0;background:rgba(15,23,42,.42);display:flex;align-items:flex-end;justify-content:center;z-index:20;}",
      r + " .fp-modal{width:100%;max-height:88%;background:#FFF;border-radius:16px 16px 0 0;display:flex;flex-direction:column;overflow:hidden;}",
      r + " .fp-mh{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #EAEFF3;}",
      r + " .fp-mh h3{margin:0;font-size:15px;}",
      r + " .fp-mb{padding:12px 14px 18px;overflow-y:auto;}",
      r + " .fp-exp-img{width:100%;height:auto;border-radius:10px;border:1px solid #E3EAEF;display:block;margin-bottom:10px;-webkit-touch-callout:default;}",
      r + " .fp-exp-tip{font-size:12px;color:#4A5A67;background:#F2F6FA;border-radius:8px;padding:8px 10px;margin-bottom:10px;}"
    ].join("\n");
  }

  window.RochePlugin.register({
    id: PLUGIN_ID,
    name: "捡手机文学",
    version: "1.0.1",
    apps: [{
      id: APP_ID,
      name: "捡手机文学",
      icon: "chat",
      iconImage: "",
      async mount(container, roche) {
        var disposed = false, activeAudio = null;
        var styleEl = document.getElementById(STYLE_ID);
        if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
        styleEl = document.createElement("style");
        styleEl.id = STYLE_ID;
        styleEl.textContent = buildStyles();
        document.head.appendChild(styleEl);

        var state = normalizeState(await roche.storage.get(STORAGE_KEY));
        if (disposed) return;

        var ui = { tab: "preview", pmode: "single", emode: "single", ctype: "text", csender: "", profileCharId: "", rocheChars: [], activeUser: null };
        function toast(m) { try { roche.ui.toast(m); } catch (e) { console.log("[found-phone]", m); } }
        function getProj() {
          var p = state.projects.find(function (x) { return x.id === state.activeProjectId; }) || state.projects[0];
          if (!p) { p = newProject("未命名捡手机作品", "wechat"); state.projects = [p]; }
          state.activeProjectId = p.id;
          return p;
        }
        function getCh() {
          var p = getProj(), c = p.chapters.find(function (x) { return x.id === p.activeChapterId; }) || p.chapters[0];
          if (!c) { c = newChapter("第1章"); p.chapters = [c]; }
          p.activeChapterId = c.id;
          return c;
        }
        function getChar(p, id) { return (p.characters || []).find(function (x) { return x.id === id; }) || null; }
        async function save() { var p = getProj(); if (p) p.updatedAt = Date.now(); await roche.storage.set(STORAGE_KEY, state); }
        function stopAudio() { if (activeAudio) { try { activeAudio.pause(); } catch (e) {} activeAudio = null; } }

        var root = document.createElement("div");
        root.className = ROOT_CLASS;
        root.innerHTML = [
          '<div class="fp-head"><div class="fp-hl"><button id="fp-back" class="fp-ibtn" type="button">‹</button>',
          '<div class="fp-tw"><h1 id="fp-pt" class="fp-t">捡手机文学</h1><div id="fp-ps" class="fp-sub">加载中…</div></div></div>',
          '<div class="fp-ha"><button id="fp-ai" class="fp-pill accent" type="button">✨ AI改编</button>',
          '<button id="fp-set" class="fp-ibtn" type="button">⚙</button></div></div>',
          '<div id="fp-st" class="fp-status" hidden></div><div id="fp-main" class="fp-main"></div>',
          '<div class="fp-tabs">',
          '<button class="fp-tab active" data-tab="preview" type="button"><span>📱</span><span>预览</span></button>',
          '<button class="fp-tab" data-tab="editor" type="button"><span>✏️</span><span>编辑</span></button>',
          '<button class="fp-tab" data-tab="chars" type="button"><span>👤</span><span>角色</span></button>',
          '<button class="fp-tab" data-tab="projects" type="button"><span>📚</span><span>作品</span></button></div>',
          '<div id="fp-mask" class="fp-mask" hidden><div class="fp-modal"><div class="fp-mh"><h3 id="fp-mt"></h3>',
          '<button id="fp-mc" class="fp-ibtn" type="button">✕</button></div><div id="fp-mb" class="fp-mb"></div></div></div>'
        ].join("");
        container.replaceChildren(root);

        function $(s) { return root.querySelector(s); }
        function setBusy(t) { var el = $("#fp-st"); if (el) { el.hidden = !t; el.textContent = t || ""; } }
        function openModal(t, html, bind) { $("#fp-mt").textContent = t; $("#fp-mb").innerHTML = html; $("#fp-mask").hidden = false; if (bind) bind($("#fp-mb")); }
        function closeModal() { $("#fp-mask").hidden = true; $("#fp-mb").innerHTML = ""; }

        function showImageSaveModal(srcUrl, filename, titleText) {
          var fname = filename || "found-phone.png";
          openModal(
            titleText || "📷 保存图片",
            '<div class="fp-exp-tip">📱 <b>手机端 / App 内请直接长按下方图片 → 保存到相册</b>；电脑端可点下方按钮下载或复制。</div>' +
            '<img id="fp-exp-preview" class="fp-exp-img" src="' + esc(srcUrl) + '" alt="导出预览">' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '  <button id="fp-exp-dl" class="fp-pill primary" type="button">⬇ 尝试直接下载</button>' +
            '  <button id="fp-exp-copy" class="fp-pill green" type="button">📋 复制图片</button>' +
            '</div>',
            function (mb) {
              mb.querySelector("#fp-exp-dl").onclick = function () {
                try {
                  var a = document.createElement("a");
                  a.href = srcUrl;
                  a.download = fname;
                  a.rel = "noopener";
                  a.style.display = "none";
                  document.body.appendChild(a);
                  a.click();
                  setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 800);
                  toast("已触发下载（若 App 内无反应，请长按图片保存）");
                } catch (e) {
                  toast("请直接长按上方图片保存到相册");
                }
              };
              mb.querySelector("#fp-exp-copy").onclick = async function () {
                try {
                  if (!navigator.clipboard || typeof ClipboardItem === "undefined") throw new Error("当前环境不支持复制图片");
                  var resp = await fetch(srcUrl);
                  var blob = await resp.blob();
                  await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
                  toast("已复制图片到剪贴板");
                } catch (e) {
                  toast("请长按上方图片保存");
                }
              };
            }
          );
        }

        async function genImage(prompt, done) {
          var p = String(prompt || "").trim();
          if (!p) { toast("请先输入画面描述"); return; }
          setBusy("正在调用 AI 生图…");
          try {
            var res = await roche.ai.generateImage({ prompt: p });
            var url = extractUrl(res, ["url", "imageUrl", "dataUrl"]);
            if (!url) throw new Error("未返回图片地址");
            await done(url);
            toast("图片已生成（点击图片可长按保存）");
          } catch (e) { toast("生图失败：" + ((e && e.message) || e)); }
          finally { setBusy(""); }
        }

        async function playVoice(msg, c) {
          var txt = String(msg.text || "").trim();
          if (!txt) return;
          stopAudio();
          if (!c || !c.rocheId) { toast("该角色未关联 Roche 角色，无法获取绑定音色"); return; }
          try {
            toast("正在合成语音…");
            var provider = await roche.voice.getProvider();
            var rc = await roche.character.get(c.rocheId);
            var vid = provider === "elevenlabs" ? (rc && rc.elevenLabsVoiceId) : (rc && rc.minimaxVoiceId);
            if (!vid) { toast("该角色未绑定当前 " + provider + " 供应商的 Voice ID"); return; }
            var tts = (rc && rc.tts) || {};
            var res = await roche.voice.tts({
              text: txt, voiceId: vid, language: tts.language || "Chinese",
              speed: tts.speed, vol: tts.volume, pitch: tts.pitch,
              elevenLabsStability: tts.elevenLabs && tts.elevenLabs.stability,
              elevenLabsSimilarity: tts.elevenLabs && tts.elevenLabs.similarity,
              elevenLabsStyle: tts.elevenLabs && tts.elevenLabs.style,
              elevenLabsSpeakerBoost: tts.elevenLabs && tts.elevenLabs.speakerBoost,
              senderName: (rc && (rc.handle || rc.name)) || c.name || "Character"
            });
            var url = extractUrl(res, ["url", "audioUrl"]);
            if (!url) throw new Error("未返回音频地址");
            activeAudio = new Audio(url);
            await activeAudio.play();
          } catch (e) { toast("语音播放失败：" + ((e && e.message) || e)); }
        }

        function exportPng(proj, ch) {
          try {
            var w = 750, cv = document.createElement("canvas"), ctx = cv.getContext("2d");
            ctx.font = "28px -apple-system,'PingFang SC',sans-serif";
            var lines = [];
            if (ui.pmode === "moments") {
              (ch.moments || []).forEach(function (mm) {
                var a = getChar(proj, mm.authorId);
                lines.push({ k: "a", t: (a ? (a.handle || a.name) : "匿名") + "：" });
                wrapText(ctx, mm.text || "", w - 100).forEach(function (ln) { lines.push({ k: "t", t: ln }); });
                lines.push({ k: "g" });
              });
            } else {
              var co = ui.pmode === "group" ? ch.groupChat : ch.singleChat;
              (co.messages || []).forEach(function (m) {
                if (m.type === "system") { lines.push({ k: "s", t: m.text || "" }); return; }
                var s = getChar(proj, m.senderId), isMe = !!(s && s.isMe);
                lines.push({ k: isMe ? "me" : "ot", n: s ? (s.handle || s.name) : "角色", w: wrapText(ctx, m.text || "[图片]", w - 220) });
              });
            }
            var h = 120;
            lines.forEach(function (it) { h += (it.k === "me" || it.k === "ot") ? (46 + it.w.length * 40 + 28) : (it.k === "s" ? 46 : 38); });
            cv.width = w; cv.height = Math.max(400, h);
            ctx.fillStyle = proj.template === "kakao" ? "#BACEE0" : (proj.template === "imessage" ? "#FFF" : (proj.template === "minimal" ? "#FAFAFA" : "#EDEDED"));
            ctx.fillRect(0, 0, w, cv.height);
            ctx.fillStyle = proj.template === "kakao" ? "#A9BDCE" : "#F7F7F8"; ctx.fillRect(0, 0, w, 86);
            ctx.fillStyle = "#1F2329"; ctx.font = "bold 30px -apple-system,'PingFang SC',sans-serif";
            ctx.fillText(proj.title + " · " + ch.title, 32, 54);
            var y = 114;
            lines.forEach(function (it) {
              if (it.k === "s") {
                ctx.fillStyle = "#666"; ctx.font = "24px -apple-system,'PingFang SC',sans-serif"; ctx.textAlign = "center";
                ctx.fillText(it.t, w / 2, y + 26); ctx.textAlign = "left"; y += 46;
              } else if (it.k === "me" || it.k === "ot") {
                var isMe = it.k === "me", bh = it.w.length * 40 + 24;
                ctx.font = "28px -apple-system,'PingFang SC',sans-serif";
                var bw = Math.min(w - 160, Math.max(120, Math.max.apply(null, it.w.map(function (ln) { return ctx.measureText(ln).width; })) + 44));
                var bx = isMe ? (w - 32 - bw) : 32;
                ctx.fillStyle = "#5C6B77"; ctx.font = "22px -apple-system,'PingFang SC',sans-serif";
                ctx.textAlign = isMe ? "right" : "left"; ctx.fillText(it.n, isMe ? (w - 32) : 32, y + 20); ctx.textAlign = "left";
                ctx.fillStyle = isMe ? (proj.template === "kakao" ? "#FEE500" : (proj.template === "imessage" ? "#007AFF" : (proj.template === "minimal" ? "#1A1A1A" : "#95EC69"))) : "#FFF";
                ctx.fillRect(bx, y + 30, bw, bh);
                ctx.fillStyle = (isMe && (proj.template === "imessage" || proj.template === "minimal")) ? "#FFF" : "#1F2329";
                ctx.font = "28px -apple-system,'PingFang SC',sans-serif";
                it.w.forEach(function (ln, i) { ctx.fillText(ln, bx + 20, y + 66 + i * 40); });
                y += 46 + bh + 14;
              } else if (it.k === "a") {
                ctx.fillStyle = "#576B95"; ctx.font = "bold 28px -apple-system,'PingFang SC',sans-serif"; ctx.fillText(it.t, 32, y + 28); y += 38;
              } else if (it.k === "t") {
                ctx.fillStyle = "#263038"; ctx.font = "26px -apple-system,'PingFang SC',sans-serif"; ctx.fillText(it.t, 44, y + 26); y += 38;
              } else y += 22;
            });
            var dataUrl = cv.toDataURL("image/png");
            showImageSaveModal(dataUrl, (proj.title || "found-phone") + ".png", "📷 导出长图（长按保存）");
          } catch (e) { toast("导出失败：" + ((e && e.message) || e)); }
        }

        function renderPreview(main) {
          var proj = getProj(), ch = getCh();
          if (proj.characters.length && !proj.characters.some(function (c) { return c.id === ui.csender; })) ui.csender = proj.characters[0].id;
          var seg = '<div class="fp-seg">' +
            [["single","单聊"],["group","群聊"],["moments","朋友圈"],["profile","主页"]].map(function (x) {
              return '<button data-pm="' + x[0] + '" class="' + (ui.pmode === x[0] ? "active" : "") + '" type="button">' + x[1] + '</button>';
            }).join("") + '</div>';
          var bar = '<div class="fp-bar"><div class="fp-tpls">' + TEMPLATES.map(function (t) {
            return '<button class="fp-tpl' + (proj.template === t.id ? " active" : "") + '" data-tpl="' + t.id + '" type="button">' + t.label + '</button>';
          }).join("") + '</div><button id="fp-exp" class="fp-pill green" type="button">📷 导出PNG</button></div>';
          var skin = "fp-phone skin-" + esc(proj.template || "wechat"), body = "";

          if (ui.pmode === "single" || ui.pmode === "group") {
            var co = ui.pmode === "group" ? ch.groupChat : ch.singleChat;
            var msgs = co.messages || [];
            var mHtml = msgs.length ? msgs.map(function (m) {
              if (m.type === "system") return '<div class="fp-sys">' + esc(m.text) + '</div>';
              var s = getChar(proj, m.senderId), isMe = !!(s && s.isMe), dn = s ? (s.handle || s.name) : "角色";
              var tr = m.tr ? '<div class="fp-tr">' + esc(m.tr) + '</div>' : '';
              var bi = m.type === "image" && m.imageUrl ? '<img class="fp-img" data-preview-img="' + esc(m.imageUrl) + '" src="' + esc(m.imageUrl) + '" alt="图">'
                : (m.type === "voice" ? '<button class="fp-vbtn" data-vp="' + esc(m.id) + '" type="button">🔊 ' + (m.duration || 5) + '″</button><div class="fp-vtxt">' + esc(m.text) + '</div>' + tr : esc(m.text) + tr);
              return '<div class="fp-row' + (isMe ? " me" : "") + '">' + avHtml(s, dn) + '<div class="fp-col">' +
                (ui.pmode === "group" && !isMe ? '<div class="fp-nm">' + esc(dn) + '</div>' : '') +
                '<div class="fp-bl"><div class="fp-bub">' + bi + '</div><span class="fp-meta">' + esc(m.timeLabel || fmtClock(m.at)) + '</span></div></div></div>';
            }).join("") : '<div class="fp-empty">' + (proj.characters.length ? "在下方选角色发消息，或点「✨ AI改编」一键生成。" : "先去底部「角色」页导入 Roche 角色或新增角色。") + '</div>';
            var opts = proj.characters.map(function (c) {
              return '<option value="' + esc(c.id) + '"' + (ui.csender === c.id ? " selected" : "") + '>' + esc((c.handle || c.name) + (c.isMe ? " (我)" : "")) + '</option>';
            }).join("");
            var title = ui.pmode === "group" ? (co.name || "群聊") + " (" + proj.characters.length + ")" : (function () { var o = proj.characters.find(function (c) { return !c.isMe; }) || proj.characters[0]; return o ? (o.handle || o.name) : "单聊预览"; })();
            body = '<div class="' + skin + '"><div class="fp-ptop"><span>' + esc(title) + '</span><span style="font-size:12px;opacity:.65;">' + esc(ch.title) + '</span></div>' +
              '<div class="fp-msgs" id="fp-msgs">' + mHtml + '</div>' +
              '<div class="fp-comp"><div class="fp-crow"><select id="fp-cs" class="fp-sel" style="flex:1.2;">' + (opts || '<option value="">无角色</option>') + '</select>' +
              '<select id="fp-ct" class="fp-sel" style="flex:.85;"><option value="text"' + (ui.ctype === "text" ? " selected" : "") + '>文字</option>' +
              '<option value="voice"' + (ui.ctype === "voice" ? " selected" : "") + '>语音</option>' +
              '<option value="image"' + (ui.ctype === "image" ? " selected" : "") + '>图片(AI)</option>' +
              '<option value="system"' + (ui.ctype === "system" ? " selected" : "") + '>系统</option></select></div>' +
              '<div class="fp-crow"><input id="fp-ci" class="fp-inp" placeholder="' + (ui.ctype === "image" ? "输入画面描述自动生图" : "输入消息…") + '">' +
              '<button id="fp-send" class="fp-pill primary" type="button">发送</button></div></div></div>';
          } else if (ui.pmode === "moments") {
            var h = proj.characters[0], hbg = (h && h.coverUrl) ? 'background-image:url(' + esc(h.coverUrl) + ');' : 'background:' + coverForId(h ? h.id : "m") + ';';
            var list = (ch.moments || []).length ? ch.moments.map(function (mm) {
              var a = getChar(proj, mm.authorId), an = a ? (a.handle || a.name) : "匿名";
              var cm = (mm.comments || []).length ? '<div class="fp-mm-c">' + mm.comments.map(function (c) { var u = getChar(proj, c.authorId); return '<div><b>' + esc(u ? (u.handle || u.name) : "评论") + '</b>：' + esc(c.text) + '</div>'; }).join("") + '</div>' : '';
              return '<div class="fp-mm">' + avHtml(a, an) + '<div class="fp-mm-b"><div class="fp-mm-a">' + esc(an) + '</div><div class="fp-mm-t">' + esc(mm.text) + (mm.tr ? '<div class="fp-tr">' + esc(mm.tr) + '</div>' : '') + '</div>' +
                (mm.imageUrl ? '<img class="fp-mm-img" data-preview-img="' + esc(mm.imageUrl) + '" src="' + esc(mm.imageUrl) + '" alt="图">' : '') +
                '<div class="fp-mm-f"><span>' + esc(mm.timeLabel || fmtDateShort(mm.at)) + '</span><button class="fp-pill" data-mmi="' + esc(mm.id) + '" type="button">🎨 配图</button></div>' + cm + '</div></div>';
            }).join("") : '<div class="fp-empty">当前章节暂无朋友圈动态</div>';
            body = '<div class="' + skin + '"><div class="fp-cover" style="' + hbg + '"><span style="color:#FFF;font-weight:700;margin-right:8px;text-shadow:0 1px 4px rgba(0,0,0,.45);">' + esc(h ? (h.handle || h.name) : "朋友圈") + '</span>' + (h ? avHtml(h, h.name) : '') + '</div>' + list + '</div>';
          } else {
            var pc = getChar(proj, ui.profileCharId) || proj.characters[0];
            if (!pc) body = '<div class="fp-sec"><div class="fp-empty">暂无角色，请先前往「角色」页导入或新增。</div></div>';
            else {
              var pbg = pc.coverUrl ? 'background-image:url(' + esc(pc.coverUrl) + ');' : 'background:' + coverForId(pc.id) + ';';
              body = '<div class="fp-fld"><select id="fp-pp" class="fp-sel">' + proj.characters.map(function (c) { return '<option value="' + esc(c.id) + '"' + (pc.id === c.id ? " selected" : "") + '>' + esc(c.handle || c.name) + '</option>'; }).join("") + '</select></div>' +
                '<div class="' + skin + '"><div class="fp-cover" style="' + pbg + '"><button id="fp-gcv" class="fp-pill" type="button">🎨 AI生成封面</button></div>' +
                '<div style="background:#FFF;padding:16px;"><div style="display:flex;align-items:center;gap:12px;margin-bottom:8px;">' + avHtml(pc, pc.name) +
                '<div><div style="font-size:17px;font-weight:700;">' + esc(pc.handle || pc.name) + '</div><div style="font-size:12px;color:#6E7B85;">' + esc(pc.name) + '</div></div></div>' +
                '<div style="font-size:13px;color:#3E4C59;white-space:pre-wrap;">' + esc(pc.bio || "（暂无个性签名）") + '</div></div></div>';
            }
          }
          main.innerHTML = seg + bar + body;
          main.querySelectorAll("[data-pm]").forEach(function (b) { b.onclick = function () { ui.pmode = b.dataset.pm; render(); }; });
          main.querySelectorAll("[data-tpl]").forEach(function (b) { b.onclick = async function () { proj.template = b.dataset.tpl; await save(); render(); }; });
          main.querySelectorAll("[data-preview-img]").forEach(function (img) {
            img.onclick = function () { showImageSaveModal(img.dataset.previewImg, "found-phone-image.png", "🖼 查看与保存图片"); };
          });
          $("#fp-exp").onclick = function () { exportPng(proj, ch); };

          if (ui.pmode === "single" || ui.pmode === "group") {
            var box = $("#fp-msgs"); if (box) box.scrollTop = box.scrollHeight;
            $("#fp-cs").onchange = function (e) { ui.csender = e.target.value; };
            $("#fp-ct").onchange = function (e) { ui.ctype = e.target.value; $("#fp-ci").placeholder = ui.ctype === "image" ? "输入画面描述自动生图" : "输入消息…"; };
            var send = async function () {
              var val = $("#fp-ci").value.trim(), sid = $("#fp-cs").value;
              if (!val) return;
              if (ui.ctype !== "system" && !sid) { toast("请先添加角色"); return; }
              var co = ui.pmode === "group" ? ch.groupChat : ch.singleChat, now = Date.now();
              if (ui.ctype === "image") {
                await genImage(val, async function (url) { co.messages.push({ id: uid("m"), type: "image", senderId: sid, text: "", imageUrl: url, at: now, timeLabel: fmtClock(now) }); await save(); render(); });
                return;
              }
              co.messages.push({ id: uid("m"), type: ui.ctype, senderId: ui.ctype === "system" ? "" : sid, text: val, duration: ui.ctype === "voice" ? Math.max(2, Math.min(59, Math.round(val.length / 3))) : 0, at: now, timeLabel: fmtClock(now) });
              $("#fp-ci").value = ""; await save(); render();
            };
            $("#fp-send").onclick = send;
            $("#fp-ci").onkeydown = function (e) { if (e.key === "Enter") send(); };
            main.querySelectorAll("[data-vp]").forEach(function (b) {
              b.onclick = function () {
                var co = ui.pmode === "group" ? ch.groupChat : ch.singleChat;
                var m = (co.messages || []).find(function (x) { return x.id === b.dataset.vp; });
                if (m) playVoice(m, getChar(proj, m.senderId));
              };
            });
          } else if (ui.pmode === "moments") {
            main.querySelectorAll("[data-mmi]").forEach(function (b) {
              b.onclick = function () {
                var mm = ch.moments.find(function (x) { return x.id === b.dataset.mmi; });
                if (!mm) return;
                openModal("🎨 AI 生成配图", '<div class="fp-fld"><label>画面描述</label><textarea id="fp-ip" class="fp-ta">' + esc(mm.text.slice(0, 120)) + '</textarea></div><button id="fp-igo" class="fp-pill primary" type="button">生成</button>', function (mb) {
                  mb.querySelector("#fp-igo").onclick = async function () { var p = mb.querySelector("#fp-ip").value.trim(); closeModal(); await genImage(p, async function (url) { mm.imageUrl = url; await save(); render(); }); };
                });
              };
            });
          } else if (ui.pmode === "profile" && $("#fp-pp")) {
            $("#fp-pp").onchange = function (e) { ui.profileCharId = e.target.value; render(); };
            $("#fp-gcv").onclick = function () {
              var pc = getChar(proj, ui.profileCharId) || proj.characters[0];
              if (!pc) return;
              openModal("🎨 AI 生成封面", '<div class="fp-fld"><label>封面描述</label><textarea id="fp-cp" class="fp-ta" placeholder="雨夜窗景、胶片柔光…"></textarea></div><button id="fp-cgo" class="fp-pill primary" type="button">生成</button>', function (mb) {
                mb.querySelector("#fp-cgo").onclick = async function () { var p = mb.querySelector("#fp-cp").value.trim(); closeModal(); await genImage(p, async function (url) { pc.coverUrl = url; await save(); render(); }); };
              });
            };
          }
        }

        function renderEditor(main) {
          var proj = getProj(), ch = getCh();
          var seg = '<div class="fp-seg">' + [["single","单聊"],["group","群聊"],["moments","朋友圈"]].map(function (x) {
            return '<button data-em="' + x[0] + '" class="' + (ui.emode === x[0] ? "active" : "") + '" type="button">' + x[1] + '</button>';
          }).join("") + '</div>';
          if (ui.emode === "moments") {
            main.innerHTML = seg + '<div class="fp-sec"><div class="fp-sh"><h2 class="fp-st">朋友圈（' + ch.moments.length + '）</h2><button id="fp-amm" class="fp-pill primary" type="button">+ 新增</button></div>' +
              (ch.moments.map(function (mm, i) { var a = getChar(proj, mm.authorId); return '<div class="fp-li"><div class="fp-info"><div class="fp-it">' + esc(a ? (a.handle || a.name) : "匿名") + '</div><div class="fp-is">' + esc(mm.text) + '</div></div><button class="fp-pill danger" data-dm="' + i + '" type="button">删</button></div>'; }).join("") || '<div class="fp-empty">暂无动态</div>') + '</div>';
            $("#fp-amm").onclick = function () {
              if (!proj.characters.length) { toast("请先添加角色"); return; }
              openModal("新增朋友圈", '<div class="fp-fld"><label>角色</label><select id="ma" class="fp-sel">' + proj.characters.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.handle || c.name) + '</option>'; }).join("") + '</select></div><div class="fp-fld"><label>正文</label><textarea id="mt" class="fp-ta"></textarea></div><button id="mo" class="fp-pill primary" type="button">发布</button>', function (mb) {
                mb.querySelector("#mo").onclick = async function () { var t = mb.querySelector("#mt").value.trim(); if (!t) return; ch.moments.unshift({ id: uid("mm"), authorId: mb.querySelector("#ma").value, text: t, at: Date.now(), timeLabel: fmtDateShort(Date.now()), comments: [] }); await save(); closeModal(); render(); };
              });
            };
            main.querySelectorAll("[data-dm]").forEach(function (b) { b.onclick = async function () { ch.moments.splice(+b.dataset.dm, 1); await save(); render(); }; });
          } else {
            var co = ui.emode === "group" ? ch.groupChat : ch.singleChat;
            main.innerHTML = seg + '<div class="fp-sec"><div class="fp-sh"><h2 class="fp-st">消息（' + co.messages.length + '）</h2><button id="fp-clr" class="fp-pill danger" type="button">清空</button></div>' +
              (ui.emode === "group" ? '<div class="fp-fld"><label>群聊名称</label><input id="fp-gn" class="fp-inp" value="' + esc(co.name || "群聊") + '"></div>' : '') +
              (co.messages.map(function (m, i) { var s = getChar(proj, m.senderId); return '<div class="fp-li"><div class="fp-info"><div class="fp-it">' + esc(m.type === "system" ? "系统" : (s ? (s.handle || s.name) : "角色")) + '<span class="fp-bdg">' + esc(m.type) + '</span></div><div class="fp-is">' + esc(m.text || "[图片]") + '</div></div><div style="display:flex;gap:4px;">' + (i > 0 ? '<button class="fp-pill" data-up="' + i + '" type="button">↑</button>' : '') + '<button class="fp-pill danger" data-dl="' + i + '" type="button">删</button></div></div>'; }).join("") || '<div class="fp-empty">暂无消息</div>') + '</div>';
            if ($("#fp-gn")) $("#fp-gn").onchange = async function (e) { co.name = e.target.value.trim() || "群聊"; await save(); };
            $("#fp-clr").onclick = async function () { if (await roche.ui.confirm({ title: "清空消息", message: "确定清空全部消息吗？" })) { co.messages = []; await save(); render(); } };
            main.querySelectorAll("[data-up]").forEach(function (b) { b.onclick = async function () { var i = +b.dataset.up, t = co.messages[i - 1]; co.messages[i - 1] = co.messages[i]; co.messages[i] = t; await save(); render(); }; });
            main.querySelectorAll("[data-dl]").forEach(function (b) { b.onclick = async function () { co.messages.splice(+b.dataset.dl, 1); await save(); render(); }; });
          }
          main.querySelectorAll("[data-em]").forEach(function (b) { b.onclick = function () { ui.emode = b.dataset.em; render(); }; });
        }

        function renderChars(main) {
          var proj = getProj();
          main.innerHTML = '<div class="fp-sec"><div class="fp-sh"><h2 class="fp-st">人物（零内置角色）</h2><div style="display:flex;gap:6px;"><button id="fp-imp" class="fp-pill green" type="button">导入 Roche 角色</button><button id="fp-add" class="fp-pill primary" type="button">+ 新增</button></div></div>' +
            (proj.characters.map(function (c) {
              return '<div class="fp-li"><div class="fp-lm">' + avHtml(c, c.name) + '<div class="fp-info"><div class="fp-it">' + esc(c.handle || c.name) + (c.isMe ? '<span class="fp-bdg">我</span>' : '') + (c.rocheId ? '<span class="fp-bdg">联动</span>' : '') + '</div><div class="fp-is">' + esc(c.bio || c.name || "") + '</div></div></div>' +
                '<div style="display:flex;gap:4px;"><button class="fp-pill" data-gav="' + esc(c.id) + '" type="button">🎨</button><button class="fp-pill" data-me="' + esc(c.id) + '" type="button">' + (c.isMe ? "取消我" : "设为我") + '</button><button class="fp-pill danger" data-dc="' + esc(c.id) + '" type="button">删</button></div></div>';
            }).join("") || '<div class="fp-empty">点击右上角「导入 Roche 角色」一键拉取。</div>') + '</div>';
          $("#fp-imp").onclick = async function () {
            try { ui.rocheChars = (await roche.character.list()) || []; } catch (e) { ui.rocheChars = []; }
            try { ui.activeUser = await roche.persona.getActiveUserPersona(); } catch (e) { ui.activeUser = null; }
            if (!ui.rocheChars.length && !ui.activeUser) { toast("Roche 暂无可导入角色"); return; }
            var h = ui.activeUser ? '<label class="fp-chk"><input type="checkbox" data-ime="1" checked><span><b>' + esc(ui.activeUser.handle || ui.activeUser.name) + '</b>（我的面具）</span></label>' : '';
            h += ui.rocheChars.map(function (c) { return '<label class="fp-chk"><input type="checkbox" data-ic="' + esc(c.id) + '"><span><b>' + esc(c.handle || c.name) + '</b></span></label>'; }).join("");
            openModal("导入 Roche 角色", h + '<button id="fp-igo" class="fp-pill primary" type="button">导入所选</button>', function (mb) {
              mb.querySelector("#fp-igo").onclick = async function () {
                var n = 0;
                if (mb.querySelector("[data-ime]") && mb.querySelector("[data-ime]").checked && ui.activeUser) {
                  var u = ui.activeUser; proj.characters.forEach(function (x) { x.isMe = false; });
                  proj.characters.push({ id: uid("c"), rocheId: "", conversationId: "", name: u.name || "我", handle: u.handle || u.name || "我", avatar: u.avatar || "", bio: u.bio || "", persona: u.persona || u.bio || "", color: colorForId(u.id || "me"), isMe: true }); n++;
                }
                mb.querySelectorAll("[data-ic]:checked").forEach(function (el) {
                  var rc = ui.rocheChars.find(function (x) { return x.id === el.dataset.ic; }); if (!rc) return;
                  proj.characters.push({ id: uid("c"), rocheId: rc.id, conversationId: rc.conversationId || "", name: rc.name || "角色", handle: rc.handle || rc.name || "角色", avatar: rc.avatar || "", bio: rc.bio || "", persona: rc.persona || rc.bio || "", color: colorForId(rc.id), isMe: false }); n++;
                });
                await save(); closeModal(); render(); toast("已导入 " + n + " 位角色");
              };
            });
          };
          $("#fp-add").onclick = function () {
            openModal("新增角色", '<div class="fp-fld"><label>姓名</label><input id="cn" class="fp-inp"></div><div class="fp-fld"><label>昵称</label><input id="ch" class="fp-inp"></div><div class="fp-fld"><label>签名</label><input id="cb" class="fp-inp"></div><div class="fp-fld"><label>人设</label><textarea id="cp" class="fp-ta"></textarea></div><label class="fp-chk"><input id="cm" type="checkbox"><span>设为“我”</span></label><button id="co" class="fp-pill primary" type="button">保存</button>', function (mb) {
              mb.querySelector("#co").onclick = async function () {
                var nm = mb.querySelector("#cn").value.trim(); if (!nm) return;
                var me = mb.querySelector("#cm").checked; if (me) proj.characters.forEach(function (x) { x.isMe = false; });
                proj.characters.push({ id: uid("c"), rocheId: "", conversationId: "", name: nm, handle: mb.querySelector("#ch").value.trim() || nm, avatar: "", bio: mb.querySelector("#cb").value.trim(), persona: mb.querySelector("#cp").value.trim(), color: colorForId(nm), isMe: me });
                await save(); closeModal(); render();
              };
            });
          };
          main.querySelectorAll("[data-gav]").forEach(function (b) {
            b.onclick = function () {
              var c = getChar(proj, b.dataset.gav); if (!c) return;
              openModal("🎨 生成头像", '<div class="fp-fld"><label>描述</label><textarea id="ap" class="fp-ta"></textarea></div><button id="ao" class="fp-pill primary" type="button">生成</button>', function (mb) {
                mb.querySelector("#ao").onclick = async function () { var p = mb.querySelector("#ap").value.trim(); closeModal(); await genImage(p, async function (url) { c.avatar = url; await save(); render(); }); };
              });
            };
          });
          main.querySelectorAll("[data-me]").forEach(function (b) { b.onclick = async function () { var c = getChar(proj, b.dataset.me); if (!c) return; var nx = !c.isMe; if (nx) proj.characters.forEach(function (x) { x.isMe = false; }); c.isMe = nx; await save(); render(); }; });
          main.querySelectorAll("[data-dc]").forEach(function (b) { b.onclick = async function () { proj.characters = proj.characters.filter(function (x) { return x.id !== b.dataset.dc; }); await save(); render(); }; });
        }

        function renderProjects(main) {
          var proj = getProj();
          main.innerHTML = '<div class="fp-sec"><div class="fp-sh"><h2 class="fp-st">章节</h2><button id="fp-ac" class="fp-pill primary" type="button">+ 新章节</button></div>' +
            proj.chapters.map(function (c) { var act = c.id === proj.activeChapterId; return '<div class="fp-li"><div class="fp-info"><div class="fp-it">' + esc(c.title) + (act ? '<span class="fp-bdg">当前</span>' : '') + '</div><div class="fp-is">单聊 ' + c.singleChat.messages.length + ' · 群聊 ' + c.groupChat.messages.length + ' · 朋友圈 ' + c.moments.length + '</div></div><div style="display:flex;gap:4px;">' + (!act ? '<button class="fp-pill" data-sc="' + esc(c.id) + '" type="button">切换</button>' : '') + (proj.chapters.length > 1 ? '<button class="fp-pill danger" data-dch="' + esc(c.id) + '" type="button">删</button>' : '') + '</div></div>'; }).join("") + '</div>' +
            '<div class="fp-sec"><div class="fp-sh"><h2 class="fp-st">全部作品</h2><button id="fp-np" class="fp-pill primary" type="button">+ 新建</button></div>' +
            state.projects.map(function (p) { var act = p.id === state.activeProjectId; return '<div class="fp-li"><div class="fp-info"><div class="fp-it">' + esc(p.title) + (act ? '<span class="fp-bdg">当前</span>' : '') + '</div><div class="fp-is">' + p.chapters.length + ' 章 · ' + fmtDateShort(p.updatedAt) + '</div></div><div style="display:flex;gap:4px;">' + (!act ? '<button class="fp-pill" data-sp="' + esc(p.id) + '" type="button">打开</button>' : '') + (state.projects.length > 1 ? '<button class="fp-pill danger" data-dp="' + esc(p.id) + '" type="button">删</button>' : '') + '</div></div>'; }).join("") + '</div>';
          $("#fp-ac").onclick = async function () { var c = newChapter("第" + (proj.chapters.length + 1) + "章"); proj.chapters.push(c); proj.activeChapterId = c.id; await save(); render(); };
          $("#fp-np").onclick = function () {
            openModal("新建作品", '<div class="fp-fld"><label>标题</label><input id="nt" class="fp-inp"></div><button id="no" class="fp-pill primary" type="button">创建</button>', function (mb) {
              mb.querySelector("#no").onclick = async function () { var p = newProject(mb.querySelector("#nt").value.trim(), "wechat"); state.projects.unshift(p); state.activeProjectId = p.id; await save(); closeModal(); render(); };
            });
          };
          main.querySelectorAll("[data-sc]").forEach(function (b) { b.onclick = async function () { proj.activeChapterId = b.dataset.sc; await save(); render(); }; });
          main.querySelectorAll("[data-dch]").forEach(function (b) { b.onclick = async function () { proj.chapters = proj.chapters.filter(function (x) { return x.id !== b.dataset.dch; }); proj.activeChapterId = proj.chapters[0].id; await save(); render(); }; });
          main.querySelectorAll("[data-sp]").forEach(function (b) { b.onclick = async function () { state.activeProjectId = b.dataset.sp; await save(); render(); }; });
          main.querySelectorAll("[data-dp]").forEach(function (b) { b.onclick = async function () { if (await roche.ui.confirm({ title: "删除作品", message: "确定删除吗？" })) { state.projects = state.projects.filter(function (x) { return x.id !== b.dataset.dp; }); state.activeProjectId = state.projects[0].id; await save(); render(); } }; });
        }

        async function gatherCtx(proj) {
          var parts = [];
          for (var i = 0; i < proj.characters.length; i++) {
            var c = proj.characters[i];
            parts.push("【" + (c.handle || c.name) + (c.isMe ? "（我）" : "") + "】" + (c.persona || c.bio || ""));
            if (!c.conversationId) continue;
            if (state.settings.useMemory) {
              try {
                var lt = await roche.memory.getLongTerm({ conversationId: c.conversationId, limit: 40 });
                var f = ((lt && lt.facts) || []).slice(0, 15).map(function (x) { return x.summaryText || x.action || x.text || ""; }).filter(Boolean).join("；");
                if ((lt && lt.core && lt.core.summary) || f) parts.push("记忆：" + [(lt && lt.core && lt.core.summary) || "", f].filter(Boolean).join(" | "));
              } catch (e) {}
            }
            if (state.settings.useWorldbook && roche.worldbook && roche.worldbook.getEffectiveEntries) {
              try {
                var wb = await roche.worldbook.getEffectiveEntries({ conversationId: c.conversationId, includeGlobal: true, includeMounted: true });
                var en = ((wb && wb.entries) || []).slice(0, 10).map(function (x) { return (x.title ? x.title + "：" : "") + (x.content || ""); }).join("\n");
                if (en) parts.push("世界书：\n" + en);
              } catch (e) {}
            }
            if (state.settings.useRecentChat) {
              try {
                var st = await roche.memory.getShortTerm({ conversationId: c.conversationId, limit: 15 });
                var ln = (st || []).slice(-15).map(function (m) { return (m.senderHandle || m.senderName || "?") + "：" + String(m.text || "").slice(0, 80); }).join("\n");
                if (ln) parts.push("最近聊天：\n" + ln);
              } catch (e) {}
            }
          }
          return parts.join("\n\n");
        }

        function openAiModal() {
          var proj = getProj(), ch = getCh();
          if (!proj.characters.length) { toast("请先添加或导入角色"); return; }
          openModal("✨ AI 改编生成", '<div class="fp-fld"><label>目标</label><select id="am" class="fp-sel"><option value="single">单聊</option><option value="group">群聊</option><option value="moments">朋友圈</option></select></div><div class="fp-fld"><label>剧情提示（可选）</label><textarea id="at" class="fp-ta" placeholder="例：雨夜互相嘴硬其实很关心…"></textarea></div><button id="ago" class="fp-pill primary" type="button">生成并写入</button>', function (mb) {
            mb.querySelector("#ago").onclick = async function () {
              var tg = mb.querySelector("#am").value, tp = mb.querySelector("#at").value.trim(); closeModal();
              setBusy("正在读取上下文并生成…");
              try {
                var ctx = await gatherCtx(proj), names = proj.characters.map(function (c) { return c.handle || c.name; }).join("、");
                var schema = tg === "moments" ? '{"moments":[{"author":"角色名","text":"正文","tr":"","comments":[{"author":"角色名","text":"评论"}]}]}' : '{"messages":[{"sender":"角色名","type":"text|voice|system","text":"内容","tr":""}]}';
                var sys = "你是捡手机文学创作引擎，只输出合法JSON。\n角色：" + names + "。\n" + (state.settings.bilingual ? "外语请在tr附中文译文。\n" : "tr留空。\n") + (state.settings.customStyle ? "文风：" + state.settings.customStyle + "\n" : "") + "格式：" + schema + "\n\n" + ctx;
                var res = await roche.ai.chat({ messages: [{ role: "system", content: sys }, { role: "user", content: "创作" + (tg === "moments" ? "2-3条朋友圈及评论" : "8-12条对话") + (tp ? "。" + tp : "") }], temperature: 0.8 });
                var data = parseJsonBlock(res && res.text); if (!data) throw new Error("JSON 解析失败，请重试");
                var match = function (nm) { var hit = proj.characters.find(function (c) { return c.handle === nm || c.name === nm; }); return hit ? hit.id : proj.characters[0].id; };
                var now = Date.now();
                if (tg === "moments" && Array.isArray(data.moments)) {
                  data.moments.forEach(function (mm, i) { ch.moments.unshift({ id: uid("mm"), authorId: match(mm.author), text: String(mm.text || ""), tr: String(mm.tr || ""), at: now - i * 60000, timeLabel: fmtDateShort(now - i * 60000), comments: (mm.comments || []).map(function (cm) { return { authorId: match(cm.author), text: String(cm.text || "") }; }) }); });
                } else if (Array.isArray(data.messages)) {
                  var co = tg === "group" ? ch.groupChat : ch.singleChat;
                  data.messages.forEach(function (m, i) { var t = (m.type === "voice" || m.type === "system") ? m.type : "text", tx = String(m.text || ""); co.messages.push({ id: uid("m"), type: t, senderId: t === "system" ? "" : match(m.sender), text: tx, tr: String(m.tr || ""), duration: t === "voice" ? Math.max(2, Math.min(59, Math.round(tx.length / 3))) : 0, at: now + i * 60000, timeLabel: fmtClock(now + i * 60000) }); });
                }
                ui.pmode = tg; ui.tab = "preview"; await save(); render(); toast("已生成并写入当前章节");
              } catch (e) { toast("生成失败：" + ((e && e.message) || e)); }
              finally { setBusy(""); }
            };
          });
        }

        function openSettings() {
          var s = state.settings;
          openModal("⚙ 设置",
            '<label class="fp-chk"><input id="sm" type="checkbox"' + (s.useMemory ? " checked" : "") + '><span>读取长期记忆</span></label>' +
            '<label class="fp-chk"><input id="sw" type="checkbox"' + (s.useWorldbook ? " checked" : "") + '><span>读取有效世界书</span></label>' +
            '<label class="fp-chk"><input id="sc" type="checkbox"' + (s.useRecentChat ? " checked" : "") + '><span>读取最近聊天</span></label>' +
            '<label class="fp-chk"><input id="sb" type="checkbox"' + (s.bilingual ? " checked" : "") + '><span>外语双语译文</span></label>' +
            '<div class="fp-fld"><label>自定义文风</label><textarea id="ss" class="fp-ta">' + esc(s.customStyle || "") + '</textarea></div>' +
            '<div style="display:flex;gap:8px;"><button id="sv" class="fp-pill primary" type="button">保存</button><button id="sr" class="fp-pill danger" type="button">清空插件数据</button></div>',
            function (mb) {
              mb.querySelector("#sv").onclick = async function () {
                s.useMemory = mb.querySelector("#sm").checked; s.useWorldbook = mb.querySelector("#sw").checked;
                s.useRecentChat = mb.querySelector("#sc").checked; s.bilingual = mb.querySelector("#sb").checked;
                s.customStyle = mb.querySelector("#ss").value.trim(); await save(); closeModal(); toast("已保存");
              };
              mb.querySelector("#sr").onclick = async function () {
                if (await roche.ui.confirm({ title: "清空数据", message: "仅清除插件私有存储，不影响 Roche 主记忆。" })) {
                  await roche.storage.delete(STORAGE_KEY); state = defaultState(); closeModal(); render(); toast("已清空");
                }
              };
            }
          );
        }

        function render() {
          var p = getProj(), c = getCh();
          $("#fp-pt").textContent = p.title;
          $("#fp-ps").textContent = c.title + " · " + p.characters.length + " 位角色";
          root.querySelectorAll(".fp-tab").forEach(function (b) { b.classList.toggle("active", b.dataset.tab === ui.tab); });
          var m = $("#fp-main");
          if (ui.tab === "preview") renderPreview(m);
          else if (ui.tab === "editor") renderEditor(m);
          else if (ui.tab === "chars") renderChars(m);
          else renderProjects(m);
        }

        $("#fp-back").onclick = function () { roche.ui.closeApp(); };
        $("#fp-ai").onclick = openAiModal;
        $("#fp-set").onclick = openSettings;
        $("#fp-mc").onclick = closeModal;
        $("#fp-mask").onclick = function (e) { if (e.target === $("#fp-mask")) closeModal(); };
        root.querySelectorAll(".fp-tab").forEach(function (b) { b.onclick = function () { ui.tab = b.dataset.tab; render(); }; });
        render();

        this._cleanup = function () {
          disposed = true;
          stopAudio();
          if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
          container.replaceChildren();
        };
      },
      async unmount(container) {
        if (typeof this._cleanup === "function") { this._cleanup(); this._cleanup = null; }
        else if (container) container.replaceChildren();
      }
    }]
  });
})();
