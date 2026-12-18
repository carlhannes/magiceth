/* global document, setTimeout, WebSocket, Buffer, KeyboardEvent, localStorage */
// Drives the built app and checks Configure mode end to end — plugin chooser, the UniFi plugin's
// form, a user plugin, unload and reload — straight over Electron's own debugging endpoints, with
// nothing installed: the Chrome DevTools Protocol for the page (evaluate) and the Node inspector
// for the main process (to hide the window, and to take the screenshots while it is hidden). Keys are synthetic KeyboardEvents
// dispatched inside the page, never the system keyboard, so whoever is at the machine can keep
// typing. See AGENTS.md.
//
//   npm run build && node scripts/ui-check.mjs
//
// Writes screenshots to the folder named by UI_CHECK_SHOTS (default: a temp folder).
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const shots = process.env.UI_CHECK_SHOTS ?? mkdtempSync(join(tmpdir(), 'magiceth-ui-'))
mkdirSync(shots, { recursive: true })

// --- The example plugin, copied to where the app looks for user plugins ---
//
// examples/plugins/hello is the plugin the docs tell people to copy, so it is the one exercised
// here: the copy is what a user would have, and editing it on disk is the reload test.

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const helloDir = join(homedir(), 'Documents', 'magiceth', 'plugins', 'hello')
rmSync(helloDir, { recursive: true, force: true })
cpSync(join(repo, 'examples', 'plugins', 'hello'), helloDir, { recursive: true })
/** The text the example shows; the reload step replaces it, so it must still be there. */
const HELLO_MARKER = 'Hello from a user plugin.'

// --- The smallest DevTools Protocol client that will do ---

class Cdp {
  constructor(ws) {
    this.ws = ws
    this.next = 1
    this.pending = new Map()
    ws.addEventListener('message', (m) => {
      const msg = JSON.parse(m.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.data ?? ''})`))
        else resolve(msg.result)
      }
    })
  }
  static async connect(url) {
    const ws = new WebSocket(url)
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve)
      ws.addEventListener('error', reject)
    })
    return new Cdp(ws)
  }
  send(method, params = {}) {
    const id = this.next++
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }))
  }
  close() {
    this.ws.close()
  }
}

/** Evaluate in a context; returns the value. Functions are stringified and called. */
async function evalIn(cdp, fn, ...args) {
  const expression = `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})`
  const r = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  })
  if (r.exceptionDetails)
    throw new Error(r.exceptionDetails.exception?.description ?? 'evaluate failed')
  return r.result.value
}

// --- Launch and attach ---

const child = spawn(
  require('electron'),
  ['--inspect=0', '--remote-debugging-port=0', 'out/main/index.js'],
  {
    stdio: ['ignore', 'pipe', 'pipe']
  }
)
const errors = []
let stderr = ''
child.stderr.on('data', (d) => {
  stderr += String(d)
})
child.stdout.on('data', (d) => {
  const text = String(d)
  if (/error|warn/i.test(text)) errors.push(`main stdout: ${text}`)
})

async function until(check, what, timeoutMs = 10000) {
  const started = Date.now()
  for (;;) {
    const v = await check()
    if (v) return v
    if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${what}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

const inspectorUrl = await until(
  () => stderr.match(/Debugger listening on (ws:\/\/\S+)/)?.[1],
  'the inspector'
)
const devtoolsPort = await until(
  () => stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//)?.[1],
  'DevTools'
)
const pageUrl = await until(async () => {
  const targets = await fetch(`http://127.0.0.1:${devtoolsPort}/json`)
    .then((r) => r.json())
    .catch(() => [])
  return targets.find(
    (t) => t.type === 'page' && /magiceth|index\.html/.test(`${t.title} ${t.url}`)
  )?.webSocketDebuggerUrl
}, 'the app page')

const main = await Cdp.connect(inspectorUrl)
// The inspector's global scope has no `require`; a Module.createRequire from the app folder goes
// through Electron's own loader, which is what resolves 'electron'. `e` is that module.
const inMain = (expr) =>
  main
    .send('Runtime.evaluate', {
      expression: `(() => { const e = process.getBuiltinModule('node:module').createRequire(process.cwd() + '/')('electron'); return ${expr} })()`,
      returnByValue: true,
      awaitPromise: true
    })
    .then((r) => {
      if (r.exceptionDetails) throw new Error(`main: ${r.exceptionDetails.exception?.description}`)
      return r.result.value
    })
