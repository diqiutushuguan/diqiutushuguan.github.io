/* ============================================================
   風都図書館 — 暗室 3D 层

   3D 只负责画：房间、深色木书架、书背、可拖动的手持光源。
   交互仍由 HTML 负责——书脊保留为透明热区，标题文字浮在木匾上。
   排布以 CSS 为准：这里读 DOM 实测矩形换算成世界坐标
   （相机在 z=1800、fov 由窗口高度推出 ⇒ z=0 平面上 1 世界单位 = 1 CSS 像素）。
   ============================================================ */

import * as THREE from "three";
import { GLTFLoader } from "../vendor/GLTFLoader.js";

var DEBUG = new URLSearchParams(window.location.search).has("debug3d");

var CAM_Z = 1800;
var LIGHT_Z = 320;
var WALL_GAP = 30;
var BOOK_FRONT_Z = -6;
var HOVER_PULL = 24;
var LIGHT_INTENSITY = 3.8e5;
var STORE_KEY = "fuuto-library:torch";
var DEFAULT_TORCH = { rx: 1.12, ry: 0.86 };
var DEFAULT_TORCH_NARROW = { rx: 0.82, ry: 0.92 };

var TONES = {
  paper: { bg: "#e8e2d4", fg: "#1a1917", cover: "#dcd5c5" },
  ash: { bg: "#bdb7aa", fg: "#1a1917", cover: "#b0aa9d" },
  ink: { bg: "#1b1a17", fg: "#f1ede2", cover: "#23221e" }
};

var body = document.body;
var stage = document.getElementById("stage");
var world = document.getElementById("world");
var canvas = document.getElementById("room3d");

var scene, camera, renderer, torchLight, torchGroup, glow;
var room = { wall: null, floor: null };
var kit = null;
var current = null;      // { group, measure, books, node }
var outgoing = null;     // 切换时正在滑出的旧书架
var handle = null;
var tweens = [];
var spineTextures = [];
var hoverBook = null;
var isNarrow = false;
var torchPos = { x: 0, y: 0 };

/* ------------------------------------------------------------
   小工具
   ------------------------------------------------------------ */

function emit(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
}

function log() {
  if (!DEBUG) return;
  var args = Array.prototype.slice.call(arguments);
  args.unshift("[room3d]");
  console.log.apply(console, args);
}

function fail(reason) {
  if (DEBUG) console.warn("[room3d] 关闭 3D 层：", reason);
  try {
    if (handle && handle.parentNode) handle.parentNode.removeChild(handle);
  } catch (error) { /* 忽略 */ }
  body.classList.remove("has-room3d", "is-room-pending");
  window.__fuutoRoomState = "off";
  emit("fuuto:room-off", { reason: String(reason) });
}

function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

function easeOut(k) {
  var inv = 1 - k;
  return 1 - inv * inv * inv;
}

function nextFrame() {
  return new Promise(function (resolve) {
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      resolve();
    }
    window.requestAnimationFrame(finish);
    // 标签页在后台时 rAF 不触发，用定时器兜底，避免 3D 层永远起不来
    window.setTimeout(finish, 120);
  });
}

function domReady() {
  if (document.readyState !== "loading") return Promise.resolve();
  return new Promise(function (resolve) {
    document.addEventListener("DOMContentLoaded", function () { resolve(); });
  });
}

function cssNumber(name, fallback) {
  var raw = getComputedStyle(document.documentElement).getPropertyValue(name);
  var value = parseFloat(raw);
  return isFinite(value) ? value : fallback;
}

function cssText(name, fallback) {
  var raw = getComputedStyle(document.documentElement).getPropertyValue(name);
  return raw && raw.trim() ? raw.trim() : fallback;
}

/* ------------------------------------------------------------
   按需渲染调度
   ------------------------------------------------------------ */

var frameQueued = false;

function requestRender() {
  if (frameQueued) return;
  frameQueued = true;
  if (document.hidden) {
    // 后台标签页没有 rAF，用定时器把补间跑完，回来时画面已经就位
    window.setTimeout(function () { tick(performance.now()); }, 16);
  } else {
    window.requestAnimationFrame(tick);
  }
}

function tick(now) {
  frameQueued = false;
  for (var i = tweens.length - 1; i >= 0; i -= 1) {
    var t = tweens[i];
    if (t.t0 === null) t.t0 = now;
    var k = t.dur <= 0 ? 1 : Math.min(1, (now - t.t0) / t.dur);
    t.step(t.ease ? t.ease(k) : k);
    if (k >= 1) {
      tweens.splice(i, 1);
      if (t.done) t.done();
    }
  }
  render();
  if (tweens.length) requestRender();
}

