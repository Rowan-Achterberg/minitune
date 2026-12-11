// 姓氏/姓名排序、重名去重、音质比较。浏览器与 Node 共用。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Names = factory();
})(this, function () {
  const COMPOUND = ['欧阳', '歐陽', '司马', '司馬', '上官', '诸葛', '諸葛', '东方', '東方', '皇甫', '尉迟', '尉遲',
    '公孙', '公孫', '慕容', '令狐', '司徒', '夏侯', '端木', '轩辕', '軒轅', '长孙', '長孫', '宇文', '南宫', '南宮',
    '独孤', '獨孤', '澹台', '公冶', '太史', '申屠', '呼延', '钟离', '鍾離'];
  const CJK = /^[㐀-鿿]/;
  const collator = new Intl.Collator('zh-Hans-CN-u-co-pinyin', { numeric: true, sensitivity: 'base' });
  // 中英文混排：先按（拼音）首字母 A–Z，再按拼音/字母细排
  const bucket = (x) => { const c = initials([...String(x || '')][0] || '')[0]; return c && c >= 'a' && c <= 'z' ? c : c ? '0' : '~'; };
  const cmp = (a, b) => {
    const ba = bucket(a), bb = bucket(b);
    return ba < bb ? -1 : ba > bb ? 1 : collator.compare(a || '', b || '');
  };

  // 多位歌手只取第一位
  function firstArtist(artist) {
    let a = String(artist || '').trim();
    const m = a.match(/^([A-Za-z][^,\s]*),\s*([A-Za-z][^,]*)$/); // "Dylan, Bob"（只对西文名倒置）
    if (m && !/\s/.test(m[2].trim())) return m[2].trim() + ' ' + m[1].trim();
    return a.split(/\s*(?:[,;&/、]|\bfeat\.?\s|\bft\.?\s|\band\b)\s*/i)[0].trim();
  }

  function surname(artist) {
    const a = firstArtist(artist);
    if (!a) return '#';
    if (CJK.test(a)) {
      const c = COMPOUND.find((x) => a.startsWith(x));
      return c || a[0];
    }
    const words = a.replace(/^the\s+/i, '').split(/\s+/).filter(Boolean);
    const w = words[words.length - 1] || a;
    return w[0].toUpperCase() + w.slice(1);
  }

  function norm(s) {
    return String(s || '').normalize('NFKC').toLowerCase()
      .replace(/^\s*\d{1,3}\s*[-._)]\s*/, '') // 开头的曲目序号
      .replace(/[\s\-_.,'"!?·:;()[\]{}《》「」，。！？、]+/g, '');
  }
  // 重名判断：歌手 + 歌名
  const key = (t) => norm(firstArtist(t.artist)) + '|' + norm(t.title);

  // a 是否比 b 更好：码率高者优先；相同则已下载到 GitHub 的优先
  function better(a, b) {
    const ka = a.kbps || 0, kb = b.kbps || 0;
    if (Math.abs(ka - kb) > Math.max(ka, kb) * 0.05) return ka > kb;
    return !!a.gh && !b.gh;
  }

  // 重名只保留最好的一首，保持首次出现的顺序
  function dedupe(list) {
    const map = new Map();
    for (const t of list) {
      const k = key(t);
      const cur = map.get(k);
      if (!cur || better(t, cur)) map.set(k, t);
    }
    return [...map.values()];
  }

  // 汉字 → 拼音首字母（用拼音排序的分界字推算），用于“敲第一个字母就出结果”
  const PY_L = 'abcdefghjklmnopqrstwxyz', PY_B = '阿八嚓哒妸发旮哈讥咔垃妈拏噢妑七呥扨它穵夕丫帀';
  const zh = new Intl.Collator('zh-Hans-CN-u-co-pinyin');
  const pyCache = new Map();
  function initials(s) {
    let out = '';
    for (const ch of String(s || '').toLowerCase()) {
      if (/[\u4e00-\u9fff]/.test(ch)) {
        let c = pyCache.get(ch);
        if (!c) {
          c = ch;
          for (let i = PY_B.length - 1; i >= 0; i--) if (zh.compare(ch, PY_B[i]) >= 0) { c = PY_L[i]; break; }
          pyCache.set(ch, c);
        }
        out += c;
      } else if (/[a-z0-9]/.test(ch)) out += ch;
    }
    return out;
  }

  // 所有参与的歌手（合唱 "那英,王菲" → ["那英", "王菲"]）
  function artists(artist) {
    const a = String(artist || '').trim();
    if (!a) return [];
    if (/^[A-Za-z][^,\s]*,\s*[A-Za-z][^,\s]*$/.test(a)) return [firstArtist(a)]; // "Dylan, Bob"
    return [...new Set(a.split(/\s*(?:[,，;；&＆/／、|]|\bfeat\.?\s|\bft\.?\s|\band\b|\bx\b)\s*/i).map((x) => x.trim()).filter(Boolean))];
  }

  // 用于搜索的缩写：汉字取拼音首字母，英文单词取首字母（"Hey Jude" → hj，不会把 yellowface 里的 wf 当成“王菲”）
  function abbr(s) {
    let out = '';
    for (const w of String(s || '').toLowerCase().match(/[\u4e00-\u9fff]|[a-z0-9]+/g) || []) out += /[\u4e00-\u9fff]/.test(w) ? initials(w) : w[0];
    return out;
  }

  // 标签不可信时用文件名纠正：很多网上下载的歌把歌手名写进了“歌名”，“歌手”写成了上传者/工作室
  const JUNK = /工作室|音乐网|音樂網|音乐台|发烧|發燒|无损|無損|hifi|立体|環繞|环绕|音质|音質|www\.|\.com|\.cn|qq|群|下载|下載|未知|unknown|various/i;
  function fixTags(tag, file) {
    const out = { ...tag };
    const nt = norm(tag.title), na = norm(tag.artist);
    const junk = !na || JUNK.test(tag.artist || '');
    const fa = norm(file.artist), ft = norm(file.title);
    const isFa = (x) => x && (x === fa || artists(file.artist).some((y) => norm(y) === x));
    const usefulName = ft && !/^(?:track|audio|音轨|音軌|未命名)?\s*\d*$/i.test(file.title || '');
    if (JUNK.test(tag.album || '')) out.album = '';
    if (!nt) { out.title = file.title; if (junk) out.artist = file.artist; return out; }
    if (file.artist) {
      if (isFa(nt)) { out.title = file.title; out.artist = file.artist; return out; }        // 歌名写成了歌手名
      if (junk) {
        if (nt === ft) { out.title = file.title; out.artist = file.artist; }               // 歌手 - 歌名
        else if (nt === fa) { out.title = file.artist; out.artist = file.title; }          // 不会走到（上面已处理）
        else if (norm(file.artist) && nt === norm(file.title)) out.artist = file.artist;
        else { out.title = file.title; out.artist = file.artist; }
        return out;
      }
      return out;
    }
    // 文件名里只有歌名
    if (junk) {
      // 标签“歌名”其实是歌手；文件名也没有歌名时歌名暂时未知（歌名 = 歌手名，联网整理时按歌手 + 时长去查）
      out.artist = tag.title;
      out.title = nt !== ft && usefulName ? file.title : tag.title;
    } else if (nt === na && usefulName) out.title = file.title;
    return out;
  }

  // 自动分类
  const HAN = /[\u3400-\u9fff]/;
  const INSTR = /纯音乐|純音樂|伴奏|轻音乐|輕音樂|钢琴曲|instrumental|karaoke|piano|guitar solo|symphon|sonata|concerto|orchestr|quartet|prelude|nocturne|étude|etude|fugue|ambient|soundtrack|\bost\b|\bbgm\b|no vocals?/i;
  const CLASSIC = /经典|經典|古典|怀旧|懷舊|老歌|classic|oldies|golden|bach|mozart|beethoven|chopin|tchaikovsky|vivaldi|schubert|debussy|brahms|handel|haydn|liszt|symphon|sonata|concerto|\bop\.? ?\d/i;
  function categories(t) {
    const text = [t.title, t.artist, t.album, t.genre].join(' ');
    const out = [];
    if (HAN.test((t.title || '') + (t.artist || ''))) out.push('zh');
    else if (/[a-z]/i.test(t.title || '')) out.push('en');
    out.push(INSTR.test(text) ? 'instr' : 'song');
    if (CLASSIC.test(text) || (t.year > 1000 && t.year < 1990)) out.push('classic');
    return out;
  }

  const UNKNOWN = '未知歌手';
  // 比较用的歌手名：只取第一位，去掉开头的 The
  const artistKey = (a) => firstArtist(a).replace(/^the\s+/i, '');
  // 空值永远排在最后
  const cmpLast = (a, b) => (!a && b ? 1 : a && !b ? -1 : cmp(a, b));
  const letter = (x) => { const b = bucket(x); return b === '~' ? '' : b === '0' ? '#' : b.toUpperCase(); };

  // 分组：[比较用的键, 显示的标题]。按姓氏 / 按歌名用字母 A–Z 分组，不再一个姓一个组
  function group(t, mode) {
    if (mode === 'surname') { const a = artistKey(t.artist); return a ? [letter(surname(t.artist)), letter(surname(t.artist))] : ['~', UNKNOWN]; }
    if (mode === 'title') { const l = letter(t.title); return [l || '~', l || '未命名']; }
    if (mode === 'name') { const a = artistKey(t.artist); return a ? [norm(a), a[0].toUpperCase() + a.slice(1)] : ['~', UNKNOWN]; }
    if (mode === 'album') return t.album ? [norm(t.album), t.album] : ['~', '未知专辑'];
    return ['', ''];
  }
  const groupOf = (t, mode) => group(t, mode)[1];
  const groupKey = (t, mode) => group(t, mode)[0];

  function sortTracks(list, mode) {
    if (mode === 'added') return list.slice();
    const byTitle = (a, b) => cmpLast(a.title, b.title);
    const byAlbum = (a, b) => cmpLast(a.album, b.album) || (a.no || 0) - (b.no || 0) || byTitle(a, b);
    const byName = (a, b) => cmpLast(artistKey(a.artist), artistKey(b.artist)) || byAlbum(a, b);
    const bySurname = (a, b) => {
      const ka = artistKey(a.artist) ? surname(a.artist) : '', kb = artistKey(b.artist) ? surname(b.artist) : '';
      return cmpLast(ka, kb) || byName(a, b);
    };
    const f = {
      surname: bySurname,
      name: byName,
      album: (a, b) => byAlbum(a, b) || cmpLast(artistKey(a.artist), artistKey(b.artist)),
      title: (a, b) => byTitle(a, b) || cmpLast(artistKey(a.artist), artistKey(b.artist)),
    }[mode] || byTitle;
    return list.slice().sort(f);
  }

  // 从文件名猜歌手和歌名：去掉曲目序号，识别 “歌手 - 歌名” / “歌手-歌名”
  function parseFileName(base) {
    let s = String(base || '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    const num = /^(?:\d{1,3}|[a-d]\d{1,2})(?:\s*[-.)、]\s*|\s+)(?=\S)/i; // 01 - / 01. / 01 / A1.
    const n = num.exec(s);
    const no = n ? parseInt(n[0].replace(/^[a-d]/i, ''), 10) || 0 : 0;
    if (n && s.length > n[0].length) s = s.slice(n[0].length);
    let artist = '', title = s;
    const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(s) || /^([^\d\s-][^-]*?)\s*[-–—]\s*([^-]+)$/.exec(s);
    if (m && !/^\d+$/.test(m[1].trim())) { artist = m[1].trim(); title = m[2].trim(); }
    return { artist, title: title || s, no };
  }

  return { surname, firstArtist, artistKey, norm, key, better, dedupe, groupOf, groupKey, sortTracks, cmp, initials, abbr, artists, fixTags, categories, parseFileName };
});
