# 風都図書館 · FUUTO LIBRARY

一个放在浏览器里的暗室图书馆。收藏的网站变成书架上的书脊，点一下就能出发。

**在线地址：<https://diqiutushuguan.github.io/>**

## 使用

- 打开上面的网址即可，不需要注册或登录。
- 「＋ 添加书籍」写名称和网址，点书脊会在新标签页打开网站。每座书架最多 18 本。
- 右下角的手电是整间屋子唯一的光：按住拖动，可以拖到书架前面照亮想看的那一格；方向键微调，按 Home 或双击手柄回到默认位置。
- 顶栏「俯视」升到所有书架上方，点顶面快速切换书架。
- 顶栏「管理」可以编辑书脊、改名、写简介或删除书架。

## 数据

书架保存在**当前浏览器**的 localStorage 里，不会上传到服务器。换一台设备、换一个浏览器，或清理这个站点的数据，都会回到初始的示例书架。

如果希望多人共享同一份书架，需要另外接入后端服务；目前是纯静态页面。

## 本地运行

仓库根目录就是站点根目录，任意静态服务器都能直接托管，例如：

```bash
npx serve .
```

字体通过 [ZeoSeven Fonts](https://fonts.zeoseven.com/) 提供的 CDN 加载「得意黑 Smiley Sans Oblique」；未加载成功时会回退到系统无衬线字体。

## 3D 场景

房间、书架、书和手电由 [Three.js](https://threejs.org/) 实时渲染。书架部件和手电是 `assets/models/` 里的两个 GLB 模型，加载失败时退回程序化长方体；`vendor/` 下是本地打包的 r170（MIT，许可全文见 `vendor/three-LICENSE.txt`）。

- 页面是一间暗室，唯一的光源是那支可拖动的点光源，带真实阴影；光源位置记在 localStorage 里。
- 书脊上的文字、按钮、编辑器和 localStorage 仍由 HTML/CSS/JS 负责，3D 只负责画；热点是透明的，文字始终清晰、可点。
- 切换书架时旧书架滑出、新书架滑入，动画期间不响应点书；俯视里点书架同样有动画。
- 窄屏（≤760px）下书架区可以滚动，3D 的书跟着一起动，露在可视区外的部分被裁掉。
- 减少动态效果（`prefers-reduced-motion`）时不做滑入动画，直接换书架。
- WebGL 不可用时自动跳过 3D，回退到纯 CSS 外观；也可以用 `?no3d=1` 手动关闭。
- `?debug3d=1` 会在控制台输出 3D 层的加载与状态日志。

## 字体

[得意黑 Smiley Sans](https://github.com/atelier-anchor/smiley-sans) · SIL Open Font License 1.1。许可全文见 `assets/fonts/OFL.txt`。
