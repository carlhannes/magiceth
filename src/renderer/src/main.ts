// Entry point. Mounts the app, decides which mode is on screen, and routes keystrokes to it.
//
// This file is the only one that knows all the modes exist. shell.ts holds what they share, and
// no mode imports another, so the dependency graph stays a tree.
//
// It is also where a press becomes a keypress. Key buttons, mode cards, the answer button in the
// notice bar and list rows are handled by delegated pointer listeners at the bottom, which dispatch the same
// synthetic keydown that scripts/ui-check.mjs uses — so each mode's key handler stays the only
// input handler there is, for a finger as much as for a keyboard.

import './styles.css'
import {
  app,
  consumePending,
  getMode,
  getPending,
  isEarlyAnswer,
  isTap,
  runAction,
  isRenderSuspended,
  renderChooser,
  requestRender,
  setMode,
  setNotice,
  setPending,
  setInputMode,
  setRenderer,
  setTapping
} from './shell'
import { isDeliberatePress, LONGEST_TAP_MS } from './gesture'
import type { PressPoint } from './gesture'
import { handleSetupKey, initSetup, renderSetupCard, setupBusy, setupLegend } from './setup'
import type { Mode } from './shell'
import { handleEthernetKey, initEthernet, leaveEthernet, renderEthernet } from './ethernet'
import { enterWlan, handleWlanKey, initWlan, leaveWlan, renderWlan } from './wlan'
import {
  configureAllowsLeaving,
  enterConfigure,
  handleConfigureKey,
  initConfigure,
  leaveConfigure,
  renderConfigure
} from './configure'

/** Tab walks the modes in the order the chooser lists them. */
const TAB_ORDER: Mode[] = ['ethernet', 'wlan', 'configure']

/**
 * Which row was highlighted at the last paint, as view plus the row's identity (its `data-key`, or
 * its position where it has none). Compared rather than stored as a flag so the selection is only
 * scrolled into view when it actually moved — a push update arriving while someone is reading
 * further down the list must not drag them back to it, including one that re-sorts the list and so
 * moves the selected network to another position.
 */
let lastSelection = ''

// A press in progress holds repaints back, so the row it came down on is still the one under it
// when it lifts: the WLAN lists re-sort on every push. That keeps the markup still, not the data
// behind it, so the press handler repaints first and finds the pressed row again by its
// `data-key`. Held only while the pressed element is still on the page — a form that draws itself
// can replace it — and for a touch no longer than a tap can last. A finger in the scrolling area
// holds them back too, so a list being dragged is not replaced under it: the browser cancels the
// press when a drag becomes a scroll, but the finger is still down. Held only while what it landed
// on is still on the page, for the same reason — and a touch whose element is gone never reports
// its end.
let touched: Element | null = null
let finger: Element | null = null
let fingerId: number | null = null
let dirty = false

function render(): void {
  // A form that draws itself also owns repainting, or a background event would wipe what is being
  // typed. The mode raises this flag while its editor is up.
  if (isRenderSuspended()) return
  if (touched?.isConnected || finger?.isConnected) {
    dirty = true
    return
  }
  dirty = false

  // Replacing the markup destroys the scrolling element and with it the reader's place. Push
  // updates land about once a second while scanning, so without this a long list would snap back
  // to the top continuously — exactly when someone is trying to read it.
  const previous = app.querySelector<HTMLElement>('.scroll')
  const previousKey = previous?.dataset.view
  const offset = previous?.scrollTop ?? 0
  // In a window too small for the frame the screen itself scrolls (styles.css); it keeps its place
  // too, or every push update would throw the reader back to the top.
  const outer = app.querySelector<HTMLElement>('.main')?.scrollTop ?? 0

  switch (getMode()) {
    case 'chooser':
      app.innerHTML = renderChooser({
        card: renderSetupCard(),
        legend: setupLegend(),
        busy: setupBusy()
      })
      break
    case 'ethernet':
      app.innerHTML = renderEthernet()
      break
    case 'wlan':
      app.innerHTML = renderWlan()
      break
    case 'configure':
      app.innerHTML = renderConfigure()
      break
  }

  const next = app.querySelector<HTMLElement>('.scroll')
  // Only the same screen gets its offset back; a different one starts at the top.
  if (next && previousKey !== undefined && next.dataset.view === previousKey) {
    // Read a layout property first. Without it the browser may still be holding the previous,
    // shorter height and will clamp the offset down — which, once per push update, walks a
    // scrolled list steadily back towards the top.
    void next.scrollHeight
    next.scrollTop = offset
    const main = app.querySelector<HTMLElement>('.main')
    if (main) main.scrollTop = outer
  }
  followSelection(next)
}