function render() {
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
}

function tween(dur, step, done, ease) {
  tweens.push({ t0: null, dur: dur, step: step, done: done, ease: ease || null });
  requestRender();
}

/* ------------------------------------------------------------
   世界换算
   ------------------------------------------------------------ */

function toWorld(rect, vw, vh, focus) {
  return {
    left: (rect.left - vw / 2) / focus,
    right: (rect.right - vw / 2) / focus,
    top: -(rect.top - vh / 2) / focus,
    bottom: -(rect.bottom - vh / 2) / focus,
    cx: (rect.left + rect.width / 2 - vw / 2) / focus,
    cy: -(rect.top + rect.height / 2 - vh / 2) / focus,
    w: rect.width / focus,
    h: rect.height / focus
  };
}

/* ------------------------------------------------------------
   读 DOM：把当前书架量成世界坐标
   ------------------------------------------------------------ */

function readBook(node, rect) {
  var cs = getComputedStyle(node);
  var titleEl = node.querySelector(".spine__title");
  var noEl = node.querySelector(".spine__no");
  var actEl = node.querySelector(".spine__act");
  var tone = node.classList.contains("spine--ink")
    ? "ink"
    : (node.classList.contains("spine--ash") ? "ash" : "paper");

  return {
    node: node,
    rect: rect,
    tone: tone,
    fs: parseFloat(cs.getPropertyValue("--fs")) || 14,
    no: noEl ? noEl.textContent : "",
    title: titleEl ? titleEl.textContent : "",
    wide: !!(titleEl && titleEl.classList.contains("spine__title--wide")),
    act: actEl ? actEl.textContent : ""
  };
}

function measureShelf(node) {
  body.classList.add("is-measuring");

  var vw = window.innerWidth;
  var vh = window.innerHeight;
  var focus = cssNumber("--focus-scale", 1);
  var out = { id: node.dataset.shelfId, focus: focus, vw: vw, vh: vh, books: [], boards: [] };

  var caseEl = node.querySelector(".case");
  var headEl = node.querySelector(".case__head");
  var rowsEl = node.querySelector(".case__rows");

  out.case = toWorld(caseEl.getBoundingClientRect(), vw, vh, focus);
  out.head = headEl ? toWorld(headEl.getBoundingClientRect(), vw, vh, focus) : null;
  var rowsBox = rowsEl ? toWorld(rowsEl.getBoundingClientRect(), vw, vh, focus) : null;
  out.rowsBox = rowsBox;
  // 窄屏里 .case__rows 是个滚动容器：书和隔板按内容位置整份画出来，
  // 露在可视区外的部分交给裁剪平面挡住，滚动时只平移子组，不必重新量。
  out.rowsEl = rowsEl;
  out.scrollTop = rowsEl ? rowsEl.scrollTop : 0;

  // 每行底边一块隔板
  var rowNodes = node.querySelectorAll(".case__row");
  for (var i = 0; i < rowNodes.length; i += 1) {
    var row = toWorld(rowNodes[i].getBoundingClientRect(), vw, vh, focus);
    out.boards.push({
      left: out.case.left,
      right: out.case.right,
      top: row.bottom + 8,
      bottom: row.bottom - 1,
      cx: out.case.cx,
      cy: row.bottom + 3.5,
      w: out.case.w,
      h: 9
    });
  }

  // 书：整本都画，滚出可视区的由裁剪平面处理
  var spines = node.querySelectorAll(".spine[data-book-id]");
  for (var j = 0; j < spines.length; j += 1) {
    out.books.push(readBook(spines[j], toWorld(spines[j].getBoundingClientRect(), vw, vh, focus)));
  }

  body.classList.remove("is-measuring");
  return out;
}

/* ------------------------------------------------------------
   部件套件（GLB，失败退回程序化长方体）
   ------------------------------------------------------------ */

function boxOf(object) {
  var box = new THREE.Box3().setFromObject(object);
  var size = new THREE.Vector3();
  box.getSize(size);
  return { w: Math.max(size.x, 0.001), h: Math.max(size.y, 0.001), d: Math.max(size.z, 0.001) };
}

function loadGLB(url) {
  return new Promise(function (resolve, reject) {
    new GLTFLoader().load(url, function (gltf) { resolve(gltf.scene); }, undefined, reject);
  });
}

