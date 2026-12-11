/* global Names, api */
'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (d, fill) => `<svg viewBox="0 0 16 16"${fill ? ' style="fill:currentColor;stroke:none"' : ''}><path d="${d}"/></svg>`;
const IC = {
  search: svg('M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM11 11l3 3'),
  sync: svg('M13 8a5 5 0 0 1-9 3M3 8a5 5 0 0 1 9-3M12 2v3H9M4 14v-3h3'),
  set: svg('M2 4h7M13 4h1M2 8h2M8 8h6M2 12h5M11 12h3M11 2.5v3M6 6.5v3M9 10.5v3'),
  pin: svg('M8 10v4M5 10h6M6 10V3h4v7M5 3h6'),
  mini: svg('M2 3h12v10H2zM8 8h6v5H8z'),
  min: svg('M3 8h10'),
  close: svg('M3.5 3.5l9 9M12.5 3.5l-9 9'),
  play: svg('M5 2.5l9 5.5-9 5.5z', 1),
  pause: svg('M4 2.5h3v11H4zM9 2.5h3v11H9z', 1),
  prev: svg('M12 3L6 8l6 5zM4 3v10'),
  next: svg('M4 3l6 5-6 5zM12 3v10'),
  all: svg('M3 7V6a2 2 0 0 1 2-2h7M10 2l2 2-2 2M13 9v1a2 2 0 0 1-2 2H4M6 14l-2-2 2-2'),
  one: svg('M3 7V6a2 2 0 0 1 2-2h7M10 2l2 2-2 2M13 9v1a2 2 0 0 1-2 2H4M6 14l-2-2 2-2M8 6.5v3'),
  shuffle: svg('M2 4h2.5c3 0 4 8 7 8H14M12 10l2 2-2 2M2 12h2.5c1 0 1.7-.8 2.3-1.9M9.2 5.9C9.8 4.8 10.5 4 11.5 4H14M12 2l2 2-2 2'),
  heart: svg('M8 13.5S2.5 10 2.5 6.2A2.9 2.9 0 0 1 8 4.9a2.9 2.9 0 0 1 5.5 1.3C13.5 10 8 13.5 8 13.5z'),
  plus: svg('M8 3v10M3 8h10'),
  down: svg('M8 2v8M4.5 7L8 10.5 11.5 7M3 13h10'),
  check: svg('M3 8.5l3.5 3.5L13 5'),
  back: svg('M10 3L5 8l5 5'),
  up: svg('M4 10l4-4 4 4'),
  spin: svg('M8 2a6 6 0 1 0 6 6'),
  edit: svg('M3 13l1-3 7-7 2 2-7 7zM10 4l2 2'),
  file: svg('M4 2h5l3 3v9H4zM9 2v3h3M8 7v5M5.5 9.5h5'),
};
// 排序方式：曲库用前四种；自建歌单多一个“添加顺序”（默认），可拖动调整
const SORTS = { added: '添加顺序', surname: '按歌手姓氏', name: '按歌手', album: '按专辑', title: '按歌名' };
const LOOPS = { all: '列表循环', one: '单曲循环', shuffle: '随机播放' };
const AUTO = [
  { id: '@dl', name: '已下载', glyph: IC.down, color: '#107C10' },
  { id: '@zh', name: '中文', glyph: '中', color: '#C50F1F' },
  { id: '@en', name: '英文', glyph: 'En', color: '#0078D4' },
  { id: '@song', name: '歌曲', glyph: '歌', color: '#8764B8' },
  { id: '@instr', name: '纯音乐', glyph: '乐', color: '#038387' },
  { id: '@classic', name: '经典', glyph: '典', color: '#CA5010' },
];
const COLORS = ['#0078D4', '#8764B8', '#038387', '#CA5010', '#C239B3', '#498205', '#69797E'];

// ───────── 状态 ─────────
let S = {
  folders: [], local: [], online: [],
  playlists: [{ id: 'fav', name: '我喜欢', createdAt: 0, updatedAt: 0, tracks: [] }],
  fix: {}, mb: {}, // 联网整理：fix = 用户确认过的修正（按文件路径），mb = 已经查过的时间
  files: [], // 单独拖进来 / 选进来的歌曲文件（不在已添加的文件夹里）
  deleted: {}, onlineDeleted: {}, keywords: [], kwUpdatedAt: 0, sites: [],
  dead: {}, chk: {}, fail: {},
  set: { sort: 'surname', plSort: 'added', arSort: 'title', alSort: 'album', lview: 'songs', loop: 'all', vol: 80, auto: true, tab: 'local', pin: false, trayHint: false },
};
let tab = 'local', plOpen = null, query = '', view = [], limit = 300;
let coll = null; // 打开的歌手 / 专辑：{ type: 'artist' | 'album', key, name }
const sel = new Set(); let selAnchor = -1; // 多选（Ctrl / Shift + 点击）
let queue = [], qi = -1, cur = null, errStreak = 0;
let info = {}, syncCfg = { hasToken: false }, crawlText = '';
let dirty = 0, syncing = false, syncTimer = null, saveTimer = null;
const downloading = new Set();
const audio = new Audio();

let localByPath = new Map(), localByKey = new Map(), onlineById = new Map(), pool = [];
const catCache = new WeakMap();
const cats = (t) => { let c = catCache.get(t); if (!c) { c = Names.categories(t); catCache.set(t, c); } return c; };
const pyCache = new WeakMap();
const py = (t) => { let c = pyCache.get(t); if (!c) { c = [Names.abbr(t.title), Names.abbr(t.artist)]; pyCache.set(t, c); } return c; };

// ───────── 歌手 / 专辑集合 ─────────
const aKey = (a) => Names.norm(String(a || '').replace(/^the\s+/i, ''));
const alKey = (t) => Names.norm(t.album);
const nice = (a) => (/^[a-z]/.test(a) ? a[0].toUpperCase() + a.slice(1) : a);
function collections(list, type) {
  const m = new Map();
  for (const t of Names.dedupe(list)) {
    const names = type === 'artist' ? Names.artists(t.artist) : t.album ? [t.album] : [];
    for (const name of names) {
      const k = type === 'artist' ? aKey(name) : alKey(t);
      if (!k) continue;
      let c = m.get(k);
      if (!c) m.set(k, (c = { type, key: k, name: nice(name), n: 0, sub: new Map() }));
      c.n++;
      const sub = type === 'artist' ? t.album : Names.firstArtist(t.artist);
      if (sub) c.sub.set(Names.norm(sub), sub);
    }
  }
  return [...m.values()].sort((a, b) => Names.cmp(a.name, b.name));
}
function collTracks(c) {
  if (c.type === 'artist') return pool.filter((t) => Names.artists(t.artist).some((a) => aKey(a) === c.key));
  return pool.filter((t) => alKey(t) === c.key);
}
function collRow(c) {
  const sub = c.type === 'artist'
    ? (c.sub.size ? `${c.sub.size} 张专辑` : '')
    : [...c.sub.values()].slice(0, 2).join('、') + (c.sub.size > 2 ? ' 等' : '');
  return `<div class="row coll" data-coll="${c.type}" data-key="${esc(c.key)}" data-name="${esc(c.name)}">` +
    `<div class="av${c.type === 'album' ? ' sq' : ''}">${esc([...c.name][0] || '♪')}</div>` +
    `<div class="t"><div class="t1">${esc(c.name)}</div><div class="t2">${esc(sub || (c.type === 'artist' ? '歌手' : '专辑'))}</div></div>` +
    `<span class="q">${c.n} 首</span><span class="chev">›</span></div>`;
}
function collListHtml(cs) {
  let h = '', g = null;
  for (const c of cs.slice(0, limit)) {
    const gl = Names.groupOf({ title: c.name }, 'title');
    if (gl !== g) { g = gl; h += `<div class="group">${esc(g)}</div>`; }
    h += collRow(c);
  }
  return h;
}
function openColl(type, key, name) { coll = { type, key, name }; limit = 300; sel.clear(); render(); $('#list').scrollTop = 0; }
function matchQ(name, q, qp, latin) {
  const n = name.toLowerCase();
  return n.includes(q) || (latin && qp && Names.abbr(name).startsWith(qp));
}

