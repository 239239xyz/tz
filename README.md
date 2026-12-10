# 站点状态

UptimeRobot 监控的静态状态页，**纯前端**：页面直接调 UptimeRobot API，不需要任何后端或 CI。

```
https://239239xyz.github.io/tz/
```

## 结构

```
index.html          页面骨架
config.js           API Key 与站点名
assets/style.css    样式（浅色极简，跟随系统深色）
assets/app.js       渲染逻辑（原生 JS，零依赖）
```

## 怎么工作

```
浏览器 → api.uptimerobot.com（POST，CORS 允许）→ 渲染
```

- UptimeRobot 返回 `access-control-allow-origin: *`，浏览器可直接请求；
- 结果存 `localStorage`，断网或请求失败时显示上次数据并标注「缓存」；
- 每 5 分钟自动刷新，也可以点「刷新」立刻拉。

## 改配置

编辑 `config.js`：

```js
window.SiteConfig = {
  title: '站点状态',
  apiKey: 'urXXXXXXXX-xxxxxxxxxxxxxxxxxxxxxxxx',
  refreshMs: 300000,   // 5 分钟
  showUrl: true
};
```

- `apiKey` 用 UptimeRobot 后台的 **Read-Only Key**（只能读监控，不能改）；
- 监控项在 UptimeRobot 后台增删，页面自动跟着变，不用改代码。

## 状态含义

| 值 | 显示 |
|---|---|
| 2 | 在线（绿点 + 呼吸动画） |
| 8 | 异常（黄） |
| 9 | 离线（红，卡片左侧红边） |
| 0 / 1 | 暂停 / 待检查（灰） |

## 本地预览

```sh
python3 -m http.server 8080
# 打开 http://localhost:8080
```

## 注意

key 会随 `config.js` 公开，所以**只能用只读 key**。若怀疑泄露，去 UptimeRobot 重置后改这一行即可。