function proceduralKit() {
  var c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  var g = c.getContext("2d");
  g.fillStyle = "#3f281a";
  g.fillRect(0, 0, 512, 512);
  for (var i = 0; i < 320; i += 1) {
    var dark = Math.random() < 0.55;
    g.fillStyle = (dark ? "rgba(18,10,6," : "rgba(110,74,48,") + (0.04 + Math.random() * 0.12) + ")";
    g.fillRect(0, Math.random() * 512, 512, 1 + Math.random() * 3);
  }
  var tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  var mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0 });

  var names = ["frame_left", "frame_right", "frame_top", "frame_bottom", "back_panel", "board", "plaque"];
  var out = { material: mat, parts: {} };
  names.forEach(function (name) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    out.parts[name] = { mesh: mesh, ref: { w: 1, h: 1, d: 1 } };
  });
  return out;
}

function kitFromScene(root) {
  var parts = {};
  var material = null;
  root.traverse(function (object) {
    if (!object.isMesh) return;
    parts[object.name] = { mesh: object, ref: boxOf(object) };
    if (!material && object.material && object.material.map) material = object.material;
  });

  var required = ["frame_left", "frame_right", "frame_top", "frame_bottom", "back_panel", "board", "plaque"];
  for (var i = 0; i < required.length; i += 1) {
    if (!parts[required[i]]) throw new Error("shelf-kit.glb 缺少节点 " + required[i]);
  }
  if (!material) throw new Error("shelf-kit.glb 缺少带贴图的材质");
  return { material: material, parts: parts };
}

