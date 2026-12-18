# Architecture

`magiceth` is an Electron GUI that acts as a thin **shell around the operating system's own
network commands**. There is no background service and no custom driver. Traffic only leaves the
machine because a test put it there: the automatic ones (ping/DNS) stay on the local link and its
gateway, and the one that reaches a third party — the speed test, which transfers filler bytes to
`speed.cloudflare.com` — runs only on a keypress. The design goals are KISS, low risk, and code
that can still be understood long afterwards.

## Process model

Electron provides three contexts; we keep a strict separation of responsibilities between them:

| Context         | Source                 | Responsibility                                                      |
| --------------- | ---------------------- | ------------------------------------------------------------------- |
| **Main** (Node) | `src/main/`            | Runs OS commands, parses output, all business logic. Registers IPC. |
| **Preload**     | `src/preload/index.ts` | Exposes a small, typed API on `window.api` via `contextBridge`.     |
| **Renderer**    | `src/renderer/`        | One-handed single-screen dashboard (vanilla TS). No Node access.    |
| **Shared**      | `src/shared/`          | Pure types and helpers used by multiple contexts.                   |

Security settings (in `src/main/index.ts`): `contextIsolation: true`, `nodeIntegration: false`,
`sandbox: false` (required for the preload's `contextBridge`), plus a CSP in `index.html`. The
renderer therefore can **never** reach Node/Electron directly — only the methods on `window.api`.

## Directory structure

```
src/
  main/
    index.ts               # app lifecycle, windows, IPC registration, hotplug poll
    util/run-command.ts    # run()/runJson() — shared command helper (execFile, no shell)
    util/tools.ts          # toolPath(): is a tool installed — a PATH lookup, never a probe run
    util/scratch.ts        # the per-user scratch directory the elevated scripts write into
    privilege.ts           # elevation: runElevatedShell/runElevatedPlan (osascript / sudo -n or pkexec / UAC), the Linux admin rule
    platform/
      index.ts             # PlatformOps interface + getPlatform()
      darwin.ts            # macOS implementation (+ pure parsers)
      linux.ts             # Linux implementation (+ pure parsers)
      win32.ts             # Windows implementation (+ pure parsers)
      iw.ts                # pure: `iw scan dump` text → beacon facts (Linux), the elevated scan loop, and the listening script
      nm.ts                # pure: NetworkManager's view of a port, and a profile applied through it (Linux)
      wifi-helper.ts       # pure: the JSON both Wi-Fi helpers (macOS, Windows) print
    capabilities/
      adapters.ts          # dongle list + chipset lookup
      diagnostics.ts       # orchestrates netinfo + probes
      probe.ts             # bound pings + DNS test (+ ping parser)
      survey.ts            # port survey: VLAN tags off the wire + LLDP/CDP, capture + parsers
      speedtest.ts           # manual throughput test: curl transfers, Node counts the bytes
      reconfig.ts          # MAC rolling + profile application + undo
      profiles.ts          # fs/electron glue for profile storage
      profiles-core.ts     # pure profile operations (upsert/remove/…)
      setup.ts             # the start screen's setup card: missing tools, the Linux admin rule, installing them
      setup-core.ts        # pure: which package manager, and the unattended install command
    plugins/
      loader.ts            # Configure mode: find plugin folders, run at most one, forward keys, unload
      manifest.ts          # pure: a plugin folder's package.json → PluginManifest
      host.ts              # what a plugin is handed: port, log, storage, run(), a DHCP server
      storage.ts           # fs/electron glue: one JSON file per plugin in userData
      dhcp/
        codec.ts           # pure: DHCP packets to and from bytes
        lease.ts           # pure: what to answer, if anything (the office-LAN rules live here)
        subnet.ts          # pure: a private /24 that clashes with nothing local
        server.ts          # the socket: 0.0.0.0:67, replies to the link's broadcast
        session.ts         # one session: the elevated address hold, then the server, then teardown
    util/app-paths.ts      # the Documents/magiceth folder, shared by recordings and user plugins
      wifiscan.ts          # WLAN mode: the active scan + recording loop; the OS half is in platform/
      wifi-model.ts        # pure: group APs by SSID, fold into tracks, channel load and blocks
      monitor/             # listening to the air (Linux): everything between the capture file and the sightings
        pcap.ts            # pure: an incrementally fed pcap byte stream → records
        radiotap.ts        # pure: the radio's header on each frame: frequency, signal, check-sequence flags
        dot11.ts           # pure: one frame → what is kept (beacons, deauths, a data frame's AP and retry flag)
        plan.ts            # pure: which channels to visit, and where to hold the radio for one access point
        model.ts           # pure: frames → sightings, air per channel and per AP; the hop journal's dwell counts
        session.ts         # one session: the elevated script, the two files it writes, the stop file (no Electron)
      ie80211.ts           # pure: decode 802.11 beacon information elements
      oui.ts               # pure: who made this radio, from the IEEE registries
      recordings.ts        # fs/electron glue for saved recordings (+ reveal in the file manager)
      recordings-core.ts   # pure: the recording CSV, written and read back
  plugins/
    unifi-adopt/           # the built-in Configure plugin: package.json + index.ts + its own modules
  preload/index.ts
  renderer/
    index.html
    src/main.ts            # entry: mounts, dispatches render + keys by mode, turns presses into keys
    src/gesture.ts         # pure: when a press on a button or row counts as meant
    src/icons.ts           # the key buttons' icons (Lucide path data, ISC) by the app's own names
    src/shell.ts           # mode chooser, notice bar, pending confirmations, render hook
    src/view.ts            # pure formatters shared by every mode (row, clock, escapeHtml…), the key legend and pad
    src/ethernet.ts        # Ethernet mode: the port dashboard + profile editor
    src/wlan.ts            # WLAN mode: network list, AP list, AP detail, recording
    src/configure.ts       # Configure mode: the plugin chooser and the active plugin's screen
    src/setup.ts           # the start screen's setup card and its two keys
    src/plugin-view.ts     # pure: a plugin's view blocks → HTML
    src/styles.css
    src/env.d.ts
resources/wifi-helper/     # the macOS helper .app (Swift + Info.plist) and the Windows helper (.ps1)
  shared/
    types.ts               # shared types + the MagicethApi contract
    mac.ts                 # MAC helpers (normalize, randomize locally-administered)
    net.ts                 # cidr<->netmask, isValidIpv4
    adapter.ts             # sortAdapters / pickSelected (pure, used by main + renderer)
    profile.ts             # validateProfileDraft (shared by renderer + tests)
    plugin.ts              # the plugin contract: manifest, view blocks, PluginHost, PluginInstance
resources/chipsets.json    # VID:PID -> chipset (single source of truth, bundled in at build)
test/                      # vitest — pure parsers/functions
examples/plugins/hello/    # the plugin the docs tell people to copy; held to the contract by a test, driven by ui-check
```

## Capability modules

Each capability is a platform-independent interface in `capabilities/` that delegates to
`platform/`. A shared `run()` helper (`util/run-command.ts`) runs commands with `execFile`
(arguments as an array, **no shell**) — which makes quoting/injection a non-issue — with a
timeout and `windowsHide`.

| Module                       | Privileges  | What it does                                                                                                                        |
| ---------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `adapters`                   | None        | Enumerates the ports worth showing, dongles first; looks up chipsets via `chipsets.json`.                                           |
| `diagnostics` → `probe`      | None        | Reads netinfo and runs gateway/internet ping + DNS test in parallel.                                                                |
| `survey`                     | Root/admin  | Port survey: runs `tcpdump` until stopped, tallying 802.1Q VLANs and LLDP/CDP. Optional; degrades gracefully.                       |
| `speedtest`                  | None        | Throughput both ways, bound to the dongle. Manual only — it moves real traffic. Degrades gracefully.                                |
| `reconfig`                   | Root/admin  | Rolls MAC, applies DHCP/static profile, undoes.                                                                                     |
| `profiles` / `profiles-core` | None        | Reads/writes profile JSON; pure CRUD operations.                                                                                    |
| `setup` / `setup-core`       | Root/admin‡ | The start screen's card: which tools are missing, the Linux admin rule; installs them on a keypress through the elevated path.      |
| `wifiscan` → `ie80211`       | Location\*  | WLAN mode. Asks the platform for a sweep, decodes beacons, accumulates a recording. All three OSes.                                 |
| `wifiscan` → `monitor`       | Root/admin§ | Listening (`M`, Linux): the same sightings from a monitor capture, plus measured air per channel. Replaces the sweep while it runs. |
| `recordings` / `-core`       | None        | Writes a recording to CSV in Documents, reads it back, reveals it in the file manager.                                              |
| `plugins` → `dhcp`           | Root/admin† | Configure mode. Loads one plugin at a time; the host's DHCP server needs an address held on the port.                               |

\* Location consent on macOS and Windows; nothing on Linux with NetworkManager, one `pkexec`
prompt without it. See [reading the air](#reading-the-air-on-each-os).

† One prompt per session, for the address hold, which on macOS also shares the laptop's internet
with the link; the DHCP server and discovery run unprivileged. See
[Configure mode](#configure-mode-plugins).

‡ Only when `K` or `A` is pressed; the checks themselves are PATH lookups.

§ One prompt per session (none with the admin rule); the script puts the Wi-Fi back on every way
out. See [reading the air](#reading-the-air-on-each-os).

## Platform layer (`PlatformOps`)

`src/main/platform/index.ts` defines the interface that each OS implements; `getPlatform()`
picks the right one based on `process.platform`:

```ts
interface PlatformOps {
  enumerateAdapters(): Promise<RawAdapter[]>
  readNetInfo(device: string): Promise<NetInfo>
  pingCommand(target, opts): PingSpec // flags differ per OS (-b/-I/-S)
  speedTestBind(device, srcIp): string | undefined // curl --interface: name, or address on Windows
  buildSetMacPlan(device, mac): Promise<ElevatedPlan>
  buildProfilePlan(device, profile): Promise<ElevatedPlan>
  buildAddressHoldPlan(device, link, stopFile, maxSeconds): Promise<ElevatedPlan> // Configure mode
  scanWifi(device): Promise<WifiScanOutcome> // one sweep of the air, decoded to beacon facts
  requestWifiAccess(): void // raise the OS's consent dialog/page; no-op on Linux
  endWifiSession(): void // stop anything long-lived (the Linux elevated loop)
  monitorSupport?(device): Promise<MonitorSupport | undefined> // can this card listen, and on what (Linux only)
  buildMonitorPlan?(spec): ElevatedPlan // the elevated listening session
}
```

**Pattern:** each platform file splits the logic into (1) **pure parsers** that take raw
command output → typed objects (exported and unit-tested) and (2) thin async functions that
run the command and call the parser. Example (macOS): `parseIfconfig`, `parseIpconfigSummary`,
`parseIoregUsbMacs`, `joinDarwinAdapters`. This is the load-bearing test surface — see
[test philosophy](#test-philosophy).

Examples of commands per OS: macOS `ioreg`/`networksetup`/`ifconfig`/`ipconfig getsummary` and
the Wi-Fi helper `.app`; Linux `ip -j`/`udevadm`/sysfs/`resolvectl` and `iw`/`nmcli`; Windows
`Get-NetAdapter`/`Get-NetIPAddress`/`netsh` (via `powershell ... | ConvertTo-Json`) and the Wi-Fi
helper `.ps1`. JSON output is preferred where available to avoid brittle text parsing.

A profile on Linux has two scripts behind it. On an Ethernet port NetworkManager manages (asked
with `nmcli device show` before the prompt) it is a NetworkManager connection of the app's own —
in memory, named after the port, replaced whole on every apply, first in line for autoconnect —
because raw `ip` commands on such a port are undone within seconds and `dhclient` is not on a
modern desktop at all. A port nobody manages gets `ip addr`/`dhclient` as before. Both are pure
builders in `platform/nm.ts` and `platform/linux.ts`, and neither has run on hardware yet.

## IPC contract

The preload exposes `window.api` per `MagicethApi` (`src/shared/types.ts`). Channels:

- **Reads:** `adapters:list`, `diagnostics:run`, `profiles:list`, `setup:status`
- **Setup (privileged, on a keypress):** `setup:install`
- **Writes (profiles, unprivileged):** `profiles:save`, `profiles:saveCurrent`, `profiles:delete`
- **Privileged:** `reconfig:rollMac`, `reconfig:applyProfile`, `reconfig:undo`
- **Long-running (privileged):** `survey:start`, `survey:stop`
- **Long-running (unprivileged):** `speedtest:start`, `speedtest:stop`
- **Long-running (unprivileged):** `wifi:start`, `wifi:stop`
- **Long-running (privileged):** `wifi:monitor:start`, `wifi:monitor:stop`, `wifi:monitor:pin`
- **Saved recordings:** `recordings:list`, `recordings:read`, `recordings:reveal`
- **Windows Location fix (privileged, opt-in):** `wifi:enableAccess`
- **Plugins:** `plugins:list` (manifests only), `plugins:activate`, `plugins:deactivate`, `plugins:key`, `plugins:submit`
- **Push events (main → renderer):** `adapters:changed`, `survey:update`, `speedtest:update`, `wifi:update`, `plugins:view`

Every channel has a consumer in the renderer — if a capability stops being used, its channel,
its `MagicethApi` method and its preload wiring go with it.

## Data flow & hotplug

Main polls cheaply (`os.networkInterfaces()`, every 1.5 s) and computes a signature
(`interfaceSignature()`, main-only — it never crosses IPC). When it changes (dongle in/out, link
up/down) the heavier adapter enumeration runs and `adapters:changed` is pushed. The renderer
re-runs diagnostics for the selected adapter → so "plug in the cable → everything shows up" works
without user interaction. A dongle that has just appeared takes the selection (`pickSelected`),
because the list always holds the machine's own ports and would otherwise never visibly change.
Pings and the speed test are bound to the adapter's interface/source IP, so they measure that port
rather than a possible Wi-Fi default route.

## Privilege model

Least privilege: the app and all read-only diagnostics run unprivileged. Only `survey`
(capture), `reconfig` (MAC/IP) and a Configure session's address hold are elevated, and then
**per action** via `src/main/privilege.ts`:

- **macOS:** `osascript -e 'do shell script "…" with administrator privileges'`
- **Linux:** `pkexec`, or `sudo -n` through the helper below once the admin rule is installed
- **Windows:** `Start-Process -Verb RunAs` (UAC), with `-EncodedCommand` (base64/UTF-16LE) to avoid quoting issues

On Linux the prompt can be made to go away for good, which is what a dedicated field laptop wants:
the start screen's `A` installs, through one `pkexec` prompt, a rule in `/etc/sudoers.d` allowing
this user to run one root-owned helper (`/usr/local/libexec/magiceth-elevate`, which `exec`s
`sh -c` on its argument) without a password. `runElevatedShell` probes `sudo -n <helper> true` on
every call (`linuxElevator()`, about ten milliseconds, no cache — the OS is the single source of
truth) and uses `sudo -n` when it succeeds and `pkexec` otherwise; nothing else in the app knows
which, and whether there is any way to elevate at all is `linuxCanElevate()`. The probe runs the
helper rather than asking `sudo -l`, which says whether a command is permitted but not whether it
needs a password. It is passwordless root for that account through that path, and SECURITY.md and
the confirmation both say so. Two details the scripts rely on: the files root writes go into a per-user
scratch directory (`util/scratch.ts`), because `fs.protected_regular` refuses root an `O_CREAT`
open of someone else's file in sticky `/tmp`; and a refused prompt is recognised in one place,
`elevationRefused()` — pkexec's exit 126/127, osascript's `(-128)`, UAC's "canceled", `sudo -n`'s "a
password is required" — which is why every long-running elevated script ends in `true`: a script
whose own last command is missing also exits 127.

Listening is the one elevated script that changes what the machine is connected to, so it is the
one with a `trap`: `restore` removes the monitor interface, brings the station up and hands it back
to NetworkManager, and runs on every exit — a stop file, the time or size cap, `tcpdump` dying, a
failed setup step, SIGINT/SIGTERM/SIGHUP. It is tested by running the generated script under `sh`
and `dash` against stand-ins for `iw`, `ip`, `nmcli` and `tcpdump`; what a real card does is for
`LINUX-TEST.md`.

Wi-Fi scanning is the one read-only feature that can need elevation, and only on a Linux without
NetworkManager: triggering a sweep needs `CAP_NET_ADMIN`, so one `pkexec` prompt starts a scan loop
(`iw.ts`) that ends on a stop file, a hard cap, or five idle minutes — the port survey's pattern.
Windows has the opposite problem: Location is sometimes pinned off by a policy key, so `O` offers
to remove it — `PlatformOps.enableWifiAccess`, an elevated PowerShell plan verified by re-reading
the consent switch, offered only where the platform implements it and only after a confirming press.

Changes are verified by re-reading netinfo afterwards (e.g. that the MAC was actually changed).
`reconfig` saves the previous state so `Undo` (`U`) can restore it.

## Chipset database

`resources/oui.json` is the same idea for radios rather than dongles: every IEEE OUI assignment,
generated by `scripts/fetch-oui.mjs` and committed so a build needs no network. All three registry
tiers are included, because an MA-M or MA-S address looked up against MA-L alone resolves to "IEEE
Registration Authority" — true and useless — so `oui.ts` matches longest-prefix. It is the one
file `.prettierignore` covers, being 1.8 MB on a single line.

A globally administered BSSID names its maker directly. A randomised one does not, so the beacon's
own vendor elements are used instead, minus a documented list of elements that ride in nearly every
beacon: reading the WPS element as the manufacturer would report most of the world's Wi-Fi as
Microsoft. The UI distinguishes the two, because one is a fact and the other is an inference.

`resources/chipsets.json` is the single source of truth: `{ vendors, chipsets }` keyed by
`"vid:pid"` (hex). It is `import`-ed into the main bundle at build time (no runtime file path).
`adapters.resolveChipset()` falls back to the known vendor when the exact chipset is missing.

## Profile storage

Profiles live in a single JSON file in `app.getPath('userData')`. `profiles-core.ts` contains
the pure operations (parse/serialize/upsert/remove/`ensureDefaults`) and `profiles.ts` does the
fs/electron glue. `DHCP` always exists as a default profile and cannot be deleted. Validation of
form drafts is done by `validateProfileDraft` in `src/shared/profile.ts` — placed in `shared/`
precisely so the renderer can validate directly without importing from `main/`.

## Renderer & one-handed UX

A single `#app` that is redrawn with `innerHTML` on each `render()`. Navigation happens with
arrow keys + simple keys (see README). The profile editor opens inline (`N`/`E`); while it is
open, `render()` becomes a **no-op** so that background events (hotplug/diagnostics) don't reset
the input fields — field values are read from the DOM only on Save. The version is injected at
build time (`__APP_VERSION__` via Vite `define`) and shown in the topbar.

**A tap is a keypress.** The legend is data — `Hint[]` on `ModeView`, each entry the real
`KeyboardEvent.key` values it stands for and a label, drawn by `renderHints` in `view.ts` — and
every key in it is a button carrying its key value. The shell splits each screen's legend
(`splitLegend`): the navigation keys — arrows, `Enter`, `Esc`, `Tab` — go to a pad of their own
that is the same seven buttons in the same place on every screen (right edge in landscape, under
the screen at the right when upright), a key the screen does not use dimmed and disabled rather
than gone; the rest go to the row at the bottom, entries marked `risky` (roll MAC, undo, delete,
listen, admin) last and set apart. Delegated pointer listeners in `main.ts` turn a press on such a
button, on a mode card, or on the answer button beside a pending question into the same synthetic
`keydown` that `scripts/ui-check.mjs` dispatches, so the modes' key handlers remain the only input
handlers there are and touch cannot drift from the keyboard. A press counts when it lifts, and only
when it was meant (`isDeliberatePress` in `gesture.ts`): the same target under the finger at both
ends, less than 10 px of drift, and for touch less than 0.8 s down — a slide off a button, a scroll
(the browser cancels the pointer) and a resting thumb do nothing. A click with no pointer behind it
is a button activated from the keyboard or by assistive technology, and counts as a press. The
mouse events a browser makes up after a tap (mousedown, mouseup, click) arrive after the tap has
acted and often changed the screen, so for a moment after a touch press they are swallowed before
anything sees them — with real touch events a tap on `N` otherwise focused the editor's first
field. A tap on a list row or
an adapter chip is translated into arrow presses from the selected row, the short way round since
every list wraps, and a tap on the selected row is `Enter` — which is what lets a plugin's list,
whose selection the plugin owns and the app cannot set, behave exactly like the app's own. Two
exceptions are marked in the markup: a list with `data-tap="select"` (the profile panel, where
`Enter` reconfigures the port) is never opened by a tap, and a chip marked `inert` (the ports while
the profile panel has the arrow keys) is not a target at all. A plugin's legend names its keys as
display text (`↑↓`, `Esc`, `N`); `pluginHints` maps those back to key values and leaves the rest
(`any`) as text.

A press in progress holds `render()` back, so the row it came down on is still under it when it
lifts, and so does a finger dragging a list. That keeps the markup still but not the data: the WLAN lists re-sort on every push.
So the app's rows carry a `data-key` (a network's name, a BSSID, a profile or plugin id), the press
handler repaints first and finds the tapped row again by it, and the WLAN screen keeps its own
selection on the same network and access point across pushes (`setResult` in `wlan.ts`) rather
than on a position. A plugin's rows have no key; one replaced while the finger was down drops the
tap rather than guess.

The layout is sized for a finger on a 10" screen, and the same on a desktop: `--target` in
`styles.css` (48 px) is the least height of every key, chip, row, field and button, and the content
is at most 1240 px wide, pad included. On a work area at most 1366 px wide (`SMALL_SCREEN_WIDTH` in
`src/main/index.ts`) the window starts maximized. Screen width is the test rather than touch
support because Electron reports `Display.touchSupport` as `unknown` on Linux.

**Key sizes and window shapes.** The keys come in three sizes, switched by a button in the topbar
and kept in `localStorage` (`KeySize` in `shell.ts`, `data-size` on the root): large (48 px keys, a
64 px pad), medium (40 px, 52 px) and small, a keyboard's legend in which the pad is folded back
into the key row (`orderLegend`). A touch screen starts large, anything else small. The size sets
a handful of CSS variables (`--target`, `--cap-h`, `--cap-w`, `--pad-key`); the window's shape
chooses the arrangement by media queries alone: wide, the pad stands at the right edge; under
900 px wide it sits under the screen with the key row beside it as a grid of tiles; under 600 px
the tiles go above a pad of one row; a short wide window (an on-screen keyboard up) puts the tiles
in a rail above the pad at the right; under 560 px high the pad shrinks. The keys keep their order
in every arrangement. In a window too small for all of it the screen scrolls as a whole rather
than drawing over itself; the window cannot be made smaller than 340×420 px. A form holds repaints
back while it is open, so a size switched then changes the button's own text at once and the rest
when the form closes.

**Keep on top.** The topbar's other button asks the main process to keep the window above others
(`setOnTop`, `BrowserWindow.setAlwaysOnTop`) and shows what the window is now. Under Wayland no
protocol lets a window do that, so there the main process refuses and the notice names GNOME's own
"Always on Top" in the window menu. The two topbar buttons are window settings, not keys: they
carry `data-action` rather than `data-press` and appear in no legend.

Each key button has two faces in one cell, a keycap and an icon (`icons.ts`, path data copied from
Lucide under its ISC licence, by the app's own names) with the key as a small badge. CSS shows one
from `data-input` on the root (`setInputMode` in `shell.ts`): `touch` after a touch or pen press,
`keys` after a real keystroke outside a form field (an on-screen keyboard types into fields too),
and `touch` at start where `navigator.maxTouchPoints` says there is a touch screen. The keycap text
always takes its room, so the switch changes no button's size and moves nothing; the label is
always shown.

Confirmations (`confirmStep` in `shell.ts`) are answered by the next press of the same key, never
by a timer. Two presses do not count as that answer: a held key's auto-repeat, and the same key
again within `CONFIRM_FLOOR_MS` (0.4 s), which is a bounce or a double tap. Both are dropped at the
top of the one `keydown` listener and leave the question up. By touch only the answer button in the
notice bar answers, and a tap that comes inside the floor shakes the question; a tap on the key that asked shakes the question instead, since that key is
still under the finger. A tap — by touch or pen; a mouse click is as deliberate as a key and acts like one — is also held
to more than a key: `press()` raises `isTap()` around its dispatch, and the keys that reconfigure a port (`M`, `U`, applying a profile) ask first on a dongle
when tapped, where a key on a keyboard acts at once.

Below the diagnostics sit two sections that fill in over time rather than on request: the speed
test (`T`) and the port survey (`C`). Both follow the same shape — a `start`/`stop` pair plus an
`*:update` push, one module-level "active run" in main, and a renderer that keeps the last result
on screen after it ends. Both are torn down when the selected adapter changes or the app quits, so
a measurement never outlives the port it belongs to.

Two sub-views hang below the diagnostics — the profile panel (`P`) and the chipset view (`I`,
which is where `chipsets.json`'s capabilities and the raw USB IDs are shown). Each is a
`render*()` that returns `''` when closed, they share the `.panel-card` shell, and opening one
closes the other so the single screen never grows past a glance.

## Three modes

The app opens on a chooser: **Ethernet**, the wired port dashboard; **WLAN**, the Wi-Fi scanner;
and **Configure**, which uses the port to set a device up through a plugin. `Tab` cycles through
them and `Esc` steps back out. They are separate because they answer different questions, and
mixing them on one screen would cost the at-a-glance readability the whole tool is built around.

Under the three cards the chooser shows — only while something on this computer needs attention — a
setup card (`setup.ts`): tools the app leans on that are missing, and on Linux the admin rule. Its
keys, `K` and `A`, are the only chooser keys that run anything, and both go through the elevated
path in main.

`main.ts` is the only module that knows all three exist. `shell.ts` holds what they share — the
mode, the notice bar, the pending-confirmation gate and the render hook — and imports none of
them, so the dependency graph stays a tree. Leaving a mode shuts down whatever it had running, for
the same reason switching adapter does: a capture, a scan or a DHCP session belongs to the screen
it was started from.

## Configure mode: plugins

A plugin is a folder with a `package.json` and a CommonJS entry script; [PLUGINS.md](PLUGINS.md)
is the reference for the API, which is version 1 and locked. The app ships its own under
`src/plugins/`, bundled by `electron.vite.config.ts` as extra main-process entries with the
manifest copied next to each bundle; the user's live in `Documents/magiceth/plugins`. Both have
exactly the same shape, and two checks keep it that way: ESLint lets `src/plugins/**` import
nothing from `main/`, `renderer/`, `preload/` or `electron`, and from `shared/` only as
`import type`; and the build fails if a built-in's bundle requires anything but Node built-ins
and files in its own folder — the same freedom a user plugin has, no more. The chooser lists both
origins in one list sorted by title, a `built in` pill on the ones shipped with the app.

**Nothing runs until it is picked.** `loader.ts` reads manifests — `parseManifest` is pure and
strict about the two fields that matter for safety, the id (it becomes a storage filename) and the
entry (it becomes a `require()`, and must resolve inside the folder) — every time the chooser
asks, so a folder dropped in appears without a restart. Picking a plugin `require()`s its entry in
the main process, hands it a `PluginHost`, and calls `activate`. Leaving calls `deactivate`,
stops any DHCP session the host opened for it, and drops every module under the plugin's folder
from the require cache, so the next pick reads the files again. One plugin runs at a time.

**The renderer never runs plugin code.** A plugin describes its screen as blocks — text, table,
list, log, form, raw html — and `plugin-view.ts` has exactly one renderer per kind, so every
plugin looks like the rest of the app and the CSP stays `script-src 'self'`. Every key goes back
to the plugin over IPC and the host re-renders after each; `Esc` and `Tab` are the shell's, gated
by a second press while the plugin reports something running. A form block takes over the screen
the way the profile editor does — rendering suspended, fields read from the DOM on save — and is
redrawn only when the plugin's next view carries a validation error for it.

**The DHCP server is host infrastructure**, so no plugin ever writes a shell string. A session
(`dhcp/session.ts`, in survey.ts's shape) refuses when the port already has a DHCP lease, picks a
private /24 that clashes with nothing local, and asks the platform for one elevated script that
adds the address as an alias, waits on a stop file or a cap, and removes it — an alias rather than
a static profile because `networksetup -setmanual` needs a router, and a router on the dongle can
take the Mac's default route with it. Port 67 binds unprivileged on macOS (checked) and Windows;
the Linux script lowers `ip_unprivileged_port_start` for the session. The server listens on the
wildcard address because a broadcast reaches nothing else, which means it hears the office LAN
too: `lease.ts` answers only the vendor class the plugin names, only from its own pool, only on
the link's own broadcast, and never with a NAK — a production access point rebinding over Wi-Fi
must come out of it with silence. Replies go to the subnet-directed broadcast rather than
255.255.255.255 because Node cannot pick the egress interface for the latter on a multi-homed Mac,
and embedded DHCP clients accept either.

**Sharing the internet** (`DhcpSpec.shareInternet`) is the same script doing two more things
while it holds the address: `net.inet.ip.forwarding=1` (the previous value is put back) and a NAT
rule for the link's /24 through the interface the default route uses, loaded into pf's
`com.apple/magiceth` anchor from stdin and enabled by reference (`pfctl -E`, released with `-X`;
never `-d`, because a VPN may hold pf up too). The upstream interface and its DNS servers come
from `route -n get default` and `ipconfig getsummary`, read unprivileged before the prompt, and
the lease hands the servers out as option 6. The routing table is still never touched. The
reason is what a UniFi switch does after adoption: it informs to the controller's own address,
and if it cannot reach that address from the bench it keeps whatever it adopted through — a
relay on the laptop, in the first version of the plugin — as its inform URL for good.

**The UniFi plugin** (`src/plugins/unifi-adopt/`) is two unprivileged pieces on top of that:
option 43 (`01 04 <controller>`, Ubiquiti's documented sub-option 1, the saved controller's
hostname resolved on the laptop because the option takes an address) and a UDP 10001 discovery
listener that decodes the TLV announcement for the screen. With the shared internet the device
reaches the controller directly, is adopted and provisioned on the bench, and keeps the
controller's Override Inform Host, which it resolves wherever it is cabled in afterwards; it
stops announcing on discovery once adopted, and the screen says what that silence means.
Verified 2026-10-28 with a USW-Flex-Mini against a self-hosted UniFi OS Server on the internet,
after a hand test of the same commands with a USW-Flex-2.5G-8-PoE the day before;
[CONFIGURE-TEST.md](../CONFIGURE-TEST.md) is the procedure and its log, and `docs/BACKLOG.md`
lists what is still open.

## Reading the spectrum

The channel view is derived in `wifi-model.ts` and crosses IPC already computed, because the
renderer must never import from `main/`. Two parts of it are worth knowing about.

**Client counts are de-duplicated per radio.** The station count in a BSS Load element belongs to
the radio, so a radio broadcasting five SSIDs reports the same number five times; adding them up
reads 30 clients where there are 6. Two access points on one channel are treated as one radio when
they advertise the same count _and_ their BSSIDs differ in at most two octets — the count is what
catches a pair registered to different vendors, the addresses are what stop two genuine neighbours
being merged. It is a heuristic, and `docs/BACKLOG.md` records where it breaks.

**Overlap is computed from real spectrum**, not from channel numbers: each access point's span is
its centre frequency plus or minus half its width, and a channel counts every span that touches its
own 20 MHz. That is why 1, 6 and 11 come out clear of each other while 1 and 3 do not. The centre
is approximated from the _primary_ channel, which is all CoreWLAN reports — noted in the backlog.

**Measured against advertised.** While listening, each channel row carries what was _heard_ —
frames per second (≈, because a dwell's length is nominal) and the share that were retries — next to
`maxUtilizationPct`, which is only what an access point claims. A channel with no access point still
gets a row when it was listened to, which is the "where is it quiet" answer, and one the card
refused to tune to says so rather than reading as quiet. `channelSummary(tracks, air)` folds the
two together in main; the renderer only draws them.

## Reading the air on each OS

Every OS answers "what is around me" differently, and only macOS and Windows will hand over the
beacon bytes. So the seam is one level up: `PlatformOps.scanWifi()` returns **sightings whose
beacon facts are already decoded** (`BeaconFacts` from `ie80211.ts`), and `wifiscan.ts`, the
model, the recordings and the screens never learn which OS they are on. The vendor lookup is the
one thing added after the seam, in `toBss()`, so it happens in exactly one place.

| OS      | Sweep                                                                                                                                                                                                                                                                             | Decoded by                                                                        | Gate                                                                                                                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| macOS   | The Swift helper `.app` scans through CoreWLAN and prints JSON with the raw elements as hex.                                                                                                                                                                                      | `readBeacon()` on the bytes                                                       | Location Services, held by the helper's bundle identity; `open -a` raises the prompt.                                                                                                                                    |
| Linux   | `nmcli device wifi rescan` asks NetworkManager for a sweep (rejected within 10 s of the last one, so calls are spaced), then `iw dev <if> scan dump` reads the kernel cache unprivileged. Without NetworkManager, one `pkexec` prompt starts a loop that runs `iw … scan` itself. | `parseIwScan()` on `iw`'s text — the kernel keeps no raw bytes for known elements | None for reading; `pkexec` once on the fallback path.                                                                                                                                                                    |
| Windows | A PowerShell helper calls `WlanScan` / `WlanGetNetworkBssList` through P/Invoke and prints the same JSON as the macOS helper, with the raw element blob.                                                                                                                          | `readBeacon()` on the bytes                                                       | Location consent since Windows 11 24H2. The one-time prompt is only raised for a process outside `System32`, which `powershell.exe` is not, so a refusal opens `ms-settings:privacy-location` with instructions instead. |

**The helpers stay deliberately stupid.** Both print what the OS handed them and decode nothing, so
the untestable Swift and PowerShell surfaces stay small and every parser is a pure function tested
against real captured beacons. The macOS one is a **real `.app` bundle** because macOS reveals a
scanned network's BSSID and its beacon elements only to a process holding a Location grant, and
only ever offers that grant to something with a bundle identity — elevation does not substitute,
because TCC and root are independent gates. Build it with `scripts/build-wifi-helper.sh`; `npm run
package` does so first, and skips it off macOS. The Windows one is a script shipped as-is.

**Three label rules are shared**, not duplicated: `securityLabel()` names a suite from AKM flags,
`phyLabel()` the generation from which capability elements exist, and `vhtWidth()` tells 80 from
160 MHz by the distance between the VHT centre segments — which matters because `iw` prints the
width field's label and that label is wrong for the newer 160 MHz encoding. The byte decoder and
the `iw` text parser both call them, so the two cannot disagree about the same access point.

The evidence for the macOS claims, and what each other OS has been checked against, is in
[WIFI-FINDINGS.md](WIFI-FINDINGS.md).

### Listening instead of asking

On Linux a card that supports monitor mode can be asked to hear instead of to scan, which is what
`M` does. `monitorSupport()` reads `iw dev <if> info` and `iw phy phyN info` without privileges and
returns the channel list; `session.ts` then starts one elevated script (`linuxMonitorScript`) and
follows the two files it writes in the scratch directory. The script puts the NetworkManager
connection aside, takes the station down, adds a second interface `magicmon0` in monitor mode,
starts `tcpdump` with its output redirected by the root shell, and visits each channel for 400 ms,
writing a line per dwell (`ok <pass> <freq>` or `fail <pass> <freq>`) to a journal. The journal is
the one source of truth about what the radio did: the app cannot see the channel from outside, and
without it a channel the card refused looks the same as a silent one. Every way out of the script
runs `restore`, including SIGTERM; `tcpdump` is killed with `kill -9`, because SIGTERM does not stop
it while its read is blocked. SIGKILL on the shell itself cannot be caught, and leaves the Wi-Fi
down until the next session or a reboot.

Parsing is pure and kept apart from the session: `pcap.ts` feeds bytes in any chunking and gets the
same records, `radiotap.ts` reads only the first six fields (frequency, signal and flags are all
the app uses), `dot11.ts` keeps beacons, probe responses, deauthentications and disassociations by
BSSID and reduces a data frame to its retry flag and the access point's own address, found in the
one field the DS bits name — the station's address and the payload are never read — and `model.ts`
folds the result. A sweep of the channels is one window, and when the next begins the beacons heard
in it become the same `WifiSighting`s a scan produces, so the networks, the access points, the
channel view and the recordings work on them unchanged. The sightings carry the channel the access
point names in its own elements, because a frame leaks onto neighbouring channels, and the signal
heard on that channel, because a leaked copy arrives weaker. When a sweep hears the same access
point in several frames, a complete one outranks one the 1024-byte capture length cut short, and a
beacon outranks a probe response, whose values only fill gaps — which is how a hidden network gets
its name. A cut beacon's Privacy bit is not taken to mean WEP: the RSN element may be what was cut.
A sweep whose journal sat on one channel was held there (`K`), so the list keeps what it had rather
than shrinking to that channel. Nothing in `model.ts` could hold a station's address, so nothing
has to be remembered to be forgotten.
`MAGICETH_MONITOR_REPLAY=<file.pcap>` plays a capture back at its own pace instead of elevating
(its rates are not measurements), which is how the screens are driven on a computer that cannot
listen, `npm run ui-check` included.

## Saved recordings

A WLAN recording writes two CSVs into `~/Documents/magiceth` — a time log appended while it runs,
and an aggregate written when it stops. They go in Documents rather than `userData` because the
point of saving them is that you can find, open and send them, and Application Support is somewhere
nobody looks.

**The CSV is the only artifact.** The app reads its own aggregate back to list and display past
recordings, so there is no second format to drift out of sync with the one you open in a
spreadsheet. The start time lives in the filename and everything else — duration, access points,
networks — is derived from the rows, which is what keeps the file free of metadata lines.

`recordings-core.ts` holds all of it as pure functions (RFC 4180 quoting, because SSIDs contain
commas and quotes), and `recordings.ts` is the fs/electron glue, on exactly the pattern
`profiles-core.ts`/`profiles.ts` already set. `recordings.ts` is the only module that touches
`shell`, and it validates every id against the filename pattern before building a path — the id
arrives from the renderer, and that check is what keeps it inside the folder.

A run of fewer than three snapshots deletes itself, so a stray keypress leaves nothing behind.
Writes are synchronous because `before-quit` does not await, which is what lets quitting
mid-recording still finalise the file.

## Test philosophy

- **Pure functions are unit-tested** (`test/`, vitest) — parsers are fed _real_ captured
  command output (macOS) or documented format (Linux/Windows) and asserted against typed
  results. This is the deterministic, platform-independent test surface.
- **Platform implementations are verified on real hardware** ("spikes") — especially the
  privileged ones (MAC/IP) and capture. Manual procedures are in
  [`../SUDO-TEST.md`](../SUDO-TEST.md), [`../LINUX-TEST.md`](../LINUX-TEST.md) and
  [`../WINDOWS-TEST.md`](../WINDOWS-TEST.md).
- Run `npm run typecheck && npm run lint && npm test` before every PR.

## What counts as an adapter

The tool lists USB dongles, built-in Ethernet and built-in Wi-Fi, and nothing else — no loopback,
bridges, Docker/veth, VPN tunnels or internal plumbing. Each platform decides this with a
**structural** signal rather than by matching interface names, because names are the thing most
likely to differ on a machine nobody here has:

| OS      | Signal                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| macOS   | Hardware present in `networksetup -listallhardwareports` **and** configured as a service in `-listnetworkserviceorder`, minus bridges. The hardware list alone still offers Thunderbolt ports and the T2 `anpi` plumbing; the service list alone still names dongles unplugged months ago, because SystemConfiguration keeps services after the hardware leaves. Only the intersection means anything. |
| Linux   | `/sys/class/net/<if>/device` exists. Every entry in `/sys/class/net` is a symlink into `/sys/devices`, and only hardware-backed ones carry that entry — virtual interfaces resolve under `/sys/devices/virtual/net` instead. Wi-Fi is the `wireless` directory or udev `DEVTYPE=wlan`.                                                                                                                 |
| Windows | `Get-NetAdapter`'s `Virtual` and `HardwareInterface` properties, filtered in the parser rather than via the `-Physical` switch — a switch that failed would return _no_ adapters, whereas a property the parser cannot see simply leaves the adapter in. Wi-Fi is `PhysicalMediaType` 802.11 or `NdisPhysicalMedium` 1/9.                                                                              |

USB detection stays independent of all of this — a dongle is found because `ioreg`/udev/the PnP ID
says it is one — so no built-in rule can ever hide a dongle. `AdapterKind` (`usb` | `ethernet` |
`wifi`) rides along on `RawAdapter` and drives sort order, the badge, and whether a
config-changing key needs confirming. `sortAdapters` and `pickSelected` are pure and live in
`src/shared/adapter.ts`, for the same reason `validateProfileDraft` does: the renderer needs them
and must never import from `main/`.

A key that changes real configuration (`M`, `U`, applying a profile) acts on the first press for a
dongle and asks first on a built-in. The prompt goes in the notice bar, which sits outside the
scrolling region and so is always on screen: a confirmation you cannot see is worse than none,
because the first press looks like it did nothing, so you press again — and that is the press that
acts.

## One shell, one scrolling region

Every screen is assembled by `renderShell()` in `src/renderer/src/shell.ts` from a `ModeView`: a
topbar, the notice, an optional pinned status line, the body, and the key legend — split into the
screen's own key row and the navigation pad. Only the body
scrolls. The frame is fixed because the legend is how anyone discovers what the app does, and a
legend that scrolls away on any list longer than the window is a legend nobody reads. Because every
entry is also executable, an entry must name a key that does something on that screen: a legend
that lies is not merely confusing, it is a button that does nothing.

Having one function assemble it is what keeps the screens that need it — both Ethernet states,
the profile editor, WLAN, Configure's chooser and plugin screens, and the mode chooser — from
drifting apart. `shell.ts` imports neither mode, so
the graph stays a tree.

Two details in `main.ts` that are easy to lose and hard to notice:

- **The scroll offset is carried across renders of the same screen.** Replacing the markup destroys
  the scrolling element, and push updates arrive about once a second while scanning, so without
  this a long list would snap back to the top continuously. `ModeView.key` identifies the screen;
  a different key starts at the top. The offset is applied _after_ reading a layout property, or
  the browser clamps it against the previous, shorter height and the list creeps upward.
- **The selection is scrolled into view only when it moves.** Arrow keys walk a selection through a
  list taller than the window. Doing this on every render instead would drag the reader back to the
  selection each time a scan landed.

## Measuring throughput

`speedtest.ts` is the one capability that talks to a third party, so its choices are worth
spelling out. `curl` does the transfer and Node counts the bytes off the child's stdout (download)
or into its stdin (upload) — no output format to parse, and `--interface` is what makes the test
measure _this_ port instead of whatever holds the default route. macOS and Linux bind by interface
name; Windows can only bind a source address, which is the same split `pingCommand` already has.

Throughput is always a trailing one-second window, never total ÷ elapsed, and the first second of
each direction is discarded: it holds TCP slow start going down and buffer fill coming up, neither
of which is the speed of the link. Each direction stops at a time cap or a byte cap, whichever
comes first, because the bandwidth being spent belongs to whoever owns the network under test.

## Extending the tool

- **New chipset:** add a `"vid:pid"` entry in `resources/chipsets.json`. No code needed.
- **New/changed platform logic:** implement/adjust the methods in `platform/<os>.ts`, keep the
  parsing in an exported pure function, and add a test in `test/` against real/documented
  output. Then verify on real hardware.
- **New IPC:** add a handler in `src/main/index.ts`, a method in `MagicethApi` (`src/shared/types.ts`),
  and expose it in `src/preload/index.ts`.
- **New Configure plugin:** read [PLUGINS.md](PLUGINS.md). A user's is a folder in
  `Documents/magiceth/plugins/` — copy `examples/plugins/hello`. A built-in is a folder under
  `src/plugins/<id>/` with a `package.json` carrying `"magiceth": { "api": 1 }` and an `index.ts`
  exporting `activate(host)`; the build finds it by itself and refuses a bundle that requires
  anything outside the folder. Changing `src/shared/plugin.ts` is an API change: additive only,
  mirrored into PLUGINS.md (a test enforces the copy) with a line in its change list.
