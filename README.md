# loongpkgs

LoongArch（龙架构）多发行版软件包查询站。

- 前端：<https://loongpkgs.zhcn.cc>
- API：<https://loongapi.zhcn.cc/api/v1>
- 仓库配置：`config/registry.json`

## 关于本分支

`main` 分支只保存后端使用的公开仓库配置，方便 API 服务通过 GitHub Raw 获取：

```text
https://raw.githubusercontent.com/yetist/loongpkgs/main/config/registry.json
```

应用源码、部署文件和前端不在本分支。

## 当前收录范围

当前 `config/registry.json` 包含 8 个发行版、16 个版本、27 个索引。

| 发行版 | 版本 | 仓库 / 组件 | 架构 |
| --- | --- | --- | --- |
| AOSC OS | stable | main、main（all） | loongarch64、all |
| Arch Linux | rolling | core、extra | loong64 |
| Debian | sid | main、contrib、non-free、non-free-firmware | loong64 |
| deepin | beige、crimson | main、community、commercial | loong64 |
| Loongnix | 25 | loongnix-stable、loongnix-security | loong64 |
| Loongnix Server | 23.2 | os、epll | loongarch64 |
| OpenAnolis | 23、23.4 | os | loongarch64 |
| openEuler | 24.03 LTS、SP1–SP4 | os | loongarch64 |
| openKylin | nile、huanghe | main | loong64 |

RPM 仓库中，openEuler、OpenAnolis、Loongnix Server 通过 `source_base_url` 同步源码包（`.src.rpm`）。

## 文件加载方式

后端启动和每日同步前都会重新加载配置。默认行为是：

```text
本地 registry_file 存在 → 使用本地文件
本地文件不存在         → 下载 registry_url
```

如果部署时使用 `registry_mode = "url-first"`，则始终优先下载 GitHub Raw 的配置，失败时回退本地文件。

修改并提交到 `main` 后：

- `url-first`：下一次启动或同步自动生效；
- `file-first`：需要更新本地 `registry_file` 或改为 `url-first`。

详见后端部署文档中的 `registry_mode` 说明。

## JSON 结构

顶层结构：

