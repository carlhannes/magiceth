// Pure view helpers shared by every mode.
//
// No state, no DOM: a string goes in and a string comes out. That is what lets the
// Ethernet dashboard and the WLAN scanner draw identical-looking rows without either one importing
// the other, and it keeps the only widely-used code in the renderer trivially reviewable.

import { iconSvg } from './icons'
import type { IconName } from './icons'

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string
  )
}

/** The universal key/value line. `label` is a trusted literal; `value` is always escaped. */
export function row(label: string, value: string, cls = ''): string {
  return `<div class="row"><span class="dot ${cls}"></span><span class="label">${label}</span><span class="val">${escapeHtml(value)}</span></div>`
}

/** A row carrying a second, muted line under its value — the shape the lists already use. */
export function rowWithSub(label: string, value: string, sub: string, cls = ''): string {
  return `<div class="row"><span class="dot ${cls}"></span><span class="label">${label}</span><span class="val">${escapeHtml(value)}<br><span class="sub-line">${escapeHtml(sub)}</span></span></div>`
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * One entry of a key legend: the keys that do it, as real `KeyboardEvent.key` values, and what it
 * does. Every key is drawn as a button, so a legend entry is also the touch control for that key —
 * which is why the keys must be the ones the handlers compare against (lower-case letters,
 * `Escape`, `ArrowDown`…) and never display text. An entry with no keys is plain text.
 *
 * `icon` is what the button shows when the screen is being used by touch; the keycap is shown
 * beside it, smaller, and takes over again at the first keystroke. `risky` marks an entry that
 * changes the network or deletes something: it is drawn last in the row, set apart, so the harmless
 * keys are not its neighbours.
 */
export interface Hint {
  keys: string[]
  label: string
  icon?: IconName
  risky?: boolean
}

const KEY_NAMES: Record<string, string> = {
  Escape: 'Esc',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Backspace: '⌫',
  ' ': 'Space'
}

/** The keycap text for a key value: `Esc`, `↑`, `⌫`, `M`; `Enter` and `Tab` as they are. */
export function keyLabel(key: string): string {
  return KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key)
}

/**
 * The navigation keys. They have a pad of their own that sits in the same place on every screen,
 * whatever the screen is, so a thumb learns where "down" and "back" are once.
 */
export const PAD_KEYS = [
  'Escape',
  'ArrowUp',
  'Tab',
  'ArrowLeft',
  'ArrowDown',
  'ArrowRight',
  'Enter'
] as const
export type PadKey = (typeof PAD_KEYS)[number]

const PAD_ICONS: Record<PadKey, IconName> = {
  Escape: 'back',
  ArrowUp: 'up',
  Tab: 'next',
  ArrowLeft: 'left',
  ArrowDown: 'down',
  ArrowRight: 'right',
  Enter: 'enter'
}

function isPadKey(key: string): key is PadKey {
  return (PAD_KEYS as readonly string[]).includes(key)
}

/** A legend in drawing order: the screen's order, with the risky entries moved to the end. */
export function orderLegend(hints: Hint[]): Hint[] {
  return [...hints.filter((h) => !h.risky), ...hints.filter((h) => h.risky)]
}

/**
 * A screen's legend in two parts: what its pad keys do (a label per key; a key the screen does not
 * use is absent and drawn dimmed), and the rest, its own actions. An entry that names a pad key and
 * an action key both (`P`/`Esc` close) lends its label to the pad and stays in the row with the
 * action key. The row keeps the screen's order, with the risky entries moved to the end.
 */
export function splitLegend(hints: Hint[]): {
  pad: Partial<Record<PadKey, string>>
  actions: Hint[]
} {
  const pad: Partial<Record<PadKey, string>> = {}
  const actions: Hint[] = []
  for (const h of hints) {
    for (const k of h.keys) if (isPadKey(k) && pad[k] === undefined) pad[k] = h.label
    const rest = h.keys.filter((k) => !isPadKey(k))
    if (rest.length > 0 || h.keys.length === 0) actions.push({ ...h, keys: rest })
  }
  return { pad, actions: orderLegend(actions) }
}

/**
 * The face of a key button. The keycap text always takes its place in the layout, so a button is
 * the same size whichever of the two faces CSS shows: by touch the icon, with the key as a small
 * badge; by keyboard the keycap. A key without an icon shows its keycap either way.
 */
function cap(key: string, icon?: IconName): string {
  const text = escapeHtml(keyLabel(key))
  if (!icon) return `<b class="cap"><span class="kc">${text}</span></b>`
  // An arrow's icon is its keycap; a badge would say it twice.
  const badge = key.startsWith('Arrow') ? '' : `<span class="kb">${text}</span>`
  return `<b class="cap has-icon"><span class="kc">${text}</span>${iconSvg(icon)}${badge}</b>`
}

/**
 * A legend as buttons. One key: the face and the label share a button, so the whole entry is the
 * target. Several keys (`1`/`E`): one button per key with the label after them. The entry whose key
 * is waiting for a confirming second press is marked, so the question in the notice bar and the
 * key that asked look alike. main.ts turns a press on `data-press` into that key.
 */
export function renderHints(hints: Hint[], pendingKey?: string): string {
  return hints
    .map((h) => {
      const confirm = pendingKey !== undefined && h.keys.includes(pendingKey) ? ' confirm' : ''
      const risky = h.risky ? ' risky' : ''
      const label = escapeHtml(h.label)
      if (h.keys.length === 0) return `<span class="keys text">${label}</span>`
      const press = (k: string): string => `data-press="${escapeHtml(k)}"`
      if (h.keys.length === 1) {
        const k = h.keys[0]
        return `<button type="button" class="key${confirm}${risky}" ${press(k)}>${cap(k, h.icon)}<span class="lbl">${label}</span></button>`
      }
      const buttons = h.keys
        .map((k) => `<button type="button" class="key" ${press(k)}>${cap(k, h.icon)}</button>`)
        .join('')
      return `<span class="keys${confirm}${risky}">${buttons}<span class="lbl">${label}</span></span>`
    })
    .join(' ')
}

/**
 * The navigation pad: every pad key, always, in the same grid. A key the screen does not use is a
 * disabled button with no `data-press`, so it keeps its place and nothing can fire from it.
 */
export function renderPad(pad: Partial<Record<PadKey, string>>, pendingKey?: string): string {
  return PAD_KEYS.map((k) => {
    const label = pad[k]
    const slot = ` pad-${k.toLowerCase()}`
    if (label === undefined) {
      return `<button type="button" class="key pad-key${slot}" disabled aria-disabled="true">${cap(k, PAD_ICONS[k])}<span class="lbl"></span></button>`
    }
    const confirm = pendingKey === k ? ' confirm' : ''
    return `<button type="button" class="key pad-key${slot}${confirm}" data-press="${escapeHtml(k)}">${cap(k, PAD_ICONS[k])}<span class="lbl">${escapeHtml(label)}</span></button>`
  }).join('')
}

export function speedText(mbps?: number): string {
  if (!mbps) return '—'
  return mbps >= 1000 ? `${mbps / 1000} Gbit/s` : `${mbps} Mbit/s`
}