/**
 * Keep the highlighted row on screen. Arrow keys move the selection through a list that is taller
 * than the window, so without this it walks off the bottom and you are left steering something you
 * cannot see. `block: 'nearest'` scrolls the least it can get away with, and does nothing at all
 * when the row is already visible.
 */
function followSelection(scroll: HTMLElement | null): void {
  const selected = scroll?.querySelector<HTMLElement>('.sel')
  const siblings = selected?.parentElement?.children
  const position = selected && siblings ? [...siblings].indexOf(selected) : -1
  const selection = `${scroll?.dataset.view ?? ''}#${selected?.dataset.key ?? position}`
  if (selection === lastSelection) return
  lastSelection = selection
  selected?.scrollIntoView({ block: 'nearest' })
}

/**
 * Leaving a mode stops whatever that mode had running. A capture or a scan belongs to the screen
 * it was started from, and one still going on a screen nobody is looking at is exactly how a
 * privileged tcpdump gets orphaned.
 */
function switchTo(next: Mode): void {
  const current = getMode()
  if (current === next) return
  if (current === 'ethernet') leaveEthernet()
  if (current === 'wlan') leaveWlan()
  if (current === 'configure') leaveConfigure()
  // A confirmation asked about the other mode's port must not survive the move: the next press
  // would answer a question about something no longer on screen.
  setPending(null)
  setNotice(null)
  setMode(next)
  requestRender()
  if (next === 'wlan') enterWlan()
  if (next === 'configure') enterConfigure()
}

function handleChooserKey(e: KeyboardEvent): void {
  // The setup card's keys first; they are the only ones here that may ask for a second press, and
  // any other key takes the question off the screen, as in every mode.
  const pending = consumePending()
  if (handleSetupKey(e, pending)) {
    e.preventDefault()
    return
  }
  if (pending) {
    setNotice(null)
    requestRender()
  }
  if (e.key === '1' || e.key === 'e' || e.key === 'E') switchTo('ethernet')
  else if (e.key === '2' || e.key === 'w' || e.key === 'W') switchTo('wlan')
  else if (e.key === '3' || e.key === 'c' || e.key === 'C') switchTo('configure')
  // Tab cycles the modes from anywhere, the chooser included: it starts the cycle.
  else if (e.key === 'Tab') switchTo(TAB_ORDER[0])
  else return
  e.preventDefault()
}

/** Keys that say nothing about how the screen is being used. */
const MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']

document.addEventListener('keydown', (e) => {
  // A real keystroke (not a tap's synthetic one, not typing into a field — an on-screen keyboard
  // types there too) puts the keycaps back on the buttons.
  const inField = e.target instanceof Element && e.target.closest('input, select, textarea')
  if (e.isTrusted && !inField && !MODIFIERS.includes(e.key)) setInputMode('keys')
  if (isEarlyAnswer(e)) {
    // A tap that comes too soon is told so; a held key's repeats are just dropped.
    if (isTap()) nudgeNotice()
    e.preventDefault()
    return
  }
  const mode = getMode()
  // While a form owns the screen it owns every key, so the mode-level shortcuts stay out of the
  // way — Tab has to reach the field it is meant to move between.
  if (!isRenderSuspended()) {
    if (mode === 'chooser') {
      handleChooserKey(e)
      return
    }
    if (e.key === 'Tab') {
      // A plugin with something running gets to ask for a second press first.
      if (mode !== 'configure' || configureAllowsLeaving()) {
        switchTo(TAB_ORDER[(TAB_ORDER.indexOf(mode) + 1) % TAB_ORDER.length])
      }
      e.preventDefault()
      return
    }
  }
  if (mode === 'ethernet') handleEthernetKey(e)
  else if (mode === 'wlan') handleWlanKey(e)
  else if (mode === 'configure') handleConfigureKey(e)
})

// --- A press is a keypress ---

/**
 * What the keyboard would do. Dispatched on the document, so it takes exactly the path a key does.
 * A press by touch or pen raises `isTap()` for its duration, so a handler can hold it to a
 * confirming press; a mouse is as deliberate as a key and acts like one.
 */
function press(key: string, touch = false): void {
  setTapping(touch)
  try {
    document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  } finally {
    setTapping(false)
  }
}

/**
 * What a finger can land on besides a key button: list rows, and the adapter or port chips. A chip
 * marked `inert` only shows where you are: the arrow keys belong to something else on that screen.
 */
const ITEM = '.profile, .chip:not(.inert)'
const TARGET = `[data-press], [data-action], ${ITEM}`

/**
 * The tapped row as it is on screen now. A repaint held back while the finger was down happens
 * here, before any step is counted, and the row is found again by its `data-key` — the list may
 * have been re-sorted under it. A row without a key (a plugin's) that has been replaced is dropped:
 * no tap beats the wrong one.
 */
