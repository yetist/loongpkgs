"use strict";

/* ============================================================
 * 配置与状态
 * ============================================================ */

const API_DEFAULT = "https://loongapi.zhcn.cc";
const PER_PAGE = 50;

const COLORS = {
  debian: "#a80030",
  openeuler: "#0057b8",
  openanolis: "#0086c9",
  openkylin: "#2f7d32",
  deepin: "#2c7be5",
  loongnix: "#c8102e",
  archlinux: "#1793d1"
};

const state = {
  config: { api_base: API_DEFAULT, site_name: "loongpkgs" },
  meta: null,
  stats: null,
  status: null,
  scrollY: null,
  seq: 0,
  searchSeq: 0,
  filesSeq: 0
};

/* ============================================================
 * 基础工具
 * ============================================================ */

function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function fmtBytes(n) {
  if (!n) return "—";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0, v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (i === 0 ? v : v.toFixed(1)) + " " + units[i];
}

function updateFooterDbSize() {
  const el = document.getElementById("footer-db-size");
  if (!el) return;
  const size = state.stats && Number(state.stats.size_bytes);
  el.textContent = size > 0 ? " · 数据库 " + fmtBytes(size) : "";
}

function fmtDate(s) {
  if (!s) return "—";
  return String(s).slice(0, 10);
}

function fmtDateTime(s) {
  if (!s) return "—";
  return String(s).replace("T", " ").replace("Z", " UTC");
}

function abiBadge(a) {
  if (!a) return "";
  const label = a === "1.0" ? "ABI 1.0" : (a === "2.0" ? "ABI 2.0" : a.toUpperCase());
  const cls = a === "1.0" ? "abi10" : (a === "2.0" ? "abi20" : "");
  return ' <span class="abi ' + cls + '" title="LoongArch ' + esc(label) + '">' + esc(label) + "</span>";
}

function accessBadge(access) {
  if (access !== "licensed") return "";
  return ' <span class="access licensed" title="该仓库需要授权，下载由本站代理">需授权</span>';
}

function familyBadge(f) {
  if (f === "mixed") return '<span class="fam deb">deb</span> <span class="fam rpm">rpm</span>';
  return '<span class="fam ' + esc(f) + '">' + esc(f) + "</span>";
}

function distroColor(id) {
  return COLORS[id] || "#667085";
}

function distroBadge(d) {
  if (!d) return "";
  return '<span class="distro-name"><i class="dot" style="--c:' + distroColor(d.id) + '"></i>' + esc(d.name || d.id) + "</span>";
}

function statusBadge(status) {
  const cls = status === "ok" ? "ok" : status === "syncing" ? "syncing" : status === "failed" ? "failed" : "never";
  const label = { ok: "正常", syncing: "同步中", failed: "失败", never: "未同步" }[status] || status;
  return '<span class="status ' + cls + '">' + esc(label) + "</span>";
}

function parseHash() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const i = raw.indexOf("?");
  return {
    path: i >= 0 ? raw.slice(0, i) : raw,
    params: new URLSearchParams(i >= 0 ? raw.slice(i + 1) : "")
  };
}

function listParam(params, key) {
  const v = params.get(key);
  return v ? v.split(",").filter(Boolean) : [];
}

function pkgHref(p) {
  return "#/package/" + [p.distro.id, p.release.id, p.repo.id, p.arch, p.name].map(encodeURIComponent).join("/");
}

function downloadHref(p) {
  return state.config.api_base + "/api/v1/packages/" +
    [p.distro.id, p.release.id, p.repo.id, p.arch, p.name].map(encodeURIComponent).join("/") + "/download";
}

function sourceHref(src) {
  return "#/source/" + [src.distro.id, src.release.id, src.repo.id, src.name].map(encodeURIComponent).join("/") +
    "?version=" + encodeURIComponent(src.version_display || src.version || "");
}

function sourceFileHref(src, f) {
  if (f && f.url) return state.config.api_base + f.url;
  const q = new URLSearchParams();
  q.set("version", src.version_display || src.version || "");
  q.set("file", f.name);
  return state.config.api_base + "/api/v1/sources/" +
    [src.distro.id, src.release.id, src.repo.id, src.name].map(encodeURIComponent).join("/") + "/download?" + q.toString();
}

function sourceFileCell(src, f) {
  if (src.downloadable === false) {
    return esc(f.name) + ' <span class="muted">不可下载</span>';
  }
  return '<a href="' + esc(sourceFileHref(src, f)) + '" target="_blank" rel="noopener" title="下载源文件">' +
    esc(f.name) + ' <span class="muted">↓</span></a>';
}

function searchHref(params) {
  const p = params instanceof URLSearchParams ? params : new URLSearchParams(params);
  const q = p.toString();
  return "#/packages" + (q ? "?" + q : "");
}

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function setActiveNav(path) {
  let key = "/";
  if (path.indexOf("/packages") === 0 || path.indexOf("/package/") === 0 || path.indexOf("/source/") === 0 || path.indexOf("/compare") === 0) key = "/packages";
  else if (path.indexOf("/files") === 0) key = "/files";
  else if (path.indexOf("/distros") === 0) key = "/distros";
  document.querySelectorAll("nav.main-nav a").forEach(a => {
    a.classList.toggle("active", a.getAttribute("data-nav") === key);
  });
}

function setView(html) {
  document.getElementById("view").innerHTML = html;
  const y = state.scrollY;
  state.scrollY = null;
  if (y != null) requestAnimationFrame(() => window.scrollTo(0, y));
  else window.scrollTo(0, 0);
}

function showLoading(text) {
  setView('<div class="loading">' + esc(text || "加载中…") + "</div>");
}

function renderError(err) {
  const code = err && err.code ? " (" + esc(err.code) + ")" : "";
  const message = err && err.message ? esc(err.message) : "请求失败";
  setView('<div class="box error-box"><div class="box-body" style="text-align:center;padding:44px 20px">' +
    '<h1 style="margin:0 0 8px;font-size:22px">暂时无法加载</h1>' +
    '<p class="muted" style="margin:0 0 18px">' + message + code + "</p>" +
    '<button class="btn primary" id="retry">重试</button></div></div>');
  const retry = document.getElementById("retry");
  if (retry) retry.addEventListener("click", () => render());
}

function loadingRow(cols) {
  return '<tr><td colspan="' + cols + '"><div class="loading small">加载中…</div></td></tr>';
}

/* ============================================================
 * API
 * ============================================================ */

async function loadConfig() {
  try {
    const res = await fetch("config.json", { cache: "no-store" });
    if (res.ok) {
      const cfg = await res.json();
      state.config = Object.assign(state.config, cfg);
    }
  } catch (_) {
    // file:// preview or GitHub Pages without config.json: use defaults
  }
  const qs = new URLSearchParams(location.search);
  const override = qs.get("api");
  if (override) state.config.api_base = override;
  state.config.api_base = String(state.config.api_base || API_DEFAULT).replace(/\/+$/, "");
}

async function api(path, params, opts) {
  const url = new URL(state.config.api_base + path);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v == null || v === "") continue;
      if (Array.isArray(v)) {
        if (v.length) url.searchParams.set(k, v.join(","));
      } else {
        url.searchParams.set(k, String(v));
      }
    }
  }
  const controller = opts && opts.timeout ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), opts.timeout) : null;
  let res;
  try {
    res = await fetch(url, { headers: { Accept: "application/json" }, signal: controller ? controller.signal : undefined });
  } finally {
    if (timer) clearTimeout(timer);
  }
  let body = {};
  try { body = await res.json(); } catch (_) {}
  if (!res.ok) {
    const e = body.error || {};
    const err = new Error(e.message || ("HTTP " + res.status));
    err.code = e.code || "http_error";
    err.status = res.status;
    throw err;
  }
  return body;
}