function reindex() {
  localByPath = new Map(S.local.map((t) => [t.path, t]));
  localByKey = new Map(S.local.map((t) => [Names.key(t), t]));
  onlineById = new Map(S.online.map((t) => [t.id, t]));
  pool = Names.dedupe([...S.local, ...S.online]);
}
const fav = () => S.playlists.find((p) => p.id === 'fav');
const pl = (id) => S.playlists.find((p) => p.id === id);
const isFav = (t) => fav().tracks.some((x) => x.id === t.id);
const slim = (t) => ({ id: t.id, src: t.src, item: t.item, url: t.url, path: t.path, title: t.title, artist: t.artist, album: t.album, no: t.no, dur: t.dur, kbps: t.kbps, gh: t.gh, genre: t.genre, year: t.year });

// 歌单里的歌换算成“这台电脑上能播放的那一首”；不能播放的返回 null（不显示）
function playable(t) {
  if (t.src === 'local') return localByPath.get(t.path) || localByKey.get(Names.key(t)) || null;
  const o = onlineById.get(t.id) || t;
  return S.dead[o.id] && !o.gh ? null : o;
}
function tracksOf(id) {
  if (id === '@dl') return S.online.filter((t) => t.gh);
  if (id[0] === '@') return pool.filter((t) => cats(t).includes(id.slice(1)));
  return (pl(id)?.tracks || []).map(playable).filter(Boolean);
}

function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => api.saveState(S).catch(() => {}), 800); }
function changed() { dirty++; save(); clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 8000); }

// action: { label, run } —— 例如“撤销”
function toast(msg, ms = 2600, action) {
  const el = $('#toast');
  el.innerHTML = esc(msg) + (action ? ` <button class="lnk">${esc(action.label)}</button>` : '');
  el.hidden = false;
  el.onclick = action ? (e) => { if (e.target.closest('.lnk')) { el.hidden = true; action.run(); } } : null;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), action ? Math.max(ms, 6000) : ms);
}
const fmt = (s) => (s > 0 ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00');

// ───────── 列表 ─────────
function searchResults() {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const qp = Names.initials(q);
  const latin = !/[^\x00-\x7f]/.test(q); // 拼音首字母只在输入字母时使用（输入汉字就按字面匹配）
  const hits = [];
  for (const t of pool) {
    const title = (t.title || '').toLowerCase(), artist = (t.artist || '').toLowerCase();
    const [pt, pa] = py(t);
    let score = -1;
    if (title.startsWith(q) || (latin && qp && pt.startsWith(qp))) score = 0;
    else if (artist.startsWith(q) || (latin && qp && pa.startsWith(qp))) score = 1;
    else if (title.includes(q) || artist.includes(q) || (t.album || '').toLowerCase().includes(q)) score = 2;
    else if (latin && qp.length > 1 && (pt.includes(qp) || pa.includes(qp))) score = 3;
    if (score >= 0) hits.push([score, t]);
  }
  hits.sort((a, b) => a[0] - b[0] || Names.cmp(a[1].title, b[1].title));
  return hits.slice(0, 300).map((h) => h[1]);
}

const userPl = () => tab === 'pl' && plOpen && plOpen[0] !== '@';
const sortMode = () => (coll ? (coll.type === 'artist' ? S.set.arSort : S.set.alSort) : userPl() ? S.set.plSort : S.set.sort === 'added' ? 'surname' : S.set.sort);
const collMode = () => !coll && tab === 'local' && S.set.lview !== 'songs';
function computeView() {
  if (coll) return Names.sortTracks(Names.dedupe(collTracks(coll)), sortMode());
  if (collMode()) return [];
  if (tab === 'search') return searchResults();
  let list = tab === 'local' ? S.local : tab === 'online' ? S.online : plOpen ? tracksOf(plOpen) : [];
  return Names.sortTracks(Names.dedupe(list), sortMode());
}
function fillSort() {
  const el = $('#sort'), keys = Object.keys(SORTS).filter((k) => k !== 'added' || userPl());
  const want = keys.join();
  if (el.dataset.k !== want) { el.innerHTML = keys.map((k) => `<option value="${k}">${SORTS[k]}</option>`).join(''); el.dataset.k = want; }
  el.value = sortMode();
}

function rowHtml(t, i) {
  const on = cur && cur.id === t.id;
  const liked = isFav(t);
  const sub = [t.artist || '未知歌手', t.album].filter(Boolean).join(' · ');
  const online = t.src !== 'local';
  const inPl = userPl();
  let acts = `<button class="act${liked ? ' liked' : ''}" data-a="fav" title="${liked ? '取消喜欢' : '喜欢'}">${IC.heart}</button>` +
    `<button class="act" data-a="add" title="加入歌单">${IC.plus}</button>`;
  if (online && !t.gh) acts += `<button class="act${downloading.has(t.id) ? ' busy' : ''}" data-a="dl" title="下载并保存到 GitHub">${downloading.has(t.id) ? IC.spin : IC.down}</button>`;
  if (inPl || tab === 'online') acts += `<button class="act" data-a="rm" title="${inPl ? '移出歌单' : '不再显示'}">${IC.close}</button>`;
  const drag = inPl && S.set.plSort === 'added' ? ' draggable="true"' : '';
  return `<div class="row${on ? ' on' : ''}${sel.has(t.id) ? ' sel' : ''}" data-i="${i}"${drag}>` +
    `<div class="t"><div class="t1">${esc(t.title)}</div><div class="t2">${esc(sub)}</div></div>` +
    (t.gh ? `<span class="mark" title="已下载">${IC.check}</span>` : '') +
    (liked ? `<span class="mark">${IC.heart}</span>` : '') +
    `<span class="q">${t.dur ? fmt(t.dur) : t.kbps ? t.kbps + 'k' : ''}</span>` +
    `<div class="acts">${acts}</div></div>`;
}

function tile(id, name, count, glyph, color, extra = '') { // 自建歌单的方块可以接收拖进来的文件
  return `<button class="tile${extra}" data-pl="${esc(id)}"><div class="art" style="background:${color}">${glyph}</div>` +
    `<div class="n">${esc(name)}</div><div class="c">${count}</div></button>`;
}
function gridHtml() {
  const f = fav();
  let h = '<div class="sec">我的歌单</div><div class="grid">' +
    tile('fav', f.name, tracksOf('fav').length + ' 首', IC.heart, 'var(--accent);color:var(--on-accent)');
  S.playlists.filter((p) => p.id !== 'fav').forEach((p, i) => {
    h += tile(p.id, p.name, tracksOf(p.id).length + ' 首', esc([...p.name][0] || '♪'), COLORS[i % COLORS.length]);
  });
  h += `<button class="tile new" data-pl="+"><div class="art">${IC.plus}</div><div class="n">新建歌单</div><div class="c">&nbsp;</div></button></div>`;
  h += '<div class="sec">自动分类</div><div class="grid">';
  for (const a of AUTO) h += tile(a.id, a.name, tracksOf(a.id).length + ' 首', a.glyph, a.color);
  return h + '</div>';
}

function emptyHtml() {
  if (tab === 'local') return '<div class="empty"><b>还没有本地音乐</b>把歌曲文件或文件夹从文件管理器拖到这里<br>或点上面的“添加文件夹”</div>';
  if (tab === 'online') return `<div class="empty"><b>正在网上寻找免费音乐</b>${S.set.auto ? '找到并确认能播放的歌曲会自动出现在这里' : '打开“持续搜索”开始寻找'}</div>`;
  if (tab === 'search') return query.trim()
    ? '<div class="empty"><b>曲库里没有匹配的歌</b>按回车到网上搜索</div>'
    : '<div class="empty"><b>搜索</b>输入第一个字母就开始匹配<br>支持拼音首字母，例如 zjl</div>';
  if (!userPl()) return '<div class="empty"><b>这里还没有歌</b>符合条件的歌会自动出现在这里</div>';
  return '<div class="empty"><b>这个歌单还是空的</b>把歌曲文件从文件管理器拖到这里<br>或点上面的“添加歌曲”<br>也可以在任意歌曲上点 ＋ 加进来</div>';
}

function render() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('.search').hidden = tab !== 'search';
  $('#bAuto').hidden = tab !== 'online';
  $('#bAuto').classList.toggle('on', !!S.set.auto);
  $('#bAdd').hidden = tab !== 'local';
  $('#lview').hidden = tab !== 'local';
  document.querySelectorAll('#lview button').forEach((b) => b.classList.toggle('on', b.dataset.lv === S.set.lview));
  $('#bar').hidden = tab === 'pl' || !!coll;
  $('#hint').hidden = tab === 'search';
  $('#sort').hidden = !coll && (tab === 'search' || (tab === 'pl' && !plOpen) || collMode());
  fillSort();

  const head = $('#pls');
  if (coll) {
    head.innerHTML = `<button class="act" data-h="back" title="返回">${IC.back}</button>` +
      `<div class="name">${esc(coll.name)}<span class="count" id="plCount"></span></div>` +
      `<button class="chip on" data-h="playall">播放全部</button>`;
  } else if (tab === 'pl' && plOpen) {
    const p = pl(plOpen), a = AUTO.find((x) => x.id === plOpen);
    head.innerHTML = `<button class="act" data-h="back" title="返回">${IC.back}</button>` +
      `<div class="name">${esc(p ? p.name : a.name)}<span class="count" id="plCount"></span></div>` +
      `<button class="chip on" data-h="playall">播放全部</button>` +
      (p ? `<button class="act" data-h="addfiles" title="从电脑添加歌曲（也可以直接把文件拖进来）">${IC.file}</button>` : '') +
      (p && p.id !== 'fav' ? `<button class="act" data-h="rename" title="重命名">${IC.edit}</button><button class="act" data-h="del" title="删除歌单">${IC.close}</button>` : '');
  } else head.innerHTML = '';

  const list = $('#list');
  if (tab === 'pl' && !plOpen) { view = []; sel.clear(); renderSel(); list.innerHTML = gridHtml(); $('#hint').textContent = ''; return; }

  if (collMode()) {
    view = []; sel.clear(); renderSel();
    const cs = collections(S.local, S.set.lview);
    list.innerHTML = cs.length ? collListHtml(cs) : emptyHtml();
    $('#hint').textContent = `${cs.length} ${S.set.lview === 'artist' ? '位歌手' : '张专辑'}`;
    return;
  }

  view = computeView();
  const ids = new Set(view.map((t) => t.id));
  for (const id of sel) if (!ids.has(id)) sel.delete(id);
  const mode = tab === 'search' ? '' : sortMode();
  let html = '', g = null;
  if (tab === 'search' && !coll && query.trim()) { // 先列出匹配的歌手、专辑，点开看全部歌曲
    const q = query.trim().toLowerCase(), qp = Names.initials(q), latin = !/[^\x00-\x7f]/.test(q);
    const ar = collections(pool, 'artist').filter((c) => matchQ(c.name, q, qp, latin)).sort((a, b) => b.n - a.n).slice(0, 5);
    const al = collections(pool, 'album').filter((c) => matchQ(c.name, q, qp, latin)).sort((a, b) => b.n - a.n).slice(0, 3);
    if (ar.length) html += '<div class="group">歌手</div>' + ar.map(collRow).join('');
    if (al.length) html += '<div class="group">专辑</div>' + al.map(collRow).join('');
    if ((ar.length || al.length) && view.length) html += '<div class="group">歌曲</div>';
  }
  const n = Math.min(view.length, limit);
  for (let i = 0; i < n; i++) {
    const t = view[i];
    const gk = mode ? Names.groupKey(t, mode) : '';
    if (gk && gk !== g) {
      g = gk;
      const link = !coll && (mode === 'name' || mode === 'album') && gk !== '~'; // 歌手 / 专辑标题可以点开
      html += link ? `<div class="group link" data-coll="${mode === 'name' ? 'artist' : 'album'}" data-key="${esc(mode === 'name' ? aKey(Names.artistKey(t.artist)) : alKey(t))}" data-name="${esc(Names.groupOf(t, mode))}">${esc(Names.groupOf(t, mode))} ›</div>`
        : `<div class="group">${esc(Names.groupOf(t, mode))}</div>`;
    }
    html += rowHtml(t, i);
  }
  if (!view.length && !html) html = emptyHtml();
  if (tab === 'search' && query.trim()) html += `<button class="btn webgo" data-web="1">到网上搜索 “${esc(query.trim())}”</button>`;
  list.innerHTML = html;

  renderSel();
  if ($('#plCount')) $('#plCount').textContent = view.length + ' 首';
  $('#hint').textContent = tab === 'local' ? `${view.length} 首` :
    tab === 'online' ? (crawlText || `${view.length} 首可播放`) : '';
  $('#hint').title = $('#hint').textContent;
}
let renderT = 0;
function renderSoon() { if (!renderT) renderT = setTimeout(() => { renderT = 0; render(); }, 1500); }

