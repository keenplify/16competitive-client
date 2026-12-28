import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtemp, writeFile, rm, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import electron from 'electron'

test(
  'room settings save, help and pending/error layout in both themes',
  { timeout: 60000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), '16c-room-settings-'))
    try {
      await build({
        stdin: {
          resolveDir: process.cwd(),
          loader: 'tsx',
          contents: `
import React from 'react';import {createRoot} from 'react-dom/client';
import {RoomSettingsModal} from './src/renderer/src/features/matchmaking/RoomSettingsModal';
window.theme='modern';window.room={id:'room',ownerId:'test-owner',name:'Custom Game',mode:'unrated',mapId:'de_dust2',state:'WAITING',friendlyFire:true,defaultBotDifficulty:'normal'};
window.saved=[];const root=createRoot(document.getElementById('root'));
window.render=()=>root.render(<RoomSettingsModal key={window.room.mode} room={window.room} maps={[]}/>);window.render();
`
        },
        bundle: true,
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        loader: { '.png': 'dataurl', '.jpg': 'dataurl' },
        outfile: join(dir, 'renderer.js'),
        plugins: [
          {
            name: 'fixture',
            setup(b) {
              b.onResolve(
                {
                  filter:
                    /i18n\/i18n$|auth\/auth.store$|native-helper-action$|web-helper-prompt.store$|custom-games.store$|matchmaking.store$|community\/links$|use-effective-launcher-theme$|partner-identity$/
                },
                (args) => ({ path: args.path, namespace: 'fixture' })
              )
              b.onLoad({ filter: /.*/, namespace: 'fixture' }, (args) => ({
                loader: 'js',
                resolveDir: process.cwd(),
                contents: args.path.endsWith('auth.store') ? "export const useAuthStore=select=>select({session:{player:{username:'tester'}}})"
                  : args.path.endsWith('native-helper-action') ? 'export const verifyInstalledNativeHelper=async()=>true'
                  : args.path.endsWith('web-helper-prompt.store') ? 'export const useWebHelperPromptStore=select=>select({nativeReady:window.helperReady})'
                  : args.path.endsWith('custom-games.store')
                  ? `import {create} from 'zustand';export const useCustomGamesStore=create(()=>({closeRoomSettings:()=>{},savingSettings:false,error:null,updateRoom:async settings=>{window.saved.push(settings);return true}}));window.settings=useCustomGamesStore;`
                  : args.path.endsWith('matchmaking.store')
                    ? `export const useMatchmakingStore=select=>select({customModes:['unrated','cs13_3v3']});`
                    : args.path.endsWith('community/links')
                      ? `export const useHideDesktopOnlyFeatures=()=>false;`
                      : args.path.endsWith('use-effective-launcher-theme')
                        ? `export const useEffectiveLauncherTheme=()=>window.theme;`
                        : args.path.endsWith('partner-identity')
                          ? `export const useAppName=()=>"1.6 Competitive";`
                          : `import {roomSettingsTranslations} from './src/renderer/src/features/i18n/room-settings-translations';export const useTranslation=()=>({t:key=>roomSettingsTranslations.en[key]??key});`
              }))
            }
          }
        ]
      })
      const css = (await readdir('dist-web/assets')).find((n) => /^(?:start-app|index)-.*\.css$/.test(n))
      assert.ok(css)
      await writeFile(
        join(dir, 'index.html'),
        `<link rel="stylesheet" href="${pathToFileURL(resolve('dist-web/assets', css))}"><style>body{background:#101318}</style><div id="root"></div><script src="renderer.js"></script>`
      )
      await writeFile(
        join(dir, 'main.cjs'),
        `
const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs');
app.whenReady().then(async()=>{const w=new BrowserWindow({show:false,width:1000,height:900,webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false}});const run=s=>w.webContents.executeJavaScript(s).catch(e=>{console.error(s);throw e}),pause=()=>new Promise(r=>setTimeout(r,200));try{
 await w.loadFile(${JSON.stringify(join(dir, 'index.html'))});w.show();w.focus();w.webContents.focus();await pause();
 for(const theme of ['modern','vgui2']){
  await run('window.theme='+JSON.stringify(theme)+';document.documentElement.dataset.launcherTheme='+JSON.stringify(theme)+';window.room.mode="unrated";window.render()');await pause();
  assert.equal(await run('document.querySelector("button[type=submit]").disabled'),false);
  assert.equal(await run('[...document.querySelectorAll("dialog button")].filter(b=>/^(Close room settings|Close|Cancel)$/i.test(b.getAttribute("aria-label") || b.textContent.trim())).length'),1);
  await run('document.querySelector("button[type=submit]").click()');await pause();
  assert.equal(await run('Object.hasOwn(window.saved.at(-1), "legacyMode")'),false);
  assert.equal(await run('window.saved.at(-1).halfRounds'),15);
  assert.equal(await run('JSON.parse(localStorage.getItem("16competitive.custom-room.settings.test-owner")).mode'),'unrated');
  await run('window.__SIXTEEN_COMPETITIVE_WEB__=true;window.helperReady=false;window.render()');await pause();
  const guard='[...document.querySelectorAll("label")].find(e=>e.textContent.includes("pguard.require")).querySelector("input")';
  assert.equal(await run(guard+'.disabled'),true);
  await run('window.helperReady=true;window.render()');await pause();await run(guard+'.click()');await pause();
  await run('document.querySelector("button[type=submit]").click()');await pause();
  assert.equal(await run('window.saved.at(-1).requirePguard'),true);
  assert.equal(await run('window.saved.at(-1).technicalTimeouts'),true);
  await run('[...document.querySelectorAll("label")].find(e=>e.textContent.includes("Technical timeouts")).querySelector("input").click();document.querySelector("button[type=submit]").click()');await pause();
  assert.equal(await run('window.saved.at(-1).technicalTimeouts'),false);
  assert.equal(await run('window.saved.at(-1).fadeToBlack'),false);
  await run('[...document.querySelectorAll("label")].find(e=>e.textContent.includes("Fade to black")).querySelector("input").click();document.querySelector("button[type=submit]").click()');await pause();
  assert.equal(await run('window.saved.at(-1).fadeToBlack'),true);
  assert.equal(await run('window.saved.at(-1).disableBreaks'),false);
  await run('[...document.querySelectorAll("label")].find(e=>e.textContent.includes("Disable breaks")).querySelector("input").click();document.querySelector("button[type=submit]").click()');await pause();
  assert.equal(await run('window.saved.at(-1).disableBreaks'),true);
  assert.equal(await run('window.saved.at(-1).classicMode'),false);
  await run('[...document.querySelectorAll("label")].find(e=>e.textContent.includes("classic.title")).querySelector("input").click();document.querySelector("button[type=submit]").click()');await pause();
  assert.equal(await run('window.saved.at(-1).classicMode'),true);
  assert.equal(await run('localStorage.getItem("16competitive.custom-room.settings.test-owner").includes("classicMode")'),false,'Classic Mode is never remembered');
  assert.equal(await run('Object.hasOwn(window.saved.at(-1), "botDifficulty")'),false);
  await run('{const levels=[...document.querySelectorAll("select")].find(el=>[...el.options].some(o=>o.value==="expert"));levels.value="hard";levels.dispatchEvent(new Event("change",{bubbles:true}));}');await pause();
  await run('document.querySelector("button[type=submit]").click()');await pause();
  assert.equal(await run('window.saved.at(-1).botDifficulty'),'hard');
  await run('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")?.includes("Allow teammates to damage")).focus()');await pause();
  assert.equal(await run('!!document.querySelector("dialog [role=tooltip]")'),true,'tooltip belongs to the native dialog top layer');
  assert.equal(await run('getComputedStyle(document.querySelector("[role=tooltip]")).visibility'), 'visible');
  fs.writeFileSync(${JSON.stringify(join(tmpdir(), '16c-room-settings-'))}+theme+'.png',(await w.webContents.capturePage()).toPNG());
  const geometry=()=>run('JSON.stringify([document.querySelector("dialog").getBoundingClientRect().height,document.querySelector("button[type=submit]").getBoundingClientRect().width])');
  const before=await geometry();await run('settings.setState({savingSettings:true})');await pause();assert.equal(await geometry(),before);
  await run('settings.setState({savingSettings:false,error:"offline"})');await pause();assert.equal(await geometry(),before);
  await run('settings.setState({error:null});window.room.mode="cs13_3v3";window.render()');await pause();
  assert.equal(await run('document.querySelector("button[type=submit]").disabled'),false,'current room saves with missing catalog');
  await run('document.querySelector("button[type=submit]").click()');await pause();
  assert.equal(await run('window.saved.at(-1).classicMode'),false,'CS 1.3 rooms have no Classic Mode');
 }
 w.destroy();app.exit(0);
}catch(error){console.error(error);w.destroy();app.exit(1)}});
`
      )
      const result = await new Promise((yes, no) => {
        const child = spawn(electron, [join(dir, 'main.cjs')], {
          env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined }
        })
        let output = ''
        child.stdout.on('data', (b) => (output += b))
        child.stderr.on('data', (b) => (output += b))
        child.on('error', no)
        child.on('exit', (code) => yes({ code, output }))
      })
      assert.equal(result.code, 0, result.output)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
)
