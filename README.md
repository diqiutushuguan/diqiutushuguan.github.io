# 風都図書館 · FUUTO LIBRARY

一个放在浏览器里的白色图书馆。收藏的网站变成书架上的书脊，点一下就能出发。

**在线地址：<https://diqiutushuguan.github.io/>**

## 使用

- 打开上面的网址即可，不需要注册或登录。
- 「＋ 添加书籍」写名称和网址，点书脊会在新标签页打开网站。每座书架最多 18 本。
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

## 字体

[得意黑 Smiley Sans](https://github.com/atelier-anchor/smiley-sans) · SIL Open Font License 1.1。许可全文见 `assets/fonts/OFL.txt`。
