const assert = require('assert');
const N = require('../lib/names');
const { merge, stable } = require('../lib/merge');
const archive = require('../lib/archive');
const { GitHub } = require('../lib/github');
const { Crawler } = require('../lib/crawler');

// 姓氏 / 排序
assert.equal(N.surname('欧阳菲菲'), '欧阳');
assert.equal(N.surname('周杰伦'), '周');
assert.equal(N.surname('Bob Dylan'), 'Dylan');
assert.equal(N.surname('Dylan, Bob'), 'Dylan');
const s = N.sortTracks([{ artist: '周杰伦', title: 'b' }, { artist: 'Bob Dylan', title: 'a' }, { artist: '邓丽君', title: 'c' }, { artist: 'Adele Adkins', title: 'd' }], 'surname');
assert.deepEqual(s.map((t) => t.artist), ['Adele Adkins', '邓丽君', 'Bob Dylan', '周杰伦']); // A, D(eng), D(ylan), Z(hou)
const al = N.sortTracks([{ album: 'B', no: 2, title: 'x' }, { album: 'B', no: 1, title: 'y' }, { album: 'A', no: 9, title: 'z' }], 'album');
assert.deepEqual(al.map((t) => t.title), ['z', 'y', 'x']);

// 合唱歌手不被当成“姓, 名”倒置；西文仍然倒置
assert.equal(N.surname('周杰伦, 费玉清'), '周');
assert.equal(N.firstArtist('周杰伦/方文山'), '周杰伦');

// 文件名解析：曲目序号不再被当成歌手
assert.deepEqual(N.parseFileName('01 - 七里香'), { artist: '', title: '七里香', no: 1 });
assert.deepEqual(N.parseFileName('02. 稻香'), { artist: '', title: '稻香', no: 2 });
assert.deepEqual(N.parseFileName('邓丽君-月亮代表我的心'), { artist: '邓丽君', title: '月亮代表我的心', no: 0 });
assert.deepEqual(N.parseFileName('03 - Adele - Hello'), { artist: 'Adele', title: 'Hello', no: 3 });
assert.deepEqual(N.parseFileName('Jay-Z - 99 Problems'), { artist: 'Jay-Z', title: '99 Problems', no: 0 });
assert.equal(N.parseFileName('录音 2023-05-01').title, '录音 2023-05-01');
assert.equal(N.parseFileName('2046').title, '2046');

// 分组：按姓氏用字母分组，未知歌手放最后；按歌手时大小写 / The / 合唱归到同一组
const mix = [{ artist: '', title: 'x' }, { artist: '周杰伦', title: '晴天' }, { artist: 'The Beatles', title: 'Something' }, { artist: 'beatles', title: 'Hey Jude' }, { artist: '周杰伦, 费玉清', title: '千里之外' }];
const bySur = N.sortTracks(mix, 'surname');
assert.equal(bySur[bySur.length - 1].artist, '');
assert.deepEqual(bySur.map((t) => N.groupOf(t, 'surname')), ['B', 'B', 'Z', 'Z', '未知歌手']);
const byName = N.sortTracks(mix, 'name');
assert.equal(new Set(byName.map((t) => N.groupKey(t, 'name'))).size, 3); // beatles / 周杰伦 / 未知
assert.deepEqual(N.sortTracks(mix, 'added'), mix);                       // 歌单保持添加顺序
assert.equal(N.sortTracks([{ title: '' }, { title: 'b' }, { title: 'a' }], 'title')[2].title, '');

// 乱标签纠正：歌名写成歌手名、歌手写成工作室
const T = { title: '王菲', artist: '深度音乐工作室', album: 'HiFi立体环绕音质' };
assert.deepEqual(N.fixTags(T, N.parseFileName('王菲 - 红豆')), { title: '红豆', artist: '王菲', album: '' });
assert.deepEqual(N.fixTags(T, N.parseFileName('红豆')), { title: '红豆', artist: '王菲', album: '' });
assert.deepEqual(N.fixTags({ ...T, title: '那英,王菲' }, N.parseFileName('那英,王菲 - 相约一九九八')), { title: '相约一九九八', artist: '那英,王菲', album: '' });
assert.deepEqual(N.fixTags({ title: '晴天', artist: '周杰伦', album: '叶惠美' }, N.parseFileName('周杰伦 - 晴天')), { title: '晴天', artist: '周杰伦', album: '叶惠美' });
assert.deepEqual(N.artists('那英,王菲'), ['那英', '王菲']);
assert.deepEqual(N.artists('Dylan, Bob'), ['Bob Dylan']);
assert.ok(!N.abbr('The Yellow Face').includes('wf'));                     // 搜“王菲”不会匹配到 yellowface
assert.equal(N.abbr('周杰伦'), 'zjl');