```json
{
  "schema_version": 1,
  "generated_at": "2026-12-07T00:00:00Z",
  "defaults": {
    "enabled": true,
    "arch_group": "loong"
  },
  "distros": []
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `schema_version` | 是 | 当前固定为 `1` |
| `generated_at` | 否 | 配置生成时间，仅展示用 |
| `defaults.enabled` | 否 | 索引默认是否启用，默认 `true` |
| `defaults.arch_group` | 否 | 默认架构组，默认 `loong` |
| `distros` | 是 | 发行版数组，不能为空 |

### distro

```json
{
  "id": "debian",
  "name": "Debian",
  "family": "deb",
  "homepage": "https://www.debian.org/",
  "releases": []
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 小写标识，只允许字母、数字、`.`、`-`，在配置内唯一 |
| `name` | 是 | 展示名称 |
| `family` | 是 | `deb`、`rpm`、`arch` 或 `mixed` |
| `homepage` | 是 | 发行版官网 |
| `releases` | 是 | 版本数组，不能为空 |

`family: mixed` 用于同一发行版同时包含 deb 和 rpm 版本，例如 Loongnix。

### release

```json
{
  "id": "sid",
  "name": "Sid (unstable)",
  "family": "deb",
  "version": "unstable",
  "status": "rolling",
  "indexes": []
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 版本标识，在所属 distro 内唯一 |
| `name` | 是 | 展示名称 |
| `family` | 否 | 覆盖 distro 的 family；混合发行版建议显式填写 |
| `version` | 是 | 展示用版本号 |
| `status` | 是 | `rolling`、`stable`、`lts` 或 `eol` |
| `abi` | 否 | LoongArch ABI；默认 2.0。仅在需要标注 ABI 1.0 时填写 `"abi": "1.0"` |
| `indexes` | 是 | 仓库索引数组，不能为空 |

ABI 2.0 是默认值，通常不填写。

### index

```json
{
  "id": "main",
  "name": "main",
  "arch": "loong64",
  "arch_group": "loong",
  "base_url": "https://deb.debian.org/debian",
  "source_base_url": "https://repo.example.invalid/source",
  "suite": "sid",
  "component": "main",
  "mirrors": ["https://deb.debian.org/debian"],
  "enabled": true,
  "priority": 10
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 索引标识，在所属 release 内与 `arch` 组合唯一 |
| `name` | 是 | 展示名称 |
| `arch` | 是 | 原始架构名，如 `loong64`、`loongarch64`、`all` |
| `arch_group` | 否 | 架构组，默认 `loong` |
| `base_url` | 是 | 元数据根地址 |
| `source_base_url` | 否 | **仅 RPM**：源码仓库根地址（含 `repodata/`） |
| `suite` | deb 必填 | APT 套件，如 `sid`、`beige`、`snipe` |
| `component` | deb / arch 必填 | deb 组件或 Arch 仓库名 |
| `mirrors` | 否 | 下载镜像根；省略时使用 `base_url` |
| `enabled` | 否 | 默认 `true`，设为 `false` 可暂停同步 |
| `priority` | 否 | 同发行版内展示顺序，数字越小越靠前 |

## URL 拼接规则

### deb

```text
{base_url}/dists/{suite}/{component}/binary-{arch}/Packages.{xz,gz,bz2}
{base_url}/dists/{suite}/{component}/source/Sources.{xz,gz,bz2}
{base_url}/dists/{suite}/{component}/Contents-{arch}.{xz,gz,bz2}
```

`base_url` 指向 `dists` 的父目录，不是具体 suite 目录。

### rpm

```text
{base_url}/repodata/repomd.xml
{source_base_url}/repodata/repomd.xml
```

`base_url` 指向包含 `repodata/` 的架构目录，例如：

```text
https://repo.openeuler.org/openEuler-24.03-LTS/OS/loongarch64
```

`source_base_url` 指向源码仓库根，例如：

```text
https://repo.openeuler.org/openEuler-24.03-LTS/source
```

### arch

```text
{base_url}/{component}/os/{arch}/{component}.db
```

`base_url` 指向镜像根，`component` 是仓库名，例如 `core`、`extra`。

## 常见配置示例

### Debian deb 索引

```json
{
  "id": "main",
  "name": "main",
  "arch": "loong64",
  "arch_group": "loong",
  "base_url": "https://deb.debian.org/debian",
  "suite": "sid",
  "component": "main",
  "mirrors": ["https://deb.debian.org/debian"],
  "priority": 10
}
```

### openEuler RPM + 源码仓库

```json
{
  "id": "os",
  "name": "OS",
  "arch": "loongarch64",
  "arch_group": "loong",
  "base_url": "https://repo.openeuler.org/openEuler-24.03-LTS/OS/loongarch64",
  "source_base_url": "https://repo.openeuler.org/openEuler-24.03-LTS/source",
  "mirrors": [
    "https://repo.openeuler.org/openEuler-24.03-LTS/OS/loongarch64"
  ],
  "priority": 10
}
```

### Arch 仓库

```json
{
  "id": "core",
  "name": "core",
  "arch": "loong64",
  "arch_group": "loong",
  "base_url": "https://mirrors.pku.edu.cn/loongarch/archlinux",
  "component": "core",
  "mirrors": ["https://mirrors.pku.edu.cn/loongarch/archlinux"],
  "priority": 10
}
```

## 新增发行版 / 版本

1. 先实际访问远端元数据，确认架构和路径存在：
   - deb：`{base_url}/dists/{suite}/Release`
   - rpm：`{base_url}/repodata/repomd.xml`
   - arch：`{base_url}/{component}/os/{arch}/{component}.db`
2. 在 `distros` 中增加 distro。
3. 在 `releases` 中增加版本。
4. 为每个 `suite` / `component` / RPM 仓库增加独立 index。
5. 本地校验 JSON 和后端配置：
   ```sh
   loongpkgs validate-config config/registry.json
   ```
   或从后端源码：
   ```sh
   go run ./cmd/loongpkgs validate-config config/registry.json
   ```
6. 提交到 `main`，等待后端同步或手动执行：
   ```sh
   loongpkgs sync --force
   ```

## 配置约定

- `schema_version` 固定为 `1`。
- distro 按 `name` 忽略大小写排序。
- 同一 distro 下 release `id` 唯一；同一 release 下 `index.id + index.arch` 唯一。
- 推荐使用 HTTPS。
- `arch` 必须使用远端仓库的真实名称，不能把 `loong64` 和 `loongarch64` 混用。
- 配置文件中不写入任何认证信息。
- RPM 源码仓库只配置 `source_base_url`，不要把它当成独立发行版仓库。
- 不确定字段时，先看当前 `config/registry.json` 中同类发行版的写法。

## 配置校验

提交前可以本地检查：

```sh
python3 scripts/verify_registry.py config/registry.json
```

脚本会检查 JSON 语法、必填字段、字段类型、枚举值、URL、ID 唯一性，以及 deb/rpm/arch 的必填配置。

GitHub Actions 会在修改 `config/registry.json` 时自动运行同一个校验：

```text
.github/workflows/verify-registry.yml
```

## 常见问题

**配置修改后没有生效？**

确认后端使用的是 `url-first`，或者本地 `registry_file` 已更新。`file-first` 模式下本地文件优先。

**deb 仓库 404？**

检查 `base_url` 是否误包含 `dists`，并确认 `suite`、`component`、`arch` 三者路径存在。

**rpm 仓库 404？**

`base_url` 必须直接指向含 `repodata/` 的架构目录。

**源码包没有出现？**

RPM 需要给对应索引配置 `source_base_url`，并重新同步该仓库：

```sh
loongpkgs sync --distro <distro> --release <release> --repo <repo>
```

**ABI 标识什么时候显示？**

只有配置了 `"abi": "1.0"` 的 release 才显示 `ABI 1.0`。默认 ABI 2.0 不写字段、不显示标识。
