# Notes for AI agents

Working agreements and hard-won gotchas for automated contributors. Read
[CONTRIBUTING.md](CONTRIBUTING.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first — this
file only covers what is specific to driving this repo from an agent session.

## Before you report anything as done

```sh
npm run typecheck && npm run lint && npm test && npx prettier --check .
```

CI never has the Electron binary — the npm package fetches it on first use, and CI only runs the
checks — so a test may only import modules whose import chain never reaches `electron`:
`recordings.ts`, `profiles.ts`, `index.ts` and anything importing them are out. `require('electron')`
without the binary starts a download, so the symptom is a suite that prints "Downloading Electron
binary..." in CI and then stalls or fails, while everything passes locally. Check a new suite's
import chain rather than waiting for CI to show it. The one way round it is to replace the module
that reaches Electron with `vi.mock(path, factory)`, whose factory stands in without loading the
original — `test/wifiscan-monitor.test.ts` does that for `recordings.ts`, and mocks `electron`
itself with a factory that throws, so a new import of it fails the suite instead of CI.

The load-bearing test surface is the pure parsers in `test/`. If you change a parser, feed it
**real captured output** rather than output you invented — the two multi-dongle bugs found on
2026-08-04 were both invisible to hand-written fixtures because they came from a driver quirk
nobody would have guessed. Real captures live in the test files as string constants; add to them.

## WLAN mode needs the Wi-Fi helper built first

`npm run dev` does **not** build it. Without it, WLAN mode reports `no-helper` and looks broken:

```sh
npm run build:helper   # macOS only; needs swiftc from the Xcode command line tools
```

It is a separate `.app` bundle because macOS hands out BSSIDs and beacon information elements only
to a process with a bundle identity holding a Location Services grant — and **root does not
substitute**, which is verified three ways in [docs/WIFI-FINDINGS.md](docs/WIFI-FINDINGS.md). Do not
spend time trying `sudo` on it. `npm run package` builds the helper first; `npm run dev` does not.

The first scan raises a Location prompt. It only appears when the helper is launched through
LaunchServices, because TCC attributes a shell-spawned child to the terminal — so a scan run
straight from a shell will silently return nil BSSIDs rather than prompting.

### The same gate on Windows, with a twist

Since Windows 11 24H2 the WLAN API returns `ERROR_ACCESS_DENIED` (5) without Location consent, and
the one-time consent prompt is only raised for a process **outside `C:\Windows\System32`**. The
helper is a script hosted by `powershell.exe`, which lives inside it, so it can never prompt: a
refusal opens `ms-settings:privacy-location` and the message names the two switches. Do not spend
time making the script prompt; a compiled helper outside System32 is the only route, and it is in
the backlog. Run the script by hand with `powershell -ExecutionPolicy Bypass -File
resources\wifi-helper\wifi-scan.ps1` to see the raw envelope.

### Linux: never `nmcli … --rescan yes`

NetworkManager rejects a rescan inside ten seconds of the previous one, and `nmcli device wifi list
--rescan yes` then sits for fifteen seconds waiting for results that never come. The code fires
`nmcli device wifi rescan`, ignores its answer, waits, and reads `iw dev <if> scan dump` — which
needs no privilege, unlike `iw … scan` itself. Reading the dump returns instantly from a cache, so
a loop that does not wait for a sweep re-reads the same entries as new sightings; that is why
`scanWifi` spaces calls out and drops entries older than fifteen seconds.

## Running the app: kill every Electron instance, not just Vite

**This is the one that will waste your time.** `npm run dev` starts Vite _and_ an Electron app as a
child process. Killing the dev server does **not** kill Electron:

```sh
pkill -f "electron-vite dev"        # kills Vite only — the app keeps running
```

Stale instances accumulate silently. They keep their window open, still named `magiceth`, still
looking plausible — but running the code from whenever they started. Screenshot one of those and
you will "verify" a fix that never ran, which is exactly what happened once already: three
instances open at once, and the capture landed on the oldest.

Kill both, and confirm:

```sh
pkill -f "electron-vite"; pkill -f "Electron.app/Contents/MacOS/Electron"
pgrep -f "Electron.app/Contents/MacOS/Electron" | wc -l   # must be 0 before you start a new one
```

If you target a window by name, sort candidates by window id descending (highest = newest) and
warn when there is more than one. Never assume the first match is the live build.

### The same trap, second form: main-process edits may not rebuild

`npm run dev` hot-reloads the renderer reliably. **Main-process changes sometimes are not rebuilt at
all** — on 2026-08-04 two consecutive fixes to `src/main/` were tested against a bundle that was
20 minutes older, and one of them was very nearly written off as "the fix does not work".

Before trusting any main-process result, compare mtimes:

```sh
ls -l out/main/index.js src/main/<the file you changed>.ts   # bundle must be NEWER
```

If it is stale: `pkill -f electron-vite; pkill -f "Electron.app/Contents/MacOS/Electron"; rm -rf out`
and start again. Do **not** verify by grepping the bundle for a comment you just wrote — the build
strips most comments, so that check fails on fresh code too and tells you nothing. Grep for a string
literal or a distinctive expression instead.

## Driving the UI: Electron's own debugging endpoints, never the system keyboard

`npm run ui-check` builds the app and drives it with nothing installed (`scripts/ui-check.mjs`):
Electron is started with `--remote-debugging-port=0 --inspect=0`, the page is reached over the
Chrome DevTools Protocol (`Runtime.evaluate` for state and synthetic `KeyboardEvent`s) and the main
process over the Node inspector, which is how the window is hidden so the person at the machine can
keep typing, and how the screenshots are taken: `webContents.capturePage(undefined, { stayHidden:
true })`, because CDP's `Page.captureScreenshot` never answers for a hidden window — hidden **after** it has shown
and verified hidden, because a hide before the window's own `show()` is undone by it, and the test
window then sits in front collecting whoever's keystrokes (seen on 2026-10-27 as junk in the plugin
chooser's search). Two gotchas it already handles: the inspector's global scope has no `require`, so Electron's `app` is
reached through `process.getBuiltinModule('node:module').createRequire(...)`; and `innerText`
reflects CSS `text-transform`, so a section title reads as upper case. It walks Configure mode end
to end and dumps a per-key trace of the screen key on failure. Extend it rather than reaching for
`osascript`.

**Do not send keystrokes through System Events while someone is using the machine.** It was done
once on 2026-10-13 and the test input landed in the user's terminal, and their typing landed in the
app, which produced a "bug" that was nothing of the kind. The notes below remain for the one case
Playwright cannot cover — a dialog raised by the OS itself.

## Driving the UI on macOS

Screenshots and keystrokes need two separate macOS permissions for the process running the agent —
**Screen Recording** (for `screencapture`) and **Accessibility** (for System Events keystrokes).
They are granted independently, and a failure in one looks nothing like a failure in the other:
`screencapture` prints `could not create image from display`, while System Events raises
`osascript is not allowed assistive access. (-1719)`.

Finding the window id needs `CGWindowListCopyWindowInfo`. There is no pyobjc on a stock machine,
but `/usr/bin/swift` can run a script directly.

```sh
screencapture -l<windowid> -o -x -t png out.png   # -o drops the shadow, -x silences the shutter
```

Sending keys: activate the process, then **wait ~0.8 s before the keystroke**. A shorter delay
sends the key before Electron is frontmost and it lands in whatever app was focused — which reads
exactly like the feature being broken. A 0.3 s delay produced a false "this keybinding doesn't
work" report once.

`Date`-free note: `osascript -e 'delay N'` is the reliable sleep here.

## Verifying things that need hardware

Plenty of this project cannot be checked without a dongle, a cable and a switch. Say so plainly
rather than implying coverage:

- Read-only diagnostics can be verified live on macOS if a dongle is attached.
- Privileged actions (`M`, `U`, applying a profile) change real network configuration. Do not run
  them speculatively.
- Physically plugging and unplugging is the user's job. Ask, and state which claims depend on it.
- Linux and Windows behaviour is verified through parsers plus documented command formats. Never
  describe them as tested when they are not — [docs/BACKLOG.md](docs/BACKLOG.md) tracks what is
  genuinely unverified.

## Configure mode and plugins

- **A built-in plugin is a user plugin that happens to ship with the app.** Under `src/plugins/`
  it may use Node built-ins, its own folder, and `import type` from `src/shared/` — nothing from
  `main/`, `renderer/`, `preload/`, `electron`, or `shared/` at runtime. ESLint says so
  (`@typescript-eslint/no-restricted-imports`), and `electron.vite.config.ts` fails the build if the
  bundle under `out/main/plugins/<id>/` requires anything else. Need a helper from `shared/`? Copy
  it into the plugin. Need something from the app? Add an optional member to `PluginHost`.
- **The plugin API is locked.** `src/shared/plugin.ts` is version 1 and changes by addition only;
  `docs/PLUGINS.md` embeds it verbatim and `test/plugin-docs.test.ts` fails when the two differ, so
  an edit to the contract means editing the doc (and its change list) in the same commit.
  `examples/plugins/hello` is the copyable plugin; `test/example-plugin.test.ts` holds it to the
  contract and `ui-check` drives it, so keep its strings (`Hello from a user plugin.`, `Presses`,
  `saying hello`) when editing it.
- **Each `src/plugins/<id>/` is its own main-process entry.** `electron.vite.config.ts` discovers
  them by their `package.json` and copies that manifest next to the bundle, so
  `out/main/plugins/<id>/` has exactly what a user plugin folder has. A new built-in plugin needs no
  config change, but `npm run dev` must be restarted to pick up a new folder.
- **No plugin or host code runs as root.** The only elevated piece is the per-OS address-hold
  script (`*AddressHoldScript` in `platform/`), a pure function with a test. The DHCP server binds
  port 67 unprivileged — verified on macOS 27, true on Windows, and arranged on Linux by the script
  lowering `ip_unprivileged_port_start`. Running the app binary as root would also fail outright
  on an AppImage, because root cannot read a FUSE mount — which is also why the Linux admin helper
  is written by the app on request rather than shipped by the package: it has to work the same
  from an AppImage, a `.deb` and `npm run dev`.
- **The DHCP socket hears every interface.** `lease.ts` is written so that a packet from the
  office LAN gets silence; keep it that way (no unicast replies, no NAK, nothing outside the pool)
  and add a test for every new case.
- **The Flex Mini's real packets are in `test/fixtures/flexmini-capture.ts`** (captured
  2026-10-26): its DISCOVER, its discovery announcement, and the Mac's own DISCOVER on the same
  link. Test against those first; `test/fixtures/dhcp.ts` builds the message types no capture
  covers yet (REQUEST, RELEASE, DECLINE). When a capture of the OFFER/REQUEST/ACK exchange or an
  inform body exists, it goes into the capture file and replaces the hand-built case.