function placePart(target, entry, cx, cy, cz, w, h, d, material) {
  var mesh = entry.mesh.clone();
  mesh.position.set(cx, cy, cz);
  mesh.scale.set(w / entry.ref.w, h / entry.ref.h, d / entry.ref.d);
  mesh.material = material || kit.material;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  target.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------
   书背贴图（数据来自 DOM，样式对齐 CSS）
   ------------------------------------------------------------ */

var FONT_STACK = null;
var MONO_STACK = null;
var TEX_SCALE = 2;

function isCJK(ch) {
  return /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(ch);
}

function drawSpine(canvas, book) {
  var pal = TONES[book.tone] || TONES.paper;
  var w = book.rect.w;
  var h = book.rect.h;
  var g = canvas.getContext("2d");

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.fillStyle = pal.bg;
  g.fillRect(0, 0, canvas.width, canvas.height);

  g.setTransform(TEX_SCALE, 0, 0, TEX_SCALE, 0, 0);

  var side = g.createLinearGradient(0, 0, w, 0);
  side.addColorStop(0, "rgba(0,0,0,0.16)");
  side.addColorStop(0.12, "rgba(0,0,0,0)");
  side.addColorStop(0.86, "rgba(0,0,0,0)");
  side.addColorStop(1, "rgba(0,0,0,0.2)");
  g.fillStyle = side;
  g.fillRect(0, 0, w, h);

  var sheen = g.createLinearGradient(0, 0, 0, h);
  sheen.addColorStop(0, "rgba(255,255,255,0.16)");
  sheen.addColorStop(0.22, "rgba(255,255,255,0)");
  g.fillStyle = sheen;
  g.fillRect(0, 0, w, h);

  g.fillStyle = pal.fg;
  g.textAlign = "center";

  // 顶部编号
  g.font = "400 8px " + MONO_STACK;
  g.textBaseline = "top";
  g.globalAlpha = 0.64;
  g.fillText(book.no, w / 2, 9);

  // 底部动作标记
  g.font = "400 9px " + MONO_STACK;
  g.textBaseline = "bottom";
  g.globalAlpha = 0.6;
  g.fillText(book.act, w / 2, h - 10);

  // 书名
  g.globalAlpha = 1;
  g.textBaseline = "middle";
  g.font = "400 " + book.fs + "px " + FONT_STACK;
  var maxH = Math.max(8, h - 26);
  var text = book.title || "";

  if (!text) return;

  if (!/[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(text)) {
    // 纯西文：整行顺时针转 90°，自上而下读
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(Math.PI / 2);
    g.fillText(text, 0, 0, maxH);
    g.restore();
    return;
  }

  var chars = Array.from(text);
  var cols = book.wide ? 2 : 1;
  var step = book.fs * (book.wide ? 1.06 : 1.08);
  var perCol = Math.max(1, Math.floor(maxH / step));
  var total = Math.min(chars.length, perCol * cols);
  var used = Math.min(total, perCol);
  var top = (h - used * step) / 2;
  var colW = book.wide ? book.fs * 1.2 : w;

  for (var i = 0; i < total; i += 1) {
    var col = Math.floor(i / perCol);
    var row = i % perCol;
    var x = book.wide ? w / 2 + ((cols - 1) / 2 - col) * colW : w / 2;
    var y = top + row * step + step / 2;
    var ch = chars[i];
    if (isCJK(ch)) {
      g.fillText(ch, x, y);
    } else {
      g.save();
      g.translate(x, y);
      g.rotate(Math.PI / 2);
      g.fillText(ch, 0, 0);
      g.restore();
    }
  }
}

function makeSpineTexture(book) {
  var canvas = document.createElement("canvas");
  canvas.width = Math.max(8, Math.round(book.rect.w * TEX_SCALE));
  canvas.height = Math.max(8, Math.round(book.rect.h * TEX_SCALE));
  drawSpine(canvas, book);
  var tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  spineTextures.push({ canvas: canvas, book: book, texture: tex });
  return tex;
}

function redrawSpines() {
  for (var i = 0; i < spineTextures.length; i += 1) {
    drawSpine(spineTextures[i].canvas, spineTextures[i].book);
    spineTextures[i].texture.needsUpdate = true;
  }
  requestRender();
}

/* ------------------------------------------------------------
   搭书架
   ------------------------------------------------------------ */

var unitBox = null;

function buildShelf(measure) {
  var group = new THREE.Group();
  var disposables = [];
  var depth = cssNumber("--shelf-depth", 168);
  var c = measure.case;
  var t = clamp(c.w * 0.028, 12, 24);
  var outerH = c.h + 2 * t;
  var plaqueMat = kit.material.clone();
  plaqueMat.color.setScalar(0.7);
  disposables.push(plaqueMat);

  placePart(group, kit.parts.frame_left, c.left - t / 2, c.cy, -depth / 2, t, outerH, depth);
  placePart(group, kit.parts.frame_right, c.right + t / 2, c.cy, -depth / 2, t, outerH, depth);
  placePart(group, kit.parts.frame_top, c.cx, c.top + t / 2, -depth / 2, c.w, t, depth);
  placePart(group, kit.parts.frame_bottom, c.cx, c.bottom - t / 2, -depth / 2, c.w, t, depth);
  placePart(group, kit.parts.back_panel, c.cx, c.cy, -depth + 3, c.w, c.h, 6);

  if (measure.head) {
    placePart(group, kit.parts.plaque, c.cx, measure.head.cy, -depth / 2,
      c.w, measure.head.h, depth, plaqueMat);
  }

  // 滚动区里的东西（隔板 + 书）单独放一组：窄屏滚动时整体平移，
  // 露在 .case__rows 可视区外的部分用世界坐标裁剪平面挡掉，和 HTML 的 overflow 裁切一致。
  var scrollGroup = new THREE.Group();
  group.add(scrollGroup);

  var planes = null;
  if (measure.rowsBox) {
    planes = [
      new THREE.Plane(new THREE.Vector3(0, -1, 0), measure.rowsBox.top),
      new THREE.Plane(new THREE.Vector3(0, 1, 0), -measure.rowsBox.bottom)
    ];
  }

  var boardMat = kit.material.clone();
  boardMat.clippingPlanes = planes;
  disposables.push(boardMat);

  measure.boards.forEach(function (board) {
    placePart(scrollGroup, kit.parts.board, board.cx, board.cy, -depth / 2,
      board.w, board.h, Math.max(8, depth - 4), boardMat);
  });

  var paperMat = new THREE.MeshStandardMaterial({ color: 0xe9e3d3, roughness: 0.85, metalness: 0, clippingPlanes: planes });
  disposables.push(paperMat);
  var coverMats = {};
  Object.keys(TONES).forEach(function (key) {
    coverMats[key] = new THREE.MeshStandardMaterial({
      color: new THREE.Color(TONES[key].cover), roughness: 0.7, metalness: 0, clippingPlanes: planes
    });
    disposables.push(coverMats[key]);
  });

  var books = [];
  var bookDepth = Math.max(40, depth - 28);

  measure.books.forEach(function (book) {
    var map = makeSpineTexture(book);
    var front = new THREE.MeshStandardMaterial({
      map: map,
      emissiveMap: map,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.18,
      roughness: 0.85,
      metalness: 0,
      clippingPlanes: planes
    });
    disposables.push(front);

    var cover = coverMats[book.tone] || coverMats.paper;
    var mesh = new THREE.Mesh(unitBox, [cover, cover, paperMat, paperMat, front, paperMat]);
    mesh.scale.set(book.rect.w, book.rect.h, bookDepth);
    mesh.position.set(book.rect.cx, book.rect.cy, BOOK_FRONT_Z - bookDepth / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.baseZ = mesh.position.z;
    scrollGroup.add(mesh);
    books.push({ node: book.node, mesh: mesh, book: book });
  });

  group.userData.disposables = disposables;
  group.userData.books = books;
  group.userData.scrollGroup = scrollGroup;
  return group;
}

function disposeShelf(group) {
  if (!group) return;
  scene.remove(group);
  var list = group.userData.disposables || [];
  for (var i = 0; i < list.length; i += 1) {
    if (list[i] && list[i].dispose) list[i].dispose();
  }
  var books = group.userData.books || [];
  for (var j = 0; j < books.length; j += 1) {
    var front = books[j].mesh.material[4];
    if (front && front.map) front.map.dispose();
  }
}

function activeShelfNode() {
  return world.querySelector(".shelf.is-active");
}

function rebuild() {
  var node = activeShelfNode();
  if (!node) return;
  var measure = measureShelf(node);
  var group = buildShelf(measure);

  if (current) disposeShelf(current.group);
  current = { group: group, measure: measure, node: node };
  scene.add(group);

  spineTextures = spineTextures.filter(function (entry) {
    return measure.books.indexOf(entry.book) !== -1;
  });

  hoverBook = null;
  layoutRoom();
  applyTorchFromStore();
  requestRender();
}

/* 窄屏里 .case__rows 自己滚动：把滚动区里的书和隔板整体平移，
   裁剪平面留在原位（世界坐标），露在可视区外的部分自然被挡住。 */
function syncScroll(event) {
  if (!current || !current.measure.rowsEl) return;
  var el = current.measure.rowsEl;
  if (event && event.target !== el) return;
  var ud = current.group.userData;
  var sg = ud.scrollGroup;
  if (!sg) return;
  // 和「上一次同步到的位置」比，而不是和建组时的位置比：
  // 滚回建组时的位置时差值是 0，但那正是要把它移回去的时候。
  if (ud.scrollApplied === undefined) ud.scrollApplied = current.measure.scrollTop;
  if (el.scrollTop === ud.scrollApplied) return;
  ud.scrollApplied = el.scrollTop;
  sg.position.y = (el.scrollTop - current.measure.scrollTop) / current.measure.focus;
  requestRender();
}

/* ------------------------------------------------------------
   房间
   ------------------------------------------------------------ */

function layoutRoom() {
  var vw = window.innerWidth;
  var vh = window.innerHeight;
  var focus = cssNumber("--focus-scale", 1);
  var depth = cssNumber("--shelf-depth", 168);
  var spanW = (vw / focus) * 3.2;
  var spanH = (vh / focus) * 3.2;

  var wallZ = -depth - WALL_GAP;
  room.wall.scale.set(spanW, spanH, 1);
  room.wall.position.set(0, 0, wallZ);

  var floorY = current ? current.measure.case.bottom - 24 : -340;
  room.floor.scale.set(spanW, 4200, 1);
  room.floor.position.set(0, floorY, wallZ + 2100);

  torchLight.shadow.mapSize.set(isNarrow ? 512 : 1024, isNarrow ? 512 : 1024);
  if (torchLight.shadow.map) {
    torchLight.shadow.map.dispose();
    torchLight.shadow.map = null;
  }
}

function resize() {
  var vw = window.innerWidth;
  var vh = window.innerHeight;
  isNarrow = vw <= 760;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(vw, vh, false);

  camera.aspect = vw / vh;
  camera.fov = 2 * Math.atan((vh / 2) / CAM_Z) * 180 / Math.PI;
  camera.updateProjectionMatrix();

  TEX_SCALE = clamp(focusOf() * (window.devicePixelRatio || 1), 1, 3);
}

function focusOf() {
  return cssNumber("--focus-scale", 1);
}

/* ------------------------------------------------------------
   光源与手电
   ------------------------------------------------------------ */

var LIGHT_K = CAM_Z / (CAM_Z - LIGHT_Z);

function screenToLight(clientX, clientY) {
  return {
    x: (clientX - window.innerWidth / 2) / LIGHT_K,
    y: -(clientY - window.innerHeight / 2) / LIGHT_K
  };
}

function lightToScreen(x, y) {
  return {
    x: window.innerWidth / 2 + x * LIGHT_K,
    y: window.innerHeight / 2 - y * LIGHT_K
  };
}

function clampLight(pos) {
  var margin = 26;
  var maxX = (window.innerWidth - margin - window.innerWidth / 2) / LIGHT_K;
  var minX = (margin - window.innerWidth / 2) / LIGHT_K;
  var maxY = (window.innerHeight / 2 - margin) / LIGHT_K;
  var minY = -(window.innerHeight / 2 - margin) / LIGHT_K;
  pos.x = clamp(pos.x, minX, maxX);
  pos.y = clamp(pos.y, minY, maxY);
  return pos;
}

function setTorch(x, y, persist) {
  var pos = clampLight({ x: x, y: y });
  torchPos.x = pos.x;
  torchPos.y = pos.y;
  torchLight.position.set(pos.x, pos.y, LIGHT_Z);
  torchGroup.position.set(pos.x, pos.y, LIGHT_Z);

  if (current) {
    var c = current.measure.case;
    torchGroup.lookAt(c.cx, c.cy, 0);
  }

  var screen = lightToScreen(pos.x, pos.y);
  if (handle) {
    handle.style.transform = "translate3d(" + screen.x.toFixed(1) + "px," + screen.y.toFixed(1) + "px,0)";
  }

  if (persist && current) {
    var box = current.measure.case;
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({
        rx: (pos.x - box.left) / box.w,
        ry: (box.top - pos.y) / box.h
      }));
    } catch (error) { /* 本地存储不可用时忽略 */ }
  }

  requestRender();
}

function applyTorchFromStore() {
  if (!current) return;
  var box = current.measure.case;
  var fallback = isNarrow ? DEFAULT_TORCH_NARROW : DEFAULT_TORCH;
  var rx = fallback.rx;
  var ry = fallback.ry;
  try {
    var raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      var saved = JSON.parse(raw);
      if (isFinite(saved.rx) && isFinite(saved.ry)) {
        rx = clamp(saved.rx, -0.6, 1.6);
        ry = clamp(saved.ry, -0.4, 1.4);
      }
    }
  } catch (error) { /* 读不到就用默认值 */ }
  setTorch(box.left + box.w * rx, box.top - box.h * ry, false);
}