// 重名只留最好的
const d = N.dedupe([{ id: 1, artist: 'A', title: 'Song', kbps: 64 }, { id: 2, artist: 'a', title: '01 - song', kbps: 320 }, { id: 3, artist: 'B', title: 'Song', kbps: 128 }]);
assert.deepEqual(d.map((t) => t.id), [2, 3]);
assert.equal(N.initials('周杰伦'), 'zjl');

// 合并：两台电脑
const A = { playlists: [{ id: 'fav', updatedAt: 5, tracks: [{ id: 'x' }] }, { id: 'p1', name: 'old', updatedAt: 1, tracks: [] }], online: [{ id: 'o1', artist: 'a', title: 't', kbps: 64 }], deleted: {}, onlineDeleted: {} };
const B = { playlists: [{ id: 'fav', updatedAt: 9, tracks: [{ id: 'y' }] }, { id: 'p2', name: 'two', createdAt: 3, updatedAt: 3, tracks: [] }], online: [{ id: 'o2', artist: 'a', title: 't', kbps: 320 }, { id: 'o3', artist: 'z', title: 'q', kbps: 128 }], deleted: { p1: 4 }, onlineDeleted: { o3: 1 } };
const m = merge(A, B);
assert.deepEqual(m.playlists.map((p) => p.id), ['fav', 'p2']);
assert.equal(m.playlists[0].tracks[0].id, 'y');
assert.deepEqual(m.online.map((t) => t.id), ['o2']);
assert.equal(stable(merge(A, B)), stable(merge(B, A)));           // 与顺序无关
assert.equal(stable(merge(m, m)), stable(m));                      // 幂等

assert.equal(archive.seconds('4:05'), 245);
assert.equal(archive.kbpsOf({ size: '8000000', format: 'VBR MP3' }, 200), 320);

