const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (name) => async (...args) => {
  const r = await ipcRenderer.invoke(name, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

contextBridge.exposeInMainWorld('api', {
  loadState: call('state:load'), saveState: call('state:save'),
  hide: call('win:hide'), minimize: call('win:minimize'), pin: call('win:pin'), mini: call('win:mini'),
  info: call('sys:info'), open: call('sys:open'), showMusicDir: call('sys:showMusicDir'),
  defaultFolder: call('local:defaultFolder'), pickFolder: call('local:pick'), pickFiles: call('local:pickFiles'),
  scan: call('local:scan'), readPaths: call('local:read'), showItem: call('sys:showItem'),
  // 从文件管理器拖进来的文件 → 本机路径（Electron 32 起 File.path 已取消）
  pathOf: (f) => { try { return webUtils.getPathForFile(f) || ''; } catch { return ''; } },
  crawlSet: call('crawl:set'), crawlBoost: call('crawl:boost'), verify: call('online:verify'),
  lookup: call('meta:lookup'), resolve: call('media:resolve'), download: call('media:download'),
  syncGet: call('sync:get'), syncSet: call('sync:set'), syncClear: call('sync:clear'), syncRun: call('sync:run'),
  onCmd: (fn) => ipcRenderer.on('cmd', (_e, c) => fn(c)),
});
