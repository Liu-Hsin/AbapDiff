'use strict';

// 如果 ICF 服务挂载在其他路径，修改这里。
var DATA_URL = '/sap/zdiff/data';

// Prism tokenize 结果缓存，避免重复高亮同一行文本。
var tokenCache = Object.create(null);

var state = {
  prog: '',
  files: [],
  versions: [],
  diffByFile: {},
  activeFile: '',
  from: '',
  to: '',
  view: 'split',
  showAllVersions: false,
  stats: { add: 0, del: 0, mod: 0, hunks: 0 },
  elapsed: 0
};

function byId(id) { return document.getElementById(id); }

function element(tag, cls, text) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function syntaxEnabled() {
  var box = byId('opt-hl');
  return !box || box.checked;
}

function tokenClass(token) {
  var cls = 'token ' + token.type;
  if (token.alias) {
    cls += ' ' + (Array.isArray(token.alias) ? token.alias.join(' ') : token.alias);
  }
  return cls;
}

function appendTokenNode(parent, token) {
  if (typeof token === 'string') {
    parent.appendChild(document.createTextNode(token));
    return;
  }
  var span = element('span', tokenClass(token));
  var content = token.content;
  if (Array.isArray(content)) {
    content.forEach(function (child) { appendTokenNode(span, child); });
  } else {
    appendTokenNode(span, content);
  }
  parent.appendChild(span);
}

function appendCode(parent, text) {
  var value = text || '';
  if (!syntaxEnabled() || !window.Prism || !Prism.languages.abap) {
    parent.appendChild(document.createTextNode(value));
    return;
  }
  var tokens = tokenCache[value];
  if (!tokens) {
    tokens = Prism.tokenize(value, Prism.languages.abap);
    tokenCache[value] = tokens;
  }
  tokens.forEach(function (token) { appendTokenNode(parent, token); });
}

function queryString(obj) {
  return Object.keys(obj)
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(obj[k] || ''); })
    .join('&');
}

function setStatus(message, isError) {
  var node = byId('status');
  node.textContent = message || '';
  node.className = isError ? 'status error' : 'status';
}

function api(query) {
  return fetch(DATA_URL + '?' + query, { headers: { Accept: 'application/json' } })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
}