async function ensureMeta() {
  if (state.meta) return state.meta;
  const distros = await api("/api/v1/distros", { include: "empty" });
  state.meta = distros.data || [];
  loadStats(5000);
  return state.meta;
}

async function loadStats(timeout) {
  if (state.stats && Object.keys(state.stats).length) { updateFooterDbSize(); return state.stats; }
  if (state.statsPromise) return state.statsPromise;
  state.statsPromise = api("/api/v1/stats", null, { timeout: timeout || 4000 })
    .then(res => { state.stats = (res && res.data) || {}; updateFooterDbSize(); return state.stats; })
    .catch(() => { state.stats = state.stats || {}; return state.stats; })
    .finally(() => { state.statsPromise = null; });
  return state.statsPromise;
}

function allReleases() {
  const out = [];
  (state.meta || []).forEach(d => (d.releases || []).forEach(r => {
    out.push({ distro: d, release: r });
  }));
  return out;
}

function allRepos() {
  const seen = new Map();
  allReleases().forEach(x => (x.release.repos || []).forEach(r => {
    if (!seen.has(r.id)) seen.set(r.id, { id: r.id, name: r.name });
  }));
  return Array.from(seen.values());
}

/* ============================================================
 * 片段
 * ============================================================ */

function filterChip(group, id, label, checked, color) {
  const dot = color ? '<i class="dot" style="--c:' + color + '"></i>' : "";
  return '<label class="chip"><input type="checkbox" data-filter="' + esc(group) + '" value="' + esc(id) + '"' +
    (checked ? " checked" : "") + "><span>" + dot + esc(label) + "</span></label>";
}

function filterRow(label, group, options, selected) {
  return '<div class="filter-row"><div class="filter-label">' + esc(label) + "</div><div class=\"chips\">" +
    options.map(o => filterChip(group, o.id, o.label, selected.indexOf(o.id) >= 0, o.color)).join("") +
    "</div></div>";
}

function sortLink(params, key, label) {
  const cur = params.get("sort") || "name";
  const next = cur === key ? "-" + key : key;
  const p = new URLSearchParams(params);
  p.set("sort", next);
  p.delete("page");
  return '<a href="' + searchHref(p) + '">' + esc(label) + sortArrow(cur, key) + "</a>";
}

function sortArrow(cur, key) {
  if (cur === key) return ' <span aria-hidden="true">▲</span>';
  if (cur === "-" + key) return ' <span aria-hidden="true">▼</span>';
  return "";
}

function resultsTable(list, params, withSort) {
  if (!list.length) return "";
  const head = withSort
    ? '<th scope="col">' + sortLink(params, "distro", "发行版") + '</th><th scope="col">' + sortLink(params, "release", "版本") +
      '</th><th scope="col" class="hide-sm">' + sortLink(params, "repo", "仓库") + '</th><th scope="col">' + sortLink(params, "arch", "架构") +
      '</th><th scope="col">' + sortLink(params, "name", "包名") + '</th><th scope="col">' + sortLink(params, "version", "包版本") +
      '</th><th scope="col">描述</th><th scope="col" class="hide-sm">' + sortLink(params, "updated", "更新时间") + "</th>"
    : '<th scope="col">发行版</th><th scope="col">版本</th><th scope="col" class="hide-sm">仓库</th><th scope="col">架构</th><th scope="col">包名</th><th scope="col">包版本</th><th scope="col">描述</th><th scope="col" class="hide-sm">更新时间</th>';
  return '<div class="table-scroll"><table class="results"><thead><tr>' + head + "</tr></thead><tbody>" +
    list.map(p => {
      return "<tr><td>" + distroBadge(p.distro) + "</td>" +
        '<td class="nowrap">' + esc(p.release.name) + abiBadge(p.release.abi) + "</td>" +
        '<td class="hide-sm"><span class="repo">' + esc(p.repo.id) + "</span>" + accessBadge(p.repo.access) + "</td>" +
        '<td><span class="arch">' + esc(p.arch) + "</span></td>" +
        '<td><a class="pkg-link" href="' + pkgHref(p) + '">' + esc(p.name) + "</a></td>" +
        '<td class="mono nowrap">' + esc(p.version_display) + "</td>" +
        '<td class="desc">' + esc(p.summary) + "</td>" +
        '<td class="nowrap muted hide-sm">' + fmtDate(p.updated_at) + "</td></tr>";
    }).join("") + "</tbody></table></div>";
}

function pager(params, page, pages) {
  if (pages <= 1) return '<span class="muted">共 ' + pages + " 页</span>";
  const mk = (n, label) => {
    const p = new URLSearchParams(params);
    p.set("page", String(n));
    return '<a href="' + searchHref(p) + '">' + label + "</a>";
  };
  let out = "";
  const start = Math.max(1, page - 2), end = Math.min(pages, page + 2);
  if (start > 1) out += mk(1, "1") + (start > 2 ? '<span class="gap">…</span>' : "");
  for (let n = start; n <= end; n++) {
    out += n === page ? '<span class="current">' + n + "</span>" : mk(n, String(n));
  }
  if (end < pages) out += (end < pages - 1 ? '<span class="gap">…</span>' : "") + mk(pages, String(pages));
  return out;
}

/* ============================================================
 * 首页
 * ============================================================ */

async function renderHome() {
  if (!document.getElementById("home-root")) {
    setView('<div id="home-root">' +
      '<section class="hero">' +
        '<div class="hero-kicker">LoongArch · deb · rpm · arch</div>' +
        "<h1>龙架构软件包查询</h1>" +
        "<p>统一检索 Debian、openEuler、OpenAnolis、openKylin、deepin、Loongnix、Arch Linux 等发行版的软件包元数据，跨版本对照依赖与更新情况。</p>" +
        '<form class="hero-search" id="home-search" role="search"><input name="q" type="search" placeholder="搜索包名或关键词，例如 gcc、kernel、dde-desktop" aria-label="搜索软件包" autocomplete="off" list="pkg-suggestions" data-suggest><button type="submit">搜索</button></form>' +
        '<div class="hero-hint" id="home-hint">支持 <code>deb</code>、<code>rpm</code> 与 <code>arch</code> · 数据每日同步</div>' +
      "</section>" +
      '<div class="stat-grid" id="home-stats"></div>' +
      '<div class="page-head"><div><h1 style="font-size:20px;margin:0">按发行版浏览</h1><p>点击进入该发行版的全部软件包</p></div><a href="#/distros">查看同步状态 →</a></div>' +
      '<div class="distro-grid" id="home-distros"></div>' +
      '<div class="page-head" style="margin-top:26px"><div><h1 style="font-size:20px;margin:0">最近更新</h1><p>按更新时间排序</p></div><a href="' + searchHref({ sort: "-updated" }) + '">全部更新 →</a></div>' +
      '<div class="box" id="home-recent"><div class="loading small">加载中…</div></div>' +
    "</div>");
  }
  await updateHome();
}