function liveItem(item: HTMLElement): HTMLElement | null {
  if (dirty) render()
  if (item.isConnected) return item
  const key = item.dataset.key
  if (key === undefined) return null
  const kind = item.matches('.chip') ? '.chip' : '.profile'
  return [...app.querySelectorAll<HTMLElement>(kind)].find((el) => el.dataset.key === key) ?? null
}

/** What is selected on screen: the port chip and the list rows. A key acts on these. */
function selection(): string {
  return [...app.querySelectorAll<HTMLElement>('.chip.active, .profile.sel')]
    .map((el) => el.dataset.key ?? el.textContent ?? '')
    .join('\n')
}

/** Whether a button for the same key still stands in the same place (the notice, or not). */
function stillOffered(el: HTMLElement, key: string): boolean {
  const inNotice = Boolean(el.closest('.notice'))
  return [...app.querySelectorAll<HTMLElement>('[data-press]')].some(
    (b) => b.dataset.press === key && Boolean(b.closest('.notice')) === inNotice
  )
}

/** Draw the eye to the question when its own key is pressed again instead of its answer. */
function nudgeNotice(): void {
  const notice = app.querySelector<HTMLElement>('.notice')
  if (!notice) return
  notice.classList.remove('nudge')
  void notice.offsetWidth // restart the animation
  notice.classList.add('nudge')
}

/**
 * What a deliberate press on a key button or a row does; `touch` for a finger or a pen. `subject` is
 * what was selected when a pointer came down on it.
 */
function activate(el: HTMLElement, touch: boolean, subject?: string): void {
  // The topbar's own buttons (key size, keep on top) are settings of the window, not keys.
  const action = el.dataset.action
  if (action !== undefined) {
    runAction(action)
    return
  }
  const key = el.dataset.press
  if (key !== undefined) {
    // A repaint held back while the finger was down happens first. If the button went with it (a
    // question withdrawn because a dongle arrived, a key no longer offered) the press is dropped:
    // it meant the screen it was made on.
    if (dirty) render()
    if (!el.isConnected && !stillOffered(el, key)) return
    // Nor does it act on something else than it was pressed for: a dongle plugged in while the
    // button was down takes the selection, and M would roll the new one.
    if (subject !== undefined && selection() !== subject) return
    // By touch a question is answered by the button beside it in the notice bar, never by the key
    // that asked: that one is still under the finger, and a double tap would answer its own
    // question. A key or a mouse click on it answers as before.
    const pending = getPending()
    if (touch && pending && pending.key === key && !el.closest('.notice')) {
      nudgeNotice()
      return
    }
    press(key, touch)
    return
  }
  // A row is reached the way the arrow keys reach it: steps from the selected row, the short way
  // round since every list wraps. That is what lets a plugin's list — whose selection the plugin
  // owns and the app cannot set — behave exactly like the app's own. The indices are taken from
  // the markup once, before the first step repaints it. Pressing the selected row again opens it,
  // as Enter does — unless its list says `data-tap="select"`, where Enter changes something real
  // and has to be its own deliberate press; a chip only selects.
  const item = liveItem(el)
  const list = item?.parentElement
  if (!item || !list) return
  const items = [...list.children].filter((c) => c.matches(ITEM))
  const current = items.findIndex((c) => c.matches('.sel, .active'))
  const wanted = items.indexOf(item)
  if (current < 0 || wanted < 0) return
  const [back, forth] = (list.dataset.step ?? 'ArrowUp ArrowDown').split(' ')
  const n = items.length
  const ahead = (wanted - current + n) % n
  if (ahead === 0) {
    if (item.matches('.profile') && list.dataset.tap !== 'select') press('Enter', touch)
    return
  }
  const behind = n - ahead
  const step = ahead <= behind ? forth : back
  for (let i = 0; i < Math.min(ahead, behind); i++) press(step, touch)
}

// A press is acted on when it is lifted, and only when it was meant (gesture.ts): the same target
// under the finger at both ends, little movement, and for touch a short one. Sliding off a button,
// scrolling a list (the browser cancels the pointer) and a resting thumb all do nothing. The latest
// finger to land on a button is the press: a thumb resting on the screen while the machine is held
// neither blocks another finger's tap nor counts itself. The element is compared by what is under
// the point at lift, because a touch pointer stays captured by where it landed and its events
// report that whatever happens.
let down: {
  id: number
  el: HTMLElement
  at: PressPoint
  touch: boolean
  subject: string
} | null = null

/** Let go of the repaint hold of a press, and repaint if something was held back. */
function release(): void {
  touched = null
  if (dirty) render()
}

