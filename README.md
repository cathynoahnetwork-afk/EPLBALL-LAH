# 英超同学会 × Ball-lah · 開波啦！

纯静态网站：不用安装、不用编译。Vercel 选 **Other**，其他设置都不用改，直接 Deploy。

## 页面

| 网址 | 页面 |
| --- | --- |
| `/` | 首页（含开场动画） |
| `/community.html` | 球迷区 |
| `/predictions.html` | 预测 |
| `/leaderboard.html` | 排行榜 |
| `/profile.html` | 我的（挂绳学生证） |
| `/quiz.html` | 本周课题试卷 |
| `/missions.html` | 每周功课 |
| `/post.html` · `/team.html` · `/compose.html` | 帖子详情 · 球队社群 · 发布观点 |
| `/match.html` · `/official.html` | 比赛预测 · 主办方课题 |

- 开场动画：同一个浏览器分页只播一次；网址加 `?intro=always` 每次都播。
- 数据都是演示数据，没有后台；答题、点赞等刷新后会恢复原样。

## 文件夹

- `*.html`：每个页面
- `assets/`：样式、图片、队徽、球迷照片
- `js/dc-lite.js`：页面互动用的小脚本

## 更新网站

在 GitHub 仓库点 **Add file → Upload files**，把改过的文件拖进去（同名会覆盖），再点 **Commit changes**。Vercel 会自动重新上线，大约 1 分钟。