async function updateHome() {
  const hint = document.getElementById("home-hint");
  try {
    const meta = await ensureMeta();
    const [st, recent] = await Promise.all([
      loadStats(4000),
      api("/api/v1/packages", { sort: "-updated", per_page: 6 }).catch(() => ({ data: { packages: [] } }))
    ]);
    const releaseCount = meta.reduce((n, d) => n + (d.releases || []).length, 0);
    if (hint) hint.innerHTML = '支持 <code>deb</code>、<code>rpm</code> 与 <code>arch</code> · ' + meta.length + " 个发行版 · " + releaseCount + " 个版本 · 数据每日同步";
    const statsBox = document.getElementById("home-stats");
    if (statsBox) statsBox.innerHTML =
      '<div class="stat blue"><b>' + (st.packages || 0).toLocaleString() + '</b><span>二进制软件包</span></div>' +
      '<div class="stat"><b>' + (st.sources || 0).toLocaleString() + '</b><span>源码包</span></div>' +
      '<div class="stat"><b>' + (st.files || 0).toLocaleString() + '</b><span>文件路径</span></div>' +
      '<div class="stat"><b>' + meta.length + '</b><span>发行版</span></div>';
    const distrosBox = document.getElementById("home-distros");
    if (distrosBox) distrosBox.innerHTML = meta.map(d => {
      const count = (d.releases || []).reduce((n, r) => n + (r.repos || []).reduce((m, repo) => m + (repo.package_count || 0), 0), 0);
      return '<a class="distro-card" href="' + searchHref({ distro: d.id }) + '">' +
        '<div class="dc-head"><i class="dot" style="--c:' + distroColor(d.id) + '"></i>' + esc(d.name) + " " + familyBadge(d.family) + "</div>" +
        '<div class="dc-releases">' + (d.releases || []).map(r => esc(r.name) + abiBadge(r.abi)).join("、") + "</div>" +
        '<div class="dc-foot"><span class="dc-count">' + count.toLocaleString() + " 个包</span><span>" + (d.releases || []).length + " 个版本</span></div></a>";
    }).join("");
    const recentBox = document.getElementById("home-recent");
    const recentList = (recent.data && recent.data.packages) || [];
    if (recentBox) recentBox.innerHTML = recentList.length ? '<div class="table-scroll"><table class="results"><thead><tr>' +
      '<th scope="col">包名</th><th scope="col">发行版</th><th scope="col">版本</th><th scope="col">架构</th><th scope="col">更新时间</th></tr></thead><tbody>' +
      recentList.map(p => '<tr><td><a class="pkg-link" href="' + pkgHref(p) + '">' + esc(p.name) + "</a></td><td>" +
        distroBadge(p.distro) + abiBadge(p.release.abi) + '</td><td class="mono">' + esc(p.version_display) + '</td><td><span class="arch">' + esc(p.arch) +
        '</span></td><td class="muted">' + fmtDate(p.updated_at) + "</td></tr>").join("") + "</tbody></table></div>"
      : '<div class="box-body muted">暂无数据</div>';
  } catch (err) {
    if (hint) hint.textContent = "数据加载失败：" + err.message;
    const statsBox = document.getElementById("home-stats");
    if (statsBox) statsBox.innerHTML = '<div class="stat"><b>—</b><span>数据暂不可用</span></div>';
  }
}

/* ============================================================
 * 搜索页
 * ============================================================ */

function searchParamsFromForm() {
  const form = document.getElementById("search-form");
  const p = new URLSearchParams();
  const q = form.querySelector('[name="q"]').value.trim();
  if (q) p.set("q", q);
  ["distro", "family", "release", "repo", "arch"].forEach(key => {
    const vals = Array.from(form.querySelectorAll('input[data-filter="' + key + '"]:checked')).map(x => x.value);
    if (vals.length) p.set(key, vals.join(","));
  });
  const sort = form.querySelector('[name="sort"]').value;
  if (sort && sort !== "name") p.set("sort", sort);
  return p;
}

async function renderSearch(params) {
  if (!document.getElementById("search-form")) {
    let meta;
    try {
      meta = await ensureMeta();
    } catch (err) {
      renderError(err);
      return;
    }
    setView(searchFrame(meta, params));
  } else {
    syncSearchForm(params);
  }
  await updateSearchResults(params);
}

function searchFrame(meta, params) {
  const q = params.get("q") || "";
  const selected = {
    distro: listParam(params, "distro"),
    family: listParam(params, "family"),
    release: listParam(params, "release"),
    repo: listParam(params, "repo"),
    arch: listParam(params, "arch")
  };
  const sort = params.get("sort") || "name";
  const distroOpts = meta.map(d => ({ id: d.id, label: d.name, color: distroColor(d.id) }));
  const releaseOpts = allReleases().map(x => ({ id: x.release.id, label: x.distro.name + " · " + x.release.name }));
  const repoOpts = allRepos().map(r => ({ id: r.id, label: r.name }));
  const archOpts = ((state.stats && state.stats.archs) || ["all", "loong64", "loongarch64", "noarch"]).map(a => ({ id: a, label: a }));
  const familyOpts = [{ id: "deb", label: "deb" }, { id: "rpm", label: "rpm" }, { id: "arch", label: "arch" }];
  return '<div class="page-head"><div><h1>软件包查询</h1><p>跨发行版、跨版本检索 deb / rpm / arch 软件包</p></div>' +
      '<div class="muted" style="font-size:12.5px">数据来自官方仓库 · 每日同步</div></div>' +
    '<div class="box filter-box"><div class="box-head"><span>搜索条件</span><span class="sub">筛选条件写入 URL，可分享</span></div><div class="box-body">' +
      '<form id="search-form">' +
        '<input type="hidden" name="sort" value="' + esc(sort) + '">' +
        filterRow("发行版", "distro", distroOpts, selected.distro) +
        filterRow("体系", "family", familyOpts, selected.family) +
        filterRow("发行版本", "release", releaseOpts, selected.release) +
        filterRow("仓库", "repo", repoOpts, selected.repo) +
        filterRow("架构", "arch", archOpts, selected.arch) +
        '<div class="filter-row"><div class="filter-label">关键字</div><div class="keyword-row">' +
          '<input id="q-input" type="text" name="q" value="' + esc(q) + '" placeholder="包名、摘要或描述关键词，例如 gcc、kernel、desktop" maxlength="128" aria-label="关键字" list="pkg-suggestions" data-suggest>' +
          '<button class="btn primary" type="submit">搜索</button><a class="btn" href="#/packages">重置</a></div></div>' +
      "</form></div></div>" +
    '<div id="search-dynamic"><div class="box"><div class="loading small">搜索中…</div></div></div>';
}

function syncSearchForm(params) {
  const form = document.getElementById("search-form");
  if (!form) return;
  form.querySelector('[name="q"]').value = params.get("q") || "";
  form.querySelector('[name="sort"]').value = params.get("sort") || "name";
  ["distro", "family", "release", "repo", "arch"].forEach(key => {
    const values = listParam(params, key);
    form.querySelectorAll('input[data-filter="' + key + '"]').forEach(input => {
      input.checked = values.indexOf(input.value) >= 0;
    });
  });
}

