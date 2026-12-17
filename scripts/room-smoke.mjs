// Two simulated accounts. SQL runs in memory. BroadcastChannel stands in for Realtime.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { db, id } from './campus-fixture.mjs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const client = `
export const isSupabaseConfigured=true
export const supabase={
 rpc:(name,args)=>window.invokeTestRpc(name,args),
 channel(topic){
   const socket=new BroadcastChannel(topic),handlers={}
   socket.onmessage=e=>handlers[e.data.type]?.(e.data)
   return {
     on(name,filter,fn){handlers[name]=fn;return this},
     track(){socket.postMessage({type:'presence'})},
     subscribe(fn){queueMicrotask(()=>fn('SUBSCRIBED'));return this},
     send(msg){socket.postMessage(msg)},
     close(){socket.postMessage({type:'presence'});socket.close()}
   }
 },
 removeChannel(c){c.close()},
 realtime:{isConnected:()=>true}
}
`;
const server = await createServer({
  configFile: false,
  envFile: false,
  publicDir: false,
  cacheDir: 'node_modules/.vite-campus-check',
  optimizeDeps: { entries: ['src/campus/Campus.tsx'], include: ['react-dom/client'] },
  server: { host: '127.0.0.1', port: 4187, strictPort: true, hmr: false },
  esbuild: { jsx: 'automatic' },
  plugins: [
    {
      name: 'test-only-client',
      enforce: 'pre',
      load(file) {
        if (file.endsWith('/src/main.tsx'))
          return "       import {useAuthStore} from '/src/stores/useAuthStore.ts'\n       import Campus from '/src/campus/Campus.tsx'\n       import {createElement} from 'react'\n       import {createRoot} from 'react-dom/client'\n       useAuthStore.setState({user:{id:window.testId},profile:{displayName:'Player',reducedGraphics:true}})\n       createRoot(document.getElementById('app')).render(createElement(Campus,{isActive:true,onExitToApp:()=>{}}))\n";
        if (file.endsWith('/src/lib/supabase.ts')) return client;
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: process.env.CAMPUS_BROWSER || 'msedge',
    args: ['--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext({ viewport: { width: 720, height: 800 } });
  await context
    .grantPermissions(['local-network-access'], { origin: 'http://127.0.0.1:4187' })
    .catch(() => {});
  const errors = [];
  const student = async (n, fragment = '') => {
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on('console', (e) => {
      if (e.type() === 'error') console.log(e.text().slice(0, 200));
    });
    await page.exposeFunction('invokeTestRpc', async (name, args = {}) => {
      const fields = Object.keys(args);
      assert.match(name, /^campus_(join|leave|leave_all|directory|read|act|create|save|rotate_invite|kick|delete)$/);
      for (const f of fields) assert.match(f, /^p_[a-z_]+$/);
      try {
        return await db.transaction(async (tx) => {
          await tx.exec('set local role authenticated');
          await tx.query("select set_config('test.uid',$1,true)", [id(n)]);
          const params = fields.map((f, i) => f + '=> $' + (i + 1)).join(',');
          const rows = (
            await tx.query(
              'select public.' + name + '(' + params + ') v',
              fields.map((f) => (Array.isArray(args[f]) ? JSON.stringify(args[f]) : args[f])),
            )
          ).rows;
          return { data: rows[0].v, error: null };
        });
      } catch (e) {
        console.log(name, e.message);
        return { data: null, error: { message: e.message, code: e.code } };
      }
    });
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://127.0.0.1:4187') return route.abort();
      if (url.pathname !== '/') return route.continue();
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset=utf-8>
      <style>*{box-sizing:border-box}body{margin:0}#app{height:100vh}</style><div id="app"></div>
      <script>window.testId="${id(n)}"</script><script type="module" src="/src/main.tsx">      </script>`,
      });
    });
    await page.goto('http://127.0.0.1:4187/' + fragment);
    return page;
  };
  const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
  const a = await student(1);
  await press(a, 'Rooms');
  await press(a, 'Create room');
  await a.getByLabel('Private room name').fill('Test Lounge');
  await a.getByLabel('Room type').selectOption('relax');
  await press(a, 'Create private room');
  await press(a, 'Build');
  await press(a, 'Medium');
  await press(a, 'Small');
  await a.getByLabel('Furniture', { exact: true }).selectOption('plant');
  await press(a, '+ Add');
  await press(a, 'Rotate');
  await press(a, 'Remove');
  await a.getByRole('button', { name: /console at/ }).click();
  const plan = await a.locator('.floorplan').boundingBox();
  await a.mouse.click(plan.x + plan.width * 0.5, plan.y + plan.height * (0.5 + 2.5 / 12));
  await a.screenshot({ path: join(tmpdir(), 'studyhub-test-builder.png') });
  await press(a, 'Save layout');
  await press(a, 'Info');
  const invitation = await a.getByLabel('Room code').inputValue();
  await press(a, 'Close');
  const b = await student(2, '#room=' + invitation);
  await press(b, 'Join room');
  await b.getByText(/Test Lounge · 2/).waitFor();
  await a.getByText(/Test Lounge · 2/).waitFor();
  assert.equal(await b.getByRole('button', { name: 'Build' }).count(), 0);
  await press(a, 'Play Star Pile · E');
  await press(a, 'Start match');
  await press(b, 'Play Star Pile · E');
  await press(b, 'Join match');
  for (let i = 0; i < 5; i++) await press(i % 2 ? b : a, i === 4 ? 'Take 1' : 'Take 3');
  await a.getByText('You won!').waitFor();
  await b.getByText('Match complete').waitFor();
  await press(b, 'Close');
  await press(b, 'Campus');
  await a.getByText(/Test Lounge · 1/).waitFor();
  assert.deepEqual(errors, []);
  console.log('Two-page private room, owner builder, invite, occupancy, console match and exit passed');
} finally {
  await browser?.close();
  await server.close();
  await db.close();
}