function resetTorch() {
  if (!current) return;
  var box = current.measure.case;
  var fallback = isNarrow ? DEFAULT_TORCH_NARROW : DEFAULT_TORCH;
  setTorch(box.left + box.w * fallback.rx, box.top - box.h * fallback.ry, true);
}

function makeGlow() {
  var c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  var g = c.getContext("2d");
  var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, "rgba(255,244,220,0.95)");
  rg.addColorStop(0.32, "rgba(255,228,186,0.34)");
  rg.addColorStop(1, "rgba(255,214,160,0)");
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  var mat = new THREE.SpriteMaterial({
    map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
  });
  var sprite = new THREE.Sprite(mat);
  sprite.scale.set(96, 96, 1);
  return sprite;
}

function buildTorch(root) {
  var group = new THREE.Group();
  var inner = new THREE.Group();
  inner.rotation.y = Math.PI;   // 模型灯头朝 −Z，转过来让 lookAt 的 +Z 对准书架
  group.add(inner);

  var colors = { torch_body: 0x2c2c31, torch_head: 0x3d3d44, torch_tail: 0x2c2c31, torch_lens: 0xfff3dc };
  if (root) {
    // 先收集再搬运：traverse 期间不能改 children（inner.add 会把节点从 root 摘走）
    var meshes = [];
    root.traverse(function (object) {
      if (object.isMesh) meshes.push(object);
    });
    meshes.forEach(function (object) {
      object.material = new THREE.MeshBasicMaterial({ color: colors[object.name] || 0x333338 });
      object.castShadow = false;
      object.receiveShadow = false;
      inner.add(object);
    });
  } else {
    var bodyMat = new THREE.MeshBasicMaterial({ color: 0x2c2c31 });
    var headMat = new THREE.MeshBasicMaterial({ color: 0x3d3d44 });
    var lensMat = new THREE.MeshBasicMaterial({ color: 0xfff3dc });
    var head = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 26, 28), headMat);
    head.rotation.x = Math.PI / 2;
    head.position.z = 14;
    var barrel = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 92, 24), bodyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 73;
    var lens = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 2, 28), lensMat);
    lens.rotation.x = Math.PI / 2;
    inner.add(head, barrel, lens);
  }

  glow = makeGlow();
  glow.position.set(0, 0, -6);
  inner.add(glow);
  return group;
}