// ───────── 歌单操作 ─────────
function touch(p) { p.updatedAt = Date.now(); changed(); }
function toggleFav(t) {
  const f = fav(), i = f.tracks.findIndex((x) => x.id === t.id);
  if (i >= 0) f.tracks.splice(i, 1); else f.tracks.push(slim(t));
  touch(f); render(); updateNow();
}
// 一次加入多首：跳过已经在歌单里的
function addTo(id, list) {
  const p = pl(id);
  if (!p) return;
  list = [].concat(list);
  const has = new Set(p.tracks.flatMap((x) => [x.id, Names.key(x)]));
  let n = 0;
  for (const t of list) {
    if (has.has(t.id) || has.has(Names.key(t))) continue;
    has.add(t.id); has.add(Names.key(t)); p.tracks.push(slim(t)); n++;
  }
  if (!n) return toast(list.length > 1 ? `这 ${list.length} 首都已经在“${p.name}”里了` : `已经在“${p.name}”里了`);
  touch(p); render(); updateNow();
  const skip = list.length - n;
  toast(`已加入“${p.name}”${list.length > 1 ? ` ${n} 首` : ''}${skip ? `（${skip} 首原来就有）` : ''}`, 2600, {
    label: '撤销', run: () => { p.tracks.splice(p.tracks.length - n, n); touch(p); render(); updateNow(); },
  });
}
async function newPlaylist(list, name = '') {
  name = await ask('新建歌单', name);
  if (!name) return null;
  const p = { id: 'pl' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, createdAt: Date.now(), updatedAt: Date.now(), tracks: [] };
  S.playlists.push(p); changed();
  if (list && [].concat(list).length) addTo(p.id, list); else render();
  return p;
}
function removeFrom(id, list) {
  const p = pl(id); if (!p) return;
  const keys = new Set(list.flatMap((t) => [t.id, Names.key(t)]));
  const before = p.tracks.slice();
  p.tracks = p.tracks.filter((x) => !keys.has(x.id) && !keys.has(Names.key(x)));
  if (p.tracks.length === before.length) return;
  sel.clear(); touch(p); render(); updateNow();
  toast(`已从“${p.name}”移出 ${before.length - p.tracks.length} 首`, 2600, { label: '撤销', run: () => { p.tracks = before; touch(p); render(); updateNow(); } });
}
function moveIn(id, from, to) { // 拖动调整歌单顺序（按视图里的歌找到歌单里的位置）
  const p = pl(id); if (!p || from === to) return;
  const idx = (t) => p.tracks.findIndex((x) => x.id === t.id || Names.key(x) === Names.key(t));
  const a = idx(view[from]); if (a < 0) return;
  const [x] = p.tracks.splice(a, 1);
  let b = to >= view.length ? p.tracks.length : idx(view[to]);
  if (b < 0) b = p.tracks.length;
  p.tracks.splice(b, 0, x); touch(p); render();
}
function playNext(list) {
  if (!cur || !queue.length) { queue = list.slice(); errStreak = 0; return playAt(0); }
  queue.splice(qi + 1, 0, ...list);
  toast(list.length > 1 ? `${list.length} 首将接着播放` : '下一首播放');
}
function removeOnline(t) {
  S.online = S.online.filter((x) => x.id !== t.id);
  S.onlineDeleted[t.id] = Date.now();
  reindex(); changed();
}

