// The shell around the modes: what they share, and the screen you pick between them on.
//
// Everything here is deliberately mode-agnostic. The Ethernet dashboard, the WLAN scanner and
// Configure mode all import from this file; this file imports none of them, so the dependency only
// ever points one way and main.ts is the single place that knows they all exist.

import { escapeHtml, keyLabel, renderHints, renderPad, splitLegend } from './view'
import type { Hint } from './view'

export const app = document.getElementById('app') as HTMLElement
export const APP_VERSION = __APP_VERSION__

/**
 * Ethernet is everything the tool did before; WLAN scans the air; Configure runs a plugin that
 * sets something up through the port. The chooser is the way in.
 */
export type Mode = 'chooser' | 'ethernet' | 'wlan' | 'configure'

let mode: Mode = 'chooser'

export function getMode(): Mode {
  return mode
}

export function setMode(next: Mode): void {
  mode = next
}

// --- How the screen is being used ---
// By touch or by keyboard, whichever was used last. The buttons are the same size either way; CSS
// shows an icon on each by touch and the keycap by keyboard, from `data-input` on the root, so a
// switch repaints nothing and moves nothing. A machine with a touch screen starts in touch mode
// until the first real keystroke.
export type InputMode = 'touch' | 'keys'

export function setInputMode(mode: InputMode): void {
  document.documentElement.dataset.input = mode
}

setInputMode(navigator.maxTouchPoints > 0 ? 'touch' : 'keys')

// Whether the keystroke being handled came from a tap. A tap is turned into a synthetic keydown, so
// the handlers cannot tell by themselves; main.ts raises this around the dispatch. The modes read it
// where a tap must be held to more than a key: a key on a dongle acts at once for one-handed work at
// a rack, a tap asks first, because a stray tap on a tablet is easier than a stray keystroke.
let tapping = false

export function setTapping(value: boolean): void {
  tapping = value
}

export function isTap(): boolean {
  return tapping
}

// --- The notice bar ---
// One slot carrying both results and questions. Sticky in CSS on purpose: the window scrolls past a
// static one, and a confirmation you cannot see is worse than none — the first press looks like it
// did nothing, so you press again, and that is the press that acts.
let notice: string | null = null

export function getNotice(): string | null {
  return notice
}

/**
 * Replace what the bar says. A question still waiting is withdrawn with its text: a background
 * event writing over it must not leave the answer armed beside words that no longer ask anything.
 * A key handler has already consumed its question by the time it writes, so only those background
 * writes withdraw one.
 */
export function setNotice(value: string | null): void {
  notice = value
  pendingAction = null
}

// --- Pending confirmations ---
export interface PendingAction {
  key: string
  device: string
  /** What the second press does, for the answer button in the notice bar. */
  verb: string
  /** When the question was asked (`performance.now()`), so a bounce cannot answer it. */
  askedAt: number
}

/**
 * The least time between a question and the press that answers it. A finger bouncing on a touch
 * screen, or a double tap meant as one, lands well inside it; a person who has read the question
 * does not.
 */
export const CONFIRM_FLOOR_MS = 400

let pendingAction: PendingAction | null = null

export function getPending(): PendingAction | null {
  return pendingAction
}

export function setPending(value: PendingAction | null): void {
  pendingAction = value
}

/**
 * Take whatever confirmation was outstanding and clear it in one step.
 *
 * Called once per keystroke before anything is dispatched, so only the very next press of the same
 * key can confirm and anything in between cancels. Deliberately not on a timer — self-clearing
 * notices are a separate open question.
 */
export function consumePending(): PendingAction | null {
  const previous = pendingAction
  pendingAction = null
  return previous
}

// --- Re-render hook ---
// main.ts owns the actual render() because only it knows which mode is on screen. The modes reach
// it through here rather than importing main.ts, which would close the dependency cycle.
let renderer: () => void = () => {}

export function setRenderer(fn: () => void): void {
  renderer = fn
}

export function requestRender(): void {
  renderer()
}

// While a form is open the screen must not be repainted, or a background event would wipe what is
// being typed. Background flows keep updating data in memory; the next render shows it.
let suspended = false

export function setRenderSuspended(value: boolean): void {
  suspended = value
}

export function isRenderSuspended(): boolean {
  return suspended
}

/**
 * Ask once, act on the next press of the same key. Returns true when the caller should go ahead.
 *
 * `pending` is whatever was outstanding when this keystroke arrived. The message doubles as the
 * explanation of what is about to happen, which is why the expensive actions use this instead of
 * standing paragraphs of hint text nobody reads twice.
 */
export function confirmStep(
  key: string,
  device: string,
  message: string,
  pending: PendingAction | null,
  verb = 'start'
): boolean {
  if (pending && pending.key === key && pending.device === device) return true
  pendingAction = { key, device, verb, askedAt: performance.now() }
  // Asked by a tap, the answer is the button beside the question, so that is what it names.
  notice = tapping
    ? `${message} Tap ${verb} to go ahead.`
    : `${message} Press ${keyLabel(key)} again to ${verb}.`
  requestRender()
  return false
}

/**
 * Whether this keystroke must be dropped because a question is waiting and it cannot be the
 * answer: a held key's auto-repeat is never a second press, and the same key again inside
 * `CONFIRM_FLOOR_MS` is a bounce or a double tap. Dropped rather than handled, so the question
 * stays up for the press that means it. Nothing is dropped while no question is pending, so a held
 * arrow still scrolls a list.
 */
export function isEarlyAnswer(e: KeyboardEvent): boolean {
  const p = pendingAction
  if (!p) return false
  if (e.repeat) return true
  const same =
    p.key.toLowerCase() === e.key.toLowerCase() || (p.key === 'Backspace' && e.key === 'Delete')
  return same && performance.now() - p.askedAt < CONFIRM_FLOOR_MS
}