function buildHandle() {
  var button = document.createElement("button");
  button.type = "button";
  button.className = "torch-handle";
  button.setAttribute("aria-label", "移动光源：拖动，或用方向键移动，Home 键复位");
  button.innerHTML = '<span class="torch-handle__dot" aria-hidden="true"></span>';
  stage.appendChild(button);

  var dragging = false;
  var grabX = 0;
  var grabY = 0;

  button.addEventListener("pointerdown", function (event) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    dragging = true;
    grabX = event.clientX - lightToScreen(torchPos.x, torchPos.y).x;
    grabY = event.clientY - lightToScreen(torchPos.x, torchPos.y).y;
    try { button.setPointerCapture(event.pointerId); } catch (error) { /* 忽略 */ }
    button.classList.add("is-dragging");
    // pointerdown 被 preventDefault 后不会再派发 mousedown，浏览器也就不会把焦点交给按钮，
    // 这里手动聚焦，否则松手后方向键会被全局快捷键抢去切换书架。
    try { button.focus({ preventScroll: true }); } catch (error) { /* 忽略 */ }
    event.preventDefault();
  });

  button.addEventListener("pointermove", function (event) {
    if (!dragging) return;
    var pos = screenToLight(event.clientX - grabX, event.clientY - grabY);
    setTorch(pos.x, pos.y, true);
  });

  function stop(event) {
    if (!dragging) return;
    dragging = false;
    button.classList.remove("is-dragging");
    try { button.releasePointerCapture(event.pointerId); } catch (error) { /* 忽略 */ }
  }
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);

  button.addEventListener("dblclick", function (event) {
    event.preventDefault();
    resetTorch();
  });

  button.addEventListener("keydown", function (event) {
    var step = 20 / LIGHT_K;
    var dx = 0;
    var dy = 0;
    if (event.key === "ArrowLeft") dx = -step;
    else if (event.key === "ArrowRight") dx = step;
    else if (event.key === "ArrowUp") dy = step;
    else if (event.key === "ArrowDown") dy = -step;
    else if (event.key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      resetTorch();
      return;
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setTorch(torchPos.x + dx, torchPos.y + dy, true);
  });

  return button;
}