// ───────── 在线曲库：重名只留最好的 ─────────
function addOnline(tracks) {
  const byKey = new Map(S.online.map((t, i) => [Names.key(t), i]));
  let n = 0;
  for (const t of tracks) {
    if (S.onlineDeleted[t.id] || onlineById.has(t.id)) continue;
    const k = Names.key(t), i = byKey.get(k);
    if (i === undefined) { byKey.set(k, S.online.push(t) - 1); n++; }
    else if (!S.online[i].gh && Names.better(t, S.online[i])) { // 找到音质更好的：替换掉旧的
      const old = S.online[i];
      S.online[i] = t; n++;
      for (const p of S.playlists) {
        const j = p.tracks.findIndex((x) => x.id === old.id);
        if (j >= 0) { p.tracks[j] = slim(t); p.updatedAt = Date.now(); }
      }
      if (cur && cur.id === old.id) cur = { ...cur, id: t.id };
    }
    S.chk[t.id] = Date.now();
  }
  if (S.online.length > 3000) S.online.length = 3000;
  if (n) { reindex(); changed(); renderSoon(); }
  return n;
}

// 后台体检：定期复查地址，失效的自动撤下，保证列表里的都能播放
async function healthCheck() {
  if (!navigator.onLine) return;
  const now = Date.now(), seen = new Set(), cand = [];
  const push = (t) => { if (t.src !== 'local' && t.url && !seen.has(t.id)) { seen.add(t.id); cand.push(t); } };
  S.online.forEach(push);
  S.playlists.forEach((p) => p.tracks.forEach(push));
  const batch = cand.filter((t) => now - (S.chk[t.id] || 0) > 3 * 24 * 3600e3)
    .sort((a, b) => (S.chk[a.id] || 0) - (S.chk[b.id] || 0)).slice(0, 5);
  if (!batch.length) return;
  let ok;
  try { ok = await api.verify(batch.map((t) => t.url)); } catch { return; }
  if (batch.length >= 3 && !ok.some(Boolean)) return; // 全部失败多半是网络问题，不算数
  let removed = false;
  batch.forEach((t, i) => {
    if (ok[i]) { S.chk[t.id] = now; delete S.fail[t.id]; delete S.dead[t.id]; return; }
    S.fail[t.id] = (S.fail[t.id] || 0) + 1;
    S.chk[t.id] = now - 3 * 24 * 3600e3 + 3600e3; // 一小时后再确认一次
    if (S.fail[t.id] >= 2) { S.dead[t.id] = 1; if (!t.gh && onlineById.has(t.id)) { removeOnline(t); removed = true; } }
  });
  save();
  if (removed) renderSoon();
}

// ───────── 播放 ─────────
function setIcon() { $('#bPlay').innerHTML = audio.paused ? IC.play : IC.pause; }
function updateNow() {
  $('#pTitle').textContent = cur ? cur.title : '未在播放';
  $('#pArtist').textContent = cur ? [cur.artist || '未知歌手', cur.album].filter(Boolean).join(' · ') : '选一首歌开始';
  const c = $('#cover');
  c.querySelector('span').textContent = cur ? [...(cur.artist || cur.title || '♪')][0].toUpperCase() : '♪';
  const img = c.querySelector('img');
  if (cur && cur.item) { img.hidden = false; img.src = 'https://archive.org/services/img/' + encodeURIComponent(cur.item); } else { img.hidden = true; img.removeAttribute('src'); }
  $('#bFav').classList.toggle('liked', !!cur && isFav(cur));
  $('#bFav').innerHTML = IC.heart;
  $('#bLoop').innerHTML = IC[S.set.loop]; $('#bLoop').title = LOOPS[S.set.loop];
  setIcon();
  if (cur && 'mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: cur.title, artist: cur.artist || '', album: cur.album || '' });
}

async function playAt(i) {
  if (!queue.length) return;
  qi = (i + queue.length) % queue.length;
  cur = queue[qi];
  updateNow(); highlight();
  let url = null;
  try { url = await api.resolve(slim(cur)); } catch { /* 当作无法播放 */ }
  if (cur !== queue[qi]) return; // 期间又切歌了
  if (!url) return playFailed();
  audio.src = url;
  audio.play().catch(() => {});
}
function highlight() {
  document.querySelectorAll('#list .row').forEach((r) => r.classList.toggle('on', !!cur && view[+r.dataset.i]?.id === cur.id));
}
function playFailed() {
  const t = cur;
  if (t && t.src !== 'local' && navigator.onLine) { // 播不了的立刻撤下
    S.dead[t.id] = 1;
    if (!t.gh && onlineById.has(t.id)) removeOnline(t);
    renderSoon();
  }
  if (++errStreak > 5 || queue.length < 2) { errStreak = 0; toast('这首歌暂时无法播放'); setIcon(); return; }
  step(1, true);
}
function step(d, auto) {
  if (!queue.length) return;
  if (S.set.loop === 'shuffle' && queue.length > 1) {
    let n; do { n = Math.floor(Math.random() * queue.length); } while (n === qi);
    return playAt(n);
  }
  if (auto && S.set.loop === 'one' && !errStreak) { audio.currentTime = 0; return audio.play(); }
  playAt(qi + d);
}
function toggle() {
  if (!cur) { if (view.length) { queue = view.slice(); playAt(0); } return; }
  if (audio.paused) audio.play().catch(() => {}); else audio.pause();
}
const setP = (el, p) => el.style.setProperty('--p', p + '%');

audio.addEventListener('playing', () => { errStreak = 0; });
audio.addEventListener('play', setIcon);
audio.addEventListener('pause', setIcon);
audio.addEventListener('ended', () => step(1, true));
audio.addEventListener('error', () => { if (audio.src) playFailed(); });
audio.addEventListener('timeupdate', () => {
  if (seeking) return;
  const d = audio.duration || 0, p = d ? (audio.currentTime / d) * 100 : 0;
  $('#prog').value = p * 10; setP($('#prog'), p);
  $('#player').style.setProperty('--pp', p + '%');
  $('#tCur').textContent = fmt(audio.currentTime); $('#tDur').textContent = fmt(d);
});
let seeking = false;
$('#prog').addEventListener('input', (e) => { seeking = true; setP(e.target, e.target.value / 10); });
$('#prog').addEventListener('change', (e) => { if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration; seeking = false; });
$('#vol').addEventListener('input', (e) => { S.set.vol = +e.target.value; audio.volume = S.set.vol / 100; setP(e.target, S.set.vol); save(); });

// ───────── 下载（只有点了下载按钮才会发生） ─────────
async function download(t) {
  if (downloading.has(t.id)) return;
  downloading.add(t.id); render();
  try {
    const r = await api.download(slim(t));
    if (r.gh) {
      t.gh = r.gh;
      const o = onlineById.get(t.id);
      if (o) o.gh = r.gh; else { S.online.push({ ...slim(t), gh: r.gh }); reindex(); }
      changed(); toast('已下载，并保存到 GitHub');
    } else toast(r.note || '已保存到本机');
  } catch (e) { toast('下载失败：' + e.message, 4000); }
  downloading.delete(t.id); render();
}

// ───────── GitHub 同步 ─────────
function syncBadge(state, tip) {
  const b = $('#bSync');
  b.className = 'cap ' + state; b.title = tip;
}
async function syncNow() {
  clearTimeout(syncTimer);
  if (!syncCfg.hasToken || syncing) return;
  syncing = true; syncBadge('busy', '正在同步…');
  const mark = dirty;
  try {
    const merged = await api.syncRun({ playlists: S.playlists, deleted: S.deleted, online: S.online, onlineDeleted: S.onlineDeleted, keywords: S.keywords, kwUpdatedAt: S.kwUpdatedAt });
    if (merged && mark === dirty) { // 同步期间本机没有新改动才采用合并结果
      Object.assign(S, { playlists: merged.playlists, deleted: merged.deleted, online: merged.online, onlineDeleted: merged.onlineDeleted, keywords: merged.keywords, kwUpdatedAt: merged.kwUpdatedAt });
      if (!fav()) S.playlists.unshift({ id: 'fav', name: '我喜欢', createdAt: 0, updatedAt: 0, tracks: [] });
      if (plOpen && plOpen[0] !== '@' && !pl(plOpen)) plOpen = null;
      reindex(); save(); render(); updateNow();
    } else if (mark !== dirty) syncTimer = setTimeout(syncNow, 4000);
    syncBadge('ok', '已同步 ' + new Date().toLocaleTimeString());
  } catch (e) { syncBadge('err', '同步失败：' + e.message); }
  syncing = false;
}

// ───────── 弹出层 ─────────
// anchor：按钮元素，或右键位置 { x, y }
function showMenu(anchor, items) {
  const m = $('#menu');
  m.innerHTML = items.map((it, i) => (it === '-' ? '<hr>' : `<button data-m="${i}">${esc(it.label)}</button>`)).join('');
  m.hidden = false;
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x + m.offsetWidth, top: anchor.y, bottom: anchor.y };
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(6, Math.min(r.right - w, innerWidth - w - 6)) + 'px';
  m.style.top = (r.bottom + h + 6 > innerHeight ? Math.max(6, r.top - h - 2) : r.bottom + 2) + 'px';
  m.onclick = (e) => { const b = e.target.closest('button'); if (b) { m.hidden = true; items[+b.dataset.m].run(); } };
}
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#menu')) $('#menu').hidden = true; });

