// Configure mode — a chooser of plugins, and the screen of whichever one is active.
//
// The renderer knows nothing about any plugin. It draws the view the main process pushes, sends
// every key back, and takes over only for a form, where typed input must survive background
// events the same way the profile editor's does. Esc leaves and unloads the plugin, after a
// second press when the plugin says something is running.

import type { Adapter } from '../../shared/types'
import type { Block, PluginManifest, PluginScreen } from '../../shared/plugin'
import { pickSelected } from '../../shared/adapter'
import { escapeHtml } from './view'
import type { Hint } from './view'
import {
  app,
  confirmStep,
  consumePending,
  FORM_FOOTER,
  saveFormFromKey,
  renderShell,
  requestRender,
  setMode,
  setNotice,
  setRenderSuspended
} from './shell'
import { pluginHints, renderBlocks } from './plugin-view'

type FormBlock = Extract<Block, { kind: 'form' }>

let adapters: Adapter[] = []
let selected = 0
let plugins: PluginManifest[] = []
let pluginSel = 0
// Typed in the chooser; narrows the list. Esc clears it before it leaves the mode.
let pluginFilter = ''
let screen: PluginScreen | null = null
let activating = false
let formOpen: { id: string; error?: string } | null = null

const LEAVE_EXPLAINER = 'Leaving closes the plugin and stops what it is running.'

function currentDevice(): string | undefined {
  return adapters[selected]?.device
}

// --- The chooser ---

function portLine(): string {
  if (adapters.length === 0)
    return `<div class="selector"><span class="selector-hint">waiting for a port…</span></div>`
  const chips = adapters
    .map((d, i) => {
      const model = d.chipset ? d.chipset.chipset : d.portName || 'USB Ethernet'
      return `<span class="chip${i === selected ? ' active' : ''}" data-key="${escapeHtml(d.device)}">${escapeHtml(d.device)}<span class="chip-model">&nbsp;· ${escapeHtml(model)}</span></span>`
    })
    .join('')
  // `data-step` tells a tap on a chip which keys walk this strip (main.ts); the others use ↑↓. The
  // keys themselves are the pad's ← →.
  return `<div class="selector" data-step="ArrowLeft ArrowRight">${chips}</div>`
}

/** The plugins the chooser shows: all of them, or those matching what was typed. */
function visiblePlugins(): PluginManifest[] {
  const q = pluginFilter.trim().toLowerCase()
  if (!q) return plugins
  return plugins.filter((m) =>
    [m.title, m.id, m.description, m.author ?? ''].some((s) => s.toLowerCase().includes(q))
  )
}

function pluginRows(list: PluginManifest[]): string {
  return list
    .map((m, i) => {
      // Every row says where the plugin comes from: a pill for the ones shipped with the app, the
      // folder for a user's own, and the author when the manifest names one.
      const sub = m.problem ?? m.description
      const where = m.origin === 'user' ? ` · ${m.dir}` : ''
      const by = m.author ? ` · by ${m.author}` : ''
      const pill = m.origin === 'built-in' ? '<span class="pill">built in</span>' : ''
      return `<li class="profile${i === pluginSel ? ' sel' : ''}${m.problem ? ' muted' : ''}" data-key="${escapeHtml(m.id)}">
        <span class="pi">${i + 1}</span>
        <span class="pn">${escapeHtml(m.title)}${pill}<br><span class="sub-line">${escapeHtml(sub + where + by)}</span></span>
        <span class="pd">${escapeHtml(m.version)}</span>
      </li>`
    })
    .join('')
}

function renderChooser(): string {
  const list = visiblePlugins()
  const search = !pluginFilter
    ? ''
    : list.length === 0
      ? `<p class="status-msg">No plugin matches "${escapeHtml(pluginFilter)}".</p>`
      : `<p class="status-msg">Search: ${escapeHtml(pluginFilter)}</p>`
  return renderShell({
    key: 'configure:chooser',
    busy: activating,
    status: portLine(),
    footer: [
      { keys: ['ArrowUp', 'ArrowDown'], label: 'select' },
      { keys: ['Enter'], label: 'open' },
      { keys: ['ArrowLeft', 'ArrowRight'], label: 'port' },
      { keys: [], label: 'type to search' },
      ...(pluginFilter ? [{ keys: ['Backspace'], label: 'erase', icon: 'close' as const }] : []),
      { keys: ['Escape'], label: pluginFilter ? 'clear' : 'back' },
      { keys: ['Tab'], label: 'ethernet' }
    ],
    body: `<section class="panel-card">
      ${search}
      <ul class="profiles">${pluginRows(list)}</ul>
      <p class="notes">Your own plugins go in Documents/magiceth/plugins — see docs/PLUGINS.md.</p>
    </section>`
  })
}