async function updateSearchResults(params) {
  const area = document.getElementById("search-dynamic");
  if (!area) return;
  const seq = ++state.searchSeq;
  area.innerHTML = '<div class="box"><div class="loading small">搜索中…</div></div>';
  const q = (params.get("q") || "").trim();
  const selected = {
    distro: listParam(params, "distro"),
    family: listParam(params, "family"),
    release: listParam(params, "release"),
    repo: listParam(params, "repo"),
    arch: listParam(params, "arch")
  };
  const sort = params.get("sort") || "name";
  const page = Math.max(1, parseInt(params.get("page") || "1", 10) || 1);
  const fallback = params.get("fallback") === "1";
  const apiParams = {
    q, distro: selected.distro, family: selected.family, release: selected.release,
    repo: selected.repo, arch: selected.arch, sort, page, per_page: PER_PAGE, facets: 1
  };
  let res;
  try {
    res = await api("/api/v1/packages", apiParams);
  } catch (err) {
    if (seq !== state.searchSeq) return;
    area.innerHTML = '<div class="box error-box"><div class="box-body" style="padding:24px"><p class="muted" style="margin:0">' + esc(err.message) + '</p></div></div>';
    return;
  }
  let fallbackNote = "";
  if (fallback && res.meta.total === 0 && (selected.release.length || selected.distro.length)) {
    const broad = Object.assign({}, apiParams, { page: 1 });
    if (selected.release.length) {
      broad.release = [];
      res = await api("/api/v1/packages", broad);
      fallbackNote = "当前版本中没有找到，已扩大到该发行版的其他版本。";
    }
    if (res.meta.total === 0 && selected.distro.length) {
      broad.distro = [];
      res = await api("/api/v1/packages", broad);
      fallbackNote = "当前发行版中没有找到，已扩大到全部发行版。";
    }
  }
  if (seq !== state.searchSeq) return;
  const data = res.data || { exact: [], packages: [] };
  const metaInfo = res.meta || {};
  const total = metaInfo.total || 0;
  const pages = metaInfo.pages || 0;
  const curPage = metaInfo.page || page;
  const exactHtml = (data.exact && data.exact.length)
    ? '<div class="box exact-box"><div class="box-head"><span>精确匹配</span><span class="sub">包名与 “' + esc(q) + '” 完全相同，共 ' + data.exact.length + " 条</span></div>" + resultsTable(data.exact, params, false) + "</div>"
    : "";
  const statsText = total === 0 ? "没有找到匹配的软件包" : "共 <b>" + total.toLocaleString() + "</b> 个匹配包 · 第 <b>" + curPage + "</b> / <b>" + Math.max(1, pages) + "</b> 页";
  area.innerHTML = (fallbackNote ? '<div class="notice">' + esc(fallbackNote) + "</div>" : "") + exactHtml +
    '<div class="box"><div class="results-bar"><span>' + statsText + '</span><span class="muted">默认每页 ' + PER_PAGE + " 条</span></div>" +
      (total ? resultsTable(data.packages || [], params, true) : '<div class="box-body" style="text-align:center;padding:40px 20px"><p style="margin:0 0 6px;font-size:16px;font-weight:650">没有找到匹配的包</p><p class="muted" style="margin:0 0 14px">试试减少筛选条件，或检查拼写。</p><a class="btn" href="#/packages">清空条件</a></div>') +
      '<div class="pager"><span>第 ' + curPage + " / " + Math.max(1, pages) + " 页 · 共 " + total.toLocaleString() + " 条</span><div class=\"pages\">" + pager(params, curPage, pages) + "</div></div></div>";
  state.scrollY = null;
}

/* ============================================================
 * 详情页
 * ============================================================ */

function depChip(p, d) {
  const p2 = new URLSearchParams();
  p2.set("q", d.name);
  p2.set("distro", p.distro.id);
  p2.set("release", p.release.id);
  p2.set("fallback", "1");
  return '<a class="dep" href="' + searchHref(p2) + '" title="' + esc(d.raw) + '">' +
    esc(d.name) + (d.op ? ' <span class="op">' + esc(d.op) + "</span> " + esc(d.version || "") : "") + "</a>";
}

function packageMeta(p) {
  const timeLabel = p.release.family === "deb" ? "收录 / 更新时间" : "构建时间";
  const timeValue = p.release.family === "deb"
    ? fmtDate(p.updated_at)
    : (p.build_time ? fmtDate(p.build_time) : "—");
  return '<table class="kv">' +
    "<tr><th>包名</th><td class=\"mono\">" + esc(p.name) + "</td></tr>" +
    "<tr><th>版本</th><td class=\"mono\">" + esc(p.version_display) + "</td></tr>" +
    (p.release.abi ? "<tr><th>LoongArch ABI</th><td>" + abiBadge(p.release.abi).trim() + "</td></tr>" : "") +
    (p.repo.access === "licensed" ? "<tr><th>访问</th><td>" + accessBadge(p.repo.access).trim() + "</td></tr>" : "") +
    "<tr><th>摘要</th><td>" + esc(p.summary) + "</td></tr>" +
    "<tr><th>分区 / 分组</th><td>" + (p.section ? esc(p.section) : "—") + "</td></tr>" +
    "<tr><th>许可证</th><td>" + (p.license ? esc(p.license) : "—") + "</td></tr>" +
    "<tr><th>源码包</th><td>" + (p.source_package ? '<a class="mono" href="#/packages?' + new URLSearchParams({ q: p.source_package.name }).toString() + '">' + esc(p.source_package.name) + "</a>" : "—") + "</td></tr>" +
    "<tr><th>维护者</th><td>" + (p.maintainer ? esc(p.maintainer) : "—") + "</td></tr>" +
    "<tr><th>打包者</th><td>" + (p.packager ? esc(p.packager) : "—") + "</td></tr>" +
    "<tr><th>主页</th><td>" + (p.homepage ? '<a href="' + esc(p.homepage) + '" target="_blank" rel="noopener">' + esc(p.homepage) + "</a>" : "—") + "</td></tr>" +
    "<tr><th>文件名</th><td class=\"mono\">" + esc(p.filename) + "</td></tr>" +
    "<tr><th>压缩大小</th><td>" + fmtBytes(p.size) + "</td></tr>" +
    "<tr><th>安装大小</th><td>" + fmtBytes(p.installed_size) + "</td></tr>" +
    "<tr><th>" + timeLabel + "</th><td>" + timeValue + "</td></tr>" +
    "<tr><th>校验和</th><td class=\"mono\" style=\"font-size:11.5px;word-break:break-all\">" + esc(p.checksum.type) + ": " + esc(p.checksum.value) + "</td></tr>" +
    "</table>" + (p.release.family === "deb" ? '<p class="note" style="margin:10px 0 0">deb 仓库索引不提供构建时间，此处显示站内收录 / 更新时间。</p>' : "");
}

function dependenciesHtml(p) {
  const labels = {
    depends: "依赖", pre_depends: "预依赖", recommends: "推荐", suggests: "建议",
    provides: "提供", conflicts: "冲突", breaks: "破坏", replaces: "替代", enhances: "增强",
    requires: "依赖", obsoletes: "废弃", supplements: "补充",
    optdepends: "可选依赖", makedepends: "构建依赖", checkdepends: "测试依赖"
  };
  const entries = Object.entries(p.dependencies || {}).filter(([, v]) => v && v.length);
  if (!entries.length) return '<p class="muted" style="margin:0">该包没有声明依赖关系。</p>';
  return entries.map(([kind, list]) => '<div class="dep-group"><h3>' + esc(labels[kind] || kind) +
    ' <span class="muted" style="font-weight:400;text-transform:none;letter-spacing:0">(' + list.length + ")</span></h3>" +
    list.map(d => depChip(p, d)).join("") + "</div>").join("");
}

async function renderDetail(path, params) {
  const parts = path.slice("/package/".length).split("/").map(decodeURIComponent);
  if (parts.length < 5) { render404(path); return; }
  const [distro, release, repo, arch, name] = parts;
  const key = [distro, release, repo, arch, name].join("/");
  let tab = params.get("tab") || "overview";
  const existing = document.getElementById("detail-root");
  if (existing && existing.getAttribute("data-key") === key && state.detail) {
    switchDetailTab(tab);
    return;
  }
  showLoading("加载软件包…");
  const detail = (await api("/api/v1/packages/" + [distro, release, repo, arch, name].map(encodeURIComponent).join("/"))).data;
  if (tab === "source" && !detail.source_package) tab = "overview";
  state.detail = detail;
  setView(detailShell(detail, tab));
  switchDetailTab(tab);
}

function detailBasePath(detail) {
  return "#/package/" + [detail.distro.id, detail.release.id, detail.repo.id, detail.arch, detail.name].map(encodeURIComponent).join("/");
}