function ask(title, value, okText = '确定') {
  return new Promise((res) => {
    const d = $('#dialog');
    d.innerHTML = `<div class="box"><h4>${esc(title)}</h4>` + (value === null ? '' : `<input class="field" value="${esc(value)}" maxlength="40">`) +
      `<div class="line"><button class="btn pri" data-ok>${esc(okText)}</button><button class="btn" data-no>取消</button></div></div>`;
    d.hidden = false;
    const inp = d.querySelector('input');
    if (inp) { inp.focus(); inp.select(); }
    const done = (v) => { d.hidden = true; d.onclick = d.onkeydown = null; res(v); };
    d.onclick = (e) => {
      if (e.target.closest('[data-ok]')) done(inp ? inp.value.trim() : true);
      else if (e.target.closest('[data-no]') || e.target === d) done(null);
    };
    d.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') done(inp ? inp.value.trim() : true); if (e.key === 'Escape') done(null); };
  });
}

// ───────── 设置页 ─────────
function crawlApply() { api.crawlSet({ on: !!S.set.auto, keywords: S.keywords, sites: S.sites }).catch(() => {}); }
function sheetHtml(note = '') {
  const folders = S.folders.map((f, i) => `<div class="line"><span class="path" title="${esc(f)}">${esc(f)}</span><button class="act" data-s="rmf" data-i="${i}" title="移除">${IC.close}</button></div>`).join('');
  const kws = S.keywords.map((k, i) => `<button class="chip" data-s="rmk" data-i="${i}" title="点击移除">${esc(k)} ×</button>`).join('');
  const sites = S.sites.map((u, i) => `<div class="line"><span class="path" title="${esc(u)}">${esc(u)}</span><button class="act" data-s="rms" data-i="${i}" title="移除">${IC.close}</button></div>`).join('');
  return `<h2><button class="act" data-s="close" title="返回">${IC.back}</button>&nbsp;设置</h2>
  <h3>GitHub 同步</h3>
  <div class="card">
    <p>歌单、歌曲地址和下载的歌曲都保存在你的 GitHub 仓库里。每台电脑填一次访问令牌，之后自动同步，看到的内容完全一样。</p>
    <div class="line"><input class="field" id="sRepo" value="${esc((syncCfg.owner || '') + '/' + (syncCfg.repo || ''))}" placeholder="用户名/仓库名" spellcheck="false"></div>
    <div class="line"><input class="field" id="sToken" type="password" placeholder="${syncCfg.hasToken ? '令牌已保存（如需更换再填）' : '粘贴访问令牌'}" spellcheck="false"><button class="btn pri" data-s="saveSync">保存</button></div>
    <div class="line"><a data-s="newToken">去 GitHub 创建令牌</a><span class="grow"></span>${syncCfg.hasToken ? '<a data-s="syncNow">立即同步</a>&nbsp;&nbsp;<a data-s="logout">退出登录</a>' : ''}</div>
    <div class="note ${note.startsWith('!') ? 'bad' : 'ok'}" id="sNote">${esc(note.replace(/^!/, ''))}</div>
  </div>
  <h3>本地音乐文件夹</h3>
  <div class="card">${folders || '<p>还没有添加文件夹</p>'}
    <div class="line"><button class="btn" data-s="addf">添加文件夹</button><button class="btn" data-s="rescan">重新扫描</button></div>
  </div>
  <h3>歌曲信息</h3>
  <div class="card">
    <p>很多下载来的歌，歌名、歌手写得乱七八糟。可以联网到 MusicBrainz 公开音乐库查正确的歌名、歌手和专辑，先列出来让你确认。</p>
    <div class="line"><button class="btn" data-s="fixOnline">联网整理歌曲信息</button><span class="grow"></span>${Object.keys(S.fix).length ? `已修正 ${Object.keys(S.fix).length} 首&nbsp;<a data-s="unfix">全部还原</a>` : ''}</div>
  </div>
  <h3>持续搜索</h3>
  <div class="card">
    <p>后台爬虫会按下面的关键词在免费音乐库里逐层深入寻找，只记录能播放的地址，不会自动下载。没有关键词时按热门分类寻找。</p>
    <div class="tags">${kws}</div>
    <div class="line"><input class="field" id="sKw" placeholder="添加关键词，例如 钢琴、jazz" maxlength="40"><button class="btn" data-s="addk">添加</button></div>
  </div>
  <div class="card">
    <p>也可以添加提供免费音乐的网站，爬虫会抓取页面里的音频链接并沿站内链接向下两层。</p>
    ${sites}
    <div class="line"><input class="field" id="sSite" placeholder="https://…" spellcheck="false"><button class="btn" data-s="adds">添加</button></div>
  </div>
  <h3>其他</h3>
  <div class="card">
    <div class="line">显示 / 隐藏窗口<span class="grow"></span><b>${esc(info.hotkey || '')}</b></div>
    <div class="line">下载的歌曲<span class="grow"></span><a data-s="openDir">打开文件夹</a></div>
    <div class="line">版本<span class="grow"></span>${esc(info.version || '')}</div>
  </div>`;
}
function openSheet(note) { const s = $('#sheet'); s.innerHTML = sheetHtml(note); s.hidden = false; }
async function rescan() {
  $('#hint').textContent = '正在扫描…';
  try { S.local = applyFix(await api.scan(S.folders, S.files)); } catch (e) { toast('扫描失败：' + e.message); }
  reindex(); save(); render();
}
async function addFolder() {
  const f = await api.pickFolder();
  if (!f || S.folders.includes(f)) return;
  S.folders.push(f); await rescan();
}

