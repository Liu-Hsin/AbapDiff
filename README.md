# AbapDiff · SAP 源代码版本对比

把 SE38 里翻版本历史这件事搬到浏览器里，做成 GitHub 式的并排 diff。

在 SAP GUI 里敲事务码 `ZDIFF`，浏览器会自动打开对比界面：输入报表名，左侧列出所有受影响的 include 与请求号历史，点选两个版本即可看到具体改了哪几行。

![界面总览](docs/screenshots/screenshot-01.png)

<details>
<summary>更多截图</summary>

| | |
|---|---|
| <img src="docs/screenshots/screenshot-02.png" width="420"> | <img src="docs/screenshots/screenshot-03.png" width="420"> |
| <img src="docs/screenshots/screenshot-04.png" width="420"> | |

</details>

## 它解决什么问题

一个 ABAP 报表往往碎成「主程序 + N 个 include」。SE38 的版本管理是逐个对象查看的，想知道「这个请求号到底动了哪几行」，得把 include 一个个翻过去，还要自己在脑子里拼时间线。

本工具换了个建模方式：**以快照为单位对比**。`RS_GET_ALL_INCLUDES` 一次拉出主程序和全部 include，把「某个时间点整个程序的样子」当作一个快照，两个快照相减就是完整的变更集。请求号不再需要人工拆解，它只是一个用来定位时间切点的边界。

## 功能

- **快照式对比**：主程序与全部 include 一次性对比，不再逐个翻
- **三种视图**：并排 / 行内 / 统一
- **词级高亮**：修改行只给变化的词上色，行号标赭色，不整行刷底
- **ABAP 语法高亮**：Prism 的 abap 语法，仅改前景色，保留 diff 的红绿底色
- **忽略空白 / 忽略大小写**：只影响差异判定，显示始终是各自的真实代码
- **折叠相同行 / 仅显示差异 / 同步滚动**
- **版本历史与统计**：请求号、作者、日期，以及新增 / 删除 / 修改行数

## 架构

```mermaid
flowchart TD
    A["事务码 ZDIFF"] --> B["报表 YDIFF_START<br/>拼 BSP 地址并唤起浏览器"]
    B --> C["BSP 应用 YDIFF_UI<br/>index.htm + app.js + Prism + jsdiff"]
    C -->|"fetch /sap/zdiff/data"| D["ICF 节点 DATA<br/>YCL_DIFF_HTTP_HANDLER"]
    D --> E["YCL_DIFF_MODEL<br/>快照构建与版本选取"]
    D --> F["YCL_DIFF_SOURCE<br/>版本目录与源码读取"]
    D --> G["YCL_DIFF_AUTH<br/>S_DEVELOP 权限校验"]
    F --> H[("VRSD 版本库")]
```

差异计算在前端完成（jsdiff），后端只负责把「两个时间点的源码」原样交出去。这样后端不需要关心任何 diff 算法，也方便前端自由切换视图。

## 报文接口

全部走 `GET /sap/zdiff/data`，返回 `application/json`。

| 参数 | 必填 | 说明 |
|---|---|---|
| `action` | 是 | `versions` 或 `diff` |
| `prog` | 是 | 报表名，仅允许 `^[A-Z0-9_/]{1,40}$` |
| `from` / `to` | diff 时必填 | 边界值：`ACTIVE`、请求号，或 `mode=TIME` 时的 `YYYYMMDDHHMMSS` |
| `mode` | 否 | `REQ`（默认）/ `TIME` / `ACTIVE` |

```json
GET ?action=versions&prog=ZMMR001
{"files":[{"name":"ZMMR001","versions":[
  {"versno":"000003","korrnum":"SIDK900123","author":"LIUX","date":"20260312","time":"101530"}]}]}

GET ?action=diff&prog=ZMMR001&from=ACTIVE&to=SIDK900123&mode=REQ
{"files":[{"name":"ZMMR001","versions":[],
  "left":[{"no":1,"text":"REPORT zmmr001."}],
  "right":[{"no":1,"text":"REPORT zmmr001."}]}]}
```

`mode=TIME` 的分支后端已实现，但当前前端固定发 `REQ`。

错误响应统一为 `{"error":"..."}`，配合 `400 / 403`。

## 目录结构

```
.abapgit.xml          abapGit 仓库元数据（包 DIFF，folder logic PREFIX）
src/                  abapGit 导出的全部对象
  package.devc.xml
  zdiff.tran.xml      事务码 ZDIFF
  ydiff_start.prog    启动报表
  yif_diff_types.intf 数据结构（快照 / 文件 / 行 / 版本）
  ycl_diff_model.clas 快照构建、边界换算、版本选取
  ycl_diff_source.clas VRSD 版本目录与源码读取
  ycl_diff_http_handler.clas ICF 处理器，拼 JSON
  ycl_diff_auth.clas  权限校验
  ydiff_ui.wapa.*     BSP 应用
  *smim.*             BSP 内 MIME 对象（html/js/css/许可证）
  *.sicf.xml          ICF 节点
docs/screenshots/     界面截图
```

`src/` 下带 32 位十六进制前缀的文件名是 abapGit 对 BSP MIME 对象的命名约定，不是乱码。

## 部署

1. 用 abapGit 按包 `DIFF` 导入本仓库
2. 激活 ICF 节点：`/sap/zdiff`、`/sap/zdiff/data`、`/sap/bc/bsp/sap/ydiff_ui`
3. 事务码 `ZDIFF` 指向上面的启动报表
4. 使用者需具备 `S_DEVELOP` 的显示权限（`ACTVT=03`），否则接口返回 403

> 注意：`src/` 中的 MIME 对象必须完整。若 BSP 内缺少 `diff.min.js`，前端会在 `Diff.diffLines` 处报 `ReferenceError`，界面空白无提示。

## 已知限制

- **仅支持报表**：对象类型固定 `REPS`，含 include。类与函数组未实现（界面中已置灰）
- **边界靠时间戳近似**：请求号被换算成版本记录里的保存时间再取版本，跨请求交错保存时可能取到相邻请求的状态
- **请求号只动 include 时**：主程序没有该请求号的版本记录，时间基准会退化，导致 include 被整体判为新增
- **并排视图超长行被裁切**：该视图只支持纵向滚动，需切到统一视图才能横向查看
- **浏览器下限较高**：使用 `fetch` / `Promise` / `Element.replaceChildren`，需 Chromium 86+ 或 Firefox 78+，IE11 与 Edge IE 模式不可用

## 待办

- 权限校验补充开发包（`DEVCLASS`）维度
- 版本目录查询批量化：当前每个文件单独调用一次 `SVRS_GET_VERSION_DIRECTORY_46`
- 支持 `CLAS` / `FUGR`

## 第三方组件

| 组件 | 用途 | 许可证 | 位置 |
|---|---|---|---|
| [jsdiff](https://github.com/kpdecker/jsdiff) | 行级与词级 diff（UMD 构建，暴露全局 `Diff`） | BSD-3-Clause | `src/*smim.diff.min.js` |
| [Prism](https://prismjs.com/) | ABAP 语法高亮 | MIT | `src/*smim.prism*.js` |

两者的许可证全文随 BSP 一同发布，见 `src/*smim.license-*.txt`。

## 许可证

[MIT](LICENSE) © 2026 Liu-Hsin