// 用假的 fetch 走一遍 Archive 解析、验证和 GitHub 同步
const res = (status, body, type = 'application/json') => ({ ok: status < 300, status, headers: { get: () => type }, json: async () => body, text: async () => String(body), arrayBuffer: async () => Buffer.from(body), body: { cancel: async () => {} } });
(async () => {
  const iaFetch = async (url, opt) => {
    if (url.includes('advancedsearch')) return res(200, { response: { docs: [{ identifier: 'item1', title: 'T', creator: ['Band'] }] } });
    if (url.includes('/metadata/')) return res(200, { metadata: { title: 'Album', creator: 'Band', year: '1975', subject: ['rock'] }, files: [
      { name: '01 - Hello.mp3', format: 'VBR MP3', length: '200', size: '8000000', title: 'Hello', track: '1' },
      { name: 'Hello_64kb.mp3', format: '64Kbps MP3', length: '200', size: '1600000', title: 'Hello' },
      { name: 'dead.mp3', format: 'VBR MP3', length: '100', size: '2000000', title: 'Dead' },
      { name: 'cover.jpg' }] });
    if (url.includes('commons.wikimedia')) return res(200, {});
    if (url.includes('dead')) return res(404, '', 'text/html');
    return res(206, 'xx', 'audio/mpeg');
  };
  const found = [];
  let saved = null;
  const c = new Crawler({ fetch: iaFetch, load: async () => null, save: async (st) => { saved = st; }, emit: (m) => m.type === 'found' && found.push(...m.tracks) });
  await c.boost('hello');
  assert.deepEqual(found.map((t) => t.title).sort(), ['Hello', 'Hello']);   // 失效地址被验证剔除
  assert.equal(N.dedupe(found).length, 1);
  assert.equal(N.dedupe(found)[0].kbps, 320);                               // 留下高音质的
  assert.ok(saved.frontier.some((t) => t.q === 'creator:"Band"'));          // 向下一层展开
  assert.ok(found[0].url.endsWith('/item1/01%20-%20Hello.mp3'));

  // GitHub：内存里的假仓库
  const repo = { files: {}, n: 0 };
  const ghFetch = async (url, opt = {}) => {
    const m = /contents\/([^?]+)/.exec(url);
    if (!m) return res(200, { default_branch: 'main', permissions: { push: true } });
    const p = decodeURIComponent(m[1]);
    if ((opt.method || 'GET') === 'GET') {
      const f = repo.files[p]; if (!f) return res(404, {});
      return res(200, { sha: f.sha, encoding: 'base64', content: f.content });
    }
    const b = JSON.parse(opt.body), f = repo.files[p];
    if (f && b.sha !== f.sha) return res(f && !b.sha ? 422 : 409, {});
    repo.files[p] = { sha: 's' + ++repo.n, content: b.content };
    return res(f ? 200 : 201, {});
  };
  const cfg = { owner: 'o', repo: 'r', branch: 'userdata', token: 't' };
  const pc1 = new GitHub(cfg, ghFetch), pc2 = new GitHub(cfg, ghFetch);
  const r1 = await pc1.sync(A);
  const r2 = await pc2.sync(B);
  const r1b = await pc1.sync(r1);
  assert.equal(stable(r2), stable(r1b));                                    // 两台电脑内容一致
  const before = repo.n; await pc1.sync(r1b); assert.equal(before, repo.n); // 无变化不重复提交
  assert.equal(await pc1.uploadSong('music/歌 a.mp3', Buffer.from('x')), true);
  assert.equal(await pc2.uploadSong('music/歌 a.mp3', Buffer.from('x')), true);
  // 联网整理：MusicBrainz 结果挑选
  const meta = require('../lib/meta');
  assert.ok(meta.buildQuery({ title: '红豆', artist: '王菲', dur: 255 }).includes('dur:[251000 TO 259000]'));
  assert.equal(meta.buildQuery({ title: '王菲', artist: '王菲', dur: 255 }).startsWith('artist:'), true); // 歌名未知：按歌手 + 时长
  assert.equal(meta.buildQuery({ title: '王菲', artist: '' }), null);
  const rec = (title, len, score = 100, rel = []) => ({ id: title, title, length: len, score, 'artist-credit': [{ name: '王菲' }], releases: rel });
  const albums = [{ title: '精选', status: 'Official', date: '2005', 'release-group': { 'primary-type': 'Album', 'secondary-types': ['Compilation'] }, media: [{ track: [{ number: '9' }] }] },
    { title: '唱游', status: 'Official', date: '1998', 'release-group': { 'primary-type': 'Album' }, media: [{ track: [{ number: '3' }] }] }];
  const got = meta.pick({ recordings: [rec('红豆', 255000, 100, albums)] }, { title: '红豆', artist: '王菲', dur: 256 });
  assert.deepEqual([got.title, got.artist, got.album, got.no], ['红豆', '王菲', '唱游', 3]);          // 原专辑优先于精选集
  assert.equal(meta.pick({ recordings: [rec('红豆', 200000)] }, { title: '红豆', artist: '王菲', dur: 256 }), null); // 时长对不上
  assert.equal(meta.pick({ recordings: [rec('红豆', 255000), rec('约定', 256000)] }, { title: '王菲', artist: '王菲', dur: 255 }), null); // 只凭时长猜不准就不猜
  assert.equal(meta.pick({ recordings: [rec('红豆', 255000)] }, { title: '王菲', artist: '王菲', dur: 255 }).title, '红豆');
  let calledUA = '';
  const fixed = await meta.lookup(async (url, opt) => { calledUA = opt.headers['User-Agent']; return res(200, { recordings: [rec('红豆', 255000, 100, albums)] }); }, { title: '王菲', artist: '王菲', album: '', dur: 255 });
  assert.equal(fixed.title, '红豆'); assert.ok(calledUA.startsWith('MiniTune/'));
  assert.equal(await meta.lookup(async () => res(200, { recordings: [rec('红豆', 255000, 100, albums)] }), { title: '红豆', artist: '王菲', album: '唱游', dur: 255 }), null); // 已经对了就不提示

  console.log('all tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