// ───────── 联网整理歌曲信息（MusicBrainz）：先列出建议，确认后才生效；不改动文件本身 ─────────
const FIELDS = ['title', 'artist', 'album', 'no', 'year'];
function applyFix(tracks) {
  for (const t of tracks) { const f = S.fix[t.path]; if (f) for (const k of FIELDS) if (f[k]) t[k] = f[k]; }
  return tracks;
}
let fixing = null; // { stop, done, total, found: [] }
const suspicious = (t) => !t.artist || /工作室|hifi|音质|音質|未知/i.test(t.artist + t.album) || Names.norm(t.title) === Names.norm(Names.firstArtist(t.artist)) || /^\d+$/.test(t.title);
async function fixOnline(all) {
  if (fixing) return toast('正在整理中…');
  const cand = S.local.filter((t) => !S.fix[t.path] && (all || !S.mb[t.path]))
    .sort((a, b) => suspicious(b) - suspicious(a)); // 先查明显不对的
  if (!cand.length) return toast('本地歌曲都已经整理过了', 3000, { label: '全部重新检查', run: () => fixOnline(true) });
  fixing = { stop: false, done: 0, total: cand.length, found: [] };
  let errs = 0;
  for (const t of cand) {
    if (fixing.stop) break;
    $('#hint').textContent = `正在联网整理 ${fixing.done}/${fixing.total}，找到 ${fixing.found.length} 处可修正`;
    try {
      const f = await api.lookup(slim(t));
      S.mb[t.path] = Date.now(); errs = 0;
      if (f) fixing.found.push({ path: t.path, old: { title: t.title, artist: t.artist, album: t.album }, fix: f, on: true });
    } catch (e) {
      if (++errs >= 3) { toast('联网整理失败：' + e.message, 4000); break; }
    }
    fixing.done++;
    if (fixing.done === 1) toast('正在联网整理歌曲信息，可以继续听歌', 5000, { label: '停止', run: () => { if (fixing) fixing.stop = true; } });
  }
  const found = fixing.found;
  fixing = null; save(); render();
  if (!found.length) return toast('没有发现需要修正的信息', 3000);
  openReview(found);
}
function reviewHtml(found) {
  const line = (o) => `${esc(o.title || '未命名')}<span> · ${esc(o.artist || '未知歌手')}${o.album ? ' · ' + esc(o.album) : ''}</span>`;
  return `<h2><button class="act" data-r="close" title="返回">${IC.back}</button>&nbsp;整理歌曲信息</h2>
  <p class="tip">在 MusicBrainz 公开音乐库里找到 ${found.length} 处可以修正的信息。勾选要改的，点“应用”。只改 MiniTune 里显示的信息，不会改动你的文件，以后也可以在设置里全部还原。</p>
  <div class="line"><a data-r="all">全选</a>&nbsp;&nbsp;<a data-r="none">全不选</a></div>
  <div class="fixes">${found.map((x, i) => `<label class="fix"><input type="checkbox" data-i="${i}"${x.on ? ' checked' : ''}>
    <div><div class="old">${line(x.old)}</div><div class="new">${line(x.fix)}</div></div></label>`).join('')}</div>
  <div class="line sticky"><button class="btn pri" data-r="apply">应用所选</button><button class="btn" data-r="close">取消</button></div>`;
}
function openReview(found) {
  const sh = $('#sheet');
  sh.innerHTML = reviewHtml(found); sh.hidden = false; sh.scrollTop = 0;
  sh.onchange = (e) => { const c = e.target.closest('[data-i]'); if (c) found[+c.dataset.i].on = c.checked; };
  sh.onclick = (e) => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    e.stopPropagation();
    const a = b.dataset.r;
    if (a === 'all' || a === 'none') { found.forEach((x) => (x.on = a === 'all')); sh.innerHTML = reviewHtml(found); return; }
    sh.onclick = sh.onchange = null; sh.hidden = true;
    if (a !== 'apply') return;
    const picked = found.filter((x) => x.on);
    for (const x of picked) {
      const f = {}; for (const k of FIELDS) if (x.fix[k]) f[k] = x.fix[k];
      S.fix[x.path] = f;
    }
    applyFix(S.local); reindex(); save(); render();
    toast(`已修正 ${picked.length} 首`, 3000, { label: '撤销', run: () => { picked.forEach((x) => delete S.fix[x.path]); rescan(); } });
  };
}

// ───────── 从电脑添加歌曲：拖进来，或用“添加歌曲”选择 ─────────
const lowPath = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const under = (p, dir) => lowPath(p).startsWith(lowPath(dir) + '/');
async function importPaths(paths, target) {
  paths = paths.filter(Boolean);
  if (!paths.length) return;
  $('#hint').textContent = '正在读取…';
  let r;
  try { r = await api.readPaths(paths); } catch (e) { render(); return toast('读取失败：' + e.message); }
  const { dirs } = r, tracks = applyFix(r.tracks);
  if (!tracks.length) { render(); return toast('没有找到能播放的音频文件（支持 mp3、m4a、flac、ogg、wav 等）', 4000); }
  // 记住它们，下次启动也能找到：拖进来的文件夹当作音乐文件夹，单个文件单独记下
  for (const d of dirs) if (!S.folders.some((f) => lowPath(f) === lowPath(d) || under(d, f))) S.folders.push(d);
  const known = new Map(S.local.map((t, i) => [t.path, i]));
  for (const t of tracks) {
    if (known.has(t.path)) S.local[known.get(t.path)] = t; else { known.set(t.path, S.local.length); S.local.push(t); }
    if (!S.folders.some((f) => under(t.path, f)) && !S.files.includes(t.path)) S.files.push(t.path);
  }
  reindex(); save();
  const list = Names.sortTracks(tracks, 'album'); // 同一张专辑按曲目号进来
  if (target && target.id === '+') {
    return newPlaylist(list, dirs[0] ? dirs[0].split(/[\\/]/).filter(Boolean).pop() : ''); // 拖的是文件夹就用文件夹名
  }
  if (target && target.id) return addTo(target.id, list);
  render();
  toast(`已添加 ${tracks.length} 首到本地音乐`);
}
async function addFiles(target) {
  const paths = await api.pickFiles().catch(() => []);
  if (paths.length) importPaths(paths, target);
}

let dragDepth = 0, dropTo = null;
const isFileDrag = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
function dropTarget(e) {
  if (!$('#sheet').hidden || document.body.classList.contains('mini')) return { lib: true, name: '本地音乐' };
  if (tab === 'pl') {
    if (userPl()) { const p = pl(plOpen); return { id: p.id, name: p.name }; }
    const tl = e.target.closest && e.target.closest('[data-pl]');
    if (tl && tl.dataset.pl === '+') return { id: '+', name: '新歌单' };
    if (tl && tl.dataset.pl[0] !== '@') return { id: tl.dataset.pl, name: pl(tl.dataset.pl).name, el: tl };
    return null;
  }
  return { lib: true, name: '本地音乐' };
}
function showDrop(t) {
  document.querySelectorAll('.tile.drop').forEach((x) => x.classList.toggle('drop', x === t?.el));
  if (t?.el) t.el.classList.add('drop');
  const d = $('#drop');
  d.hidden = false;
  d.classList.toggle('no', !t);
  d.classList.toggle('bottom', tab === 'pl' && !plOpen); // 歌单方块页：提示放到底部，不挡住方块
  d.innerHTML = '<div>' + (t ? (t.id === '+' ? '<b>松开新建歌单</b>这些歌会放进新歌单' : `<b>松开加入“${esc(t.name)}”</b>支持歌曲文件和整个文件夹`)
    : '<b>拖到某个歌单上再松开</b>或拖到“新建歌单”') + '</div>';
}
function hideDrop() { dragDepth = 0; dropTo = null; $('#drop').hidden = true; document.querySelectorAll('.tile.drop').forEach((x) => x.classList.remove('drop')); }
document.addEventListener('dragenter', (e) => { if (isFileDrag(e)) { e.preventDefault(); dragDepth++; } });
document.addEventListener('dragleave', (e) => { if (isFileDrag(e) && --dragDepth <= 0) hideDrop(); });
document.addEventListener('dragover', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dropTo = dropTarget(e);
  e.dataTransfer.dropEffect = dropTo ? 'copy' : 'none';
  showDrop(dropTo);
});
document.addEventListener('drop', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  const target = dropTarget(e);
  hideDrop();
  if (!target) return toast('请拖到某个歌单上再松开');
  importPaths([...e.dataTransfer.files].map((f) => api.pathOf(f)), target);
});
$('#sheet').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-s]'); if (!b) return;
  const a = b.dataset.s, i = +b.dataset.i;
  if (a === 'close') { $('#sheet').hidden = true; return; }
  if (a === 'rmf') { S.folders.splice(i, 1); await rescan(); }
  if (a === 'addf') await addFolder();
  if (a === 'rescan') { await rescan(); toast(`共 ${S.local.length} 首`); }
  if (a === 'rmk') { S.keywords.splice(i, 1); S.kwUpdatedAt = Date.now(); changed(); crawlApply(); }
  if (a === 'addk') { const v = $('#sKw').value.trim(); if (v && !S.keywords.includes(v)) { S.keywords.push(v); S.kwUpdatedAt = Date.now(); changed(); crawlApply(); } }
  if (a === 'rms') { S.sites.splice(i, 1); save(); crawlApply(); }
  if (a === 'adds') { const v = $('#sSite').value.trim(); if (/^https?:\/\/\S+\.\S+/.test(v) && !S.sites.includes(v)) { S.sites.push(v); save(); crawlApply(); } else if (v) return toast('请输入完整网址'); }
  if (a === 'openDir') return api.showMusicDir();
  if (a === 'fixOnline') { $('#sheet').hidden = true; return fixOnline(); }
  if (a === 'unfix') { S.fix = {}; S.mb = {}; await rescan(); toast('已还原为文件里的信息'); }
  if (a === 'newToken') return api.open('https://github.com/settings/personal-access-tokens/new');
  if (a === 'syncNow') { $('#sheet').hidden = true; return syncNow(); }
  if (a === 'logout') { await api.syncClear(); syncCfg = await api.syncGet(); syncBadge('', '未设置同步'); return openSheet('已退出，本机数据保留'); }
  if (a === 'saveSync') {
    const [owner, repo] = $('#sRepo').value.trim().split('/');
    const token = $('#sToken').value.trim();
    if (!owner || !repo) return openSheet('!仓库请写成 用户名/仓库名');
    if (!token && !syncCfg.hasToken) return openSheet('!请粘贴访问令牌');
    $('#sNote').className = 'note'; $('#sNote').textContent = '正在验证…';
    try {
      await api.syncSet({ owner, repo, token });
      syncCfg = await api.syncGet();
      openSheet('已连接，正在同步'); syncNow();
    } catch (err) { openSheet('!' + err.message); }
    return;
  }
  openSheet();
});

