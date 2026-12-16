# 只给 Only-Give

给别人看截图时，只给对方需要的那几块。在原图上框出几处，一键拼成一张图复制或保存，原图留在你手里。单个 HTML 文件，离线可用，不联网、不上传。

**在线试：** 本仓库 GitHub Pages（见仓库右侧链接）

![操作示例](media/操作示例.gif)

| 接站人只看到 | 报销只看到 |
|---|---|
| ![](media/接站人.png) | ![](media/报销.png) |

（示例车票为虚构内容。）

## 怎么用
1. 打开 `index.html`，选「打开图片」、拖入或直接粘贴截图。
2. 拖出一个或多个框；「新建」可为另一个人单独选。
3. 「拼接」按框选顺序上下排；「原位」保留原图尺寸、其余填白。
4. 预览核对后「复制图片」或「保存图片」。用完点「全部清空」。

只导出框内像素，单层 PNG，不沿用原文件名。原位模式会透露原图尺寸和选区位置；导出前核对框内小字、条码、人脸、反光。单图 ≤40 MB、≤2000 万像素、每份 ≤32 个框。

快捷键：N 新增，[ ] 切换选区，方向键移动，Shift+方向键调大小，Delete 删除，Ctrl/⌘+Z 撤销。

## 复验
```sh
npm i playwright pngjs && node tests/verify.cjs
```
作者在离线 Chrome 中通过 52 项检查；未在实体手机、其他浏览器和真实用户上验证。

## 来历
这是 AI 编程助手按一句话需求做出的产品，过程写在公众号 **Yunova**。

English: share only the parts of a screenshot that matter. Box regions, stitch them into one image, copy or save. Single offline HTML file, nothing uploaded. MIT licensed.