function detailShell(detail, tab) {
  const basePath = detailBasePath(detail);
  const tabs = detail.source_package ? ["overview", "files", "history", "source"] : ["overview", "files", "history"];
  const key = [detail.distro.id, detail.release.id, detail.repo.id, detail.arch, detail.name].join("/");
  return '<div id="detail-root" data-key="' + esc(key) + '">' +
    '<div class="crumbs"><a href="#/packages">软件包</a><span>/</span><a href="' + searchHref({ distro: detail.distro.id }) + '">' + esc(detail.distro.name) + "</a><span>/</span>" + esc(detail.release.name) + "<span>/</span>" + esc(detail.repo.id) + "<span>/</span>" + esc(detail.arch) + "<span>/</span>" + esc(detail.name) + "</div>" +
    '<div class="box pkg-header"><div class="pkg-title-row"><div>' +
      '<h1><span class="mono">' + esc(detail.name) + '</span><span class="ver">' + esc(detail.version_display) + "</span></h1>" +
      '<div class="badges">' + distroBadge(detail.distro) + "<span>·</span><span>" + esc(detail.release.name) + abiBadge(detail.release.abi) + "</span><span>·</span>" +
        '<span class="repo">' + esc(detail.repo.id) + "</span>" + accessBadge(detail.repo.access) + '<span>·</span><span class="arch">' + esc(detail.arch) + "</span><span>·</span>" + familyBadge(detail.release.family) + "</div>" +
    "</div><div class=\"actions\">" +
      (detail.downloadable
        ? '<a class="btn primary" href="' + esc(downloadHref(detail)) + '" target="_blank" rel="noopener">下载软件包</a>'
        : (detail.repo.access === "licensed" ? '<span class="btn" disabled title="该仓库需要授权，当前未配置下载">需授权</span>' : "")) +
      '<a class="btn" href="' + basePath + '?tab=files">文件列表</a>' +
      '<a class="btn" href="' + basePath + '?tab=history">版本历史</a>' +
      '<a class="btn" href="#/compare?name=' + encodeURIComponent(detail.name) + '">跨发行版对比</a>' +
    "</div></div></div>" +
    '<div class="tabs">' + tabs.map(t => '<a class="tab' + (tab === t ? " active" : "") + '" data-tab="' + t + '" href="' + basePath + (t === "overview" ? "" : "?tab=" + t) + '">' +
      ({ overview: "概览", files: "文件列表", history: "版本历史", source: "源码包" }[t]) + "</a>").join("") + "</div>" +
    '<div id="detail-body"></div></div>';
}

function detailOverview(detail) {
  return '<div class="detail-grid">' +
    '<div><div class="box"><div class="box-head"><span>元数据</span><span class="sub">来自仓库索引</span></div><div class="box-body tight">' + packageMeta(detail) + "</div></div>" +
    '<div class="box"><div class="box-head"><span>描述</span></div><div class="box-body"><div class="desc-text">' + esc(detail.description || detail.summary || "—") + "</div></div></div></div>" +
    '<div><div class="box"><div class="box-head"><span>所属</span></div><div class="box-body tight"><ul class="side-list">' +
      '<li><span class="k">发行版</span><span class="v">' + esc(detail.distro.name) + "</span></li>" +
      '<li><span class="k">版本</span><span class="v">' + esc(detail.release.name) + "</span></li>" +
      '<li><span class="k">仓库</span><span class="v mono">' + esc(detail.repo.id) + "</span></li>" +
      '<li><span class="k">架构</span><span class="v mono">' + esc(detail.arch) + "</span></li>" +
      '<li><span class="k">体系</span><span class="v">' + esc(detail.release.family) + "</span></li>" +
      '<li><span class="k">同步</span><span class="v">' + fmtDateTime(detail.synced_at) + "</span></li>" +
    "</ul></div></div>" +
    (detail.source_package
      ? '<div class="box"><div class="box-head"><span>源码</span></div><div class="box-body">' +
        '<p style="margin:0 0 8px;font-size:13px" class="mono">' + esc(detail.source_package.name) + " " + esc(detail.source_package.version) + '</p><a href="' + detailBasePath(detail) + '?tab=source">查看源码包 →</a>' +
        "</div></div>"
      : "") +
    "</div></div>" +
    '<div class="box"><div class="box-head"><span>依赖关系</span><span class="sub">' + Object.keys(detail.dependencies || {}).length + " 类</span></div><div class=\"box-body\">" + dependenciesHtml(detail) + "</div></div>" +
    (detail.same_name && detail.same_name.length
      ? '<div class="box"><div class="box-head"><span>其他发行版 / 版本中的同名包</span><span class="sub">' + detail.same_name.length + ' 条 · <a href="#/compare?name=' + encodeURIComponent(detail.name) + '">跨发行版对比 →</a></span></div>' +
        '<div class="table-scroll"><table class="results"><thead><tr><th scope="col">发行版</th><th scope="col">版本</th><th scope="col">仓库</th><th scope="col">架构</th><th scope="col">包版本</th><th scope="col"></th></tr></thead><tbody>' +
        detail.same_name.map(x => "<tr><td>" + distroBadge(x.distro) + '</td><td class="nowrap">' + esc(x.release.name) + '</td><td><span class="repo">' + esc(x.repo.id) + '</span></td><td><span class="arch">' + esc(x.arch) + '</span></td><td class="mono">' + esc(x.version_display) + '</td><td><a href="' + pkgHref(x) + '">查看 →</a></td></tr>').join("") +
        "</tbody></table></div></div>"
      : "");
}

function switchDetailTab(tab) {
  const detail = state.detail;
  if (!detail) return;
  if (tab === "source" && !detail.source_package) tab = "overview";
  const tabs = detail.source_package ? ["overview", "files", "history", "source"] : ["overview", "files", "history"];
  if (tabs.indexOf(tab) < 0) tab = "overview";
  document.querySelectorAll("#detail-root .tab").forEach(a => {
    a.classList.toggle("active", a.getAttribute("data-tab") === tab);
  });
  const body = document.getElementById("detail-body");
  if (!body) return;
  if (tab === "overview") {
    body.innerHTML = detailOverview(detail);
  } else if (tab === "files") {
    body.innerHTML = '<div class="box"><div class="box-head"><span>文件列表</span><span class="sub" id="files-count">加载中…</span></div><div class="box-body">' +
      '<div class="file-toolbar"><input id="file-filter" type="text" placeholder="过滤路径，例如 /usr/bin/" aria-label="过滤文件路径"></div>' +
      '<div id="files-body"><div class="loading small">加载中…</div></div></div></div>';
    loadFiles(detail);
  } else if (tab === "history") {
    body.innerHTML = '<div class="box"><div class="box-head"><span>版本历史</span><span class="sub">站内观测记录</span></div><div id="history-body"><div class="loading small">加载中…</div></div></div>';
    loadHistory(detail);
  } else if (tab === "source") {
    body.innerHTML = '<div class="box"><div class="box-head"><span>源码包</span><span class="sub">仓库源码索引</span></div><div id="source-body"><div class="loading small">加载中…</div></div></div>';
    loadSourceTab(detail);
  }
}

async function loadFiles(p) {
  const body = document.getElementById("files-body");
  const count = document.getElementById("files-count");
  try {
    const res = await api("/api/v1/packages/" + [p.distro.id, p.release.id, p.repo.id, p.arch, p.name].map(encodeURIComponent).join("/") + "/files");
    const data = res.data;
    count.textContent = data.files_count.toLocaleString() + " 个文件 · " + data.dir_count.toLocaleString() + " 个目录";
    if (!data.files.length) { body.innerHTML = '<p class="muted">没有文件列表。</p>'; return; }
    body.innerHTML = '<ul class="file-list" id="file-list">' + data.files.map(f =>
      '<li data-path="' + esc(f.toLowerCase()) + '"><span class="file-path mono">' + esc(f) + "</span></li>").join("") + "</ul>";
    const input = document.getElementById("file-filter");
    if (input) input.addEventListener("input", () => {
      const q = input.value.trim().toLowerCase();
      document.querySelectorAll("#file-list li").forEach(li => {
        li.style.display = !q || li.getAttribute("data-path").indexOf(q) >= 0 ? "" : "none";
      });
    });
  } catch (err) {
    if (err.code === "files_not_available") {
      count.textContent = "不可用";
      body.innerHTML = '<p class="muted">该包没有文件列表。</p>';
      return;
    }
    body.innerHTML = '<p class="muted">加载失败：' + esc(err.message) + "</p>";
  }
}

