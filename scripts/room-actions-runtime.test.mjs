/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtemp, writeFile, rm, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import electron from 'electron'

// The real room lobby, window frame and Report an Issue button; only stores and dialogs are stubbed.
const stub = `
import React from 'react';
const noop=()=>{};
const state={currentRoom:null,room:null,playView:'custom',page:'play',language:'en',open:false,status:'closed',friends:[],
 loadMaps:async()=>{},refresh:async()=>{},selectNode:async()=>{},activate:noop,setChatDock:noop,rooms:[],nodes:[]};
const read=select=>{const value={...state,currentRoom:window.room,room:window.room};return select?select(value):value};
read.getState=()=>read();read.setState=noop;read.subscribe=()=>noop;
export const stub=read;export const Empty=()=>null;
`
test('room buttons are never covered by Report an Issue', { timeout: 60000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), '16c-room-actions-'))
  try {
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: 'tsx',
        contents: `
import React from 'react';import {createRoot} from 'react-dom/client';
import {Monitor} from 'lucide-react';
import {CustomGamesPanel} from './src/renderer/src/features/matchmaking/CustomGamesPanel';
import {LauncherWindow} from './src/renderer/src/components/ui/LauncherWindow';
import {SkinAssetSyncIndicator} from './src/renderer/src/features/skins/SkinAssetSyncIndicator';
window.api={gameSettings:{onAssetSyncProgress:()=>()=>{},getAssetSyncStatus:async()=>({status:'idle',completedFiles:0,totalFiles:0})},matchmaking:{onEvent:()=>()=>{}}};
const member=(id,team)=>({id,username:id,team,isBot:false});
let root;
window.show=({theme,owner,rail})=>{
 window.theme=theme;document.documentElement.dataset.launcherTheme=theme;
 window.room={id:'room',ownerId:owner?'me':'host',name:'Custom Game',mode:'unrated',mapId:'none',state:'WAITING',region:'ph',hostNodeId:'ph',halfRounds:15,teamOneCapacity:5,teamTwoCapacity:5,members:[member('me',1),member('host',2)]};
 root?.unmount();root=createRoot(document.getElementById('root'));
 // Same shell classes as LobbyPage and PlayPage.
 root.render(<><aside aria-label={rail?'Friends panel':'Expand Friends panel'} className={'fixed inset-y-0 right-0 z-20 '+(rail?'w-72':'w-11')}/>
 <div className={'vgui-page-host relative z-10 pt-16 sm:pt-20 h-dvh overflow-hidden '+(rail?'md:pr-72':'md:pr-11')}>
 <LauncherWindow icon={Monitor} title="Play" className="max-w-[1440px]" hostClassName={'vgui-page-window-host '+(rail?'vgui-with-friends':'vgui-friends-collapsed')} onClose={()=>{}}>
 <main data-custom-game-room="" className="play-page relative flex h-full min-h-0 flex-col overflow-hidden p-3 text-white sm:p-4"><div className="mx-auto flex h-full min-h-0 w-full max-w-7xl flex-col"><header className="h-10 shrink-0"/>
 <div className="flex min-h-0 flex-1 flex-col"><CustomGamesPanel currentPlayerId="me" maps={[]} nodes={[]} selectedNodeId="ph"/></div></div></main>
 </LauncherWindow></div><SkinAssetSyncIndicator/></>);
};`
      },
      bundle: true,
      platform: 'browser',
      format: 'iife',
      jsx: 'automatic',
      loader: { '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl' },
      outfile: join(dir, 'renderer.js'),
      plugins: [
        {
          name: 'fixture',
          setup(b) {
            const fixture = (args) => ({ path: args.path, namespace: 'stub' })
            b.onResolve(
              {
                filter:
                  /\.store$|i18n\/i18n$|use-effective-launcher-theme$|asset-download-gate$|IssueReportForm$|map-previews$|web-runtime$|(CreateCustomGameModal|JoinCustomGameModal|RoomSettingsModal|CustomGameModeHelp|CustomGamePlayerRank|TopUpNow|PguardBadge)$/
              },
              fixture
            )
            b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => {
              const names = {
                i18n: `export const useTranslation=()=>({t:k=>k.startsWith('customRoom.start')?'Start ready check':k,language:'en'});export const useLanguageStore=stub;export const translate=k=>k;export const isLegacyRuntimeLanguage=()=>false;`,
                'use-effective-launcher-theme': `export const useEffectiveLauncherTheme=()=>window.theme;`,
                'asset-download-gate': `export const highlightDownload=noop;export const useCheckingGameFiles=()=>false;export const checkingGameFiles=()=>false;export const showResourceProgress=noop;export const highlightActiveDownload=noop;`,
                'map-previews': `export const localMapPreviews={};`,
                'web-runtime': `export const isWebRuntime=()=>false;export const isMobileWeb=()=>false;`
              }
              const name = args.path.split('/').at(-1)
              const hook =
                name === 'issue-report.store'
                  ? 'useIssueReport'
                  : `use${name
                      .replace('.store', '')
                      .split('-')
                      .map((part) => part[0].toUpperCase() + part.slice(1))
                      .join('')}Store`
              return {
                loader: 'js',
                resolveDir: process.cwd(),
                contents:
                  stub.replaceAll('export ', '').replace(/import React.*\n/, '') +
                  (
                    names[name] ??
                    (name.endsWith('.store')
                      ? `export const ${hook}=read;`
                      : `export const ${name}=Empty;`)
                  ).replaceAll('=stub;', '=read;')
              }
            })
          }
        }
      ]
    })
    const css = (await readdir('dist-web/assets')).find((n) =>
      /^(?:start-app|index)-.*\.css$/.test(n)
    )
    assert.ok(css, 'build:web must run first')
    await writeFile(
      join(dir, 'index.html'),
      `<!doctype html><link rel="stylesheet" href="${pathToFileURL(resolve('dist-web/assets', css))}"><div id="root"></div><script src="renderer.js"></script>`
    )
    await writeFile(
      join(dir, 'main.cjs'),
      `
const {app,BrowserWindow}=require('electron'),fs=require('node:fs');
app.whenReady().then(async()=>{const w=new BrowserWindow({show:false,width:1280,height:800,useContentSize:true,webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false}});
const run=s=>w.webContents.executeJavaScript(s),pause=n=>new Promise(r=>setTimeout(r,n));const bad=[];try{
 w.webContents.on('console-message',(e)=>{if(e.level==='error')console.error(e.message)});
 await w.loadFile(${JSON.stringify(join(dir, 'index.html'))});w.showInactive();
 for(const [width,height] of [[1280,800],[1024,680],[1600,900]]) for(const theme of ['modern','vgui2']) for(const owner of [false,true]) for(const rail of [true,false]){
  w.setContentSize(width,height);await run('show('+JSON.stringify({theme,owner,rail})+')');await pause(450);
  const name=[width+'x'+height,theme,owner?'owner':'guest',rail?'friends':'collapsed'].join(' ');
  const found=JSON.parse(await run(\`(()=>{const board=document.querySelector('.custom-room-board');board.scrollTop=board.scrollHeight;
   const report=document.querySelector('.launcher-desktop-notices button').getBoundingClientRect();
   return JSON.stringify([...document.querySelectorAll('.room-actions button')].map(b=>{const r=b.getBoundingClientRect();
    return {label:b.textContent||b.ariaLabel,clear:r.height>0&&r.bottom<=innerHeight&&(r.bottom<=report.top||r.right<=report.left||r.left>=report.right),gap:Math.round(report.top-r.bottom),hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b}}))})()\`));
  if(found.length!==(owner?3:1)) bad.push(name+': buttons '+found.length);
  for(const b of found) if(!b.clear||!b.hit) bad.push(name+': '+JSON.stringify(b));
  if(process.env.ROOM_ACTIONS_SHOTS&&(width===1280)) fs.writeFileSync(process.env.ROOM_ACTIONS_SHOTS+'/'+name.replaceAll(' ','-')+'.png',(await w.webContents.capturePage()).toPNG());
 }
 w.destroy();if(bad.length)console.error(bad.join('\\n'));app.exit(bad.length?1:0);
}catch(e){console.error(e);w.destroy();app.exit(1)}});
`
    )
    const result = await new Promise((resolveResult, reject) => {
      const child = spawn(electron, [join(dir, 'main.cjs')], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined }
      })
      let output = ''
      child.stdout.on('data', (bytes) => (output += bytes))
      child.stderr.on('data', (bytes) => (output += bytes))
      child.on('error', reject)
      child.on('exit', (code) => resolveResult({ code, output }))
    })
    assert.equal(result.code, 0, result.output)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
