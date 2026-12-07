/* ============================================================
   風都図書館 — ROOM / 混合 3D 场景
   ------------------------------------------------------------
   只负责房间、书架外壳、灯光和接触阴影。
   书脊、按钮、编辑器和 localStorage 仍由原来的 HTML/CSS/JS 负责。
   ============================================================ */

import * as THREE from "../vendor/three.module.min.js";

const canvas = document.getElementById("room3d");

if (canvas) {
  init();
}

function init() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(pointer: fine)").matches && !reduceMotion;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance"
    });
  } catch (error) {
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 10, 9000);
  camera.position.set(0, 0, 1800);
  camera.lookAt(0, 0, 0);

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xf6f3ec, 2.45));

  const key = new THREE.DirectionalLight(0xffffff, 0.9);
  key.position.set(-620, 900, 1200);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xffffff, 0.27);
  fill.position.set(860, 240, 900);
  scene.add(fill);

  const rim = new THREE.PointLight(0xffffff, 0.11, 3200, 2);
  rim.position.set(0, 260, -520);
  scene.add(rim);

  const frameMaterial = new THREE.MeshStandardMaterial({
    color: 0xf7f4ee,
    roughness: 1,
    metalness: 0
  });
  const lipMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    metalness: 0
  });
  const lineMaterial = new THREE.LineBasicMaterial({
    color: 0x141412,
    transparent: true,
    opacity: 0.08
  });
  const backMaterial = new THREE.MeshBasicMaterial({
    map: makeBackTexture()
  });
  const castMaterial = new THREE.MeshBasicMaterial({
    map: makeCastTexture(),
    transparent: true,
    opacity: 0.1,
    depthWrite: false
  });
  const shadowMaterialSoft = new THREE.MeshBasicMaterial({
    map: makeShadowTexture(),
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    color: 0xffffff
  });
  const shadowMaterialTight = new THREE.MeshBasicMaterial({
    map: shadowMaterialSoft.map,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    color: 0xffffff
  });
  const dustMaterial = new THREE.PointsMaterial({
    map: makeDotTexture(),
    color: 0x24241f,
    size: 2,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.13,
    depthWrite: false
  });

  const portal = new THREE.Group();
  const shadowGroup = new THREE.Group();
  scene.add(portal);
  scene.add(shadowGroup);

  let dust = null;
  let dustBase = null;
  let dustPhase = null;
  let dustCount = 0;
  let pointerX = 0;
  let pointerY = 0;
  let targetX = 0;
  let targetY = 0;
  let running = false;
  let rafId = 0;
  let lastTime = 0;
  let resizeTimer = 0;

  function readNumber(name, fallback) {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
    const value = parseFloat(raw);
    return Number.isFinite(value) ? value : fallback;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function getMetrics() {
    const narrow = document.body.classList.contains("is-narrow");
    const shelfW = readNumber("--shelf-w", 780);
    const shelfH = readNumber("--shelf-h", 660);
    const shelfDepth = readNumber("--shelf-depth", 168);
    const focus = readNumber("--focus-scale", 1);
    const visualW = shelfW * focus;
    const visualH = shelfH * focus;
    const depth = clamp(shelfDepth * focus * 0.24 + 8, 24, 64);

    if (narrow) {
      return { visualW: visualW, visualH: visualH, innerW: visualW, innerH: visualH, frameT: 0, depth: depth };
    }

    const marginY = clamp(visualH * 0.03, 14, 34);
    let marginX = clamp(visualW * 0.038, 18, 46);
    const room = (window.innerWidth - visualW) / 2 - 16 - 8;
    if (room < marginX) marginX = Math.max(6, room);
    const innerW = visualW + marginX * 2;
    const innerH = visualH + marginY * 2;
    const frameT = clamp(Math.min(innerW, innerH) * 0.017, 8, 16);
    return { visualW: visualW, visualH: visualH, innerW: innerW, innerH: innerH, frameT: frameT, depth: depth };
  }

  function makeBox(w, h, d, material) {
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  }

  function clearGroup(group) {
    while (group.children.length) {
      const child = group.children.pop();
      group.remove(child);
      if (child.geometry) child.geometry.dispose();
    }
  }

  function buildPortal() {
    const m = getMetrics();

    clearGroup(portal);
    clearGroup(shadowGroup);

    const innerW = m.innerW;
    const innerH = m.innerH;
    const frameT = m.frameT;
    const depth = m.depth;

    if (frameT > 3) {
      const outerW = innerW + frameT * 2;
      const outerH = innerH + frameT * 2;
      const lipT = Math.max(4, frameT * 0.32);
      const lipD = Math.max(5, frameT * 0.36);

      const top = makeBox(outerW, frameT, depth, frameMaterial);
      top.position.set(0, innerH / 2 + frameT / 2, -depth / 2);
      portal.add(top);

      const bottom = makeBox(outerW, frameT, depth, frameMaterial);
      bottom.position.set(0, -innerH / 2 - frameT / 2, -depth / 2);
      portal.add(bottom);

      const left = makeBox(frameT, innerH, depth, frameMaterial);
      left.position.set(-innerW / 2 - frameT / 2, 0, -depth / 2);
      portal.add(left);

      const right = makeBox(frameT, innerH, depth, frameMaterial);
      right.position.set(innerW / 2 + frameT / 2, 0, -depth / 2);
      portal.add(right);

      const back = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), backMaterial);
      back.position.set(0, 0, -depth + 1);
      portal.add(back);

      const cast = new THREE.Mesh(
        new THREE.PlaneGeometry(m.visualW * 1.16, m.visualH * 1.1),
        castMaterial
      );
      cast.position.set(12, -10, -depth + 2);
      portal.add(cast);

      const lipTop = makeBox(outerW, lipT, lipD, lipMaterial);
      lipTop.position.set(0, innerH / 2 + lipT / 2, lipD / 2);
      portal.add(lipTop);

      const lipBottom = makeBox(outerW, lipT, lipD, lipMaterial);
      lipBottom.position.set(0, -innerH / 2 - lipT / 2, lipD / 2);
      portal.add(lipBottom);

      const lipLeft = makeBox(lipT, innerH, lipD, lipMaterial);
      lipLeft.position.set(-innerW / 2 - lipT / 2, 0, lipD / 2);
      portal.add(lipLeft);

      const lipRight = makeBox(lipT, innerH, lipD, lipMaterial);
      lipRight.position.set(innerW / 2 + lipT / 2, 0, lipD / 2);
      portal.add(lipRight);

      const linePoints = [
        new THREE.Vector3(-innerW / 2, -innerH / 2, lipD + 0.6),
        new THREE.Vector3(innerW / 2, -innerH / 2, lipD + 0.6),
        new THREE.Vector3(innerW / 2, innerH / 2, lipD + 0.6),
        new THREE.Vector3(-innerW / 2, innerH / 2, lipD + 0.6)
      ];
      const lineGeometry = new THREE.BufferGeometry().setFromPoints(linePoints);
      portal.add(new THREE.LineLoop(lineGeometry, lineMaterial));
    }

    const shadowSoft = new THREE.Mesh(
      new THREE.PlaneGeometry(m.visualW * 1.9, depth * 2.6),
      shadowMaterialSoft
    );
    shadowSoft.rotation.x = -Math.PI / 2;
    shadowSoft.position.set(0, -m.visualH / 2 + 1.5, -depth * 0.38);
    shadowGroup.add(shadowSoft);

    const shadowTight = new THREE.Mesh(
      new THREE.PlaneGeometry(m.visualW * 1.12, depth * 1.35),
      shadowMaterialTight
    );
    shadowTight.rotation.x = -Math.PI / 2;
    shadowTight.position.set(0, -m.visualH / 2 + 1.6, -depth * 0.18);
    shadowGroup.add(shadowTight);

    buildDust(m);
  }

  function buildDust(m) {
    if (dust) {
      scene.remove(dust);
      dust.geometry.dispose();
      dust = null;
    }

    dustCount = reduceMotion ? 0 : document.body.classList.contains("is-narrow") ? 70 : 110;
    if (!dustCount) {
      dustBase = null;
      dustPhase = null;
      return;
    }

    dustBase = new Float32Array(dustCount * 3);
    dustPhase = new Float32Array(dustCount);
    const positions = new Float32Array(dustCount * 3);

    for (let i = 0; i < dustCount; i += 1) {
      const ix = i * 3;
      const x = (Math.random() - 0.5) * m.innerW * 1.02;
      const y = (Math.random() - 0.5) * m.innerH * 0.94;
      const z = -Math.random() * m.depth * 0.92 + 40;
      dustBase[ix] = x;
      dustBase[ix + 1] = y;
      dustBase[ix + 2] = z;
      positions[ix] = x;
      positions[ix + 1] = y;
      positions[ix + 2] = z;
      dustPhase[i] = Math.random() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    dust = new THREE.Points(geometry, dustMaterial);
    dust.frustumCulled = false;
    scene.add(dust);
  }

  function resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = (2 * Math.atan((height / 2) / 1800) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    camera.position.set(0, 0, 1800);
    camera.lookAt(0, 0, 0);
    buildPortal();
    renderOnce();
  }

  function updateDust(time) {
    if (!dust || !dustBase) return;
    const positions = dust.geometry.attributes.position.array;
    for (let i = 0; i < dustCount; i += 1) {
      const ix = i * 3;
      const phase = dustPhase[i];
      positions[ix] = dustBase[ix] + Math.cos(time * 0.16 + phase) * 6;
      positions[ix + 1] = dustBase[ix + 1] + Math.sin(time * 0.13 + phase * 1.7) * 9;
      positions[ix + 2] = dustBase[ix + 2] + Math.sin(time * 0.1 + phase) * 3;
    }
    dust.geometry.attributes.position.needsUpdate = true;
  }

  function updateCamera() {
    if (!finePointer) return;
    pointerX += (targetX - pointerX) * 0.07;
    pointerY += (targetY - pointerY) * 0.07;
    camera.position.x = pointerX * 9;
    camera.position.y = -pointerY * 6;
    camera.lookAt(0, 0, 0);
  }

  function renderOnce() {
    renderer.render(scene, camera);
  }

  function loop(now) {
    if (!running) return;
    rafId = window.requestAnimationFrame(loop);
    if (now - lastTime < 1000 / 30) return;
    lastTime = now;
    updateCamera();
    updateDust(now * 0.001);
    renderer.render(scene, camera);
  }

  function startLoop() {
    if (running || reduceMotion || document.hidden) return;
    if (document.body.classList.contains("is-narrow")) return;
    running = true;
    lastTime = performance.now();
    rafId = window.requestAnimationFrame(loop);
  }

  function stopLoop() {
    running = false;
    window.cancelAnimationFrame(rafId);
  }

  function onPointerMove(event) {
    if (!finePointer) return;
    targetX = clamp((event.clientX / window.innerWidth) * 2 - 1, -1, 1);
    targetY = clamp((event.clientY / window.innerHeight) * 2 - 1, -1, 1);
  }

  function onPointerLeave() {
    targetX = 0;
    targetY = 0;
  }

  function whenSettled(callback) {
    if (document.body.classList.contains("is-settled")) {
      callback();
      return;
    }

    const observer = new MutationObserver(function () {
      if (document.body.classList.contains("is-settled")) {
        observer.disconnect();
        callback();
      }
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    window.setTimeout(function () {
      observer.disconnect();
      callback();
    }, 9000);
  }

  window.addEventListener(
    "resize",
    function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        resize();
        if (document.body.classList.contains("is-narrow")) {
          stopLoop();
          renderOnce();
        } else {
          startLoop();
        }
      }, 240);
    },
    { passive: true }
  );

  if (finePointer) {
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave, { passive: true });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
      renderOnce();
    }
  });

  resize();
  document.body.classList.add("has-room3d");
  renderOnce();
  whenSettled(function () {
    startLoop();
    renderOnce();
  });

  if (new URLSearchParams(window.location.search).has("debug3d")) {
    window.__room3d = { renderer: renderer, scene: scene, camera: camera, portal: portal };
  }
}