async function loadHistory(p) {
  const body = document.getElementById("history-body");
  try {
    const res = await api("/api/v1/packages/" + [p.distro.id, p.release.id, p.repo.id, p.arch, p.name].map(encodeURIComponent).join("/") + "/history");
    const versions = res.data.versions || [];
    if (!versions.length) { body.innerHTML = '<div class="box-body muted">暂无历史记录。</div>'; return; }
    body.innerHTML = '<div class="table-scroll"><table class="results"><thead><tr><th scope="col">版本</th><th scope="col">首次收录</th><th scope="col">最近观测</th><th scope="col">构建时间</th></tr></thead><tbody>' +
      versions.map(v => '<tr><td class="mono">' + esc(v.version_display) + '</td><td class="muted">' + fmtDateTime(v.first_seen) + '</td><td class="muted">' + fmtDateTime(v.last_seen) + '</td><td class="muted">' + (v.build_time ? fmtDate(v.build_time) : "—") + "</td></tr>").join("") +
      "</tbody></table></div>";
  } catch (err) {
    body.innerHTML = '<div class="box-body muted">加载失败：' + esc(err.message) + "</div>";
  }
}

async function loadSourceTab(p) {
  const body = document.getElementById("source-body");
  try {
    const res = await api("/api/v1/packages/" + [p.distro.id, p.release.id, p.repo.id, p.arch, p.name].map(encodeURIComponent).join("/") + "/source");
    const src = res.data;
    const isRPM = src.format === "rpm";
    body.innerHTML = '<div class="box-body tight">' +
      '<table class="kv">' +
        "<tr><th>源码包</th><td class=\"mono\">" + esc(src.name) + "</td></tr>" +
        "<tr><th>版本</th><td class=\"mono\">" + esc(src.version_display) + "</td></tr>" +
        "<tr><th>目录</th><td class=\"mono\">" + esc(src.directory) + "</td></tr>" +
        "<tr><th>格式</th><td>" + esc(src.format) + "</td></tr>" +
        "<tr><th>维护者</th><td>" + esc(src.maintainer || "—") + "</td></tr>" +
        "<tr><th>主页</th><td>" + (src.homepage ? '<a href="' + esc(src.homepage) + '" target="_blank" rel="noopener">' + esc(src.homepage) + "</a>" : "—") + "</td></tr>" +
        (isRPM ? "" : "<tr><th>构建依赖</th><td class=\"mono\" style=\"font-size:12px\">" + esc(src.build_depends || "—") + "</td></tr>" +
          "<tr><th>二进制包</th><td class=\"mono\" style=\"font-size:12px\">" + esc((src.binaries || []).join(", ")) + "</td></tr>") +
      "</table></div>" +
      '<div class="box-head" style="border-top:1px solid var(--border)"><span>源码文件</span><span class="sub">' + (src.files || []).length + " 个</span></div>" +
      '<div class="table-scroll"><table class="results"><thead><tr><th scope="col">文件</th><th scope="col">大小</th><th scope="col">校验和</th></tr></thead><tbody>' +
      (src.files || []).map(f => '<tr><td class="mono">' + sourceFileCell(src, f) + '</td><td>' + fmtBytes(f.size) + '</td><td class="mono muted" style="font-size:11px;word-break:break-all">' + esc(f.checksum) + "</td></tr>").join("") +
      "</tbody></table></div>";
  } catch (err) {
    if (err.code === "not_found") {
      body.innerHTML = '<div class="box-body muted">没有找到对应的源码包。</div>';
      return;
    }
    body.innerHTML = '<div class="box-body muted">加载失败：' + esc(err.message) + "</div>";
  }
}

/* ============================================================
 * 源码包独立页
 * ============================================================ */

async function renderSource(path, params) {
  const parts = path.slice("/source/".length).split("/").map(decodeURIComponent);
  if (parts.length < 4) { render404(path); return; }
  const [distro, release, repo, name] = parts;
  showLoading("加载源码包…");
  const version = params.get("version") || "";
  const res = await api("/api/v1/sources/" + [distro, release, repo, name].map(encodeURIComponent).join("/"), { version });
  const src = res.data;
  const isRPM = src.format === "rpm";
  setView('<div class="crumbs"><a href="#/packages">软件包</a><span>/</span><a href="' + searchHref({ distro }) + '">' + esc(src.distro.name) + "</a><span>/</span>" + esc(src.release.name) + "<span>/</span>源码包<span>/</span>" + esc(src.name) + "</div>" +
    '<div class="box pkg-header"><div class="pkg-title-row"><div><h1><span class="mono">' + esc(src.name) + '</span><span class="ver">' + esc(src.version_display) + "</span></h1>" +
    '<div class="badges">' + distroBadge(src.distro) + "<span>·</span><span>" + esc(src.release.name) + abiBadge(src.release.abi) + '</span><span>·</span><span class="repo">' + esc(src.repo.id) + "</span>" + accessBadge(src.repo.access) + "<span>·</span>" + familyBadge(src.release.family) + "</div></div>" +
    '<div class="actions"><a class="btn" href="' + searchHref({ q: src.name }) + '">查找二进制包</a></div></div></div>' +
    '<div class="box"><div class="box-head"><span>源码包信息</span></div><div class="box-body tight"><table class="kv">' +
      "<tr><th>目录</th><td class=\"mono\">" + esc(src.directory) + "</td></tr>" +
      "<tr><th>格式</th><td>" + esc(src.format) + "</td></tr>" +
      "<tr><th>架构</th><td>" + esc(src.architecture) + "</td></tr>" +
      "<tr><th>维护者</th><td>" + esc(src.maintainer || "—") + "</td></tr>" +
      "<tr><th>主页</th><td>" + (src.homepage ? '<a href="' + esc(src.homepage) + '" target="_blank" rel="noopener">' + esc(src.homepage) + "</a>" : "—") + "</td></tr>" +
      (isRPM ? "" : "<tr><th>构建依赖</th><td class=\"mono\" style=\"font-size:12px\">" + esc(src.build_depends || "—") + "</td></tr>" +
        "<tr><th>二进制包</th><td class=\"mono\" style=\"font-size:12px\">" + esc((src.binaries || []).join(", ")) + "</td></tr>") +
    "</table></div></div>" +
    '<div class="box"><div class="box-head"><span>源码文件</span><span class="sub">' + (src.files || []).length + "</span></div>" +
    '<div class="table-scroll"><table class="results"><thead><tr><th scope="col">文件</th><th scope="col">大小</th><th scope="col">校验和</th></tr></thead><tbody>' +
    (src.files || []).map(f => '<tr><td class="mono">' + sourceFileCell(src, f) + '</td><td>' + fmtBytes(f.size) + '</td><td class="mono muted" style="font-size:11px;word-break:break-all">' + esc(f.checksum) + "</td></tr>").join("") +
    "</tbody></table></div></div>");
}

/* ============================================================
 * 文件搜索
 * ============================================================ */

async function renderFiles(params) {
  if (!document.getElementById("files-form")) {
    let meta;
    try {
      meta = await ensureMeta();
    } catch (err) {
      renderError(err);
      return;
    }
    setView('<div class="page-head"><div><h1>文件搜索</h1><p>按路径前缀查找 deb / rpm / arch 包内文件</p></div></div>' +
      '<div class="box filter-box"><div class="box-head"><span>搜索条件</span><span class="sub">deb 来自 Contents，rpm 来自 filelists，arch 来自 .files</span></div><div class="box-body">' +
        '<form id="files-form">' +
          filterRow("发行版", "fdistro", meta.map(d => ({ id: d.id, label: d.name, color: distroColor(d.id) })), listParam(params, "distro")) +
          filterRow("发行版本", "frelease", allReleases().map(x => ({ id: x.release.id, label: x.distro.name + " · " + x.release.name })), listParam(params, "release")) +
          filterRow("仓库", "frepo", allRepos().map(r => ({ id: r.id, label: r.name })), listParam(params, "repo")) +
          filterRow("架构", "farch", ((state.stats && state.stats.archs) || ["all", "loong64", "loongarch64", "noarch"]).map(a => ({ id: a, label: a })), listParam(params, "arch")) +
          '<div class="filter-row"><div class="filter-label">路径前缀</div><div class="keyword-row">' +
            '<input id="fq-input" type="text" name="q" value="' + esc(params.get("q") || "") + '" placeholder="例如 /usr/bin/gcc 或 /usr/lib/systemd/" maxlength="512" aria-label="文件路径前缀">' +
            '<button class="btn primary" type="submit">搜索</button><a class="btn" href="#/files">重置</a></div></div>' +
        "</form></div></div>" +
      '<div id="files-dynamic"></div>');
  } else {
    syncFilesForm(params);
  }
  await updateFiles(params);
}

