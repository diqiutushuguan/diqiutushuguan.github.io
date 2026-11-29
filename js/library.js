/* ============================================================
   風都図書館 — DATA / 本地书架数据
   ------------------------------------------------------------
   书架与网站书脊都保存在浏览器 localStorage。
   如需改初始示例，编辑下面的 SEED；用户改动不会被这里覆盖。
   ============================================================ */

(function () {
  "use strict";

  var STORAGE_KEY = "fuuto-library:v1";
  var VERSION = 1;
  var MAX_SHELVES = 24;
  var MAX_BOOKS = 18;

  function seedShelves() {
    return [
      {
        id: "daily",
        name: "常用",
        en: "DAILY",
        note: "每天第一站。",
        books: [
          { id: "github", title: "GitHub", url: "https://github.com", note: "代码与项目" },
          { id: "bilibili", title: "哔哩哔哩", url: "https://www.bilibili.com", note: "视频与番剧" },
          { id: "zhihu", title: "知乎", url: "https://www.zhihu.com", note: "问答与长文" },
          { id: "douban", title: "豆瓣", url: "https://www.douban.com", note: "书影音" },
          { id: "google", title: "Google", url: "https://www.google.com", note: "搜索" },
          { id: "gmail", title: "Gmail", url: "https://mail.google.com", note: "邮件" },
          { id: "notion", title: "Notion", url: "https://www.notion.so", note: "笔记与计划" },
          { id: "xiaohongshu", title: "小红书", url: "https://www.xiaohongshu.com", note: "生活灵感" }
        ]
      },
      {
        id: "tools",
        name: "工具",
        en: "TOOLS",
        note: "写东西时顺手拿起。",
        books: [
          { id: "mdn", title: "MDN", url: "https://developer.mozilla.org", note: "Web 文档" },
          { id: "caniuse", title: "Can I use", url: "https://caniuse.com", note: "兼容性查询" },
          { id: "figma", title: "Figma", url: "https://www.figma.com", note: "界面与协作" },
          { id: "tinypng", title: "TinyPNG", url: "https://tinypng.com", note: "图片压缩" },
          { id: "stackoverflow", title: "Stack Overflow", url: "https://stackoverflow.com", note: "问题与答案" },
          { id: "codepen", title: "CodePen", url: "https://codepen.io", note: "前端试验场" },
          { id: "excalidraw", title: "Excalidraw", url: "https://excalidraw.com", note: "随手画图" },
          { id: "regex101", title: "Regex101", url: "https://regex101.com", note: "正则调试" }
        ]
      },
      {
        id: "reading",
        name: "阅读",
        en: "READING",
        note: "放进书签，慢慢读。",
        books: [
          { id: "wikipedia", title: "Wikipedia", url: "https://www.wikipedia.org", note: "百科" },
          { id: "archive", title: "Internet Archive", url: "https://archive.org", note: "旧网页档案" },
          { id: "sspai", title: "少数派", url: "https://sspai.com", note: "数字生活" },
          { id: "ruanyifeng", title: "阮一峰的网络日志", url: "https://www.ruanyifeng.com", note: "技术与随笔" },
          { id: "juejin", title: "掘金", url: "https://juejin.cn", note: "中文技术社区" },
          { id: "36kr", title: "36氪", url: "https://36kr.com", note: "商业与科技" },
          { id: "theverge", title: "The Verge", url: "https://www.theverge.com", note: "科技媒体" },
          { id: "weread", title: "微信读书", url: "https://weread.qq.com", note: "读一点书" }
        ]
      },
      {
        id: "design",
        name: "设计",
        en: "DESIGN",
        note: "看别人怎么摆放空白。",
        books: [
          { id: "arena", title: "Are.na", url: "https://www.are.na", note: "视觉收藏" },
          { id: "awwwards", title: "Awwwards", url: "https://www.awwwards.com", note: "网页作品" },
          { id: "zcool", title: "站酷", url: "https://www.zcool.com.cn", note: "中文设计社区" },
          { id: "lusion", title: "Lusion", url: "https://lusion.co", note: "实验交互" },
          { id: "dribbble", title: "Dribbble", url: "https://dribbble.com", note: "界面灵感" },
          { id: "fontsinuse", title: "Fonts In Use", url: "https://fontsinuse.com", note: "字体现场" },
          { id: "coolors", title: "Coolors", url: "https://coolors.co", note: "配色" },
          { id: "godly", title: "Godly", url: "https://godly.website", note: "网页灵感" }
        ]
      },
      {
        id: "media",
        name: "影音",
        en: "MEDIA",
        note: "声音与画面。",
        books: [
          { id: "youtube", title: "YouTube", url: "https://www.youtube.com", note: "视频" },
          { id: "netease", title: "网易云音乐", url: "https://music.163.com", note: "音乐" },
          { id: "vimeo", title: "Vimeo", url: "https://vimeo.com", note: "短片" },
          { id: "soundcloud", title: "SoundCloud", url: "https://soundcloud.com", note: "声音" },
          { id: "spotify", title: "Spotify", url: "https://open.spotify.com", note: "歌单" },
          { id: "bandcamp", title: "Bandcamp", url: "https://bandcamp.com", note: "独立音乐" },
          { id: "twitch", title: "Twitch", url: "https://www.twitch.tv", note: "直播" },
          { id: "qqvideo", title: "腾讯视频", url: "https://v.qq.com", note: "剧集与电影" }
        ]
      },
      {
        id: "archive-shelf",
        name: "收集",
        en: "ARCHIVE",
        note: "暂时没有归类的，都放这里。",
        books: [
          { id: "pinterest", title: "Pinterest", url: "https://www.pinterest.com", note: "图片灵感" },
          { id: "behance", title: "Behance", url: "https://www.behance.net", note: "作品展示" },
          { id: "producthunt", title: "Product Hunt", url: "https://www.producthunt.com", note: "新产品" },
          { id: "hn", title: "Hacker News", url: "https://news.ycombinator.com", note: "技术新闻" },
          { id: "reddit", title: "Reddit", url: "https://www.reddit.com", note: "社区讨论" },
          { id: "okjike", title: "即刻", url: "https://okjike.com", note: "日常发现" },
          { id: "xiaoyuzhou", title: "小宇宙", url: "https://www.xiaoyuzhoufm.com", note: "播客" },
          { id: "linear", title: "Linear", url: "https://linear.app", note: "项目与产品" }
        ]
      }
    ];
  }

  function cloneSeed() {
    return JSON.parse(JSON.stringify(seedShelves()));
  }

  function makeId(prefix) {
    var random =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
    return String(prefix || "id") + "-" + random.replace(/-/g, "").slice(0, 12);
  }

  function normalizeUrl(raw) {
    var value = String(raw == null ? "" : raw).trim();
    if (!value) return "";

    if (!/^https?:\/\//i.test(value)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return "";
      value = "https://" + value;
    }

    try {
      var url = new URL(value);
      if (!url.hostname) return "";
      return url.href;
    } catch (error) {
      return "";
    }
  }

  function domainOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./i, "");
    } catch (error) {
      return "";
    }
  }

  function text(value, max) {
    return String(value == null ? "" : value).trim().slice(0, max);
  }

  function cleanBook(book) {
    if (!book || typeof book !== "object") return null;
    var url = normalizeUrl(book.url);
    if (!url) return null;
    var title = text(book.title, 60);
    if (!title) return null;
    return {
      id: text(book.id, 80) || makeId("book"),
      title: title,
      url: url,
      note: text(book.note, 120)
    };
  }

  function cleanShelf(shelf) {
    if (!shelf || typeof shelf !== "object") return null;
    var name = text(shelf.name, 16);
    if (!name) return null;
    var books = Array.isArray(shelf.books) ? shelf.books.map(cleanBook).filter(Boolean) : [];
    return {
      id: text(shelf.id, 80) || makeId("shelf"),
      name: name,
      en: text(shelf.en, 18).toUpperCase(),
      note: text(shelf.note, 80),
      books: books.slice(0, MAX_BOOKS)
    };
  }

  function sanitize(raw) {
    if (!raw || typeof raw !== "object") return null;
    var shelves = Array.isArray(raw.shelves) ? raw.shelves.map(cleanShelf).filter(Boolean) : [];
    if (!shelves.length) return null;
    shelves = shelves.slice(0, MAX_SHELVES);

    var active = text(raw.activeShelfId, 80);
    if (!shelves.some(function (shelf) { return shelf.id === active; })) {
      active = shelves[0].id;
    }

    return { version: VERSION, activeShelfId: active, shelves: shelves };
  }

  function storageAvailable() {
    try {
      var test = "__fuuto_test__";
      localStorage.setItem(test, "1");
      localStorage.removeItem(test);
      return true;
    } catch (error) {
      return false;
    }
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = sanitize(JSON.parse(raw));
        if (parsed) return parsed;
      }
    } catch (error) {
      /* 损坏的数据按首次访问处理 */
    }
    var shelves = cloneSeed();
    return { version: VERSION, activeShelfId: shelves[0].id, shelves: shelves };
  }

  function save(state) {
    try {
      var payload = {
        version: VERSION,
        activeShelfId: state.activeShelfId,
        shelves: state.shelves.map(function (shelf) {
          return {
            id: shelf.id,
            name: shelf.name,
            en: shelf.en,
            note: shelf.note,
            books: shelf.books.map(function (book) {
              return { id: book.id, title: book.title, url: book.url, note: book.note };
            })
          };
        })
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  window.FUUTO_LIBRARY = {
    STORAGE_KEY: STORAGE_KEY,
    VERSION: VERSION,
    MAX_SHELVES: MAX_SHELVES,
    MAX_BOOKS: MAX_BOOKS,
    load: load,
    save: save,
    storageAvailable: storageAvailable,
    normalizeUrl: normalizeUrl,
    domainOf: domainOf,
    makeId: makeId,
    seed: cloneSeed
  };
})();