/* ------------------------------------------------------------
   悬停：把书从书架里抽出一截
   ------------------------------------------------------------ */

function setHover(node) {
  var next = null;
  if (current && node) {
    var books = current.group.userData.books;
    for (var i = 0; i < books.length; i += 1) {
      if (books[i].node === node) { next = books[i]; break; }
    }
  }
  if (next === hoverBook) return;

  if (hoverBook) {
    (function (entry) {
      var from = entry.mesh.position.z;
      var to = entry.mesh.userData.baseZ;
      tween(180, function (k) { entry.mesh.position.z = from + (to - from) * k; }, null, easeOut);
    })(hoverBook);
  }

  hoverBook = next;

  if (next) {
    var fromZ = next.mesh.position.z;
    var toZ = next.mesh.userData.baseZ + HOVER_PULL;
    tween(180, function (k) { next.mesh.position.z = fromZ + (toZ - fromZ) * k; }, null, easeOut);
  }
}

/* ------------------------------------------------------------
   切换书架：旧的滑出，新的滑入
   ------------------------------------------------------------ */

function switchShelf(detail) {
  var node = activeShelfNode();
  if (!node) { emit("fuuto:shelf-settled", { id: detail.to }); return; }

  var measure = measureShelf(node);
  var group = buildShelf(measure);
  var dist = measure.case.w * 1.3;
  var direction = detail.direction >= 0 ? 1 : -1;

  if (outgoing) { disposeShelf(outgoing); outgoing = null; }
  if (current) { scene.remove(current.group); outgoing = current.group; }

  current = { group: group, measure: measure, node: node };
  scene.add(group);
  hoverBook = null;

  group.position.x = direction * dist;
  if (outgoing) outgoing.position.x = 0;

  spineTextures = spineTextures.filter(function (entry) {
    return measure.books.indexOf(entry.book) !== -1;
  });

  layoutRoom();
  applyTorchFromStore();

  var fromOld = outgoing;
  tween(900, function (k) {
    group.position.x = direction * dist * (1 - k);
    if (fromOld) fromOld.position.x = -direction * dist * k;
  }, function () {
    if (fromOld) { disposeShelf(fromOld); if (outgoing === fromOld) outgoing = null; }
    emit("fuuto:shelf-settled", { id: detail.to });
  }, easeOut);
}

/* ------------------------------------------------------------
   开场：黑 → 手电亮 → 书架滑入
   ------------------------------------------------------------ */

