/* ============================================================
   風都図書館 — APP
   Shelves, entrance flight, top view, local bookmarks.
   ============================================================ */

(function () {
  "use strict";

  var lib = window.FUUTO_LIBRARY;
  if (!lib) return;

  var state = lib.load();
  var activeId = state.activeShelfId;
  var isEditing = false;
  var isIntroActive = false;
  var isNarrow = false;
  var isBooting = true;
  var storageOk = true;
  var storageWarned = false;
  var introTimer = 0;
  var introDelayMax = 0;
  var resizeTimer = 0;
  var toastTimer = 0;
  var toastHideTimer = 0;
  var deleteTimer = 0;
  var deleteConfirm = false;
  var editorMode = null;
  var pendingPlanShelf = null;
  var pendingPlanAdd = false;
  var currentView = null;
  var saveWarned = false;
  var switching = false;
  var switchTimer = 0;

  var root = document.documentElement;

  var el = {
    world: document.getElementById("world"),
    topbar: document.getElementById("topbar"),
    dock: document.getElementById("dock"),
    skipLink: document.querySelector(".skip"),
    shelfIndex: document.getElementById("shelf-index"),
    shelfName: document.getElementById("shelf-name"),
    shelfEn: document.getElementById("shelf-en"),
    shelfNote: document.getElementById("shelf-note"),
    dockCount: document.getElementById("dock-count"),
    dockMode: document.getElementById("dock-mode"),
    dockHint: document.getElementById("dock-hint"),
    btnPrev: document.getElementById("btn-prev"),
    btnNext: document.getElementById("btn-next"),
    btnAddBook: document.getElementById("btn-add-book"),
    btnOverview: document.getElementById("btn-overview"),
    btnAddShelf: document.getElementById("btn-add-shelf"),
    btnEdit: document.getElementById("btn-edit"),
    btnEditLabel: document.getElementById("btn-edit-label"),
    btnHelp: document.getElementById("btn-help"),
    intro: document.getElementById("intro"),
    introShelves: document.getElementById("intro-shelves"),
    introBooks: document.getElementById("intro-books"),
    skipIntro: document.getElementById("skip-intro"),
    live: document.getElementById("live"),
    toast: document.getElementById("toast"),
    planDialog: document.getElementById("plan-dialog"),
    planBoard: document.getElementById("plan-board"),
    planCurrent: document.getElementById("plan-current"),
    planAdd: document.getElementById("plan-add"),
    editDialog: document.getElementById("edit-dialog"),
    editorContent: document.getElementById("editor-content"),
    helpDialog: document.getElementById("help-dialog")
  };

  /* ------------------------------------------------------------
     Small utilities
     ------------------------------------------------------------ */

  function pad(value, length) {
    var text = String(value);
    while (text.length < (length || 2)) text = "0" + text;
    return text;
  }

  function emit(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function hashString(value) {
    var text = String(value || "");
    var hash = 0;
    for (var i = 0; i < text.length; i += 1) {
      hash = (hash * 31 + text.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }

  function findShelf(id) {
    for (var i = 0; i < state.shelves.length; i += 1) {
      if (state.shelves[i].id === id) return state.shelves[i];
    }
    return null;
  }

  function activeShelf() {
    return findShelf(activeId) || state.shelves[0];
  }

  function totalBooks() {
    return state.shelves.reduce(function (sum, shelf) {
      return sum + shelf.books.length;
    }, 0);
  }

  function setLive(message) {
    if (!el.live) return;
    el.live.textContent = "";
    window.setTimeout(function () {
      el.live.textContent = message;
    }, 30);
  }

  function motionScale() {
    var raw = window.getComputedStyle(root).getPropertyValue("--site-motion");
    var value = parseFloat(raw);
    return Number.isFinite(value) ? Math.max(0, value) : 1;
  }

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function focusSafely(node) {
    if (!node) return;
    try {
      node.focus({ preventScroll: true });
    } catch (error) {
      node.focus();
    }
  }

  /* ------------------------------------------------------------
     View / scale
     ------------------------------------------------------------ */

  function computeView() {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var narrow = vw <= 760;
    var shelfW = narrow ? 396 : 780;
    var shelfH = narrow ? 620 : 660;

    var focusScale = Math.min(
      (vw - (narrow ? 22 : 80)) / shelfW,
      (vh - (narrow ? 188 : 248)) / shelfH,
      narrow ? 1 : 1.05
    );
    focusScale = Math.max(0.2, focusScale);

    var shelfCount = state.shelves.length;
    var cols = narrow ? 1 : Math.min(3, Math.max(1, shelfCount));
    var rows = narrow ? 1 : Math.ceil(shelfCount / cols);
    var introScale = focusScale;

    if (!narrow) {
      var gridW = (cols - 1) * 950 + shelfW;
      var depth = Math.min(rows - 1, 3) * 78;
      introScale = Math.min(
        (vw - 64) / gridW,
        (vh - 82) / (shelfH + depth),
        0.82
      );
      introScale = Math.max(0.22, introScale);
    }

    root.style.setProperty("--shelf-w", shelfW + "px");
    root.style.setProperty("--shelf-h", shelfH + "px");
    root.style.setProperty("--shelf-depth", (narrow ? 82 : 168) + "px");
    root.style.setProperty("--focus-scale", focusScale.toFixed(4));
    root.style.setProperty("--intro-scale", introScale.toFixed(4));
    document.body.classList.toggle("is-narrow", narrow);
    isNarrow = narrow;

    currentView = {
      narrow: narrow,
      shelfW: shelfW,
      shelfH: shelfH,
      focusScale: focusScale,
      introScale: introScale,
      cols: cols,
      rows: rows
    };

    return currentView;
  }

  function positionFor(index, view) {
    if (view.narrow) {
      return { x: 0, y: 0, z: 0, delay: 0 };
    }

    var cols = view.cols;
    var row = Math.floor(index / cols);
    var rowStart = row * cols;
    var countInRow = Math.min(cols, state.shelves.length - rowStart);
    var col = index - rowStart;
    var x = (col - (countInRow - 1) / 2) * 950;
    var y = -row * 56;
    var z = -row * 660;
    var delay = Math.min(row, 4) * 120 + col * 35;

    return { x: x, y: y, z: z, delay: delay };
  }

  /* ------------------------------------------------------------
     Book visual helpers
     ------------------------------------------------------------ */

  function spineTitle(title) {
    var text = String(title || "");
    var chars = Array.from(text);
    var cjk = /[\u3040-\u30ff\u3400-\u9fff]/.test(text);
    var max = cjk ? 8 : 13;
    if (chars.length <= max) return text;
    return chars.slice(0, max - 1).join("") + "…";
  }

  function toneFor(book, index) {
    var value = (hashString(book.id || book.title) + index * 3) % 10;
    if (value === 0 || value === 7) return "ink";
    if (value === 2 || value === 5) return "ash";
    return "paper";
  }

  function bookMetrics(title, id, index) {
    var shown = spineTitle(title);
    var chars = Array.from(shown);
    var cjk = /[\u3040-\u30ff\u3400-\u9fff]/.test(title);
    var hash = hashString(id || title);
    var widthBase = isNarrow ? 65 : 78;
    var widthExtra = isNarrow ? 14 : 25;
    var width = widthBase + Math.min(widthExtra, chars.length * (isNarrow ? 1.2 : 1.7)) + (hash % 5);
    width = Math.min(width, isNarrow ? 84 : 106);

    var height = isNarrow ? 108 + (hash % 22) : 128 + (hash % 27);
    var fontSize = isNarrow ? 12.5 : 14;
    if (chars.length > 10) fontSize -= 1.5;
    else if (chars.length > 8) fontSize -= 0.5;
    if (cjk) fontSize -= 0.5;
    fontSize = Math.max(10.5, fontSize);

    return {
      width: Math.round(width),
      height: Math.round(height),
      fontSize: Math.round(fontSize * 10) / 10
    };
  }

  /* ------------------------------------------------------------
     Render the shelves
     ------------------------------------------------------------ */

  function renderStage() {
    var view = currentView || computeView();
    var fragment = document.createDocumentFragment();
    var maxDelay = 0;

    state.shelves.forEach(function (shelf, index) {
      var position = positionFor(index, view);
      maxDelay = Math.max(maxDelay, position.delay);
      fragment.appendChild(createShelf(shelf, index, position));
    });

    introDelayMax = maxDelay;
    el.world.replaceChildren(fragment);
    applyFocusState();
    emit("fuuto:stage-render");
  }

  function createShelf(shelf, index, position) {
    var node = document.createElement("article");
    node.className = "shelf" + (shelf.id === activeId ? " is-active" : "");
    node.dataset.shelfId = shelf.id;
    node.style.setProperty("--x", position.x + "px");
    node.style.setProperty("--y", position.y + "px");
    node.style.setProperty("--z", position.z + "px");
    node.style.setProperty("--delay", position.delay + "ms");

    var note = shelf.note ? shelf.note : "还没有写简介。";
    var en = shelf.en ? '<span class="case__en">' + esc(shelf.en) + "</span>" : "";

    var rows = "";
    var perRow = isNarrow ? 3 : 6;
    var bookCount = shelf.books.length;
    var rowCount = Math.max(3, Math.ceil(bookCount / perRow));
    var canAdd = bookCount < lib.MAX_BOOKS;
    var addRow = canAdd ? (bookCount === 0 ? 0 : rowCount - 1) : -1;
    var baseCount = Math.floor(bookCount / rowCount);
    var extra = bookCount % rowCount;
    var cursor = 0;
    var flatIndex = 0;

    for (var rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
      var count = baseCount + (rowIndex < extra ? 1 : 0);
      var rowBooks = shelf.books.slice(cursor, cursor + count);
      cursor += count;
      var rowHtml = "";

      rowBooks.forEach(function (book) {
        rowHtml += spineHTML(book, index, flatIndex, shelf);
        flatIndex += 1;
      });

      if (rowIndex === addRow) {
        if (bookCount === 0) {
          rowHtml +=
            '<p class="case__empty" aria-hidden="true">空书架。<br><span>点右边 ＋ 放入第一本书</span></p>';
        }
        rowHtml += addSpineHTML(shelf);
      }

      rows += '<div class="case__row">' + rowHtml + "</div>";
    }

    node.innerHTML =
      '<div class="shelf__fly">' +
        '<div class="case">' +
          '<div class="case__top" aria-hidden="true"></div>' +
          '<div class="case__face">' +
            '<header class="case__head">' +
              '<div class="case__head-row">' +
                "<div>" +
                  '<p class="case__kicker">SHELF ' + pad(index + 1) + " / FUUTO</p>" +
                  '<h2 class="case__title" id="shelf-title-' + index + '">' + esc(shelf.name) + "</h2>" +
                  en +
                  '<p class="case__note">' + esc(note) + "</p>" +
                "</div>" +
                '<div class="case__head-side">' +
                  '<p class="case__count">' + pad(shelf.books.length) + " / " + lib.MAX_BOOKS + " BOOKS</p>" +
                  '<button type="button" class="case__edit" data-edit-shelf data-shelf-id="' + esc(shelf.id) + '" aria-label="编辑书架 ' + esc(shelf.name) + '">' +
                    '<span class="case__edit-icon" aria-hidden="true">✎</span>编辑书架' +
                  "</button>" +
                "</div>" +
              "</div>" +
            "</header>" +
            '<div class="case__rows">' + rows + "</div>" +
            '<span class="case__mark" aria-hidden="true">NO. ' + pad(index + 1) + " — EARTH BOOKSHELF</span>" +
          "</div>" +
        "</div>" +
      "</div>";

    return node;
  }

  function spineHTML(book, shelfIndex, bookIndex, shelf) {
    var shown = spineTitle(book.title);
    var metric = bookMetrics(book.title, book.id, bookIndex);
    var tone = toneFor(book, bookIndex);
    var domain = lib.domainOf(book.url);
    var style =
      "--w:" + metric.width + "px;--h:" + metric.height + "px;--fs:" + metric.fontSize + "px";
    var data =
      'data-book-id="' + esc(book.id) + '" data-shelf-id="' + esc(shelf.id) + '"';
    // 长中文书名排成两列竖排，书脊能看全，不必只留一个省略号。
    var titleClass =
      "spine__title" +
      (/[\u3040-\u30ff\u3400-\u9fff]/.test(shown) && Array.from(shown).length > 6
        ? " spine__title--wide"
        : "");

    if (isEditing) {
      return (
        '<button type="button" class="spine spine--' + tone + '" data-edit-book ' + data +
        ' style="' + style + '" title="编辑 ' + esc(book.title) + '" aria-label="编辑书籍 ' + esc(book.title) + '">' +
          '<span class="spine__no">' + pad(bookIndex + 1) + "</span>" +
          '<span class="' + titleClass + '">' + esc(shown) + "</span>" +
          '<span class="spine__act" aria-hidden="true">✎</span>' +
        "</button>"
      );
    }

    return (
      '<a class="spine spine--' + tone + '" href="' + esc(book.url) + '" target="_blank" rel="noopener noreferrer" ' + data +
      ' style="' + style + '" title="' + esc(book.title + " · " + domain) + '" aria-label="' + esc(book.title + "，打开 " + domain + "，在新标签页") + '">' +
        '<span class="spine__no">' + pad(bookIndex + 1) + "</span>" +
        '<span class="' + titleClass + '">' + esc(shown) + "</span>" +
        '<span class="spine__act" aria-hidden="true">↗</span>' +
      "</a>"
    );
  }

  function addSpineHTML(shelf) {
    return (
      '<button type="button" class="spine spine--add" data-add-book data-shelf-id="' + esc(shelf.id) + '" aria-label="向书架 ' + esc(shelf.name) + ' 添加书籍">' +
        '<span class="spine--add__plus" aria-hidden="true">＋</span>' +
        "<span>添加</span>" +
      "</button>"
    );
  }

  function applyFocusState() {
    var introOn = document.body.classList.contains("is-intro");
    var shelves = el.world.querySelectorAll(".shelf");

    Array.prototype.forEach.call(shelves, function (node) {
      var on = node.dataset.shelfId === activeId;
      node.classList.toggle("is-active", on);
      node.inert = introOn ? true : !on;

      if (!introOn && !on) {
        node.setAttribute("aria-hidden", "true");
      } else {
        node.removeAttribute("aria-hidden");
      }
    });
  }

  /* ------------------------------------------------------------
     Plan / top view
     ------------------------------------------------------------ */

  function renderPlan() {
    var fragment = document.createDocumentFragment();
    var active = activeShelf();

    state.shelves.forEach(function (shelf, index) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "plan-shelf" + (shelf.id === activeId ? " is-active" : "");
      button.dataset.planShelf = shelf.id;
      button.style.setProperty("--i", index);
      button.setAttribute("aria-current", shelf.id === activeId ? "true" : "false");
      button.setAttribute(
        "aria-label",
        "进入书架 " + shelf.name + "，" + shelf.books.length + " 本书" + (shelf.id === activeId ? "，当前书架" : "")
      );

      var mini = "";
      if (shelf.books.length === 0) {
        mini = '<span class="plan-shelf__mini--empty">EMPTY SHELF</span>';
      } else {
        shelf.books.forEach(function () {
          mini += "<i></i>";
        });
      }

      button.innerHTML =
        '<span class="plan-shelf__top">' +
          '<span class="plan-shelf__row">' +
            '<span class="plan-shelf__no">SHELF ' + pad(index + 1) + "</span>" +
            '<span class="plan-shelf__badge">当前 / NOW</span>' +
          "</span>" +
          '<span class="plan-shelf__name">' + esc(shelf.name) + "</span>" +
          (shelf.en ? '<span class="plan-shelf__en">' + esc(shelf.en) + "</span>" : "") +
          '<span class="plan-shelf__note">' + esc(shelf.note || "—") + "</span>" +
        "</span>" +
        '<span class="plan-shelf__mini" aria-hidden="true">' + mini + "</span>" +
        '<span class="plan-shelf__foot">' +
          '<span class="plan-shelf__count">' + pad(shelf.books.length) + " 本</span>" +
          '<span class="plan-shelf__go">进入 ↗</span>' +
        "</span>";

      fragment.appendChild(button);
    });

    el.planBoard.replaceChildren(fragment);
    el.planCurrent.textContent = active ? active.name : "—";
  }

  function openPlan() {
    if (isIntroActive) return;
    renderPlan();
    pendingPlanShelf = null;
    pendingPlanAdd = false;

    if (!el.planDialog.open) {
      el.planDialog.showModal();
    }

    el.planDialog.scrollTop = 0;
    document.body.classList.add("is-planning");
    el.btnOverview.setAttribute("aria-expanded", "true");
    setLive("俯视书架已打开。");

    window.requestAnimationFrame(function () {
      var activeCard = el.planBoard.querySelector(".plan-shelf.is-active");
      focusSafely(activeCard || el.planDialog.querySelector(".plan__close"));
    });
  }

  function closePlan() {
    if (el.planDialog.open) el.planDialog.close();
  }

  function onPlanClosed() {
    document.body.classList.remove("is-planning");
    el.btnOverview.setAttribute("aria-expanded", "false");

    var target = pendingPlanShelf;
    var wantsAdd = pendingPlanAdd;
    pendingPlanShelf = null;
    pendingPlanAdd = false;

    if (target) {
      window.setTimeout(function () {
        setActiveShelf(target);
      }, 40);
    } else if (wantsAdd) {
      window.setTimeout(function () {
        openShelfEditor(null);
      }, 70);
    }
  }

  /* ------------------------------------------------------------
     Dock
     ------------------------------------------------------------ */

  function updateDock() {
    var shelf = activeShelf();
    if (!shelf) return;

    var index = state.shelves.indexOf(shelf);
    el.shelfIndex.textContent = "SHELF " + pad(index + 1) + " / " + pad(state.shelves.length);
    el.shelfName.textContent = shelf.name;
    el.shelfEn.textContent = shelf.en || "";
    el.shelfNote.textContent = shelf.note || "—";
    el.dockCount.textContent = pad(shelf.books.length) + " 本";
    el.dockMode.textContent = isEditing ? "EDIT / 管理" : "LOCAL / 本地";
    el.btnPrev.disabled = state.shelves.length < 2;
    el.btnNext.disabled = state.shelves.length < 2;
    document.title = shelf.name + " — 風都図書館";
    resetHint();
  }

  function resetHint() {
    if (!el.dockHint) return;
    el.dockHint.textContent = isEditing
      ? "管理：点书脊编辑；书架标题旁可改书架"
      : "点击书脊，在新标签页打开 ↗";
  }

  function hintFor(node) {
    if (!node || !el.dockHint) return;
    var shelf = findShelf(node.dataset.shelfId);
    if (!shelf) return;
    var book = null;
    for (var i = 0; i < shelf.books.length; i += 1) {
      if (shelf.books[i].id === node.dataset.bookId) {
        book = shelf.books[i];
        break;
      }
    }
    if (!book) return;
    var domain = lib.domainOf(book.url);
    el.dockHint.textContent = isEditing
      ? book.title + " · 点击编辑"
      : book.title + "  ↗  " + domain;
  }

  /* ------------------------------------------------------------
     State changes
     ------------------------------------------------------------ */

  function persist() {
    var ok = lib.save(state);
    if (!ok && !saveWarned) {
      saveWarned = true;
      showToast("无法写入本地存储：这次修改只在当前页面有效。");
    }
    return ok;
  }

  function setActiveShelf(id) {
    var shelf = findShelf(id);
    if (!shelf || switching) return;
    if (activeId === id) {
      updateDock();
      return;
    }

    var fromId = activeId;
    var fromIndex = state.shelves.indexOf(activeShelf());
    var toIndex = state.shelves.indexOf(shelf);
    var direction = toIndex >= fromIndex ? 1 : -1;

    activeId = id;
    state.activeShelfId = id;
    persist();
    applyFocusState();
    updateDock();
    renderPlan();

    // 3D 层不在、或用户不要动效：直接切换，不走滑动状态机。
    if (!document.body.classList.contains("has-room3d") || prefersReducedMotion() || motionScale() <= 0.01) {
      // 少了 fuuto:shelf-change，3D 层不会自己换书架，这里补一次重建
      emit("fuuto:stage-render");
      setLive("已切换到书架：" + shelf.name);
      return;
    }

    switching = true;
    document.body.classList.add("is-switching");

    var target = el.world.querySelector('.shelf[data-shelf-id="' + id + '"]');
    if (target) {
      target.classList.add("is-measuring");
      target.inert = true;
    }

    emit("fuuto:shelf-change", { from: fromId, to: id, direction: direction });

    window.clearTimeout(switchTimer);
    switchTimer = window.setTimeout(finishSwitch, 1200);
    window.addEventListener("fuuto:shelf-settled", finishSwitch);
  }

  function finishSwitch() {
    if (!switching) return;
    switching = false;
    window.clearTimeout(switchTimer);
    window.removeEventListener("fuuto:shelf-settled", finishSwitch);

    document.body.classList.remove("is-switching");
    var target = el.world.querySelector(".shelf.is-active");
    if (target) {
      target.classList.remove("is-measuring");
      target.inert = false;
    }
    applyFocusState();
    setLive("已切换到书架：" + (activeShelf() ? activeShelf().name : ""));
  }

  function stepShelf(direction) {
    if (switching) return;
    if (state.shelves.length < 2) return;
    var index = state.shelves.indexOf(activeShelf());
    var next = (index + direction + state.shelves.length) % state.shelves.length;
    setActiveShelf(state.shelves[next].id);
  }

  function setEditing(next) {
    if (isIntroActive || switching) return;
    isEditing = Boolean(next);
    document.body.classList.toggle("is-editing", isEditing);
    el.btnEdit.setAttribute("aria-pressed", isEditing ? "true" : "false");
    el.btnEditLabel.textContent = isEditing ? "完成" : "管理";

    renderStage();
    updateDock();
    renderPlan();
    emit("fuuto:editing", { on: isEditing });

    setLive(isEditing ? "管理模式已开启。点击书脊编辑，点击书架标题旁编辑书架。" : "管理模式已关闭。");
  }

  function refreshStage() {
    renderStage();
    updateDock();
    renderPlan();
  }

  /* ------------------------------------------------------------
     Intro
     ------------------------------------------------------------ */

  function setChromeInert(on) {
    el.topbar.inert = on;
    el.dock.inert = on;
    if (el.skipLink) el.skipLink.inert = on;

    if (on) {
      el.topbar.setAttribute("aria-hidden", "true");
      el.dock.setAttribute("aria-hidden", "true");
    } else {
      el.topbar.removeAttribute("aria-hidden");
      el.dock.removeAttribute("aria-hidden");
    }
  }

  function startIntro() {
    isBooting = false;
    document.body.classList.remove("is-booting");

    var motion = motionScale();
    if (prefersReducedMotion() || motion <= 0.01) {
      finishIntro(true);
      return;
    }

    isIntroActive = true;
    document.body.classList.add("is-intro");
    document.body.classList.remove("is-settled");
    setChromeInert(true);
    applyFocusState();
    emit("fuuto:intro-start");

    el.introShelves.textContent = pad(state.shelves.length);
    el.introBooks.textContent = pad(totalBooks());

    var total = Math.round(2200 * motion + introDelayMax + 340);
    window.clearTimeout(introTimer);
    introTimer = window.setTimeout(function () {
      finishIntro(false);
    }, Math.max(650, total));

    setLive("书架正在进入房间。");
  }

  function finishIntro(immediate) {
    window.clearTimeout(introTimer);
    isIntroActive = false;
    isBooting = false;

    document.body.classList.remove("is-booting");
    document.body.classList.remove("is-intro");
    document.body.classList.add("is-settled");
    setChromeInert(false);
    applyFocusState();
    emit("fuuto:intro-skip");

    if (document.activeElement === el.skipIntro) {
      focusSafely(el.btnOverview);
    }

    if (!storageOk && !storageWarned) {
      storageWarned = true;
      window.setTimeout(function () {
        showToast("本地存储不可用：修改不会保留，请检查浏览器是否允许这个站点保存数据。");
      }, 700);
    }

    var shelf = activeShelf();
    setLive(shelf ? "已进入图书馆。当前书架：" + shelf.name : "已进入图书馆。");
  }

  /* ------------------------------------------------------------
     Editor: shared shell
     ------------------------------------------------------------ */

  function editorShell(kicker, title, body) {
    return (
      '<div class="editor__shell">' +
        '<header class="editor__head">' +
          "<div>" +
            '<p class="editor__kicker">' + esc(kicker) + "</p>" +
            '<h2 class="editor__title" id="editor-title">' + esc(title) + "</h2>" +
          "</div>" +
          '<button type="button" class="editor__close" data-editor-close aria-label="关闭">×</button>' +
        "</header>" +
        body +
      "</div>"
    );
  }

  function openEditorDialog() {
    if (el.editDialog.open) return;
    el.editDialog.showModal();
    window.requestAnimationFrame(function () {
      var first = el.editDialog.querySelector("input, select, textarea");
      if (first) {
        first.focus();
        if (first.tagName === "INPUT" && first.type === "text" && first.value) {
          first.select();
        }
      }
    });
  }

  function showEditorError(message) {
    var box = el.editDialog.querySelector("#editor-error");
    if (!box) return;
    box.textContent = message;
    box.classList.add("is-shown");
  }

  /* ------------------------------------------------------------
     Editor: book
     ------------------------------------------------------------ */

  function openBookEditor(shelfId, bookId) {
    if (isIntroActive) return;
    var shelf = findShelf(shelfId) || activeShelf();
    var book = null;

    if (bookId) {
      for (var i = 0; i < shelf.books.length; i += 1) {
        if (shelf.books[i].id === bookId) {
          book = shelf.books[i];
          break;
        }
      }
    }

    editorMode = {
      type: "book",
      shelfId: shelf.id,
      bookId: book ? book.id : null,
      isNew: !book
    };
    deleteConfirm = false;
    window.clearTimeout(deleteTimer);

    var isNew = !book;
    var title = isNew ? "添加书籍" : "编辑书籍";
    var kicker = isNew ? "NEW BOOK / 新书" : "EDIT BOOK / 编辑";

    var options = state.shelves.map(function (item) {
      var selected = item.id === shelf.id ? " selected" : "";
      return (
        '<option value="' + esc(item.id) + '"' + selected + ">" +
        esc(item.name) + " · " + item.books.length + "/" + lib.MAX_BOOKS +
        "</option>"
      );
    }).join("");

    var meta = "";
    if (book) {
      meta =
        '<div class="editor__meta">' +
          '<a class="editor__open" href="' + esc(book.url) + '" target="_blank" rel="noopener noreferrer">打开网站 ↗</a>' +
          '<span class="editor__date">' + esc(lib.domainOf(book.url)) + "</span>" +
        "</div>";
    }

    var deleteButton = book
      ? '<button type="button" class="btn--danger" id="editor-delete" data-confirm="0">删除这本书</button>'
      : "<span></span>";

    var body =
      '<form class="editor__form" id="editor-form" novalidate>' +
        '<div class="field">' +
          '<label for="book-title">名称 / TITLE</label>' +
          '<input id="book-title" name="title" type="text" maxlength="60" autocomplete="off" required placeholder="例如：GitHub" value="' + esc(book ? book.title : "") + '" />' +
        "</div>" +
        '<div class="field">' +
          '<label for="book-url">网址 / URL</label>' +
          '<input id="book-url" name="url" type="text" inputmode="url" autocomplete="off" spellcheck="false" required placeholder="github.com 或 https://…" value="' + esc(book ? book.url : "") + '" />' +
          '<p class="field__hint">没有写 https:// 会自动补上；只接受 http / https 地址。</p>' +
        "</div>" +
        '<div class="field-row">' +
          '<div class="field">' +
            '<label for="book-shelf">放到书架 / SHELF</label>' +
            '<select id="book-shelf" name="shelf">' + options + "</select>" +
          "</div>" +
          '<div class="field">' +
            '<label for="book-note">备注 / NOTE</label>' +
            '<input id="book-note" name="note" type="text" maxlength="120" autocomplete="off" placeholder="可选" value="' + esc(book ? book.note : "") + '" />' +
          "</div>" +
        "</div>" +
        meta +
        '<p class="editor__error" id="editor-error" role="alert"></p>' +
        '<div class="editor__foot">' +
          deleteButton +
          '<div class="editor__foot-right">' +
            '<button type="button" class="btn btn--ghost" data-editor-close>取消</button>' +
            '<button type="submit" class="btn btn--ink">' + (isNew ? "放上书架" : "保存") + "</button>" +
          "</div>" +
        "</div>" +
      "</form>";

    el.editorContent.innerHTML = editorShell(kicker, title, body);
    openEditorDialog();
  }

  function submitBook() {
    var form = el.editDialog.querySelector("#editor-form");
    if (!form) return;

    var title = form.querySelector("#book-title").value.trim();
    var rawUrl = form.querySelector("#book-url").value.trim();
    var note = form.querySelector("#book-note").value.trim();
    var targetId = form.querySelector("#book-shelf").value;
    var originShelf = findShelf(editorMode.shelfId);
    var target = findShelf(targetId);

    if (!title) {
      showEditorError("给这本书一个名字。");
      form.querySelector("#book-title").focus();
      return;
    }

    var url = lib.normalizeUrl(rawUrl);
    if (!url) {
      showEditorError("网址无效。请填写 http 或 https 地址，例如 github.com。");
      form.querySelector("#book-url").focus();
      return;
    }

    if (!target) {
      showEditorError("找不到目标书架，请重新选择。");
      return;
    }

    var wasNew = editorMode.isNew;
    var isMoving = !wasNew && originShelf && originShelf.id !== target.id;
    var willAdd = wasNew || isMoving;

    if (willAdd && target.books.length >= lib.MAX_BOOKS) {
      showEditorError("「" + target.name + "」已经有 " + lib.MAX_BOOKS + " 本书了，先整理或新建一座书架。");
      return;
    }

    var book;
    var focusBookId;

    if (wasNew) {
      book = {
        id: lib.makeId("book"),
        title: title,
        url: url,
        note: note
      };
      target.books.push(book);
      focusBookId = book.id;
    } else {
      var source = originShelf;
      var existing = null;
      if (source) {
        for (var i = 0; i < source.books.length; i += 1) {
          if (source.books[i].id === editorMode.bookId) {
            existing = source.books[i];
            break;
          }
        }
      }

      if (!existing) {
        showEditorError("这本书已经不存在，请关闭后重试。");
        return;
      }

      if (isMoving) {
        source.books = source.books.filter(function (item) {
          return item.id !== existing.id;
        });
      }

      existing.title = title;
      existing.url = url;
      existing.note = note;
      if (isMoving) target.books.push(existing);
      book = existing;
      focusBookId = existing.id;
    }

    if (target.id !== activeId) activeId = target.id;
    state.activeShelfId = activeId;

    el.editDialog.close();
    persist();
    refreshStage();

    showToast(wasNew ? "已加入「" + target.name + "」" : isMoving ? "已移到「" + target.name + "」" : "已保存");
    setLive("书籍已保存：" + book.title);
    window.requestAnimationFrame(function () {
      focusBook(target.id, focusBookId);
    });
  }

  /* ------------------------------------------------------------
     Editor: shelf
     ------------------------------------------------------------ */

  function openShelfEditor(shelfId) {
    if (isIntroActive) return;
    var shelf = shelfId ? findShelf(shelfId) : null;
    if (shelfId && !shelf) return;

    editorMode = {
      type: "shelf",
      shelfId: shelf ? shelf.id : null,
      isNew: !shelf
    };
    deleteConfirm = false;
    window.clearTimeout(deleteTimer);

    var isNew = !shelf;
    var title = isNew ? "新增书架" : "编辑书架";
    var kicker = isNew ? "NEW SHELF / 新的一排" : "EDIT SHELF / 书架信息";

    var deleteButton =
      !isNew && state.shelves.length > 1
        ? '<button type="button" class="btn--danger" id="editor-delete" data-confirm="0">删除整座书架</button>'
        : "<span></span>";

    var countNote = shelf
      ? '<p class="field__hint">这座书架上有 ' + shelf.books.length + " 本书，删除书架会一起移除。</p>"
      : '<p class="field__hint">新书架会出现在入场动画和俯视图里。</p>';

    var body =
      '<form class="editor__form" id="editor-form" novalidate>' +
        '<div class="field-row">' +
          '<div class="field">' +
            '<label for="editor-shelf-name">名称 / NAME</label>' +
            '<input id="editor-shelf-name" name="name" type="text" maxlength="16" autocomplete="off" required placeholder="例如：工具" value="' + esc(shelf ? shelf.name : "") + '" />' +
          "</div>" +
          '<div class="field">' +
            '<label for="editor-shelf-en">英文 / LABEL</label>' +
            '<input id="editor-shelf-en" name="en" type="text" maxlength="18" autocomplete="off" placeholder="例如：TOOLS" value="' + esc(shelf ? shelf.en : "") + '" />' +
          "</div>" +
        "</div>" +
        '<div class="field">' +
          '<label for="editor-shelf-note">简介 / NOTE</label>' +
          '<input id="editor-shelf-note" name="note" type="text" maxlength="80" autocomplete="off" placeholder="一句话描述这座书架" value="' + esc(shelf ? shelf.note : "") + '" />' +
          countNote +
        "</div>" +
        '<p class="editor__error" id="editor-error" role="alert"></p>' +
        '<div class="editor__foot">' +
          deleteButton +
          '<div class="editor__foot-right">' +
            '<button type="button" class="btn btn--ghost" data-editor-close>取消</button>' +
            '<button type="submit" class="btn btn--ink">' + (isNew ? "建好这座书架" : "保存") + "</button>" +
          "</div>" +
        "</div>" +
      "</form>";

    el.editorContent.innerHTML = editorShell(kicker, title, body);
    openEditorDialog();
  }

  function submitShelf() {
    var form = el.editDialog.querySelector("#editor-form");
    if (!form) return;

    var name = form.querySelector("#editor-shelf-name").value.trim();
    var en = form.querySelector("#editor-shelf-en").value.trim().toUpperCase();
    var note = form.querySelector("#editor-shelf-note").value.trim();

    if (!name) {
      showEditorError("给这座书架一个名字。");
      form.querySelector("#editor-shelf-name").focus();
      return;
    }

    var targetId;
    var wasNew = editorMode.isNew;

    if (wasNew) {
      if (state.shelves.length >= lib.MAX_SHELVES) {
        showEditorError("最多 " + lib.MAX_SHELVES + " 座书架。");
        return;
      }
      var shelf = {
        id: lib.makeId("shelf"),
        name: name,
        en: en,
        note: note,
        books: []
      };
      state.shelves.push(shelf);
      targetId = shelf.id;
    } else {
      var existing = findShelf(editorMode.shelfId);
      if (!existing) {
        showEditorError("这座书架已经不存在了。");
        return;
      }
      existing.name = name;
      existing.en = en;
      existing.note = note;
      targetId = existing.id;
    }

    activeId = targetId;
    state.activeShelfId = targetId;

    el.editDialog.close();
    persist();
    refreshStage();
    showToast(wasNew ? "已新增书架「" + name + "」" : "书架已保存");
    setLive("书架已保存：" + name);
    window.requestAnimationFrame(function () {
      focusShelfEdit(targetId);
    });
  }

  /* ------------------------------------------------------------
     Delete (two-step)
     ------------------------------------------------------------ */

  function handleDelete() {
    if (!editorMode) return;
    var button = el.editDialog.querySelector("#editor-delete");
    if (!button) return;

    if (!deleteConfirm) {
      deleteConfirm = true;
      button.dataset.confirm = "1";
      button.classList.add("is-confirming");
      button.textContent =
        editorMode.type === "book" ? "再点一次，删除这本书" : "再点一次，删除整座书架";
      window.clearTimeout(deleteTimer);
      deleteTimer = window.setTimeout(function () {
        deleteConfirm = false;
        if (!button.isConnected) return;
        button.dataset.confirm = "0";
        button.classList.remove("is-confirming");
        button.textContent =
          editorMode && editorMode.type === "book" ? "删除这本书" : "删除整座书架";
      }, 4000);
      return;
    }

    if (editorMode.type === "book") {
      deleteBook();
    } else {
      deleteShelf();
    }
  }

  function deleteBook() {
    var shelf = findShelf(editorMode.shelfId);
    if (!shelf) return;
    var removed = null;
    shelf.books = shelf.books.filter(function (book) {
      if (book.id === editorMode.bookId) {
        removed = book;
        return false;
      }
      return true;
    });
    if (!removed) return;

    el.editDialog.close();
    persist();
    refreshStage();
    showToast("已删除「" + removed.title + "」");
    setLive("已删除书籍：" + removed.title);
    window.requestAnimationFrame(function () {
      focusSafely(el.btnAddBook);
    });
  }

  function deleteShelf() {
    if (state.shelves.length <= 1) {
      showEditorError("至少要保留一座书架。");
      return;
    }

    var index = -1;
    var removed = null;
    for (var i = 0; i < state.shelves.length; i += 1) {
      if (state.shelves[i].id === editorMode.shelfId) {
        index = i;
        removed = state.shelves[i];
        break;
      }
    }
    if (!removed) return;

    var wasActive = removed.id === activeId;
    state.shelves.splice(index, 1);

    if (wasActive) {
      var next = state.shelves[index] || state.shelves[index - 1] || state.shelves[0];
      activeId = next.id;
      state.activeShelfId = next.id;
    }

    el.editDialog.close();
    persist();
    refreshStage();
    showToast("已删除书架「" + removed.name + "」");
    setLive("已删除书架：" + removed.name);
    window.requestAnimationFrame(function () {
      focusSafely(el.btnOverview);
    });
  }

  /* ------------------------------------------------------------
     Submit router / close
     ------------------------------------------------------------ */

  function handleSubmit(event) {
    if (!event.target || event.target.id !== "editor-form") return;
    event.preventDefault();
    if (!editorMode) return;

    if (editorMode.type === "book") {
      submitBook();
    } else {
      submitShelf();
    }
  }

  function focusBook(shelfId, bookId) {
    var nodes = el.world.querySelectorAll(".spine[data-book-id]");
    for (var i = 0; i < nodes.length; i += 1) {
      if (nodes[i].dataset.shelfId === shelfId && nodes[i].dataset.bookId === bookId) {
        focusSafely(nodes[i]);
        return;
      }
    }
    focusSafely(el.btnAddBook);
  }

  function focusShelfEdit(shelfId) {
    var nodes = el.world.querySelectorAll("[data-edit-shelf]");
    for (var i = 0; i < nodes.length; i += 1) {
      if (nodes[i].dataset.shelfId === shelfId) {
        focusSafely(nodes[i]);
        return;
      }
    }
    focusSafely(el.btnEdit);
  }

  /* ------------------------------------------------------------
     Toast
     ------------------------------------------------------------ */

  function showToast(message) {
    window.clearTimeout(toastTimer);
    window.clearTimeout(toastHideTimer);
    el.toast.textContent = message;
    el.toast.hidden = false;
    el.toast.classList.remove("is-visible");

    window.requestAnimationFrame(function () {
      el.toast.classList.add("is-visible");
    });

    toastTimer = window.setTimeout(function () {
      el.toast.classList.remove("is-visible");
      toastHideTimer = window.setTimeout(function () {
        el.toast.hidden = true;
      }, 260);
    }, 3000);
  }

  /* ------------------------------------------------------------
     Events
     ------------------------------------------------------------ */

  function bindEvents() {
    el.btnOverview.addEventListener("click", openPlan);
    el.planAdd.addEventListener("click", function () {
      pendingPlanAdd = true;
      closePlan();
    });
    el.planDialog.addEventListener("close", onPlanClosed);
    el.planBoard.addEventListener("click", function (event) {
      var card = event.target.closest("[data-plan-shelf]");
      if (!card) return;
      pendingPlanShelf = card.dataset.planShelf;
      closePlan();
    });

    Array.prototype.forEach.call(document.querySelectorAll("[data-plan-close]"), function (button) {
      button.addEventListener("click", closePlan);
    });

    el.btnAddShelf.addEventListener("click", function () {
      openShelfEditor(null);
    });
    el.btnAddBook.addEventListener("click", function () {
      openBookEditor(activeId, null);
    });
    el.btnPrev.addEventListener("click", function () {
      stepShelf(-1);
    });
    el.btnNext.addEventListener("click", function () {
      stepShelf(1);
    });
    el.btnEdit.addEventListener("click", function () {
      setEditing(!isEditing);
    });
    el.btnHelp.addEventListener("click", function () {
      if (!el.helpDialog.open) el.helpDialog.showModal();
    });

    Array.prototype.forEach.call(document.querySelectorAll("[data-help-close]"), function (button) {
      button.addEventListener("click", function () {
        el.helpDialog.close();
      });
    });

    el.world.addEventListener("click", function (event) {
      if (switching) return;
      var editBook = event.target.closest("[data-edit-book]");
      if (editBook) {
        event.preventDefault();
        openBookEditor(editBook.dataset.shelfId, editBook.dataset.bookId);
        return;
      }

      var addBook = event.target.closest("[data-add-book]");
      if (addBook) {
        event.preventDefault();
        openBookEditor(addBook.dataset.shelfId, null);
        return;
      }

      var editShelf = event.target.closest("[data-edit-shelf]");
      if (editShelf) {
        event.preventDefault();
        openShelfEditor(editShelf.dataset.shelfId);
      }
    });

    el.world.addEventListener("pointerover", function (event) {
      if (isIntroActive) return;
      var node = event.target.closest(".spine[data-book-id]");
      if (node) hintFor(node);
    });

    el.world.addEventListener("pointerout", function (event) {
      var node = event.target.closest(".spine[data-book-id]");
      if (!node) return;
      var to = event.relatedTarget;
      if (to && node.contains(to)) return;
      resetHint();
    });

    el.world.addEventListener("focusin", function (event) {
      if (isIntroActive) return;
      var node = event.target.closest(".spine[data-book-id]");
      if (node) hintFor(node);
    });

    el.world.addEventListener("focusout", function (event) {
      var node = event.target.closest(".spine[data-book-id]");
      if (!node) return;
      var to = event.relatedTarget;
      if (to && node.contains(to)) return;
      resetHint();
    });

    el.editDialog.addEventListener("click", function (event) {
      if (event.target.closest("[data-editor-close]")) {
        el.editDialog.close();
        return;
      }
      if (event.target.closest("#editor-delete")) {
        handleDelete();
      }
    });

    el.editDialog.addEventListener("submit", handleSubmit);

    el.editDialog.addEventListener("close", function () {
      window.clearTimeout(deleteTimer);
      deleteConfirm = false;
      editorMode = null;
    });

    el.skipIntro.addEventListener("click", function () {
      finishIntro(true);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && isIntroActive) {
        event.preventDefault();
        finishIntro(true);
        return;
      }

      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (isIntroActive) return;
      if (el.planDialog.open || el.editDialog.open || el.helpDialog.open) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

      var target = event.target;
      var tag = target && target.tagName ? target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable)) {
        return;
      }
      if (target && target.classList && target.classList.contains("torch-handle")) return;
      if (switching) return;

      event.preventDefault();
      stepShelf(event.key === "ArrowRight" ? 1 : -1);
    });

    window.addEventListener("resize", function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        var wasNarrow = isNarrow;

        if (isIntroActive) {
          finishIntro(true);
        }

        computeView();

        if (wasNarrow !== isNarrow) {
          refreshStage();
        } else {
          updateDock();
        }
      }, 180);
    });
  }

  /* ------------------------------------------------------------
     Boot
     ------------------------------------------------------------ */

  // 3D 层就绪（或确认不可用）之后再开场，避免白 → 黑闪烁。
  function waitForRoom() {
    var status = window.__fuutoRoomState;
    if (status === "ready" || status === "off") return Promise.resolve();

    return new Promise(function (resolve) {
      var settled = false;
      function finish() {
        if (settled) return;
        settled = true;
        window.removeEventListener("fuuto:room-ready", finish);
        window.removeEventListener("fuuto:room-off", finish);
        resolve();
      }
      window.addEventListener("fuuto:room-ready", finish);
      window.addEventListener("fuuto:room-off", finish);
      window.setTimeout(finish, 3500);
    });
  }

  function init() {
    storageOk = lib.storageAvailable();

    if (!state || !state.shelves || !state.shelves.length) {
      state = {
        version: lib.VERSION,
        activeShelfId: "daily",
        shelves: lib.seed()
      };
    }

    if (!findShelf(activeId)) {
      activeId = state.shelves[0].id;
      state.activeShelfId = activeId;
    }

    computeView();
    renderStage();
    renderPlan();
    updateDock();
    bindEvents();
    setChromeInert(true);

    if (prefersReducedMotion() || motionScale() <= 0.01) {
      finishIntro(true);
      return;
    }

    isBooting = true;
    waitForRoom().then(function () {
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          startIntro();
        });
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
