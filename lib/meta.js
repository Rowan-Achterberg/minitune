// 联网查正确的歌曲信息（MusicBrainz 公开数据库，免费、无需账号）
// 只查询、不改文件：结果作为“修正建议”交给界面，用户确认后才生效
const Names = require('./names');

const API = 'https://musicbrainz.org/ws/2/recording';
const UA = 'MiniTune/1.1 ( https://github.com/Rowan-Achterberg/minitune )';

const q = (s) => '"' + String(s).replace(/["\\]/g, ' ').trim() + '"';
const credit = (ac) => (ac || []).map((c) => (c.name || c.artist?.name || '') + (c.joinphrase || '')).join('').trim();

// 根据现有信息拼查询：有歌名+歌手最准；只有歌手（歌名其实是歌手名）就靠时长缩小范围
function buildQuery(t) {
  const parts = [];
  const title = String(t.title || '').trim(), artist = Names.firstArtist(t.artist);
  const titleIsArtist = title && artist && Names.norm(title) === Names.norm(artist);
  if (!artist) return null; // 连歌手都不知道，只凭歌名查容易张冠李戴
  if (title && !titleIsArtist) parts.push('recording:' + q(title));
  parts.push('artist:' + q(artist));
  if (t.dur > 0) parts.push(`dur:[${Math.max(0, t.dur - 4) * 1000} TO ${(t.dur + 4) * 1000}]`);
  if (!parts.length) return null;
  return parts.join(' AND ');
}

function releaseScore(r) {
  let s = 0;
  if (r.status === 'Official') s += 4;
  const g = r['release-group'] || {};
  if (g['primary-type'] === 'Album') s += 3;
  if ((g['secondary-types'] || []).includes('Compilation')) s -= 3;
  if ((g['secondary-types'] || []).includes('Live')) s -= 1;
  const y = parseInt(r.date, 10);
  if (y) s += Math.max(0, 2 - (y - 1950) / 50); // 越早的发行越可能是原专辑
  return s;
}

// 从搜索结果里挑最可信的一条；不够确定就返回 null
function pick(json, t) {
  const recs = (json && json.recordings) || [];
  const ok = recs.filter((r) => (r.score || 0) >= 85 && (!t.dur || !r.length || Math.abs(r.length / 1000 - t.dur) <= 4));
  if (!ok.length) return null;
  const title = String(t.title || '').trim(), artist = Names.firstArtist(t.artist);
  const titleIsArtist = title && artist && Names.norm(title) === Names.norm(artist);
  // 只凭歌手+时长查到的：必须只有一首歌符合，否则不猜
  if (!title || titleIsArtist) {
    const names = new Set(ok.map((r) => Names.norm(r.title)));
    if (names.size !== 1) return null;
  }
  const best = ok[0];
  const rels = (best.releases || []).slice().sort((a, b) => releaseScore(b) - releaseScore(a));
  const rel = rels[0];
  const tr = rel?.media?.[0]?.track?.[0];
  return {
    title: best.title,
    artist: credit(best['artist-credit']) || t.artist || '',
    album: rel?.title || '',
    no: tr ? parseInt(tr.number, 10) || 0 : 0,
    year: parseInt(rel?.date || best['first-release-date'], 10) || 0,
    mbid: best.id,
  };
}

// 和现有信息相比有没有实质变化
function differs(t, fix) {
  const n = Names.norm;
  return n(fix.title) !== n(t.title) || n(Names.firstArtist(fix.artist)) !== n(Names.firstArtist(t.artist)) || (fix.album && n(fix.album) !== n(t.album));
}

let last = 0;
async function lookup(fetch, t) {
  const query = buildQuery(t);
  if (!query) return null;
  const wait = last + 1100 - Date.now(); // MusicBrainz 要求每秒不超过 1 次
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const r = await fetch(`${API}?fmt=json&limit=10&query=${encodeURIComponent(query)}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (r.status === 503) { last = Date.now() + 3000; throw new Error('查询太频繁，稍后再试'); }
  if (!r.ok) throw new Error('联网查询失败 ' + r.status);
  const fix = pick(await r.json(), t);
  return fix && differs(t, fix) ? fix : null;
}

module.exports = { buildQuery, pick, differs, lookup };