// --- The active plugin ---

function statusLine(s: PluginScreen): string {
  const parts = [s.title, s.device, s.view.status].filter(Boolean) as string[]
  return `<div class="selector"><span class="selector-hint">${parts.map(escapeHtml).join(' · ')}</span></div>`
}

function renderActive(s: PluginScreen): string {
  const keys: Hint[] = [
    ...pluginHints(s.view.keys),
    { keys: ['Escape'], label: 'leave' },
    { keys: ['Tab'], label: 'ethernet' }
  ]
  return renderShell({
    key: `configure:${s.pluginId}`,
    busy: s.view.busy,
    status: statusLine(s),
    footer: keys,
    body: `<section class="panel-card">${renderBlocks(s.view.blocks)}</section>`
  })
}

export function renderConfigure(): string {
  return screen ? renderActive(screen) : renderChooser()
}

// --- Forms ---

function fieldId(i: number): string {
  return `pf-${i}`
}

function drawForm(s: PluginScreen, block: FormBlock): void {
  const fields = block.fields
    .map(
      (f, i) =>
        `<label class="fld">${escapeHtml(f.label)}<input id="${fieldId(i)}" data-key="${escapeHtml(f.key)}" type="text" value="${escapeHtml(f.value ?? '')}" placeholder="${escapeHtml(f.hint ?? '')}" /></label>`
    )
    .join('')
  app.innerHTML = renderShell({
    key: `configure:${s.pluginId}:form:${block.id}`,
    status: statusLine(s),
    footer: FORM_FOOTER,
    body: `<section class="editor">
      <div class="section-title">${escapeHtml(block.title)}</div>
      ${fields}
      <p id="f-error" class="form-error">${escapeHtml(block.error ?? '')}</p>
      <div class="form-actions">
        <button id="f-save" class="btn primary">Save</button>
        <button id="f-cancel" class="btn">Cancel</button>
      </div>
    </section>`
  })
  // One submit at a time: a double tap on Save must not reach the plugin twice.
  let sending = false
  const submit = (): void => {
    if (sending) return
    const values: Record<string, string> = {}
    for (const input of app.querySelectorAll<HTMLInputElement>('input[data-key]')) {
      values[input.dataset.key ?? ''] = input.value
    }
    sending = true
    void window.api.submitPluginForm(block.id, values).finally(() => {
      sending = false
    })
  }
  ;(document.getElementById('f-save') as HTMLElement).addEventListener('click', submit)
  ;(document.getElementById('f-cancel') as HTMLElement).addEventListener('click', () =>
    cancelForm()
  )
  // Enter in any field saves: macOS does not move keyboard focus onto buttons, so without this
  // the form could only be submitted with the mouse.
  for (const input of app.querySelectorAll<HTMLInputElement>('input[data-key]')) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        submit()
      }
    })
  }
  ;(document.getElementById(fieldId(0)) as HTMLInputElement | null)?.focus()
}

function openForm(s: PluginScreen, block: FormBlock): void {
  formOpen = { id: block.id, error: block.error }
  setRenderSuspended(true)
  drawForm(s, block)
}

function closeForm(): void {
  if (!formOpen) return
  formOpen = null
  setRenderSuspended(false)
}

/** The plugin owns the form's state, so cancelling is a key it handles: it drops the form and re-renders. */
function cancelForm(): void {
  void window.api.sendPluginKey({
    key: 'Escape',
    shift: false,
    alt: false,
    ctrl: false,
    meta: false
  })
}

// --- Screens arriving from main ---

function applyScreen(next: PluginScreen): void {
  // A late push after leaving must not resurrect the plugin's screen.
  if (screen === null && !activating) return
  screen = next
  const form = next.view.blocks.find((b): b is FormBlock => b.kind === 'form')
  if (form) {
    // Redraw only when there is something new for the form: first open, or a validation error.
    // Anything else would wipe what is being typed.
    if (!formOpen || formOpen.id !== form.id || formOpen.error !== form.error) openForm(next, form)
  } else {
    closeForm()
  }
  requestRender()
}

