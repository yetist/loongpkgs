# loongpkgs

LoongArch（龙架构）多发行版软件包查询站。

- 前端：<https://loongpkgs.zhcn.cc>
- API：<https://loongapi.zhcn.cc/api/v1>
- 仓库配置：`config/registry.json`

## 关于本分支

`main` 分支只保存后端使用的发行版仓库配置，方便 API 服务通过 GitHub Raw 获取最新配置：

```text
https://raw.githubusercontent.com/yetist/loongpkgs/main/config/registry.json
```

应用源码与部署文件不在本分支。前端静态站点保存在 `gh-pages` 分支。

## 已收录发行版

| 发行版 | 体系 |
| --- | --- |
| Debian | deb |
| deepin | deb |
| openKylin | deb |
| Loongnix | deb |
| openEuler | rpm |
| OpenAnolis | rpm |
| Loongnix Server | rpm |
| Arch Linux (LoongArch) | arch |

## 配置说明

`config/registry.json` 使用 JSON 描述发行版、版本和仓库索引。后端每日同步前会重新拉取该文件；修改并提交到 `main` 后，下一次同步即可生效。

每个索引包含：

- `base_url`：元数据根地址
- `arch` / `arch_group`：架构与架构组
- `suite` / `component`：deb 套件与组件，或 Arch 仓库名
- `mirrors`：下载镜像
- `priority`：同发行版多仓库的展示顺序

## API

常用接口：

```text
GET /api/v1/packages
GET /api/v1/packages/{distro}/{release}/{repo}/{arch}/{name}
GET /api/v1/packages/.../files
GET /api/v1/sources/{distro}/{release}/{repo}/{name}
GET /api/v1/search/files
GET /api/v1/compare
GET /api/v1/distros
GET /api/v1/status
GET /metrics
```