// Keystrokes and screenshots go over the protocol, so the window need not be in front — and must
// not be: a visible test window has focus, and whatever is typed at the machine meanwhile lands in
// it. Hide only once the window has shown: a hide before the window's own show() on ready-to-show
// is undone by it, which is how stray keystrokes once ended up in the plugin chooser's search.
await until(
  () => inMain('e.BrowserWindow.getAllWindows().some((w) => w.isVisible())'),
  'the window to show'
)
await inMain('e.app.hide()')
await until(() => inMain('e.app.isHidden()'), 'the app to hide')
// A hidden renderer stops producing frames, and capturePage would then hand back the last one it
// drew — the screen before the keys. Keep it rendering.
await inMain('e.BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(false)')
const page = await Cdp.connect(pageUrl)
await page.send('Runtime.enable')
page.ws.addEventListener('message', (m) => {
  const msg = JSON.parse(m.data)
  if (msg.method === 'Runtime.exceptionThrown')
    errors.push(`renderer exception: ${msg.params.exceptionDetails.exception?.description}`)
  if (
    msg.method === 'Runtime.consoleAPICalled' &&
    (msg.params.type === 'error' || msg.params.type === 'warning')
  ) {
    errors.push(
      `renderer ${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`
    )
  }
})

// --- The page-side helpers ---

const text = () => evalIn(page, () => document.body.innerText)
const view = () => evalIn(page, () => document.querySelector('.scroll')?.dataset.view ?? '')
let step = 0
const trace = []
// Pictures come from the main process: Page.captureScreenshot over CDP never answers for a hidden
// window, because Chromium does not paint one, while Electron's capturePage with `stayHidden`
// renders a frame on demand and keeps the window out of the way.
async function shot(name) {
  step++
  const png = await inMain(
    "e.BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, { stayHidden: true }).then((img) => img.toPNG().toString('base64'))"
  )
  writeFileSync(
    join(shots, `${String(step).padStart(2, '0')}-${name}.png`),
    Buffer.from(png, 'base64')
  )
}
/** What the keyboard would do: the app listens for keydown on the document and reads e.key. */
async function press(key) {
  await evalIn(
    page,
    (k) =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
      ),
    key
  )
  await new Promise((r) => setTimeout(r, 150))
  trace.push(
    `${key} → ${await view()} / notice: ${await evalIn(page, () => document.querySelector('.notice')?.textContent ?? '')}`
  )
}
async function fill(selector, value) {
  await evalIn(
    page,
    (s, v) => {
      const el = document.querySelector(s)
      el.value = v
      el.focus()
    },
    selector,
    value
  )
}
/** Enter inside a form field saves — the listener sits on the input, so it is dispatched there. */
async function submitForm() {
  await evalIn(page, () =>
    document
      .querySelector('input[data-key]')
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      )
  )
  await new Promise((r) => setTimeout(r, 150))
}
const inputValue = (selector) => evalIn(page, (s) => document.querySelector(s)?.value, selector)
const expectText = (t) => until(async () => (await text()).includes(t), `"${t}"`, 5000)
const expectNoText = (t) => until(async () => !(await text()).includes(t), `"${t}" to go`, 5000)
const expectSelector = (s) =>
  until(() => evalIn(page, (sel) => Boolean(document.querySelector(sel)), s), s, 5000)
// Section titles are upper-cased by CSS and innerText reflects that, so the chooser is recognised
// by a plugin's own name instead.
async function expectChooser() {
  await expectText('Hello plugin')
  await expectNoText('saying hello')
}
/** The first line of the highlighted list row: a plugin's title, a fruit. */
const selectedRow = () =>
  evalIn(
    page,
    () => document.querySelector('.profile.sel .pn')?.firstChild?.textContent?.trim() ?? ''
  )
/** Walk the chooser's selection to the plugin with this title (the list wraps). */
async function selectPlugin(title) {
  for (let i = 0; i < 10; i++) {
    if ((await selectedRow()) === title) return
    await press('ArrowDown')
  }
  throw new Error(`could not select "${title}"`)
}
/**
 * What a finger would do: a touch pointer landing and lifting on the middle of the element, which
 * main.ts turns into the key when it was a deliberate press (gesture.ts). Pointer events rather
 * than click(), so the walk goes through the path a finger takes.
 */
