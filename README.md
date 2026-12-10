# 站点状态

UptimeRobot 监控的静态状态页，发布在 GitHub Pages。

```
https://239239xyz.github.io/tz/
```

## 结构

```
index.html                 页面骨架
assets/style.css           样式（浅色极简，跟随系统深色）
assets/app.js              渲染逻辑（原生 JS，零依赖）
data/status.json           CI 每 15 分钟抓取的快照
scripts/fetch_status.py    抓取脚本
.github/workflows/status.yml
```

## 数据怎么来

```
GitHub Actions（*/15）→ UptimeRobot API → data/status.json → 页面读取
```

- API key 只存在仓库 Secret `UPTIMEROBOT_API_KEY`，**不会出现在页面里**；
- 页面读同源 json，没有跨域问题；
- 抓取失败时保留上一次的快照，页面显示最后更新时间。

## 本地预览

```sh
UPTIMEROBOT_API_KEY=你的key python3 scripts/fetch_status.py
python3 -m http.server 8080     # 打开 http://localhost:8080
```

## 换监控 / 换站点

监控项在 UptimeRobot 后台增删，页面会自动跟着变，不用改代码。

## 说明

- 数据延迟 = 抓取间隔（最长 15 分钟）；
- 状态映射：在线 / 异常（seems down）/ 离线 / 暂停；
- 可用率显示 24h、7d、30d 三段。