function readQuery() {
  var out = {};
  window.location.search.replace(/^\?/, '').split('&').forEach(function (pair) {
    if (!pair) return;
    var p = pair.split('=');
    out[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
  });
  return out;
}

function formatDate(value) {
  var v = value || '';
  return v.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
}

function versionLabel(v) {
  if (v.value === 'ACTIVE') return '当前激活版本 · ACTIVE';
  return v.value + ' · ' + formatDate(v.date);
}

function filePath(name) {
  if (name === state.prog) return 'src / ' + name;
  return 'src / includes / ' + name;
}

function loadVersions() {
  state.prog = byId('prog').value.trim().toUpperCase();
  if (!state.prog) { setStatus('请先输入对象名称。', true); return Promise.resolve(); }

  byId('object-crumb').textContent = '报表 ' + state.prog;
  setStatus('正在读取版本目录…');

  return api(queryString({ action: 'versions', prog: state.prog })).then(function (data) {
    state.files = data.files || [];

    var map = {};
    state.files.forEach(function (f) {
      (f.versions || []).forEach(function (v) {
        if (!v.korrnum) return;
        if (!map[v.korrnum]) {
          map[v.korrnum] = { value: v.korrnum, date: v.date || '', time: v.time || '', author: v.author || '' };
        }
      });
    });

    state.versions = Object.keys(map).map(function (k) { return map[k]; });
    state.versions.sort(function (a, b) {
      return (b.date + b.time).localeCompare(a.date + a.time);
    });
    state.versions.unshift({ value: 'ACTIVE', date: '', time: '', author: '' });

    fillSelects();
    renderFileList();
    renderVersionList();

    byId('file-count').textContent = state.files.length + ' 个受变更文件';
    byId('version-count').textContent = state.versions.length + ' 个版本';
    setStatus('已加载 ' + state.files.length + ' 个文件，请选择版本后开始对比。');
  }).catch(function (err) {
    setStatus('加载失败：' + err.message, true);
  });
}

function fillSelects() {
  var baseline = byId('baseline');
  baseline.replaceChildren();
  state.versions.forEach(function (v) {
    baseline.appendChild(element('option', '', versionLabel(v)));
    baseline.lastChild.value = v.value;
  });

  var q = readQuery();
  if (q.to) {
    baseline.value = q.to;
  } else if (state.versions.length > 1) {
    baseline.value = state.versions[1].value;
  } else if (state.versions.length) {
    baseline.value = state.versions[0].value;
  }
  state.to = baseline.value;

  state.from = q.from && state.versions.some(function (v) { return v.value === q.from; })
    ? q.from
    : (state.versions.length > 1 ? state.versions[0].value : 'ACTIVE');
}

function renderVersionList() {
  var list = byId('version-list');
  list.replaceChildren();
  var shown = state.showAllVersions ? state.versions : state.versions.slice(0, 5);

  shown.forEach(function (v) {
    var item = element('div', 'version-item' + (v.value === state.from ? ' active' : ''));
    item.appendChild(element('span', 'dot'));
    item.appendChild(element('span', 'version-label', versionLabel(v)));
    if (v.value === 'ACTIVE' || v === state.versions[1]) {
      item.appendChild(element('span', 'current-badge', '当前'));
    }
    item.addEventListener('click', function () {
      state.from = v.value;
      renderVersionList();
      compare();
    });
    list.appendChild(item);
  });
}

function renderFileList() {
  var list = byId('file-list');
  list.replaceChildren();
  state.files.forEach(function (f) {
    var s = state.diffByFile[f.name] || { add: 0, del: 0 };
    var item = element('div', 'file-item' + (f.name === state.activeFile ? ' active' : ''));
    item.appendChild(element('div', 'file-name', f.name));
    item.appendChild(element('div', 'file-path', filePath(f.name) + '  +' + s.add + ' / -' + s.del));
    item.addEventListener('click', function () {
      state.activeFile = f.name;
      renderFileList();
      renderActiveFile();
    });
    list.appendChild(item);
  });
}

function countLines(value) {
  if (!value) return 0;
  return value.replace(/\n$/, '').split('\n').length;
}

function partCount(part) {
  return countLines(part.value);
}

// 归一化：只用于判差异，不用于显示。这样两边仍展示各自真实代码，
// 但纯空白/大小写变化不会触发红绿。
function optionChecked(id) {
  var node = byId(id);
  return !!node && node.checked;
}

function normalizedLine(text) {
  var line = typeof text === 'string' ? text : '';
  if (optionChecked('opt-ws')) line = line.replace(/\s+/g, ' ').trim();
  if (optionChecked('opt-ic')) line = line.toLowerCase();
  return line;
}

function normalizedText(lines) {
  if (!Array.isArray(lines)) return '';
  return lines.map(function (l) {
    return normalizedLine(l && l.text !== undefined ? l.text : '');
  }).join('\n');
}

// diffLines 收到 undefined 会抛 reading 'split'，这里强制转字符串兜底。
function safeDiffLines(left, right) {
  var a = typeof left === 'string' ? left : '';
  var b = typeof right === 'string' ? right : '';
  return Diff.diffLines(a, b, {});
}

function diffParts(file) {
  return safeDiffLines(normalizedText(file.left), normalizedText(file.right));
}

function computeStats() {
  var total = { add: 0, del: 0, mod: 0, hunks: 0 };
  state.diffByFile = {};

  state.files.forEach(function (file) {
    var parts = diffParts(file);
    var add = 0;
    var del = 0;
    var addRuns = 0;
    var delRuns = 0;
    var hunks = 0;

    parts.forEach(function (p) {
      if (p.added) { add += partCount(p); addRuns++; hunks++; }
      if (p.removed) { del += partCount(p); delRuns++; hunks++; }
    });

    var s = { add: add, del: del, mod: Math.min(addRuns, delRuns), hunks: hunks };
    state.diffByFile[file.name] = s;
    total.add += add;
    total.del += del;
    total.mod += s.mod;
    total.hunks += hunks;
  });

  state.stats = total;
}

function renderStats() {
  var box = byId('stats');
  box.replaceChildren();
  box.appendChild(element('span', 'add', '+' + state.stats.add + ' 新增'));
  box.appendChild(element('span', 'del', '-' + state.stats.del + ' 删除'));
  box.appendChild(element('span', 'mod', '~' + state.stats.mod + ' 修改'));
}

function buildRows(file) {
  var left = Array.isArray(file.left) ? file.left : [];
  var right = Array.isArray(file.right) ? file.right : [];
  var parts = safeDiffLines(normalizedText(left), normalizedText(right));
  var rows = [];
  var leftNo = 1;
  var rightNo = 1;

  parts.forEach(function (part) {
    if (!part.value) return;
    var count = part.value.replace(/\n$/, '').split('\n').length;
    for (var i = 0; i < count; i++) {
      if (part.added) {
        var r = right[rightNo - 1] || { text: '' };
        rows.push({ kind: 'add', r: { no: rightNo++, text: r.text } });
      } else if (part.removed) {
        var l = left[leftNo - 1] || { text: '' };
        rows.push({ kind: 'del', l: { no: leftNo++, text: l.text } });
      } else {
        rows.push({
          kind: 'ctx',
          l: { no: leftNo++, text: (left[leftNo - 2] || { text: '' }).text },
          r: { no: rightNo++, text: (right[rightNo - 2] || { text: '' }).text }
        });
      }
    }
  });
  return mergeModifiedRows(rows);
}

// 把相邻的删块/增块按位置配成一条修改行：左右各保留自己的真实行号，
// 剩余没配上对的仍作为整行删除/新增显示。
function mergeModifiedRows(rows) {
  var out = [];
  var i = 0;
  while (i < rows.length) {
    var kind = rows[i].kind;
    if (kind !== 'del' && kind !== 'add') {
      out.push(rows[i++]);
      continue;
    }

    var first = [];
    while (i < rows.length && rows[i].kind === kind) first.push(rows[i++]);
    var opposite = kind === 'del' ? 'add' : 'del';
    var second = [];
    while (i < rows.length && rows[i].kind === opposite) second.push(rows[i++]);

    var paired = Math.min(first.length, second.length);
    for (var j = 0; j < paired; j++) {
      var a = first[j];
      var b = second[j];
      out.push({
        kind: 'mod',
        l: kind === 'del' ? a.l : b.l,
        r: kind === 'del' ? b.r : a.r
      });
    }
    for (var m = paired; m < first.length; m++) out.push(first[m]);
    for (var n = paired; n < second.length; n++) out.push(second[n]);
  }
  return out;
}

function decorateWordDiff(rows) {
  rows.forEach(function (row) {
    if (row.kind !== 'mod') return;
    // 归一化后相等 = 只差空白或大小写，降级为相同行，不刷红绿也不标词。
    if (normalizedLine(row.l.text) === normalizedLine(row.r.text)) {
      row.kind = 'ctx';
      return;
    }
    var oldText = typeof row.l.text === 'string' ? row.l.text : '';
    var newText = typeof row.r.text === 'string' ? row.r.text : '';
    var tokens = Diff.diffWordsWithSpace(oldText, newText);
    // 左边只拼旧版真实文本（相同词 + 被删词），右边只拼新版真实文本（相同词 + 新增词）。
    // 不能把两侧 token 全部塞给同一边，否则会拼出新旧混合、两边都不是原文的怪物。
    row.l.tokens = tokens.filter(function (t) { return !t.added; }).map(function (t) {
      return { text: t.value, kind: t.removed ? 'del' : '' };
    });
    row.r.tokens = tokens.filter(function (t) { return !t.removed; }).map(function (t) {
      return { text: t.value, kind: t.added ? 'add' : '' };
    });
  });
  return rows;
}

function foldRows(rows, context, minimum) {
  var out = [];
  var i = 0;
  while (i < rows.length) {
    if (rows[i].kind !== 'ctx') { out.push(rows[i]); i++; continue; }
    var j = i;
    while (j < rows.length && rows[j].kind === 'ctx') j++;
    var length = j - i;
    if (length > minimum) {
      out = out.concat(rows.slice(i, i + context));
      out.push({ kind: 'fold', count: length - 2 * context });
      out = out.concat(rows.slice(j - context, j));
    } else {
      out = out.concat(rows.slice(i, j));
    }
    i = j;
  }
  return out;
}

function tokenCell(side, cls) {
  var cell = element('div', cls);
  if (!side) return cell;
  if (side.tokens) {
    side.tokens.forEach(function (t) {
      if (!t.kind) {
        appendCode(cell, t.text);
        return;
      }
      var mark = element('span', 'word-' + t.kind);
      appendCode(mark, t.text);
      cell.appendChild(mark);
    });
  } else {
    appendCode(cell, side.text);
  }
  return cell;
}

function viewLabel(value) {
  var found = state.versions.filter(function (v) { return v.value === value; })[0];
  return found ? versionLabel(found) : value;
}

function renderHeaders(file) {
  var head = byId('diff-headers');
  head.replaceChildren();
  if (!file) return;

  var left = element('div', 'head');
  left.appendChild(element('span', 'dot'));
  left.appendChild(document.createTextNode('旧版本 · ' + viewLabel(state.from)));
  left.appendChild(element('span', 'name', file.name));

  var right = element('div', 'head');
  right.appendChild(element('span', 'dot'));
  right.appendChild(document.createTextNode('新版本 · ' + viewLabel(state.to)));
  right.appendChild(element('span', 'name', file.name));

  head.appendChild(left);
  head.appendChild(right);
}

function renderSplit(rows) {
  var content = byId('diff-content');
  content.className = 'diff-content split-view';
  content.replaceChildren();

  var wrap = element('div', 'split-wrap');
  var leftCol = element('div', 'split-col');
  var rightCol = element('div', 'split-col');

  rows.forEach(function (row) {
    if (row.kind === 'fold') {
      leftCol.appendChild(element('div', 'fold-row', row.count + ' 行相同内容已折叠'));
      rightCol.appendChild(element('div', 'fold-row', row.count + ' 行相同内容已折叠'));
      return;
    }

    var l = element('div', 'split-row ' + (row.kind === 'add' ? 'empty' : row.kind));
    l.appendChild(element('div', 'ln', row.l ? String(row.l.no) : ''));
    l.appendChild(tokenCell(row.l, row.kind === 'add' ? 'empty' : row.kind));

    var r = element('div', 'split-row ' + (row.kind === 'del' ? 'empty' : row.kind));
    r.appendChild(element('div', 'ln', row.r ? String(row.r.no) : ''));
    r.appendChild(tokenCell(row.r, row.kind === 'del' ? 'empty' : row.kind));

    leftCol.appendChild(l);
    rightCol.appendChild(r);
  });

  wrap.appendChild(leftCol);
  wrap.appendChild(rightCol);
  content.appendChild(wrap);

  bindSyncScroll(leftCol, rightCol);
}

function renderSingle(rows, showWord) {
  var content = byId('diff-content');
  content.className = 'diff-content';
  content.replaceChildren();

  rows.forEach(function (row) {
    if (row.kind === 'fold') {
      content.appendChild(element('div', 'fold-row', row.count + ' 行相同内容已折叠'));
      return;
    }
    var line = element('div', 'u-row ' + row.kind);
    line.appendChild(element('div', 'ln', row.l ? String(row.l.no) : ''));
    line.appendChild(element('div', 'ln', row.r ? String(row.r.no) : ''));
    line.appendChild(element('div', 'sign',
      row.kind === 'del' ? '-' : (row.kind === 'add' ? '+' : (row.kind === 'mod' ? '~' : ' '))));

    var side = row.kind === 'del' ? row.l : row.r;
    if (!showWord && side) side = { no: side.no, text: side.text };
    line.appendChild(tokenCell(side, row.kind));
    content.appendChild(line);
  });
}

function bindSyncScroll(leftCol, rightCol) {
  var sync = byId('opt-sync').checked;
  var busy = false;
  if (!sync) return;
  leftCol.addEventListener('scroll', function () {
    if (busy) return;
    busy = true;
    rightCol.scrollTop = leftCol.scrollTop;
    busy = false;
  });
  rightCol.addEventListener('scroll', function () {
    if (busy) return;
    busy = true;
    leftCol.scrollTop = rightCol.scrollTop;
    busy = false;
  });
}

function renderActiveFile() {
  var content = byId('diff-content');
  content.replaceChildren();
  byId('diff-headers').replaceChildren();

  var file = state.files.filter(function (f) { return f.name === state.activeFile; })[0];
  if (!file) {
    setStatus('请先在左侧选择一个文件。');
    return;
  }

  renderHeaders(file);

  var rows = buildRows(file);
  decorateWordDiff(rows);

  if (byId('opt-only-diff').checked) {
    rows = rows.filter(function (r) { return r.kind === 'mod' || r.kind === 'del' || r.kind === 'add'; });
  } else if (byId('opt-fold').checked) {
    rows = foldRows(rows, 3, 7);
  }

  if (state.view === 'split') renderSplit(rows);
  else renderSingle(rows, state.view === 'inline');

  byId('footer-left').textContent = '共 ' + state.stats.hunks + ' 处差异 · ' + state.files.length + ' 个文件';
  byId('footer-right').textContent = '行 1 / ' + rows.length;
}

function renderAll() {
  renderStats();
  renderFileList();
  renderActiveFile();
}

function compare() {
  state.to = byId('baseline').value;
  state.from = state.from || 'ACTIVE';
  if (!state.prog || !state.from || !state.to) {
    setStatus('请先查询对象并选择版本。', true);
    return;
  }

  setStatus('正在计算差异…');
  var start = performance.now();
  api(queryString({ action: 'diff', prog: state.prog, from: state.from, to: state.to, mode: 'REQ' }))
    .then(function (data) {
      state.files = data.files || [];
      state.activeFile = state.activeFile && state.files.some(function (f) { return f.name === state.activeFile; })
        ? state.activeFile
        : (state.files[0] ? state.files[0].name : '');
      state.elapsed = (performance.now() - start) / 1000;
      computeStats();
      renderAll();
      byId('duration').textContent = '对比完成 · 用时 ' + state.elapsed.toFixed(2) + 's';
      setStatus('对比完成。');
    })
    .catch(function (err) { setStatus('对比失败：' + err.message, true); });
}

function init() {
  var q = readQuery();
  if (q.prog) byId('prog').value = q.prog.toUpperCase();

  byId('prog').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') loadVersions().then(function () { if (state.from && state.to) compare(); });
  });
  byId('baseline').addEventListener('change', function () { state.to = byId('baseline').value; compare(); });

  byId('btn-history').addEventListener('click', function () {
    state.showAllVersions = !state.showAllVersions;
    byId('btn-history').textContent = state.showAllVersions ? '收起历史' : '查看完整历史';
    renderVersionList();
  });

  byId('opt-sync').addEventListener('change', function () { renderActiveFile(); });
  byId('opt-hl').addEventListener('change', function () {
    if (state.files.length) renderActiveFile();
  });
  ['opt-only-diff', 'opt-ws', 'opt-ic', 'opt-fold'].forEach(function (id) {
    byId(id).addEventListener('change', function () {
      if (state.files.length) { computeStats(); renderAll(); }
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('.view-modes button'), function (btn) {
    btn.addEventListener('click', function () {
      state.view = btn.getAttribute('data-view');
      Array.prototype.forEach.call(document.querySelectorAll('.view-modes button'), function (b) {
        b.className = b === btn ? 'active' : '';
      });
      renderActiveFile();
    });
  });

  if (q.prog) loadVersions().then(function () { if (state.from && state.to) compare(); });
}

document.addEventListener('DOMContentLoaded', init);