// ───────── 多选 / 右键菜单 ─────────
const selected = () => view.filter((t) => sel.has(t.id));
function renderSel() {
  const b = $('#selbar'), n = sel.size;
  b.hidden = !n;
  if (!n) return;
  b.innerHTML = `<span class="grow">已选 ${n} 首</span>` +
    `<button class="chip" data-x="add">加入歌单</button><button class="chip" data-x="next">接着播放</button>` +
    (userPl() ? '<button class="chip" data-x="rm">移出歌单</button>' : '') +
    `<button class="act" data-x="clear" title="取消选择（Esc）">${IC.close}</button>`;
}
function clearSel() { if (sel.size) { sel.clear(); render(); } }
function plMenu(anchor, list) {
  showMenu(anchor, [
    ...S.playlists.map((p) => ({ label: p.name, run: () => addTo(p.id, list) })),
    '-', { label: '新建歌单…', run: () => newPlaylist(list) },
  ]);
}
function rowMenu(pt, i) {
  const t = view[i];
  if (!sel.has(t.id)) { sel.clear(); sel.add(t.id); selAnchor = i; render(); }
  const list = selected(), one = list.length === 1;
  const allFav = list.every(isFav);
  const items = [
    { label: one ? '播放' : `播放这 ${list.length} 首`, run: () => { queue = list.slice(); errStreak = 0; clearSel(); playAt(0); } },
    { label: '接着播放', run: () => { playNext(list); clearSel(); } },
    '-',
    { label: '加入歌单…', run: () => plMenu(pt, list) },
    { label: allFav ? '取消喜欢' : '加入“我喜欢”', run: () => { if (allFav) removeFrom('fav', list); else addTo('fav', list); } },
  ];
  if (userPl()) items.push({ label: '从这个歌单移出', run: () => removeFrom(plOpen, list) });
  if (one) {
    const go = Names.artists(t.artist).slice(0, 3).map((a) => ({ label: `查看歌手：${a}`, run: () => openColl('artist', aKey(a), nice(a)) }));
    if (t.album) go.push({ label: `查看专辑：${t.album}`, run: () => openColl('album', alKey(t), t.album) });
    if (go.length) items.push('-', ...go);
  }
  if (one && t.src === 'local') items.push('-', { label: '在文件夹中显示', run: () => api.showItem(t.path) });
  if (one && t.src !== 'local' && !t.gh) items.push('-', { label: '下载', run: () => download(t) });
  showMenu(pt, items);
}
$('#selbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-x]'); if (!b) return;
  const a = b.dataset.x, list = selected();
  if (a === 'clear') clearSel();
  if (a === 'add') plMenu(b, list);
  if (a === 'next') { playNext(list); clearSel(); }
  if (a === 'rm') removeFrom(plOpen, list);
});
$('#list').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('.row'); if (!row || row.dataset.coll) return;
  e.preventDefault();
  rowMenu({ x: e.clientX, y: e.clientY }, +row.dataset.i);
});

// 在歌单里拖动歌曲调整顺序（“添加顺序”时）
let dragRow = -1;
$('#list').addEventListener('dragstart', (e) => {
  const row = e.target.closest('.row[draggable]'); if (!row) return;
  dragRow = +row.dataset.i; row.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-minitune-row', String(dragRow));
});
$('#list').addEventListener('dragend', () => { dragRow = -1; document.querySelectorAll('.row.dragging, .row.over, .row.under').forEach((r) => r.classList.remove('dragging', 'over', 'under')); });
$('#list').addEventListener('dragover', (e) => {
  if (dragRow < 0) return;
  const row = e.target.closest('.row'); if (!row) return;
  e.preventDefault();
  const r = row.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
  document.querySelectorAll('.row.over, .row.under').forEach((x) => x.classList.remove('over', 'under'));
  row.classList.add(after ? 'under' : 'over');
});
$('#list').addEventListener('drop', (e) => {
  if (dragRow < 0) return;
  const row = e.target.closest('.row'); if (!row) return;
  e.preventDefault();
  const r = row.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
  const pos = +row.dataset.i + (after ? 1 : 0), from = dragRow; // 插到原列表第 pos 首之前
  dragRow = -1;
  if (pos !== from && pos !== from + 1) moveIn(plOpen, from, pos);
});

// ───────── 事件 ─────────
function switchTab(t) { tab = t; S.set.tab = t; limit = 300; sel.clear(); coll = null; if (t !== 'pl') plOpen = null; save(); render(); $('#list').scrollTop = 0; if (t === 'search') $('#q').focus(); }
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) switchTab(b.dataset.tab); });
$('#sort').addEventListener('change', (e) => {
  if (coll) S.set[coll.type === 'artist' ? 'arSort' : 'alSort'] = e.target.value;
  else if (userPl()) S.set.plSort = e.target.value; else S.set.sort = e.target.value;
  save(); render();
  if (userPl() && e.target.value === 'added') toast('可以拖动歌曲调整顺序', 2000);
});
$('#q').addEventListener('input', (e) => { query = e.target.value; limit = 300; render(); });
async function webSearch() {
  const kw = query.trim(); if (!kw) return;
  if (!S.keywords.includes(kw)) { S.keywords.unshift(kw); S.keywords = S.keywords.slice(0, 30); S.kwUpdatedAt = Date.now(); changed(); crawlApply(); }
  toast(`正在网上搜索 “${kw}”，找到的歌会出现在这里`, 4000);
  try { await api.crawlBoost(kw); } catch (e) { toast('联网搜索失败：' + e.message, 4000); }
  render();
}
$('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter') webSearch(); });
$('#bAuto').addEventListener('click', () => { S.set.auto = !S.set.auto; if (!S.set.auto) crawlText = ''; save(); crawlApply(); render(); });
$('#bAdd').addEventListener('click', (e) => showMenu(e.currentTarget, [
  { label: '添加文件夹…', run: addFolder },
  { label: '添加歌曲…', run: () => addFiles(null) },
  '-',
  { label: '联网整理歌曲信息…', run: () => fixOnline() },
]));
$('#lview').addEventListener('click', (e) => {
  const b = e.target.closest('[data-lv]'); if (!b) return;
  S.set.lview = b.dataset.lv; limit = 300; save(); render(); $('#list').scrollTop = 0;
});