/* ------------------------------------------------------------
   Procedural textures
   ------------------------------------------------------------ */

function makeBackTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const vertical = ctx.createLinearGradient(0, 0, 0, 512);
  vertical.addColorStop(0, "#fdfcf9");
  vertical.addColorStop(0.55, "#f8f6f0");
  vertical.addColorStop(1, "#efede6");
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, 512, 512);

  const light = ctx.createRadialGradient(256, -40, 40, 256, -40, 430);
  light.addColorStop(0, "rgba(255,255,255,0.92)");
  light.addColorStop(0.5, "rgba(255,255,255,0.28)");
  light.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 512, 512);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeShadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  const gradient = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  gradient.addColorStop(0, "rgba(0,0,0,0.55)");
  gradient.addColorStop(0.35, "rgba(0,0,0,0.26)");
  gradient.addColorStop(0.72, "rgba(0,0,0,0.06)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeCastTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const horizontal = ctx.createLinearGradient(0, 0, 512, 0);
  horizontal.addColorStop(0, "rgba(20,20,18,0)");
  horizontal.addColorStop(0.16, "rgba(20,20,18,0.5)");
  horizontal.addColorStop(0.84, "rgba(20,20,18,0.5)");
  horizontal.addColorStop(1, "rgba(20,20,18,0)");

  const vertical = ctx.createLinearGradient(0, 0, 0, 512);
  vertical.addColorStop(0, "rgba(0,0,0,0)");
  vertical.addColorStop(0.16, "rgba(0,0,0,1)");
  vertical.addColorStop(0.84, "rgba(0,0,0,1)");
  vertical.addColorStop(1, "rgba(0,0,0,0)");

  ctx.fillStyle = horizontal;
  ctx.fillRect(0, 0, 512, 512);
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, 512, 512);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeDotTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");

  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.6)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
