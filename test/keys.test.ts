import { describe, it, expect } from 'vitest'
import { keyLabel, PAD_KEYS, renderHints, renderPad, splitLegend } from '../src/renderer/src/view'
import { isDeliberatePress, LONGEST_TAP_MS, TAP_SLOP_PX } from '../src/renderer/src/gesture'
import { pluginHints } from '../src/renderer/src/plugin-view'

describe('keyLabel', () => {
  it('names keys the way the keycaps show them', () => {
    expect(
      ['Escape', 'ArrowUp', 'ArrowRight', 'Backspace', ' ', 'm', '1', 'Enter'].map(keyLabel)
    ).toEqual(['Esc', '↑', '→', '⌫', 'Space', 'M', '1', 'Enter'])
  })
})

describe('splitLegend', () => {
  it('sends the navigation keys to the pad and keeps the rest, risky ones last', () => {
    const { pad, actions } = splitLegend([
      { keys: ['ArrowUp', 'ArrowDown'], label: 'select' },
      { keys: ['m'], label: 'roll MAC', risky: true },
      { keys: ['r'], label: 'rerun' },
      { keys: ['p', 'Escape'], label: 'close' },
      { keys: [], label: 'type to search' }
    ])
    expect(pad).toEqual({ ArrowUp: 'select', ArrowDown: 'select', Escape: 'close' })
    expect(actions.map((h) => [h.keys.join(), h.label])).toEqual([
      ['r', 'rerun'],
      ['p', 'close'],
      ['', 'type to search'],
      ['m', 'roll MAC']
    ])
  })
})

describe('renderPad', () => {
  it('draws all seven keys always, in one order; an unused one cannot be pressed', () => {
    const presses = (html: string): string[] =>
      [...html.matchAll(/data-press="([^"]+)"/g)].map((m) => m[1])
    const html = renderPad({ ArrowDown: 'select', Enter: 'open' })
    expect(html.match(/<button /g)).toHaveLength(7)
    expect(html.match(/ disabled/g)).toHaveLength(5)
    expect(presses(html)).toEqual(['ArrowDown', 'Enter'])
    expect(presses(renderPad(Object.fromEntries(PAD_KEYS.map((k) => [k, 'x']))))).toEqual([
      ...PAD_KEYS
    ])
  })
})

describe('renderHints', () => {
  it('draws a button per key, each pressing exactly its key, with the icon beside the keycap', () => {
    const html = renderHints([
      { keys: ['m'], label: 'roll MAC', icon: 'shuffle', risky: true },
      { keys: ['1', 'e'], label: 'ethernet' },
      { keys: [], label: 'type to search' }
    ])
    expect([...html.matchAll(/data-press="([^"]+)"/g)].map((m) => m[1])).toEqual(['m', '1', 'e'])
    expect(html).toContain('class="key risky"')
    expect(html).toContain('<span class="kc">M</span><svg')
    expect(html).toContain('<span class="keys text">type to search</span>')
  })

  it('marks only the entry whose key is waiting for a confirming press', () => {
    const hints = [
      { keys: ['c'], label: 'survey' },
      { keys: ['p', 'Escape'], label: 'close' }
    ]
    expect(renderHints(hints, 'c').match(/confirm/g)).toHaveLength(1)
    expect(renderHints(hints, 'Escape')).toContain('class="keys confirm"')
    expect(renderHints(hints)).not.toContain('confirm')
  })

  it('escapes labels and key values', () => {
    const html = renderHints([{ keys: ['<'], label: 'a <b> & c' }])
    expect(html).toContain('data-press="&lt;"')
    expect(html).toContain('a &lt;b&gt; &amp; c')
  })
})

describe('isDeliberatePress', () => {
  const at = (x: number, y: number, t: number): { x: number; y: number; t: number } => ({ x, y, t })
  const touch = { touch: true, sameTarget: true }

  it('takes a short, still tap that lifts on what it landed on', () => {
    expect(isDeliberatePress(at(0, 0, 0), at(6, 6, 200), touch)).toBe(true)
  })

  it('drops a slide off the button, a drift, and a resting thumb', () => {
    expect(isDeliberatePress(at(0, 0, 0), at(2, 0, 100), { ...touch, sameTarget: false })).toBe(
      false
    )
    expect(isDeliberatePress(at(0, 0, 0), at(TAP_SLOP_PX + 1, 0, 100), touch)).toBe(false)
    expect(isDeliberatePress(at(0, 0, 0), at(0, 0, LONGEST_TAP_MS + 1), touch)).toBe(false)
  })

  it('lets a mouse button be held as long as it is held', () => {
    expect(isDeliberatePress(at(0, 0, 0), at(0, 0, 5000), { touch: false, sameTarget: true })).toBe(
      true
    )
  })
})

describe('pluginHints', () => {
  it('maps the display text shipped plugins use to the keys a press would send', () => {
    expect(pluginHints([{ key: '↑↓', label: 'pick' }])).toEqual([
      { keys: ['ArrowUp', 'ArrowDown'], label: 'pick' }
    ])
    expect(pluginHints([{ key: '←→', label: 'port' }])[0].keys).toEqual(['ArrowLeft', 'ArrowRight'])
    expect(pluginHints([{ key: 'Esc', label: 'x' }])[0].keys).toEqual(['Escape'])
    expect(pluginHints([{ key: 'Enter', label: 'x' }])[0].keys).toEqual(['Enter'])
    expect(pluginHints([{ key: 'Space', label: 'x' }])[0].keys).toEqual([' '])
    expect(pluginHints([{ key: 'N', label: 'name' }])[0].keys).toEqual(['n'])
    expect(pluginHints([{ key: 'd', label: 'delete' }])[0].keys).toEqual(['d'])
    expect(pluginHints([{ key: '1', label: 'one' }])[0].keys).toEqual(['1'])
  })

  it('leaves what is not a key as text', () => {
    expect(pluginHints([{ key: 'any', label: 'counts' }])[0].keys).toEqual([])
    expect(pluginHints([{ key: '1-9', label: 'apply' }])[0].keys).toEqual([])
    expect(pluginHints([{ key: '', label: 'nothing' }])[0].keys).toEqual([])
  })
})
