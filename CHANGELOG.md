# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/) and the project uses
[semantic versioning](https://semver.org/).

0.1.0 and 0.2.0 predate this repository's first commit, so they have no tag to link to — the
initial commit already shipped 0.2.0. Tagging starts at 0.3.0.

## [Unreleased]

## [0.8.0] – 2026-12-29

### Added

- **Touch.** Every key in the legend is now a button, the mode cards and list rows are tappable
  (tap to select, tap again to open — except a profile, which a tap only selects, since applying it
  reconfigures the port), the adapter and port chips too, and a pending confirmation has its answer
  as a button beside the question. A tap is turned into the same keypress the
  keyboard would send, so nothing else changed: one layout, the same keys, and plugins get it for
  free. Keys, chips, rows and form fields are at least 48 px tall, a pressed one fills so it shows
  around a fingertip, and a form carries `Enter save` and `Esc cancel` in its legend, where they stay
  in view on a short screen.
- **A navigation pad that never moves.** The arrows, `Enter`, `Esc` and `Tab` sit in a pad of seven
  buttons at the right edge (under the screen, at the right, when held upright), the same on every
  screen; a key a screen does not use is dimmed in its place. Each screen's own keys stay in the row
  at the bottom, with the ones that change the network or delete something last and set apart.
- **Icons by touch, keycaps by keyboard.** Used by touch, every key shows an icon with its key in a
  corner; the first keystroke brings the keycaps back. Nothing moves when it switches, and every
  key keeps its label. Icons from Lucide (ISC).
- **A tap has to be meant.** A press acts when the finger lifts, on the button it landed on, after
  little movement and less than 0.8 s — sliding off, scrolling and a resting thumb do nothing. A
  tap on `M`, `U` or `Enter apply` asks first even on a dongle (a key still acts at once), and a
  question raised by a tap is answered by the button beside it, not by tapping the key again. A
  mouse click acts like the key. The mouse events a browser sends after a tap no longer land on the
  screen the tap opened. A thumb resting on the screen while the machine is held neither freezes it
  nor blocks another finger's tap, and a press acts on what was selected when it began: if a
  dongle plugged in just then takes the selection, or withdraws the question being answered, the
  press does nothing.
- **Three key sizes and a layout that follows the window.** `Keys` in the top bar switches between
  large (for a finger), medium and small (a keyboard legend, without the pad); the choice is
  remembered, and a touch screen starts large. The arrangement follows the window's shape: the pad
  at the right edge when wide, under the screen when upright, and a narrow column beside other work
  gets the keys as a grid of tiles above the pad.
- **Keep on top.** `On top` in the top bar keeps the window above others on macOS, Windows and
  Linux under X11. Under Wayland the desktop decides, and the app says where GNOME offers it.
- **Plugins: `KeyHint.icon`** (API 1, by addition) picks an icon for a key from the app's list, and
  a plugin's screen now has `Tab` in its legend, so it can be left by touch.
- **An icon of its own**, in place of Electron's: the Ethernet port the app already draws, with a
  spark.
- **The start screen sets the computer up.** Under the three modes it lists the tools the app leans
  on that are missing (`iw`, `curl`, `tcpdump` on a fresh Ubuntu), each line a button for the key
  that fixes it, and `K` installs them with the system's package manager; on Linux, `A` installs, after a confirming press and one prompt, a
  sudoers rule for a fixed helper so that no privileged action asks for a password again (see
  SECURITY.md — it is root for that account). Nothing is shown where nothing is missing.
- **Listening to the air (Linux, `M` in Wi-Fi mode).** Where the card has monitor mode — the Intel
  AX201 of the Fortis laptop is the target — one elevated script puts Wi-Fi aside, hears every
  channel in turn and puts Wi-Fi back on every way out. The screens work on what it hears as they do
  on a scan, and add what a scan cannot know: frames per second and retries per channel beside the
  load each access point claims, quiet channels and channels the card refused, hidden networks,
  each access point's share of the air and its deauthentications, and `K` to hold the radio on one
  access point's channel. Nothing is sent; only radio and 802.11 headers are read, no station's
  address is kept, and the capture is deleted when you stop. `MAGICETH_MONITOR_REPLAY=<file.pcap>`
  plays a capture back for development. Not yet run on a card — LINUX-TEST.md section 7.
- **Linux builds: a `.deb`** (x64, arm64) next to the AppImage, carrying electron-builder's AppArmor
  profile for Ubuntu 24.04's user-namespace restriction and `tcpdump`, `iw`, `curl` as Recommends.
  Installed and run on Ubuntu 26.04 on the Fortis laptop (GNOME on Wayland, sandbox on): the start
  screen, the Ethernet readout, a Wi-Fi scan and Configure's plugin list. Nothing privileged has
  run there yet.
- **Profiles on Linux go through NetworkManager** where it manages the port: a connection of the
  app's own, in memory, replaced on every apply and brought back on a replug. Static profiles now
  carry their DNS servers there, and a DHCP profile no longer needs `dhclient`, which Ubuntu 24.04
  does not install. Ports NetworkManager does not manage keep the `ip`/`dhclient` script.

### Fixed

- **The Linux port survey could not write its file.** Root was appending to a file the app had
  created in `/tmp`, which Linux's `fs.protected_regular` refuses; the elevated scripts now write
  into a per-user scratch directory and root creates the file itself.
- **A refused admin prompt is recognised the same way everywhere.** pkexec's exit 126 was not, so
  a dismissed dialog left a Linux survey "running" at zero frames.

- **Legends that named keys that did nothing.** The mode chooser claimed `Tab` switched modes (it
  now does); the empty Ethernet screen offered `Esc` while swallowing it; the profile panel
  advertised `1`–`9` without applying anything, and kept the dashboard's keys in the footer while
  they were inert; the saved-recordings list said `Tab` went to Ethernet when it went to Configure.
  Each now says what it does, and does what it says.
- **Enter saves the profile editor**, as it already did a plugin's form.
- **The Wi-Fi selection stays on its network when the list re-sorts.** It was a position, so a push
  that moved another network into it moved the highlight with it, and the next `Enter` opened that
  one. An open network or access point that is no longer heard now steps back to the list.

### Changed

- **Deleting a profile asks first.** `Backspace` names the profile and waits for a second press; a
  deleted profile cannot be brought back.
- **A confirmation cannot be answered by accident.** A held key's auto-repeat no longer counts as
  the second press, nor does the same key again within 0.4 s.
- **The window fits the screen.** Its height is capped at the display's work area, so on an 11.6"
  laptop the legend is not pushed below the bottom edge, and on a small screen (a work area at most
  1366 px wide: a 10–12" laptop or a tablet) it starts maximized, with the content in one column
  at most 1000 px wide.
- **Whether a tool is installed is a PATH lookup**, not a `--version` run; it also looks in the sbin
  directories Debian keeps off a user's PATH, where `iw` lives.

## [0.7.0] – 2026-10-28

### Fixed

- **macOS builds open again when downloaded.** 0.5.0 and 0.6.0 shipped `magiceth.app` with
  Electron's own ad-hoc signature but no resource seal — electron-builder had been told to skip
  signing — which Gatekeeper reads as tampering: a copy that came through a browser was "damaged
  and can't be opened", with no Open Anyway on offer. A locally built app carries no quarantine
  flag, so nothing on the build machine noticed. electron-builder (now 26) ad-hoc signs the whole
  bundle, Wi-Fi helper included; a download now gets "Apple could not verify" and System Settings →
  Privacy & Security → Open Anyway runs it. Still no Developer ID and no notarization. The release
  checklist now proves the seal before anything is published.

### Changed

- **Electron 33 → 45** (Chromium 156, Node 24). Electron 33 had been out of support since
  April 2025. macOS 13 or later is now required (was 11). CI runs on Node 24, and `npm ci` no
  longer downloads Electron, which fetches its binary on first use since Electron 42.
- Upgrading may ask for Location access once more: an ad-hoc signature changes with every build.

## [0.6.0] – 2026-10-28

### Added

- **Configure mode** — a third mode (`3`/`C`) that uses the port to set a device up, built as a
  plugin system. A plugin is a folder with a `package.json` and an `index.js`; the app reads only
  the manifest until you open one, draws the screen the plugin describes (text, table, list, log,
  form, raw html), forwards every key to it and shows a bar with `Esc` to leave. Built-in plugins
  live in `src/plugins/`, yours in `Documents/magiceth/plugins`. The contract is
  `src/shared/plugin.ts`.
- **UniFi adoption plugin** — points a factory-default UniFi device, the SSH-less Flex Mini
  included, at a remote controller from the dongle: an in-process DHCP server on the port hands
  out option 43 naming the controller (answering only the `ubnt` vendor class, only from its own
  pool, only on the port's own broadcast, never a NAK), the laptop shares its internet with the
  device for the session, and discovery on UDP 10001 shows the device with model, firmware and
  whether it is still factory default. One admin prompt per session holds an extra address on the
  port; the same script removes it, caps the session at fifteen minutes, and on Linux lowers
  `ip_unprivileged_port_start` to 67 meanwhile. The switch's real packets are the test fixtures.
  A device that goes quiet on discovery after its lease has taken the adoption, and the screen
  says so. Sharing the internet is macOS-only in this release — on Windows and Linux the plugin
  refuses to start, and the backlog has the work.
  Verified end to end on macOS on 2026-10-28 with a USW-Flex-Mini against a self-hosted UniFi OS
  Server on the internet, its Override Inform Host set to its hostname: lease, adopted and
  provisioned on the bench, Online again from another network after a power cycle.
- **Plugin API 1, documented and locked** — [docs/PLUGINS.md](docs/PLUGINS.md) is the reference
  for writing a plugin (manifest, module format, lifecycle, every block, the host member by member,
  the DHCP service, stability policy), with the contract embedded and a test keeping the two
  identical; `examples/plugins/hello` is a complete plugin to copy, held to the contract by a test
  and driven by `npm run ui-check`.

### Changed

- `Tab` cycles Ethernet → Wi-Fi → Configure instead of toggling two modes.
- The plugin chooser is one list sorted by title with type-to-search; plugins shipped with the app
  carry a `built in` mark and every row names its author. The built-in plugin shares nothing with
  the app at runtime — the build fails if its bundle requires anything a user plugin could not.
- The elevated PowerShell window on Windows is hidden; a fifteen-minute session with a console on
  screen read as something stuck.
- Recordings and user plugins resolve the same `Documents/magiceth` folder through one helper.

## [0.5.0] – 2026-10-09

### Added

- **WLAN mode** — a Wi-Fi scanner alongside the existing port diagnostics, reached from a new mode
  chooser on startup (`Tab` switches, `Esc` steps back). Lists every network in earshot, the access
  points behind each one, and for each access point its channel, band, width, PHY generation with
  MIMO stream count, security, channel utilization, client count and country — all decoded from the
  raw beacon, so none of it needs monitor mode.
- **Wi-Fi mode on Linux and Windows** — Windows verified on one machine, Linux not yet run on
  hardware. Linux reads the
  kernel's scan cache with `iw` after asking NetworkManager for a sweep, and without NetworkManager
  one `pkexec` prompt starts a scan loop that stops by itself. Windows runs a PowerShell helper
  against the native WLAN API, which since Windows 11 24H2 needs Location consent; a refused scan
  opens the Location settings page and says what to turn on — and `O` offers to turn it on for
  you, after a confirming press and a UAC prompt, because the first Windows machine this ran on had
  Location pinned off by a policy key a privacy tool had left behind. The OS-specific half now sits behind
  `PlatformOps.scanWifi`, so the model, the recordings and the screens are the same code on all
  three — see [docs/WIFI-FINDINGS.md](docs/WIFI-FINDINGS.md) for what each OS has been checked
  against and what is still waiting for a machine.
- **Channel width is read from the beacon's own operation elements** (HT, VHT, HE), which is what
  gives Windows a width at all and cross-checks CoreWLAN on macOS: both say 160 MHz for the same
  radios. The country code is read from the beacon too, and an access point still sending only the
  old WPA element is called WPA rather than Open.
- **Recording** (`L`) — keeps scanning and tracks every access point over time, giving min/max/avg
  for signal, clients and channel load. Access points met along the way are kept even once they
  stop being heard, which is the point of walking a site with it.
- A small Swift **Wi-Fi helper**, shipped as its own signed `.app` inside the app's resources.
  macOS hands out BSSIDs and beacon information elements only to a process with a bundle identity
  holding a Location grant, and root does not substitute — the measurements behind that claim are
  in [docs/WIFI-FINDINGS.md](docs/WIFI-FINDINGS.md).

- **Recordings are saved** to `~/Documents/magiceth` as two CSVs: a time log appended while the
  recording runs, and an aggregate written when it stops carrying min/max/average signal, clients
  and channel load per access point, grouped so every access point of one network sits together.
  The app reads those same files back — `S` lists past recordings, opening one shows it through the
  ordinary screens, and `F` reveals it in the file manager. A run of fewer than three snapshots
  deletes itself, and quitting mid-recording still finalises the file.
- **Manufacturer lookup** from the IEEE OUI registries (`resources/oui.json`, generated by
  `scripts/fetch-oui.mjs`, all three assignment tiers with longest-prefix matching). An access
  point with a randomised BSSID cannot be looked up at all, so those are named from their beacon's
  vendor elements instead and a Ubiquiti radio is identified either way; the UI says which of the
  two it was. Vendor appears in the detail view and in both recording CSVs.
- **Clients and overlap per channel.** The channel view now shows how many stations each channel
  is carrying and how many access points bleed onto it from neighbouring channels, and `C` cycles
  on into a grouped view — the non-overlapping thirds on 2.4 GHz, the named regulatory blocks
  above it. Client counts are de-duplicated per radio: a radio broadcasting five SSIDs advertises
  the same station count five times, and summing them naively read 98 clients in an office where
  there were 37. Overlap is computed from each access point's real occupied spectrum rather than
  from channel numbers, so 1, 6 and 11 come out clear of each other.
- **Channel view** (`C`) — how many access points share each channel, the strongest signal there,
  and the highest load any of them advertises. The question that follows "who else is on channel 6".

### Changed

- **The key legend no longer scrolls away.** The window is a fixed frame now — topbar, notice and
  status line pinned at the top, the legend pinned at the bottom, and only the middle scrolling —
  so on a list of 28 networks or 19 channels you can still see what the keys do. Arrow keys carry
  the scroll with the selection, and your place in a list survives the push updates that arrive
  while a scan or recording is running.

- The renderer is split into `main` (entry and dispatch), `shell` (mode, notice bar, confirmations),
  `view` (pure formatters), `ethernet` and `wlan`. Ethernet mode behaves exactly as before.
- `WifiTrack` carries the descriptive attributes of its access point (security, PHY, MIMO streams,
  vendor, width, country), so a track describes itself and a saved recording needs nothing else.
- Each platform's build ships only its own Wi-Fi helper — the macOS `.app` under `mac`, the Windows
  `.ps1` under `win`, nothing on Linux — where a top-level `extraResources` used to put the macOS
  bundle into every build. `npm run package` no longer needs `sh` to exist.

## [0.4.0] – 2026-08-26

### Added

- **Built-in Wi-Fi and Ethernet are listed too**, so there is a port to diagnose with no dongle
  attached. Loopback, bridges, Docker/veth, VPN tunnels and internal plumbing stay hidden, decided
  by a structural signal on each OS rather than by matching names — see
  [what counts as an adapter](docs/ARCHITECTURE.md). Dongles sort first and one you plug in takes
  the selection by itself; USB detection is unchanged and independent, so no new rule can hide a
  dongle. `Dongle` is now `Adapter` throughout, with a `kind`.
- **Speed test** (`T`) — what the uplink behind the port actually delivers, both directions, bound
  to the dongle so it measures the port rather than whatever holds the default route. Figures
  appear within a second and update as it runs, so a slow uplink is obvious long before the test
  ends. It transfers real data to `speed.cloudflare.com`, capped at 200 MB or 10 s per direction,
  and runs only when you press `T`. `curl` does the transfer and the bytes are counted as they
  stream, so there is no output format to parse — and no test at all where `curl` is missing,
  which the app says out loud instead of failing.

### Changed

- The survey (`C`) and speed test (`T`) explain themselves on the first press and start on the
  second, and their standing hint paragraphs are gone — the explanation now appears exactly when it
  is relevant instead of taking up the window forever. Stopping either one is still immediate. The
  principle behind the split is written down in the README: cheap things (diagnostics, ping, DNS)
  happen by themselves, expensive ones (someone else's bandwidth, an admin password) need intent.
- `M`, `U` and applying a profile now ask before acting **on a built-in port** — the machine's own
  connection is not something a stray keystroke should reconfigure. Dongles still act on the first
  press. Any other key cancels the pending confirmation. The prompt is in a sticky notice bar,
  because the window scrolls past a static one: a confirmation you cannot see is worse than none,
  since the first press then looks like it did nothing.
- The badge says `WI-FI` or `BUILT-IN` instead of `UNKNOWN` for the machine's own ports. The
  chipset database only covers USB dongles, so `UNKNOWN` there read as "we do not recognise your
  laptop", and the chipset view now says as much rather than showing empty USB rows.
- Link speed reads `up` rather than `up · —` when there is no negotiated rate to report, which is
  what macOS does for Wi-Fi.
- Windows 11: MAC rolling is now recorded as verified on real hardware. It was confirmed against
  0.2.0; the only change to `winSetMacScript` since is that the adapter name goes through
  `psEscapeDouble`, which is byte-identical for an ordinary name like `Ethernet 3`, so the result
  carries over.
- Pings now send five packets instead of two, so packet loss is a figure rather than a coin flip
  (two packets could only ever report 0/50/100%). macOS and Linux space them 0.2 s apart and
  finish in under a second — faster than the two-packet run they replace; Windows has no interval
  flag and takes about four.
- Latency rows show jitter and always state the loss, `0% loss` included. The old rendering hid a
  zero, which made "measured, clean" and "never really measured" look identical.

### Fixed

- Linux: a `udevadm` that fails no longer removes the interface from the list altogether. udev is
  what identifies a dongle, but sysfs has already proved the port is real hardware and said whether
  it is wireless — so the port is listed unidentified instead of vanishing. This mattered less when
  only dongles were listed; now it would have meant no ports at all.
- Windows: a USB dongle is never dropped by the new virtual/hardware filter. The PnP ID already
  proves what it is, and no heuristic on a platform we cannot test against gets to hide the one
  thing the tool exists for. The same rule already holds on macOS.

## [0.3.0] – 2026-08-05

### Added

- **Port survey** (`C`) replaces the old LLDP/CDP listener. It captures until you stop it and lists
  every 802.1Q VLAN on the port as it is discovered, with a frame count and the addresses seen
  inside each — read straight off the wire, so it works on any switch rather than only on ones that
  advertise. LLDP/CDP still contributes the switch name, port and management IP when offered. The
  panel shows how long the capture has run, and says up front that a quiet VLAN can take ~30 s to
  appear.
- Chipset sub-view (`I`): max speed, VLAN support, reselling brands and the raw USB VID:PID — the
  capabilities that were already in `chipsets.json` but never shown. The USB IDs are what a
  "please add this chipset" issue needs for a dongle that isn't in the database.
- CI (`.github/workflows/ci.yml`) running prettier, typecheck, lint and tests on every push and PR.
- Screenshots in the README (`docs/screenshot*.png`).
- [`docs/BACKLOG.md`](docs/BACKLOG.md) — known gaps with the evidence behind each, linked from
  CONTRIBUTING.
- [`AGENTS.md`](AGENTS.md) — working notes for automated contributors, including how to drive and
  screenshot the app on macOS without verifying against a stale Electron instance.
- [`docs/VLAN-FINDINGS.md`](docs/VLAN-FINDINGS.md) — what the VLAN claims are actually worth,
  measured on two dongles across an unmanaged switch. 802.1Q tagging is **confirmed** on both the
  ASIX AX88179A and the Realtek RTL8153, so the `vlan: true` flags in `chipsets.json` are correct.
  The LLDP parser now has a fixture captured off real hardware — `tcpdump` prints "TLV" in every
  header and nests the port VLAN under an org-specific TLV, neither of which the hand-written
  fixture showed.

### Fixed

- VLAN/switch discovery worked in no case at all, and leaked a root `tcpdump` on every attempt. The
  capture was stopped with `kill`, but SIGTERM does not stop `tcpdump` while its BPF read is
  blocked — so `wait` hung, `do shell script` never returned the output it had collected, the
  `execFile` timeout handed back an empty string, and that became "none heard". Proven by running
  the wrapper both ways with frames on the wire: with `kill` it never returned and left the process
  alive; with `kill -9` it returned on time with the output intact. Every capture now uses SIGKILL.
- macOS: two dongles no longer show up as three. Some drivers (Realtek RTL8153) publish
  `IOMACAddress` on more than one node of the `ioreg` tree, so the same dongle was emitted twice
  and `joinDarwinAdapters` had no dedup — the ASIX used for development publishes it once, which
  is why this only surfaced with a second dongle attached.
- The dongle selector chips lead with the device name (`en9 · AX88179 / AX88179A`), so two dongles
  of the same model can be told apart. They are also shorter, so the selector stops wrapping.
- A dongle plugged in **without a network cable** is now detected. The hotplug poll watched
  `os.networkInterfaces()`, which omits interfaces that have no address — so a cable-less dongle
  (and its removal) never moved the signature. The real enumeration now also runs every ~4.5 s.
- A self-assigned `169.254.x.x` address no longer reads as a healthy IP: the address is marked
  `link-local` and the DHCP row says `no server answered` instead of showing a green "INIT". The
  link itself stays green, because the cable really is fine. The DHCP row likewise stays amber
  while a lease is still being negotiated and there is no address yet.
- Diagnostics failures are shown in the app instead of only in the console. On Windows a blank
  PowerShell reply used to leave the UI on "Waiting for diagnostics…" with no explanation.
- Windows: the adapter name is escaped before it goes into the elevated PowerShell scripts, so a
  name containing `$`, `"` or a backtick no longer breaks (or reshapes) the command.
- Stored profiles are format-validated when loaded, keeping a hand-edited `profiles.json` out of
  the elevated command line built for `netsh`. `NetInfo.dnsServers` is filtered through
  `isValidIpv4` on all three platforms so a parser can never feed it a malformed address.
- The profile rows sat ~40px right of their own section title: the global reset clears margin but
  not padding, so the `<ul>` kept its default indent. They are now aligned, roomier, and the index
  is drawn as the keycap you press to apply it.
- Linux: DHCP is detected from the address lifetime reported by `ip -j addr` instead of always
  reporting "static". Undo after applying a static profile now returns the interface to DHCP
  rather than restoring the old address statically. _Not yet verified on real hardware._

### Removed

- Unused `system:snapshot` / `adapters:changed` IPC surface left over from the M0 spike, along
  with the three shared types that only existed to carry it.
- The one-shot `discover:run` channel, replaced by `survey:start` / `survey:stop` plus a
  `survey:update` push — a capture that runs until stopped cannot be a single request/response.

### Changed

- `capabilities/discover.ts` is now `capabilities/survey.ts`, and `DiscoveryResult` /
  `DiscoveryStatus` are `SurveyResult` / `SurveyStatus`, so the code is named after what it does.
  `parseDiscovery` keeps its name: it really does parse the discovery protocols, LLDP and CDP.
- The whole repo is Prettier-formatted, and `test/**` is now type-checked.

## 0.2.0 – 2026-07-23

### Added

- Inline profile management: create (`N`), edit (`E`), and delete (`Backspace`) profiles directly in
  the profile panel, with a form filled in using the mouse. Field validation (IPv4, prefix/netmask,
  DNS, MAC) via a shared, tested validator.
- The version number is shown in the app's topbar (injected at build time from `package.json`).

### Fixed

- Windows: dongle identification read the wrong casing on the `Get-NetAdapter` property
  (`PnpDeviceID` → `PNPDeviceID`), which meant USB dongles weren't detected. All
  PowerShell JSON keys are now set deterministically via calculated properties.

## 0.1.0 – 2026-07-23

### Added

- **Dongle identification** via USB `VID:PID` against a built-in chipset database (`chipsets.json`).
- **Diagnostics**: IP/mask, gateway, DNS, full DHCP info, link speed/duplex, and MAC — run
  automatically on link.
- **Connectivity test**: ping to the gateway + `1.1.1.1`/`8.8.8.8` bound to the dongle, plus a DNS test.
- **VLAN/switch discovery** (optional) via passive LLDP/CDP listening with `tcpdump`.
- **Active control**: roll MAC, switch between DHCP/static profiles, undo — with per-action elevation.
- Platform support for Windows/macOS/Linux (arm64 + amd64); packaging via electron-builder (unsigned).
- macOS live-verified; Linux/Windows implemented against documented format with unit-tested parsers.

[Unreleased]: https://github.com/carlhannes/magiceth/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/carlhannes/magiceth/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/carlhannes/magiceth/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/carlhannes/magiceth/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/carlhannes/magiceth/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/carlhannes/magiceth/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/carlhannes/magiceth/releases/tag/v0.3.0