const fingerScript = (el) => {
  const r = el.getBoundingClientRect()
  const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
  const ev = (type) =>
    new el.ownerDocument.defaultView.PointerEvent(type, {
      ...at,
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      pointerType: 'touch',
      isPrimary: true
    })
  el.dispatchEvent(ev('pointerdown'))
  el.dispatchEvent(ev('pointerup'))
}
async function tap(selector) {
  const hit = await evalIn(
    page,
    (s, finger) => {
      const el = document.querySelector(s)
      if (!el) return false
      new Function('el', `(${finger})(el)`)(el)
      return true
    },
    selector,
    fingerScript.toString()
  )
  if (!hit) throw new Error(`nothing to tap at ${selector}`)
  await new Promise((r) => setTimeout(r, 150))
  trace.push(`tap ${selector} → ${await view()}`)
}
/**
 * Answer the question a tap just raised, with the button beside it in the notice bar: the key that
 * asked does not answer a tap. A second press inside the app's confirmation floor
 * (CONFIRM_FLOOR_MS in shell.ts) counts as a bounce and is dropped, so this waits it out first.
 */
async function answer() {
  await new Promise((r) => setTimeout(r, 450))
  await tap('.notice [data-press]')
}
/** Tap the list row whose first line is this text. Selects it, or opens it when already selected. */
async function tapRow(title) {
  const hit = await evalIn(
    page,
    (t, finger) => {
      const li = [...document.querySelectorAll('li.profile')].find(
        (el) => el.querySelector('.pn')?.firstChild?.textContent?.trim() === t
      )
      if (!li) return false
      new Function('el', `(${finger})(el)`)(li)
      return true
    },
    title,
    fingerScript.toString()
  )
  if (!hit) throw new Error(`no row "${title}" to tap`)
  await new Promise((r) => setTimeout(r, 150))
  trace.push(`tap row ${title} → ${await view()}`)
}

// --- The walk ---