function syncFilesForm(params) {
  const form = document.getElementById("files-form");
  if (!form) return;
  form.querySelector('[name="q"]').value = params.get("q") || "";
  [["fdistro", "distro"], ["frelease", "release"], ["frepo", "repo"], ["farch", "arch"]].forEach(([group, key]) => {
    const values = listParam(params, key);
    form.querySelectorAll('input[data-filter="' + group + '"]').forEach(input => {
      input.checked = values.indexOf(input.value) >= 0;
    });
  });
}

function filesParamsFromForm() {
  const form = document.getElementById("files-form");
  const p = new URLSearchParams();
  const q = form.querySelector('[name="q"]').value.trim();
  if (q) p.set("q", q);
  [["fdistro", "distro"], ["frelease", "release"], ["frepo", "repo"], ["farch", "arch"]].forEach(([group, key]) => {
    const vals = Array.from(form.querySelectorAll('input[data-filter="' + group + '"]:checked')).map(x => x.value);
    if (vals.length) p.set(key, vals.join(","));
  });
  return p;
}

async function updateFiles(params) {
  const area = document.getElementById("files-dynamic");
  if (!area) return;
  const seq = ++state.filesSeq;
  const q = (params.get("q") || "").trim();
  const selected = {
    distro: listParam(params, "distro"),
    release: listParam(params, "release"),
    repo: listParam(params, "repo"),
    arch: listParam(params, "arch")
  };
  const limit = 50;
  const offset = Math.max(0, parseInt(params.get("offset") || "0", 10) || 0);
  if (!q) {
    area.innerHTML = '<div class="box"><div class="box-body" style="text-align:center;padding:40px"><p style="margin:0 0 6px;font-size:16px;font-weight:650">输入路径前缀开始搜索</p><p class="muted" style="margin:0">例如 <code>/usr/bin/gcc</code>、<code>/usr/lib/systemd/</code></p></div></div>';
    return;
  }
  area.innerHTML = '<div class="box"><div class="loading small">搜索中…</div></div>';
  let res;
  try {
    res = await api("/api/v1/search/files", { q, distro: selected.distro, release: selected.release, repo: selected.repo, arch: selected.arch, limit, offset });
  } catch (err) {
    if (seq !== state.filesSeq) return;
    area.innerHTML = '<div class="box error-box"><div class="box-body" style="padding:24px"><p class="muted" style="margin:0">' + esc(err.message) + '</p></div></div>';
    return;
  }
  if (seq !== state.filesSeq) return;
  const data = res.data || { files: [] };
  const metaInfo = res.meta || {};
  const total = metaInfo.total || 0;
  const prevOffset = Math.max(0, offset - limit);
  const nextOffset = offset + limit;
  const pageLink = (o) => {
    const p = new URLSearchParams();
    p.set("q", q);
    ["distro", "release", "repo", "arch"].forEach(k => { if (selected[k].length) p.set(k, selected[k].join(",")); });
    if (o > 0) p.set("offset", String(o));
    return "#/files?" + p.toString();
  };
  const rows = (data.files || []).map(f => {
    const pkgs = (f.packages || []).map(p =>
      '<a class="dep" href="' + pkgHref(p) + '">' + esc(p.name) + " " + esc(p.version_display) + " · " + esc(p.distro.name) + "</a>"
    ).join("");
    return '<tr><td class="mono" style="word-break:break-all">' + esc(f.path) + '</td><td>' + pkgs + "</td></tr>";
  }).join("");
  area.innerHTML = '<div class="box"><div class="results-bar"><span>共 <b>' + total.toLocaleString() + '</b> 个匹配路径</span><span class="muted">当前 ' + (total ? offset + 1 : 0) + " – " + (offset + (data.files || []).length) + "</span></div>" +
    (rows ? '<div class="table-scroll"><table class="results file-search"><thead><tr><th scope="col">路径</th><th scope="col">所属包</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<div class="box-body" style="text-align:center;padding:40px"><p class="muted" style="margin:0">没有找到匹配的文件路径。</p></div>') +
    '<div class="pager"><span>' + (total ? "第 " + (Math.floor(offset / limit) + 1) + " / " + Math.ceil(total / limit) + " 页" : "") + '</span><div class="pages">' +
      (offset > 0 ? '<a href="' + pageLink(prevOffset) + '">上一页</a>' : "") +
      (nextOffset < total ? '<a href="' + pageLink(nextOffset) + '">下一页</a>' : "") +
    "</div></div></div>";
  state.scrollY = null;
}

/* ============================================================
 * 跨发行版对比
 * ============================================================ */

async function renderCompare(params) {
  const name = (params.get("name") || "").trim();
  if (!name) {
    setView('<div class="box"><div class="box-body" style="text-align:center;padding:40px">' +
      '<h1 style="margin-top:0;font-size:22px">跨发行版对比</h1>' +
      '<p class="muted">从软件包详情页点击“跨发行版对比”，或先搜索包名。</p>' +
      '<a class="btn primary" href="#/packages">去搜索</a></div></div>');
    return;
  }
  showLoading("加载对比数据…");
  const res = await api("/api/v1/compare", { name });
  const list = (res.data && res.data.packages) || [];
  const distros = Array.from(new Set(list.map(p => p.distro.id)));
  setView('<div class="crumbs"><a href="#/packages">软件包</a><span>/</span>跨发行版对比<span>/</span>' + esc(name) + "</div>" +
    '<div class="page-head"><div><h1 class="mono">' + esc(name) + '</h1><p>在 ' + distros.length + " 个发行版中找到 " + list.length + " 个同名包</p></div>" +
    '<a class="btn" href="' + searchHref({ q: name }) + '">搜索该名称 →</a></div>' +
    '<div class="box"><div class="box-head"><span>同名包对照</span><span class="sub">按发行版 / 版本 / 仓库排序</span></div>' +
    '<div class="table-scroll"><table class="results"><thead><tr><th scope="col">发行版</th><th scope="col">版本</th><th scope="col">仓库</th><th scope="col">架构</th><th scope="col">包版本</th><th scope="col">更新时间</th><th scope="col">描述</th><th scope="col"></th></tr></thead><tbody>' +
    (list.length ? list.map(p => "<tr><td>" + distroBadge(p.distro) + '</td><td class="nowrap">' + esc(p.release.name) + abiBadge(p.release.abi) + '</td><td><span class="repo">' + esc(p.repo.id) + "</span>" + accessBadge(p.repo.access) + '</td><td><span class="arch">' + esc(p.arch) + '</span></td><td class="mono">' + esc(p.version_display) + '</td><td class="muted nowrap">' + fmtDate(p.updated_at) + '</td><td class="desc">' + esc(p.summary) + '</td><td><a href="' + pkgHref(p) + '">详情 →</a></td></tr>').join("")
      : '<tr><td colspan="8" class="muted">没有找到同名包</td></tr>') +
    "</tbody></table></div></div>");
}

/* ============================================================
 * 发行版页
 * ============================================================ */

