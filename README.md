# 现代艺术150年 · 图文对照展厅

配合威尔·贡培兹（Will Gompertz）《现代艺术150年：一个未完成的故事》（*What Are You Looking At?: 150 Years of Modern Art in the Blink of an Eye*）阅读的纯静态图文对照网页。

- 按原书顺序整理 **21 章、219 件作品**
- 图片全部直链自 [Wikimedia Commons](https://commons.wikimedia.org/)（公共领域或开放许可），每件作品附原文件页与许可信息
- 受版权保护或暂未在 Commons 收录的现当代作品，保留馆藏展签卡片与直达 Wikipedia / Commons / Google Arts & Culture 的查询链接
- 支持按章节浏览、关键词搜索、图片筛选、明暗展厅模式、点击放大原图与本地书签（`localStorage`）

## 本地预览

```bash
python3 -m http.server 8000
```

打开 <http://localhost:8000> 即可浏览。

## 部署到 Cloudflare Pages

本项目为纯静态站点，无需构建命令：

- Build command: （留空）
- Build output directory: `/`
- 自定义域名：`art150.liangmouyin.com`