async function activate(): Promise<void> {
  const m = visiblePlugins()[pluginSel]
  const device = currentDevice()
  if (!m || activating) return
  if (m.problem) {
    setNotice(m.problem)
    requestRender()
    return
  }
  if (!device) {
    setNotice('No port to run it on — plug in a dongle first.')
    requestRender()
    return
  }
  activating = true
  setNotice(null)
  requestRender()
  try {
    const result = await window.api.activatePlugin(m.id, device)
    if (result.ok) applyScreen(result.screen)
    else setNotice(result.message)
  } catch (err) {
    setNotice(`Could not start ${m.title}: ${String(err)}`)
  } finally {
    activating = false
    requestRender()
  }
}

async function leaveActive(): Promise<void> {
  screen = null
  closeForm()
  requestRender()
  try {
    await window.api.deactivatePlugin()
  } catch (err) {
    console.error('deactivating the plugin failed', err)
  }
  await refreshPlugins()
}

async function refreshPlugins(): Promise<void> {
  try {
    plugins = await window.api.listPlugins()
  } catch (err) {
    console.error('listing plugins failed', err)
    plugins = []
  }
  pluginSel = Math.min(pluginSel, Math.max(0, visiblePlugins().length - 1))
  requestRender()
}

function onAdapters(next: Adapter[]): void {
  const previous = adapters
  adapters = next
  selected = pickSelected(previous, next, previous[selected]?.device)
  if (screen && !next.some((a) => a.device === screen?.device)) {
    setNotice(`${screen.device} went away — the plugin was closed.`)
    void leaveActive()
    return
  }
  requestRender()
}

// --- Keys ---

/** Whether Tab may switch modes right now: yes unless the plugin is running something, then on the second press. */
export function configureAllowsLeaving(): boolean {
  if (!screen?.running) return true
  const pending = consumePending()
  return confirmStep('Tab', screen.device, LEAVE_EXPLAINER, pending, 'switch')
}

export function handleConfigureKey(e: KeyboardEvent): void {
  if (formOpen) {
    if (e.key === 'Escape') {
      cancelForm()
      e.preventDefault()
    } else saveFormFromKey(e)
    return
  }
  const pending = consumePending()
  if (pending) {
    setNotice(null)
    requestRender()
  }

  if (screen) {
    if (e.key === 'Escape') {
      if (
        !screen.running ||
        confirmStep('Escape', screen.device, LEAVE_EXPLAINER, pending, 'leave')
      ) {
        void leaveActive()
      }
    } else if (!activating) {
      void window.api.sendPluginKey({
        key: e.key,
        shift: e.shiftKey,
        alt: e.altKey,
        ctrl: e.ctrlKey,
        meta: e.metaKey
      })
    }
    e.preventDefault()
    return
  }

  const n = visiblePlugins().length
  if (e.key === 'ArrowDown') {
    if (n > 0) pluginSel = (pluginSel + 1) % n
  } else if (e.key === 'ArrowUp') {
    if (n > 0) pluginSel = (pluginSel - 1 + n) % n
  } else if (e.key === 'ArrowRight') {
    if (adapters.length > 0) selected = (selected + 1) % adapters.length
  } else if (e.key === 'ArrowLeft') {
    if (adapters.length > 0) selected = (selected - 1 + adapters.length) % adapters.length
  } else if (e.key === 'Enter') {
    void activate()
  } else if (e.key === 'Escape') {
    if (pluginFilter) {
      pluginFilter = ''
      pluginSel = 0
    } else {
      setMode('chooser')
    }
  } else if (e.key === 'Backspace') {
    pluginFilter = pluginFilter.slice(0, -1)
    pluginSel = 0
  } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    // Type to search. Letters and digits are free here: the mode shortcuts apply on the mode
    // chooser only.
    pluginFilter += e.key
    pluginSel = 0
  } else {
    return
  }
  requestRender()
  e.preventDefault()
}

/** Leaving the mode closes the plugin: whatever it runs belongs to the screen it was started from. */
export function leaveConfigure(): void {
  if (screen) void leaveActive()
}

/** Entering re-reads the folders, so a plugin dropped in since last time is already in the list. */
export function enterConfigure(): void {
  pluginFilter = ''
  void refreshPlugins()
  void window.api
    .listAdapters()
    .then((list) => onAdapters(list))
    .catch(() => undefined)
}

export function initConfigure(): void {
  window.api.onAdaptersChanged(onAdapters)
  window.api.onPluginView(applyScreen)
}
