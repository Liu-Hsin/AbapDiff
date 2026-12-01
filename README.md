# AbapDiff

在 SAP 里对比一个报表的版本差异。主程序和它所有 include 一起比，不用再一个个翻 SE38 的版本管理。

![界面](docs/screenshots/screenshot-01.png)

## 功能

- 主程序 + 全部 include 一次性对比，按「快照」而非单个对象
- 并排 / 行内 / 统一三种视图
- 行级差异 + 词级高亮，ABAP 语法着色
- 可忽略空白、忽略大小写，只影响差异判定，显示始终是原文
- 折叠相同行、仅看差异、双向同步滚动

<details>
<summary>更多截图</summary>

<br>

<img src="docs/screenshots/screenshot-02.png" width="420"> <img src="docs/screenshots/screenshot-03.png" width="420">
<img src="docs/screenshots/screenshot-04.png" width="420"> <img src="docs/screenshots/screenshot-05.png" width="420">

</details>

## 快速开始

前提：目标系统已安装 abapGit。

1. 用 abapGit 导入本仓库，包名 `DIFF`
2. 激活 ICF 节点：`/sap/zdiff`、`/sap/zdiff/data`、`/sap/bc/bsp/sap/ydiff_ui`
3. 执行事务码 `ZDIFF`，浏览器自动打开对比页
4. 使用者需具备 `S_DEVELOP` 显示权限（`ACTVT=03`）

> BSP 内的 MIME 对象必须完整。若缺少 `diff.min.js`，前端会在 `Diff.diffLines` 处抛 `ReferenceError`，页面空白且没有任何提示。

## 使用

1. 输入报表名，回车
2. 左侧选基准版本，再点历史列表里的另一个版本
3. 工具栏切换视图与过滤项

## 工作原理

ABAP 的版本号（`VRSD-VERSNO`）是每个对象独立递增的，主程序的 `000005` 和某个 include 的 `000005` 不在同一时刻，因此不能跨对象比较。

这里的做法是先把边界换算成时间：在主程序的版本记录里找到该请求号，取最晚的一条的保存时间；再让每个文件在自己的版本列表里找不晚于该时间的最后一个版本。请求号只用来定位时间点，不参与版本号比较。

涉及 `VRSD`、`RS_GET_ALL_INCLUDES`、`SVRS_GET_REPS_FROM_OBJECT`。差异计算在浏览器端完成，后端只返回两边源码。

## 接口

`GET /sap/zdiff/data`

| 参数 | 说明 |
|---|---|
| `action` | `versions` 列文件与版本，`diff` 取两边源码 |
| `prog` | 报表名，限 `^[A-Z0-9_/]{1,40}$` |
| `from` / `to` | `ACTIVE`、请求号，或 `mode=TIME` 时的 `YYYYMMDDHHMMSS` |
| `mode` | `REQ`（默认）/ `TIME` |

返回 `files[]`，每项含 `name`、`versions[]`、`left[]`、`right[]`，行结构为 `{no, text}`。出错返回 `{"error": "..."}` 与 `400` / `403`。

## 部署注意

`RS_GET_ALL_INCLUDES` 返回的 `RSEUINC` 在部分系统里把包含文件名放在 `MASTER` 列而非 `INCLUDE`。当前实现取的是 `MASTER`：

```abap
loop at lt_inc into data(ls_inc).
  append ls_inc-master to rt.
endloop.
```

移植到其他系统时，先用 SE37 跑一次确认两列哪一列有值。取错的表现是只显示主程序，且不报错。

## 目录结构

```
.abapgit.xml                 abapGit 元数据（包 DIFF，folder logic PREFIX）
src/
  zdiff.tran.xml             事务码 ZDIFF
  ydiff_start.prog           启动报表
  yif_diff_types.intf        数据结构：快照 / 文件 / 行 / 版本
  ycl_diff_model.clas        快照构建、边界换算、版本选取
  ycl_diff_source.clas       VRSD 版本目录与源码读取
  ycl_diff_http_handler.clas ICF 处理器
  ycl_diff_auth.clas         权限校验
  ydiff_ui.wapa.*            BSP 应用
  *smim.*                    BSP 内的 MIME 对象
  *.sicf.xml                 ICF 节点
docs/screenshots/            截图
```

`src/` 下带 32 位十六进制前缀的文件名是 abapGit 对 MIME 对象的命名约定。

## 限制

- 仅支持报表（`REPS`）及其 include，类与函数组未实现
- 请求号的边界按版本保存时间近似，跨请求交错保存时可能偏移
- 若请求号未修改主程序，该请求的时间基准无法确定，相关 include 会被判为新增
- 版本目录按文件逐个查询，include 较多时开销明显
- 前端使用 `fetch` / `Promise` / `Element.replaceChildren`，需 Chromium 86+ 或 Firefox 78+

## 依赖

| 组件 | 用途 | 许可证 |
|---|---|---|
| [jsdiff](https://github.com/kpdecker/jsdiff) | 行级与词级 diff | BSD-3-Clause |
| [Prism](https://prismjs.com/) | ABAP 语法高亮 | MIT |

许可证全文随 BSP 发布，见 `src/*smim.license-*.txt`。

## 许可证

[MIT](LICENSE) © 2026 Liu-Hsin