async function renderDistros() {
  if (!document.getElementById("distros-root")) {
    setView('<div id="distros-root"><div class="page-head"><div><h1>发行版与仓库</h1><p>已配置发行版的同步状态与仓库覆盖</p></div>' +
      '<a class="btn" href="https://github.com/yetist/loongpkgs" target="_blank" rel="noopener">GitHub 仓库 →</a></div>' +
      '<div class="stat-grid" id="distros-stats"></div>' +
      '<div id="distros-list"><div class="box"><div class="loading small">加载中…</div></div></div></div>');
  }
  await updateDistros();
}

async function updateDistros() {
  const list = document.getElementById("distros-list");
  try {
    const [meta, status] = await Promise.all([ensureMeta(), api("/api/v1/status")]);
    const statusMap = new Map();
    (status.data.indexes || []).forEach(ix => {
      statusMap.set(ix.distro + "/" + ix.release + "/" + ix.repo + "/" + ix.kind + "/" + ix.arch, ix);
    });
    const releaseCount = meta.reduce((n, d) => n + (d.releases || []).length, 0);
    const repoCount = meta.reduce((n, d) => n + (d.releases || []).reduce((m, r) => m + (r.repos || []).length, 0), 0);
    const total = meta.reduce((n, d) => n + (d.releases || []).reduce((m, r) => m + (r.repos || []).reduce((k, repo) => k + (repo.package_count || 0), 0), 0), 0);
    const stats = document.getElementById("distros-stats");
    if (stats) stats.innerHTML =
      '<div class="stat blue"><b>' + meta.length + '</b><span>发行版</span></div>' +
      '<div class="stat"><b>' + releaseCount + '</b><span>版本</span></div>' +
      '<div class="stat"><b>' + repoCount + '</b><span>仓库</span></div>' +
      '<div class="stat"><b>' + total.toLocaleString() + '</b><span>软件包</span></div>';

    const head = '<div class="table-scroll"><table class="results"><thead><tr><th scope="col">发行版</th><th scope="col">版本</th><th scope="col">仓库</th><th scope="col">架构</th><th scope="col">包数</th><th scope="col">最近同步</th><th scope="col">二进制</th><th scope="col">文件</th><th scope="col">源码</th></tr></thead><tbody>';
    const rowsFor = (d, r) => (r.repos || []).map(repo => {
      const arch = (repo.archs || [])[0] || "";
      const ix = statusMap.get(d.id + "/" + r.id + "/" + repo.id + "/binary/" + arch);
      const srcIx = statusMap.get(d.id + "/" + r.id + "/" + repo.id + "/source/source");
      const contentIx = statusMap.get(d.id + "/" + r.id + "/" + repo.id + "/contents/" + arch);
      const fileIx = contentIx || ((r.family === "arch" || r.family === "rpm") ? ix : null);
      return "<tr><td>" + distroBadge(d) + "</td><td>" + esc(r.name) + " " + familyBadge(r.family) + abiBadge(r.abi) + "</td>" +
        '<td><span class="repo">' + esc(repo.id) + "</span>" + accessBadge(repo.access) + "</td>" +
        '<td><span class="arch">' + esc((repo.archs || []).join(", ")) + "</span></td>" +
        "<td>" + (repo.package_count || 0).toLocaleString() + "</td>" +
        '<td class="muted">' + fmtDateTime((ix && ix.last_success_at) || repo.last_success_at) + "</td>" +
        "<td>" + statusBadge(ix ? ix.status : "never") + "</td>" +
        "<td>" + (fileIx ? statusBadge(fileIx.status) : '<span class="muted">—</span>') + "</td>" +
        "<td>" + (srcIx ? statusBadge(srcIx.status) : '<span class="muted">—</span>') + "</td></tr>";
    }).join("");

    const blocks = meta.map(d => {
      const normal = [], eol = [];
      (d.releases || []).forEach(r => (r.status === "eol" ? eol : normal).push(r));
      const normalRows = normal.map(r => rowsFor(d, r)).join("");
      const eolRows = eol.map(r => rowsFor(d, r)).join("");
      return '<div class="box"><div class="box-head"><span>' + distroBadge(d) + " " + familyBadge(d.family) + '</span><span class="sub">' +
        (d.homepage ? '<a href="' + esc(d.homepage) + '" target="_blank" rel="noopener">官网</a>' : "") + "</span></div>" +
        head + (normalRows || '<tr><td colspan="9" class="muted">暂无仓库</td></tr>') + "</tbody></table></div>" +
        (eolRows ? '<details class="eol-group"><summary>已 EOL 版本（' + eol.length + "）</summary>" + head + eolRows + "</tbody></table></div></details>" : "") +
        "</div>";
    }).join("");
    if (list) list.innerHTML = blocks;
  } catch (err) {
    if (list) list.innerHTML = '<div class="box error-box"><div class="box-body" style="padding:24px"><p class="muted" style="margin:0">' + esc(err.message) + "</p></div></div>";
  }
}

/* ============================================================
 * 404 / 路由 / 事件
 * ============================================================ */

function render404(path) {
  setView('<div class="box"><div class="box-body" style="text-align:center;padding:50px"><h1 style="margin-top:0">404</h1>' +
    '<p class="muted">页面不存在：' + esc(path) + '</p><a class="btn primary" href="#/">返回首页</a></div></div>');
}

async function render() {
  const seq = ++state.seq;
  const { path, params } = parseHash();
  setActiveNav(path);
  try {
    if (path === "/" || path === "") await renderHome();
    else if (path === "/packages") await renderSearch(params);
    else if (path.indexOf("/package/") === 0) await renderDetail(path, params);
    else if (path.indexOf("/source/") === 0) await renderSource(path, params);
    else if (path === "/compare") await renderCompare(params);
    else if (path === "/files") await renderFiles(params);
    else if (path === "/distros") await renderDistros();
    else render404(path);
  } catch (err) {
    if (seq === state.seq) renderError(err);
  }
}

document.addEventListener("submit", function (e) {
  if (e.target.id === "home-search") {
    e.preventDefault();
    const q = (new FormData(e.target).get("q") || "").toString().trim();
    navigate(q ? searchHref({ q }) : "#/packages");
  } else if (e.target.id === "search-form") {
    e.preventDefault();
    state.scrollY = window.scrollY;
    navigate(searchHref(searchParamsFromForm()));
  } else if (e.target.id === "files-form") {
    e.preventDefault();
    const p = filesParamsFromForm();
    navigate("#/files" + (p.toString() ? "?" + p.toString() : ""));
  }
});

let suggestTimer = null;
document.addEventListener("input", function (e) {
  if (!e.target.matches || !e.target.matches("[data-suggest]")) return;
  const q = e.target.value.trim();
  const list = document.getElementById("pkg-suggestions");
  if (!list) return;
  if (suggestTimer) clearTimeout(suggestTimer);
  if (q.length < 2) {
    list.innerHTML = "";
    return;
  }
  suggestTimer = setTimeout(async () => {
    try {
      const res = await api("/api/v1/suggest", { q, limit: 10 });
      list.innerHTML = (res.data || []).map(x => '<option value="' + esc(x.name) + '">').join("");
    } catch (_) {
      // suggestions are best-effort
    }
  }, 250);
});

document.addEventListener("change", function (e) {
  if (!e.target.matches || !e.target.matches('input[data-filter]')) return;
  const form = e.target.closest("form");
  if (!form) return;
  if (form.id === "search-form") {
    navigate(searchHref(searchParamsFromForm()));
  } else if (form.id === "files-form") {
    const p = filesParamsFromForm();
    navigate("#/files" + (p.toString() ? "?" + p.toString() : ""));
  }
});

window.addEventListener("hashchange", render);

loadConfig().then(() => {
  if (!location.hash) {
    location.hash = "#/";
  } else {
    render();
  }
});