app.addEventListener('pointerdown', (e) => {
  const el = (e.target as Element | null)?.closest<HTMLElement>(TARGET)
  if (e.button > 0 || !el || el.matches(':disabled')) return
  const press = {
    id: e.pointerId,
    el,
    at: { x: e.clientX, y: e.clientY, t: e.timeStamp },
    touch: e.pointerType !== 'mouse',
    subject: selection()
  }
  down = press
  touched = el
  // A touch held longer than a tap can no longer count, so it stops holding the screen still.
  if (press.touch) {
    setTimeout(() => {
      if (down === press) release()
    }, LONGEST_TAP_MS)
  }
})

function lift(e: PointerEvent, cancelled: boolean): void {
  const start = down
  if (!start || e.pointerId !== start.id) return
  down = null
  touched = null
  // The finger that pressed a row in the list is off the glass (touchend follows): let go of its
  // hold too, so the press is counted against the list as it is now.
  if (!cancelled && start.touch && finger && start.el.contains(finger)) {
    finger = null
    fingerId = null
  }
  if (!cancelled) {
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest(TARGET)
    const up = { x: e.clientX, y: e.clientY, t: e.timeStamp }
    if (isDeliberatePress(start.at, up, { touch: start.touch, sameTarget: under === start.el })) {
      if (e.pointerType === 'touch') ghostUntil = e.timeStamp + GHOST_MS
      activate(start.el, start.touch, start.subject)
    }
  }
  release()
}

// A finger that lands in the scrolling area may be dragging the list, so it holds repaints back
// until that same finger lifts. One resting elsewhere holds nothing.
app.addEventListener(
  'touchstart',
  (e) => {
    const t = e.changedTouches[0]
    if (finger !== null || !t || !(e.target as Element | null)?.closest('.scroll')) return
    finger = e.target as Element
    fingerId = t.identifier
  },
  { passive: true }
)
function fingerUp(e: TouchEvent): void {
  if (![...e.changedTouches].some((t) => t.identifier === fingerId)) return
  finger = null
  fingerId = null
  if (dirty) render()
}
document.addEventListener('touchend', fingerUp, { passive: true })
document.addEventListener('touchcancel', fingerUp, { passive: true })
// The keys change their looks after the press has counted, not when the finger lands: by touch the
// legend can be a row shorter, and a list scrolled to its end would move out from under the finger.
function pointerEnd(e: PointerEvent, cancelled: boolean): void {
  lift(e, cancelled)
  if (e.pointerType === 'touch' || e.pointerType === 'pen') setInputMode('touch')
}
document.addEventListener('pointerup', (e) => pointerEnd(e, false))
document.addEventListener('pointercancel', (e) => pointerEnd(e, true))

// After a tap the browser sends the mouse events it makes up for old pages — mousedown, mouseup,
// click — at the same point. The tap has already acted and often changed the screen, so they would
// land on whatever is there now: seen with real touch events, a tap on `N` focused the editor's
// first field. They are swallowed before anything sees them, until the click that ends them. A
// touchend cannot cancel them: its element was replaced and the event never reaches the document.
const GHOST_MS = 800
let ghostUntil = 0
for (const type of ['mousedown', 'mouseup', 'click']) {
  window.addEventListener(
    type,
    (e) => {
      // Only the browser's own: a click the app itself makes (a form's Save) goes through.
      if (!e.isTrusted || e.timeStamp > ghostUntil) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (type === 'click') ghostUntil = 0
    },
    { capture: true }
  )
}

// A click with no pointer behind it (`detail` 0) is a button activated from the keyboard or by
// assistive technology. A pointer's own click follows the press handled above and is ignored.
app.addEventListener('click', (e) => {
  if (e.detail !== 0) return
  const el = (e.target as Element | null)?.closest<HTMLElement>(TARGET)
  if (el && !el.matches(':disabled')) activate(el, false)
})

// Keep focus where it is: a key button left focused would fire again on the next Enter, and a
// second press on a row must open the row, not select its text.
app.addEventListener('mousedown', (e) => {
  if ((e.target as Element | null)?.closest(TARGET)) e.preventDefault()
})

// A field that takes focus is brought to the middle of the scrolling area. GNOME's on-screen
// keyboard lies over the bottom of the screen rather than shrinking the window, so a field low in
// a form would otherwise be typed into blind.
app.addEventListener('focusin', (e) => {
  const field = (e.target as Element | null)?.closest('.editor input, .editor select')
  field?.scrollIntoView({ block: 'center' })
})

async function init(): Promise<void> {
  setRenderer(render)
  initWlan()
  initConfigure()
  render()
  // What this computer is missing, for the card on the start screen. A few PATH lookups in main.
  void initSetup()
  // Ethernet sets itself up behind the chooser. Everything it does on startup is a cheap read, and
  // doing it now means picking Ethernet shows a filled-in port rather than "waiting for a port…".
  await initEthernet()
}

init().catch((err) => {
  app.textContent = `Error on startup: ${String(err)}`
})