$('#list').addEventListener('scroll', (e) => {
  const el = e.target;
  if (limit < view.length && el.scrollTop + el.clientHeight > el.scrollHeight - 400) { limit += 300; render(); }
});
$('#list').addEventListener('click', async (e) => {
  if (e.target.closest('[data-web]')) return webSearch();
  const tl = e.target.closest('[data-pl]');
  if (tl) {
    if (tl.dataset.pl === '+') return newPlaylist();
    plOpen = tl.dataset.pl; limit = 300; sel.clear(); render(); $('#list').scrollTop = 0; return;
  }
  const co = e.target.closest('[data-coll]');
  if (co) return openColl(co.dataset.coll, co.dataset.key, co.dataset.name);
  const row = e.target.closest('.row'); if (!row) return;
  const i = +row.dataset.i, t = view[i];
  const act = e.target.closest('[data-a]');
  if (!act) {
    if (e.ctrlKey || e.metaKey) { if (sel.has(t.id)) sel.delete(t.id); else sel.add(t.id); selAnchor = i; return render(); }
    if (e.shiftKey) {
      const a0 = selAnchor >= 0 ? selAnchor : i;
      sel.clear(); for (let k = Math.min(a0, i); k <= Math.max(a0, i); k++) sel.add(view[k].id);
      return render();
    }
    if (sel.size) { sel.clear(); render(); }
    selAnchor = i; queue = view.slice(); errStreak = 0; return playAt(i);
  }
  const a = act.dataset.a;
  const list = sel.has(t.id) && sel.size > 1 ? selected() : [t];
  if (a === 'fav') toggleFav(t);
  if (a === 'dl') download(t);
  if (a === 'rm') {
    if (tab === 'online') {
      list.forEach(removeOnline); sel.clear(); render();
      toast(list.length > 1 ? `已隐藏 ${list.length} 首` : '已隐藏这首歌');
    } else removeFrom(plOpen, list);
  }
  if (a === 'add') plMenu(act, list);
});
$('#pls').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-h]'); if (!b) return;
  const a = b.dataset.h, p = pl(plOpen);
  if (a === 'back') { if (coll) coll = null; else plOpen = null; sel.clear(); render(); }
  if (a === 'addfiles') addFiles({ id: p.id });
  if (a === 'playall' && view.length) { queue = view.slice(); errStreak = 0; playAt(S.set.loop === 'shuffle' ? Math.floor(Math.random() * queue.length) : 0); }
  if (a === 'rename') { const n = await ask('重命名歌单', p.name); if (n) { p.name = n; touch(p); render(); } }
  if (a === 'del' && await ask(`删除歌单“${p.name}”？`, null, '删除')) {
    S.playlists = S.playlists.filter((x) => x.id !== p.id); S.deleted[p.id] = Date.now(); plOpen = null; changed(); render();
  }
});

$('#bPlay').addEventListener('click', toggle);
$('#bPrev').addEventListener('click', () => step(-1));
$('#bNext').addEventListener('click', () => step(1));
$('#bFav').addEventListener('click', () => cur && toggleFav(cur));
$('#bLoop').addEventListener('click', () => {
  const k = Object.keys(LOOPS); S.set.loop = k[(k.indexOf(S.set.loop) + 1) % k.length];
  save(); updateNow(); toast(LOOPS[S.set.loop], 1200);
});

function setMini(on) { document.body.classList.toggle('mini', on); api.mini(on); }
$('#bMini').addEventListener('click', () => setMini(true));
$('#bExpand').addEventListener('click', () => setMini(false));
$('#bMin').addEventListener('click', () => api.minimize());
$('#bClose').addEventListener('click', async () => {
  const toTray = await api.hide();
  if (toTray && !S.set.trayHint) { S.set.trayHint = true; save(); }
});
$('#bPin').addEventListener('click', () => { S.set.pin = !S.set.pin; S.win = { ...(S.win || {}), pin: S.set.pin }; api.pin(S.set.pin); $('#bPin').classList.toggle('on', S.set.pin); save(); });
$('#bSet').addEventListener('click', () => ($('#sheet').hidden ? openSheet() : ($('#sheet').hidden = true)));
$('#bSync').addEventListener('click', () => (syncCfg.hasToken ? syncNow() : openSheet('!填入访问令牌后即可在多台电脑间同步')));

document.addEventListener('keydown', (e) => {
  const typing = /INPUT|SELECT/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'range';
  if (e.key === 'Escape') { $('#sheet').hidden = true; $('#menu').hidden = true; if (typing) document.activeElement.blur(); else clearSel(); return; }
  if (typing || !$('#sheet').hidden) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && view.length) { e.preventDefault(); view.forEach((t) => sel.add(t.id)); return render(); }
  if (e.key === 'Delete' && sel.size && userPl()) return removeFrom(plOpen, selected());
  if (e.key === ' ') { e.preventDefault(); toggle(); }
  else if (e.ctrlKey && e.key === 'ArrowRight') step(1);
  else if (e.ctrlKey && e.key === 'ArrowLeft') step(-1);
  else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && !document.body.classList.contains('mini')) {
    if (tab !== 'search') { query = ''; $('#q').value = ''; switchTab('search'); } else $('#q').focus(); // 直接打字即搜索
  }
});
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', toggle);
  navigator.mediaSession.setActionHandler('pause', toggle);
  navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
  navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
}
api.onCmd((m) => {
  if (m.type === 'toggle') toggle();
  else if (m.type === 'next') step(1);
  else if (m.type === 'prev') step(-1);
  else if (m.type === 'found') addOnline(m.tracks);
  else if (m.type === 'crawl') { crawlText = m.text; if (tab === 'online') { $('#hint').textContent = crawlText || `${view.length} 首可播放`; } }
});
window.addEventListener('beforeunload', () => { api.saveState(S); });

// ───────── 启动 ─────────
(async function init() {
  for (const [id, k] of [['icSearch', 'search'], ['bSync', 'sync'], ['bSet', 'set'], ['bPin', 'pin'], ['bMini', 'mini'], ['bMin', 'min'], ['bClose', 'close'], ['bPrev', 'prev'], ['bNext', 'next'], ['bExpand', 'up']]) $('#' + id).innerHTML = IC[k];
  const saved = await api.loadState().catch(() => null);
  const first = !saved;
  if (saved) S = { ...S, ...saved, set: { ...S.set, ...(saved.set || {}) } };
  if (!fav()) S.playlists.unshift({ id: 'fav', name: '我喜欢', createdAt: 0, updatedAt: 0, tracks: [] });
  info = await api.info().catch(() => ({}));
  if (info.accent && matchMedia('(prefers-color-scheme: light)').matches) document.documentElement.style.setProperty('--accent', info.accent);
  syncCfg = await api.syncGet().catch(() => ({ hasToken: false }));
  syncBadge('', syncCfg.hasToken ? '点击同步' : '未设置同步');

  tab = S.set.tab === 'search' ? 'local' : S.set.tab || 'local';
  $('#vol').value = S.set.vol; audio.volume = S.set.vol / 100; setP($('#vol'), S.set.vol);
  $('#bPin').classList.toggle('on', !!S.set.pin);
  reindex(); updateNow(); render();

  if (first) { try { S.folders = [await api.defaultFolder()]; } catch { /* 没有默认音乐文件夹 */ } }
  if (S.folders.length || S.files.length) await rescan(); // 每次启动重新核对本地文件，丢失的不再显示
  crawlApply();
  if (syncCfg.hasToken) setTimeout(syncNow, 1500);
  setInterval(syncNow, 3 * 60e3);
  setInterval(healthCheck, 25e3);
})();