function playIntro() {
  if (!current) return;
  var group = current.group;
  var dist = current.measure.case.w * 1.25;

  group.position.x = dist;
  torchLight.intensity = 0;
  requestRender();

  tween(520, function (k) {
    torchLight.intensity = LIGHT_INTENSITY * k;
  }, null, easeOut);

  tween(900, function (k) {
    group.position.x = dist * (1 - k);
  }, function () {
    group.position.x = 0;
    requestRender();
  }, easeOut);
}

function settleNow() {
  if (!current) return;
  tweens.length = 0;
  current.group.position.x = 0;
  torchLight.intensity = LIGHT_INTENSITY;
  requestRender();
}

/* ------------------------------------------------------------
   启动
   ------------------------------------------------------------ */

async function main() {
  renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance"
  });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  // 书和隔板用材质自带的裁剪平面（世界坐标），只画 .case__rows 可视区里的部分
  renderer.localClippingEnabled = true;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 20, 8000);
  camera.position.set(0, 0, CAM_Z);

  scene.add(new THREE.AmbientLight(0x8f8273, 0.09));

  torchLight = new THREE.PointLight(0xfff0dc, LIGHT_INTENSITY, 0, 2);
  torchLight.position.set(0, 0, LIGHT_Z);
  torchLight.castShadow = true;
  torchLight.shadow.camera.near = 20;
  torchLight.shadow.camera.far = 6000;
  torchLight.shadow.bias = -0.0006;
  torchLight.shadow.normalBias = 1.6;
  scene.add(torchLight);

  var wallMat = new THREE.MeshStandardMaterial({ color: 0x241d18, roughness: 0.96, metalness: 0 });
  var floorMat = new THREE.MeshStandardMaterial({ color: 0x1c1713, roughness: 0.9, metalness: 0 });
  room.wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wallMat);
  room.wall.receiveShadow = true;
  room.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), floorMat);
  room.floor.rotation.x = -Math.PI / 2;
  room.floor.receiveShadow = true;
  scene.add(room.wall, room.floor);

  unitBox = new THREE.BoxGeometry(1, 1, 1);

  FONT_STACK = cssText("--site-font", "sans-serif");
  MONO_STACK = cssText("--font-mono", "monospace");

  var torchRoot = null;
  try {
    var loaded = await Promise.all([
      loadGLB("assets/models/shelf-kit.glb"),
      loadGLB("assets/models/torch.glb")
    ]);
    kit = kitFromScene(loaded[0]);
    torchRoot = loaded[1];
    log("GLB 载入完成");
  } catch (error) {
    log("GLB 载入失败，改用程序化部件：", error);
    kit = proceduralKit();
  }

  torchGroup = buildTorch(torchRoot);
  scene.add(torchGroup);

  await domReady();
  await nextFrame();
  await nextFrame();

  resize();
  handle = buildHandle();

  if (!activeShelfNode()) {
    await nextFrame();
  }
  rebuild();

  // 字体到位后重画书背，保证字形正确
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(redrawSpines).catch(function () { /* 忽略 */ });
  }

  // 交互：悬停 / 聚焦时把书抽出一截
  function pickNode(event) {
    var target = event.target;
    return target && target.closest ? target.closest(".spine[data-book-id]") : null;
  }
  world.addEventListener("pointerover", function (event) { setHover(pickNode(event)); });
  world.addEventListener("pointerout", function (event) {
    var node = pickNode(event);
    if (!node) return;
    var to = event.relatedTarget;
    if (to && node.contains(to)) return;
    setHover(null);
  });
  world.addEventListener("focusin", function (event) { setHover(pickNode(event)); });
  world.addEventListener("focusout", function (event) {
    var node = pickNode(event);
    if (!node) return;
    var to = event.relatedTarget;
    if (to && node.contains(to)) return;
    setHover(null);
  });

  window.addEventListener("fuuto:stage-render", function () {
    window.requestAnimationFrame(rebuild);
  });
  // scroll 事件不冒泡，但捕获阶段能从 window 收到任意元素的滚动
  window.addEventListener("scroll", syncScroll, true);
  window.addEventListener("fuuto:shelf-change", function (event) {
    switchShelf(event.detail || {});
  });
  window.addEventListener("fuuto:intro-start", playIntro);
  window.addEventListener("fuuto:intro-skip", settleNow);

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      resize();
      rebuild();
    }, 200);
  });

  render();
  body.classList.remove("is-room-pending");
  body.classList.add("has-room3d");
  window.__fuutoRoomState = "ready";
  emit("fuuto:room-ready", {});
  log("就绪");
}

main().catch(fail);