/**
 * One screen, in the parts the shell puts in fixed places.
 *
 * Only `body` scrolls. The topbar, the notice and the status line stay at the top, the screen's
 * own keys stay at the bottom, and the navigation keys (arrows, Enter, Esc, Tab) sit in a pad of
 * their own at the side, the same on every screen: a legend nobody can see is a legend nobody reads,
 * and a button that moves between screens is one nobody can find by feel.
 */
export interface ModeView {
  /**
   * Identifies the screen. The scroll position is carried across renders of the same one — push
   * updates arrive about once a second while scanning — and reset when it changes, so opening a
   * different screen starts at the top rather than halfway down.
   */
  key: string
  busy?: boolean
  status?: string
  body: string
  /**
   * The key legend. Data rather than markup, because every entry is also the button for its key;
   * the shell sends the navigation keys to the pad and the rest to the row at the bottom.
   */
  footer: Hint[]
}

/**
 * A legend anywhere on a screen: the footer, or a line inside a card. Drawn here rather than by the
 * modes so the one key waiting for a confirming press is marked wherever it appears.
 */
export function hints(list: Hint[]): string {
  return renderHints(list, pendingAction?.key)
}

/**
 * A form's legend. Save and Cancel are also buttons at the foot of the form, but on a short screen
 * those sit below the edge — under an on-screen keyboard, too — so the legend, always in view,
 * carries both. `Enter` outside a field reaches the form's key handler, which presses its Save.
 */
export const FORM_FOOTER: Hint[] = [
  { keys: ['Enter'], label: 'save' },
  { keys: ['Escape'], label: 'cancel' }
]

/**
 * Save the form on screen from a key that did not come from one of its fields (a field saves on
 * Enter itself and marks the event handled). Both forms draw their Save as `#f-save`.
 */
export function saveFormFromKey(e: KeyboardEvent): void {
  if (e.key !== 'Enter' || e.defaultPrevented || e.repeat) return
  // Enter on one of the form's own controls is that control's: on Cancel it cancels, on the mode
  // list it opens the list. Only an Enter from outside the form — the legend — saves.
  if (e.target instanceof Element && e.target.closest('.editor')) return
  document.getElementById('f-save')?.click()
  e.preventDefault()
}

export function renderShell(view: ModeView): string {
  const { pad, actions } = splitLegend(view.footer)
  return `
    <div class="main">
      ${renderTopbar(view.busy)}
      ${renderNotice()}
      ${view.status ?? ''}
      <div class="scroll" data-view="${escapeHtml(view.key)}">${view.body}</div>
    </div>
    <footer class="hint">${hints(actions)}</footer>
    <nav class="pad" aria-label="Navigation">${renderPad(pad, pendingAction?.key)}</nav>`
}

export function renderTopbar(busy = false): string {
  const spinner = busy ? '<span class="spin">⟳</span>' : ''
  const where =
    mode === 'ethernet'
      ? 'Ethernet'
      : mode === 'wlan'
        ? 'Wi-Fi'
        : mode === 'configure'
          ? 'Configure'
          : ''
  const tag = where ? `<span class="mode-tag">${where}</span>` : ''
  return `<header class="topbar"><h1>magiceth</h1>${tag}<span class="ver">v${APP_VERSION}</span>${spinner}</header>`
}

/**
 * A question in the notice bar carries its answer as a button next to it, the same amber key the
 * legend marks. Only the button answers: the bar itself is where people read, and a tap there to
 * look closer or to wave it away must not be a yes.
 */
export function renderNotice(): string {
  if (!notice) return ''
  if (!pendingAction) return `<div class="notice">${escapeHtml(notice)}</div>`
  const answer = renderHints(
    [{ keys: [pendingAction.key], label: pendingAction.verb }],
    pendingAction.key
  )
  return `<div class="notice confirm"><span>${escapeHtml(notice)}</span> ${answer}</div>`
}

/**
 * The first screen. Three jobs, and the tool does them differently enough that mixing them on
 * one screen would cost the glanceability the whole thing is built around. Each card is the key
 * it names, so a tap on it is that key. `extra` is the setup card main.ts hangs under them while
 * something on this computer needs installing, and its keys.
 */
export function renderChooser(extra: { card: string; legend: Hint[]; busy?: boolean }): string {
  return renderShell({
    key: 'chooser',
    busy: extra.busy,
    footer: [
      { keys: ['1', 'e'], label: 'ethernet', icon: 'ethernet' },
      { keys: ['2', 'w'], label: 'wi-fi', icon: 'wifi' },
      { keys: ['3', 'c'], label: 'configure', icon: 'settings' },
      { keys: ['Tab'], label: 'ethernet' },
      ...extra.legend
    ],
    body: `
    <section class="chooser">
      <div class="mode-card" data-press="1">
        <span class="mode-key">1</span>
        <h2>Ethernet</h2>
        <p>A wired port through a USB dongle — IP, DHCP, gateway, DNS, ping, throughput and the VLANs on the wire.</p>
      </div>
      <div class="mode-card" data-press="2">
        <span class="mode-key">2</span>
        <h2>Wi-Fi</h2>
        <p>The air around you — every network, the access points behind it, their channels, width, load and signal.</p>
      </div>
      <div class="mode-card" data-press="3">
        <span class="mode-key">3</span>
        <h2>Configure</h2>
        <p>Set a device up through the port — adopt a UniFi switch to a remote controller, or run a plugin of your own.</p>
      </div>${extra.card}
    </section>`
  })
}