async function run() {
  await expectSelector('.chooser')

  // The key size is the topbar button's to change, and it cycles: walk it to large, where the pad
  // exists, checking on the way that small folds the pad away. The person's own choice is put back
  // afterwards (this runs on the app's real profile).
  const sizeNow = () => evalIn(page, () => document.documentElement.dataset.size)
  for (let i = 0; i < 3 && (await sizeNow()) !== 'large'; i++) {
    if ((await sizeNow()) === 'small') {
      if (await evalIn(page, () => Boolean(document.querySelector('.pad'))))
        throw new Error('the small key size still shows the pad')
    }
    await tap('[data-action="size"]')
  }
  if ((await sizeNow()) !== 'large') throw new Error('the key size button never reached large')
  await expectSelector('.pad')

  // Keep on top asks the main process and shows what the window is now; off again afterwards.
  const pinned = () =>
    evalIn(page, () =>
      document.querySelector('[data-action="ontop"]')?.getAttribute('aria-pressed')
    )
  await tap('[data-action="ontop"]')
  await until(async () => (await pinned()) === 'true', 'the window kept on top', 3000)
  await tap('[data-action="ontop"]')
  await until(async () => (await pinned()) === 'false', 'the window let go', 3000)
  await press('3')
  await expectText('UniFi adoption')
  await expectText('Hello plugin')
  await shot('chooser')

  // Type to search narrows the list; Backspace widens it again.
  await press('u')
  await press('n')
  await press('i')
  await expectText('Search: uni')
  await expectNoText('Hello plugin')
  await press('Backspace')
  await press('Backspace')
  await press('Backspace')
  await expectText('Hello plugin')
  await expectNoText('Search:')

  await selectPlugin('UniFi adoption')
  await press('Enter')
  await expectText('No controller saved yet')
  await shot('unifi-empty')

  await press('n')
  await expectSelector('#pf-0')
  await fill('#pf-0', 'Home office')
  await fill('#pf-1', 'ftp://nope')
  await submitForm()
  await until(
    () =>
      evalIn(page, () => (document.getElementById('f-error')?.textContent ?? '').includes('http')),
    'the form error',
    5000
  )
  await shot('form-error')
  // The form was redrawn with the error; what was typed survived.
  if ((await inputValue('#pf-0')) !== 'Home office')
    throw new Error('form lost its values on error')

  await fill('#pf-1', 'unifi.example.com')
  await submitForm()
  await expectText('Home office — http://unifi.example.com:8080/inform')
  await shot('unifi-saved')

  await press('e')
  await expectSelector('#pf-1')
  if ((await inputValue('#pf-1')) !== 'http://unifi.example.com:8080/inform')
    throw new Error('edit form not prefilled')
  await press('Escape')
  await expectText('Home office — http://unifi.example.com:8080/inform')
  await expectNoText('Edit controller')

  await press('d')
  await expectText('Press D again to delete "Home office"')
  await press('d')
  await expectText('No controller saved yet')

  await press('Escape')
  await expectChooser()
  await selectPlugin('Hello plugin')
  await press('Enter')
  await expectText('Hello from a user plugin.')
  await press('x')
  await press('y')
  await until(async () => /Presses\s+2/.test(await text()), 'two presses', 5000)
  await expectText('key y')
  await shot('hello-plugin')

  // The example's form: an empty name is refused, a real one is saved, Esc drops the form.
  await press('n')
  await expectSelector('#pf-0')
  await fill('#pf-0', '')
  await submitForm()
  await until(
    () =>
      evalIn(page, () => (document.getElementById('f-error')?.textContent ?? '').includes('name')),
    'the example form error',
    5000
  )
  await fill('#pf-0', 'Ada')
  // Saved by a finger on the pad's Enter: the form's own click must survive the ghost filter.
  await tap('.pad [data-press="Enter"]')
  await expectText('named Ada')
  await expectNoText('Your name')
  await press('n')
  await expectSelector('#pf-0')
  await press('Escape')
  await expectNoText('Your name')
  await expectText('key y')

  await press('Escape')
  await expectChooser()
  // Edit the user plugin on disk; the next open must show the new text without a restart.
  const source = readFileSync(join(helloDir, 'index.js'), 'utf8')
  if (!source.includes(HELLO_MARKER))
    throw new Error(`the example plugin no longer says "${HELLO_MARKER}"`)
  writeFileSync(join(helloDir, 'index.js'), source.replace(HELLO_MARKER, 'Hello again, reloaded.'))
  await selectPlugin('Hello plugin')
  await press('Enter')
  await expectText('Hello again, reloaded.')
  await shot('hello-reloaded')
  await press('Escape')
  await expectChooser()
  await press('Escape')
  await expectSelector('.chooser')
  await shot('mode-chooser')

  // --- The same screens by touch: main.ts turns every tap below into the key it stands for ---
  await tap('.mode-card[data-press="3"]')
  await expectChooser()
  // A tap on a row selects it; a tap on the selected row opens it. Make sure Hello is not already
  // selected, or the first tap would open it.
  if ((await selectedRow()) === 'Hello plugin') await tapRow('UniFi adoption')
  await tapRow('Hello plugin')
  if ((await selectedRow()) !== 'Hello plugin') throw new Error('tapping a row did not select it')
  await tapRow('Hello plugin')
  await expectText('Hello again, reloaded.')
  // The example's fruit list is the plugin's own selection: apple is picked, cherry is one step
  // back round the wrap, so the tap must go the short way and the plugin must land on cherry.
  if ((await selectedRow()) !== 'apple')
    throw new Error(`expected apple, got "${await selectedRow()}"`)
  await tapRow('cherry')
  if ((await selectedRow()) !== 'cherry') throw new Error('tapping a plugin row did not move it')
  await tap('.pad [data-press="ArrowDown"]')
  if ((await selectedRow()) !== 'apple')
    throw new Error('the legend arrow did not move the selection')
  await tap('footer [data-press="n"]')
  await expectSelector('#pf-0')
  await tap('.pad [data-press="Escape"]')
  await expectNoText('Your name')
  await shot('hello-by-touch')
  await tap('.pad [data-press="Escape"]')
  await expectChooser()
  await tap('.pad [data-press="Escape"]')
  await expectSelector('.chooser')

  // Ethernet: the profile panel from the legend and back. The empty screen has only the way out.
  await tap('.mode-card[data-press="1"]')
  await until(async () => (await view()).startsWith('ethernet:'), 'ethernet mode', 5000)
  if ((await view()) !== 'ethernet:empty') {
    await tap('footer [data-press="p"]')
    await expectSelector('.panel-card .profiles')
    await shot('profiles-by-touch')
    await tap('.pad [data-press="Escape"]')
    await until(
      () => evalIn(page, () => !document.querySelector('.panel-card .profiles')),
      'the panel to close',
      5000
    )
  }
  await tap('.pad [data-press="Escape"]')
  await expectSelector('.chooser')

  // Wi-Fi: the channel view from the legend, then back out.
  await tap('.mode-card[data-press="2"]')
  await until(async () => (await view()).startsWith('wlan:'), 'wlan mode', 5000)
  await tap('footer [data-press="c"]')
  await until(async () => (await view()).startsWith('wlan:channels'), 'the channel view', 5000)
  await tap('.pad [data-press="Escape"]')
  await until(async () => (await view()).startsWith('wlan:networks'), 'the network list', 5000)

  // Listening, when a capture is named to play back (MAGICETH_MONITOR_REPLAY=<file.pcap>): a
  // computer that cannot listen can still be driven through the screens. The key asks first, then
  // the list fills as sweeps complete, and stopping hands the Wi-Fi back. The capture has to be
  // longer than the walk (a minute is plenty): when it ends the session ends with it.
  if (process.env.MAGICETH_MONITOR_REPLAY) {
    await until(
      () => evalIn(page, () => Boolean(document.querySelector('footer [data-press="m"]'))),
      'the listen key',
      15000
    )
    await tap('footer [data-press="m"]')
    await expectText('Monitor mode')
    await answer()
    await expectText('Listening')
    await shot('wlan-listening-start')
    await until(
      () => evalIn(page, () => document.querySelectorAll('.panel-card .profile').length > 0),
      'access points heard while listening',
      30000
    )
    await shot('wlan-listening-networks')
    // The replayed access points sit among whatever the real scan found, and arrive when the first
    // sweep closes. Rows are taken by name; a tap on a row that is not selected selects it, and on
    // one that is, opens it. Open the network until the replayed access point is in its list.
    const open = async (title, view_) => {
      for (let i = 0; i < 3 && !(await view()).startsWith(view_); i++) await tapRow(title)
      if (!(await view()).startsWith(view_)) throw new Error(`could not open ${title}`)
    }
    await until(
      async () => {
        try {
          await open('tdc_nomap', 'wlan:aps')
        } catch {
          await new Promise((r) => setTimeout(r, 1000))
          return false
        }
        if ((await text()).includes('74:ac:b9:00:00:01')) return true
        await tap('.pad [data-press="Escape"]')
        await new Promise((r) => setTimeout(r, 2000))
        return false
      },
      'the replayed access points',
      60000
    )
    await shot('wlan-listening-aps')
    await open('74:ac:b9:00:00:01', 'wlan:detail')
    await expectText('Deauths heard')
    await expectText('frames/s')
    await shot('wlan-listening-detail')
    await tap('footer [data-press="c"]')
    await expectText('frames/s')
    await shot('wlan-listening-channels')
    await tap('footer [data-press="c"]')
    await tap('footer [data-press="c"]')
    await tap('footer [data-press="m"]')
    await expectText('Stopped listening')
    await shot('wlan-listening-stopped')

    // Leaving the mode by Esc while listening stops the session, as leaving by Tab does: back in
    // the mode, nothing says it is still listening, and no tick from main brings it back.
    await tap('footer [data-press="m"]')
    await expectText('Monitor mode')
    await answer()
    await expectText('Wi-Fi off until you stop')
    const atChooser = () => evalIn(page, () => Boolean(document.querySelector('.chooser')))
    for (let i = 0; i < 5 && !(await atChooser()); i++) await tap('.pad [data-press="Escape"]')
    await expectSelector('.chooser')
    await tap('.mode-card[data-press="2"]')
    await until(async () => (await view()).startsWith('wlan:'), 'wlan mode', 5000)
    await new Promise((r) => setTimeout(r, 2500))
    await expectNoText('Wi-Fi off until you stop')
    await shot('wlan-listening-left-by-escape')
  }

  await tap('.pad [data-press="Escape"]')
  await expectSelector('.chooser')
}

let failed = false
const savedSize = await evalIn(page, () => localStorage.getItem('magiceth.keySize'))
try {
  await run()
} catch (err) {
  failed = true
  await shot('FAILED').catch(() => undefined)
  const screen = await text().catch(() => '')
  console.error(
    `FAILED at step ${step}: ${err.message}\n--- trace ---\n${trace.join('\n')}\n--- errors ---\n${errors.join('')}\n--- screen text ---\n${screen}`
  )
}

await evalIn(
  page,
  (v) =>
    v === null
      ? localStorage.removeItem('magiceth.keySize')
      : localStorage.setItem('magiceth.keySize', v),
  savedSize
).catch(() => undefined)
await inMain('e.app.quit()').catch(() => undefined)
page.close()
main.close()
await new Promise((r) => setTimeout(r, 500))
if (child.exitCode === null) child.kill()
if (failed) process.exit(1)
if (errors.length) console.log('errors seen:\n' + errors.join(''))
console.log(`PASS — screenshots in ${shots}`)