## Do not weaken the invariants

- Commands run through `run()`/`runJson()` (`execFile`, argument array, no shell). The single
  exception is elevation in `privilege.ts`, where every interpolated value goes through `shQuote`
  or `psEscapeDouble`.
- Elevation goes through `privilege.ts` only — never call `sudo` or `pkexec` from anywhere else.
  Files an elevated script writes go through `scratchFile()` (`util/scratch.ts`): bare `/tmp` is
  refused to root under Linux's `fs.protected_regular`. Long-running elevated scripts end in
  `true`, so that exit 126/127 can mean "the prompt was refused" (`elevationRefused()`); one that
  never reaches its end, like the listening script, exits only with 0, 1 or 128+signal.
- The listening script (`linuxMonitorScript`, `platform/iw.ts`) changes what the machine is
  connected to, so it restores through `trap … EXIT` on every way out, kills `tcpdump` with `kill -9`
  first (SIGTERM does not stop it mid-read), and is tested by running it, under `sh` and under
  `dash`, against stand-ins — keep it that way when it changes (`test/monitor-script.test.ts`). The
  decoder in `monitor/dot11.ts` never reads a station's address or a frame's payload, and
  `monitor/model.ts` has no store that could hold one: a per-device view would be a deliberate new
  feature that says so in SECURITY.md, not a field added on the way past.
- `MAGICETH_MONITOR_REPLAY=<file.pcap>` plays a capture back instead of elevating; it is the only
  way to drive the listening screens without a card that can listen, `npm run ui-check` included
  (its rates are not measurements). A fixture capture keeps only frames of your own devices and the
  beacons of access points; do not commit other people's client traffic.
- Whether a tool is installed is `toolPath()` (`util/tools.ts`), a PATH lookup — never a
  `--version` probe through `run()`, which cannot tell a missing tool from a failing one.
- Parsing stays in exported pure functions so it can be unit-tested without touching hardware.
- A legend entry (`Hint.keys` in the renderer) holds real `KeyboardEvent.key` values, never
  display text: every entry is a button, and a tap dispatches exactly those keys. The navigation
  keys among them are drawn in the fixed pad, so write a screen's arrows, `Enter`, `Esc` and `Tab`
  into its legend rather than beside a list; `ui-check` taps those as `.pad [data-press=…]`.
- `resources/chipsets.json` is the only chipset source of truth.
