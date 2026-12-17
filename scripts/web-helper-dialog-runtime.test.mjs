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
  'Web Helper dialog keeps one close control and prevents duplicate downloads in both themes',
  { timeout: 60000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), '16c-helper-dialog-'))
    try {
      await build({
        stdin: {
          resolveDir: process.cwd(),
          loader: 'tsx',
          contents: `
import React from 'react';import {createRoot} from 'react-dom/client';
import {WebHelperRequiredDialog} from './src/renderer/src/features/matchmaking/WebHelperRequiredDialog';
Object.defineProperty(navigator,"platform",{value:"Win32"});window.theme='modern';window.store={open:true,status:'checking',awaitInstall:()=>{window.store.awaitingInstall=true;window.render()}};
const root=createRoot(document.getElementById('root'));
window.render=()=>root.render(<WebHelperRequiredDialog/>);window.render();
document.addEventListener('click', e=>{if(e.target.closest('a'))e.preventDefault()});
`
        },
        bundle: true,
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        outfile: join(dir, 'renderer.js'),
        plugins: [
          {
            name: 'fixture',
            setup(b) {
              b.onResolve(
                {
                  filter:
                    /i18n\/i18n$|WebHelperSetup$|web-helper-(prompt|required).store$|use-effective-launcher-theme$|partner-identity$/
                },
                (args) => ({ path: args.path, namespace: 'fixture' })
              )
              b.onLoad({ filter: /.*/, namespace: 'fixture' }, (args) => ({
                loader: 'js',
                resolveDir: process.cwd(),
                contents: args.path.endsWith('.store')
                  ? 'const hook=Object.assign(select=>select(window.store),{getState:()=>window.store});export {hook as useWebHelperPromptStore,hook as useWebHelperRequiredStore}'
                  : args.path.endsWith('WebHelperSetup')
                    ? 'export const WebHelperSetup=()=>null'
                    : args.path.endsWith('use-effective-launcher-theme')
                      ? `export const useEffectiveLauncherTheme=()=>window.theme;`
                      : args.path.endsWith('partner-identity')
                        ? `export const useAppName=()=>"1.6 Competitive";`
                        : `import {webHelperTranslations} from './src/renderer/src/features/i18n/web-helper-translations';export const useTranslation=()=>({t:(key,p)=>(webHelperTranslations.en[key]??key).replace("{{file}}",p?.file)});`
              }))
            }
          }
        ]
      })
      const css = (await readdir('dist-web/assets')).find((n) =>
        /^(?:start-app|index)-.*\.css$/.test(n)
      )
      assert.ok(css)
      await writeFile(
        join(dir, 'index.html'),
        `<meta name="16c-api-origin" content="https://example.org"><link rel="stylesheet" href="${pathToFileURL(resolve('dist-web/assets', css))}"><style>body{background:#101318}</style><div id="root"></div><script src="renderer.js"></script>`
      )
      await writeFile(
        join(dir, 'main.cjs'),
        `
const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs');
app.whenReady().then(async()=>{const w=new BrowserWindow({show:false,width:1000,height:900,webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false}});const run=s=>w.webContents.executeJavaScript(s).catch(e=>{console.error(s);throw e}),pause=()=>new Promise(r=>setTimeout(r,200));try{
 await w.loadFile(${JSON.stringify(join(dir, 'index.html'))});await pause();
 for(const theme of ['modern','vgui2']){
  await run('window.theme='+JSON.stringify(theme)+';document.documentElement.dataset.launcherTheme='+JSON.stringify(theme)+';window.store.awaitingInstall=false;window.render()');await pause();
  assert.equal(await run('document.querySelectorAll("dialog .vgui-window-close").length + [...document.querySelectorAll("dialog button")].filter(b=>b.textContent.trim()==="Close").length'),1)
  assert.equal(await run('document.querySelector("dialog a").textContent.trim()'),'Fix Now')
  assert.ok(await run('document.querySelector("dialog a").href.endsWith("/web-helper/download/competitive16-web-helper.exe")'))
  await run('document.querySelector("dialog a").click()');await pause();
  assert.equal(await run('document.querySelector("dialog a")'),null)
  assert.ok(await run('document.querySelector("dialog").innerText.includes("competitive16-web-helper-v….exe")'))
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
