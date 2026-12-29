# magiceth

> One-handed network diagnostics: a wired port through a USB dongle, or the Wi-Fi around you.

![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)
![arch](https://img.shields.io/badge/arch-arm64%20%7C%20amd64-lightgrey)
![license](https://img.shields.io/badge/license-WTFPL-green)

Plug in a USB-ethernet dongle, connect it to a network port, and immediately see everything a
network technician needs to troubleshoot the port — IP, DHCP, gateway, DNS, link speed, ping
to the gateway and the internet, throughput in both directions, and (optionally) VLAN/switch info
via LLDP/CDP. Change the MAC address or switch between saved DHCP/static profiles with a couple of
keystrokes. Everything is designed to be operable **with one hand** — for the technician holding
the laptop in the other up by the rack.

The machine's **own Wi-Fi and built-in Ethernet** are listed too, so there is something to
diagnose with no dongle attached. Dongles always sort first, and one you plug in takes the
selection by itself.

**Wi-Fi mode** points the same idea at the air: every network in earshot, the access
points behind each one, and for each of them channel, width, band, PHY generation with MIMO stream
count, security, channel utilization, client count and manufacturer — all read out of the raw
beacon, so scanning needs no monitor mode and your connection stays up. Press `L` and it records
while you walk a site, writing CSVs you can open in a spreadsheet. On a Linux laptop whose card can
listen, `M` goes further: it hears every channel at once and shows how busy the air really is.

**Configure mode** uses the port to set a device up rather than to look at it. It is a small
plugin system; the plugin it ships with adopts a factory-default UniFi switch or access point —
the SSH-less Flex Mini included — to a remote controller, by serving DHCP option 43 on the port
and sharing this laptop's internet with the device for the session. Your own plugins go in
`Documents/magiceth/plugins`.

The app opens on a chooser between the three; `Tab` cycles through them at any time.

<p align="center">
  <img src="docs/shots/screenshot-modes.png" alt="The mode chooser shown on startup" width="420">
</p>

Works on **Windows, macOS, and Linux** (arm64 + amd64). The tool is a thin Electron GUI that
orchestrates the OS's own network commands — no custom drivers, no background service.

<p align="center">
  <img src="docs/figure-ethernet.png" alt="A port with no DHCP server, and the port survey listing the VLANs on a trunk" width="840">
</p>

<p align="center">
  <em>Left: a port with no DHCP server — link up at 1 Gbit/s full duplex, but the address is a
  self-assigned 169.254 one and nothing answers, diagnosed without typing a command. Right: the
  port survey (<code>C</code>) listing every VLAN carried on a trunk.</em>
</p>

<p align="center">
  <img src="docs/figure-wlan-scan.png" alt="Nearby networks, and every access point behind one of them" width="840">
</p>

<p align="center">
  <em>Wi-Fi mode in an office. Left: dozens of access points grouped under the network names you
  would actually recognise them by. Right: opening one shows every access point serving it — here
  thirteen, across both bands at 20, 40 and 160 MHz, with more than one sharing channel 6. The key
  legend stays put however long the list gets.</em>
</p>

---

## Features

- **Ports, not just dongles** — USB dongles plus the machine's built-in Wi-Fi and Ethernet. Loopback, bridges, Docker/veth, VPN tunnels and internal plumbing are left out, using a structural signal on each OS rather than name matching: on macOS the ports macOS itself made into network services, on Linux the sysfs `device` entry only real hardware has, on Windows the `Virtual`/`HardwareInterface` properties.
- **Identification** — detects the dongle on insertion and shows chipset + capabilities (VID:PID is looked up against a built-in database). Press `I` for the chipset sub-view: max speed, VLAN support, the brands that resell it and the raw USB IDs. Deltaco, Plexgear, Saitech, Apple, UGreen, and others are resellers — the underlying chipset (ASIX, Realtek, …) is what matters.
- **Diagnostics** — IP/mask, gateway, DNS, full DHCP info (server, lease, domain), link speed/duplex, and MAC. Runs automatically as soon as the dongle gets link.
- **Connectivity test** — pings the gateway + `1.1.1.1`/`8.8.8.8` _bound to the dongle_ (not via Wi-Fi), plus a DNS test against the DHCP-assigned server. Five packets per target, so latency comes with jitter and a packet-loss figure that means something.
- **Speed test** _(manual, `T`)_ — measures what the uplink behind the port actually delivers, in both directions, bound to the dongle. Numbers appear within a second and update as it runs, so a 1 Mbit uplink is obvious long before the test ends. It transfers real data to `speed.cloudflare.com` — up to ~200 MB each way, about 20 s — and **never runs on its own**; `T` starts it and `T` stops it early.
- **Port survey / VLAN discovery** _(optional, macOS/Linux)_ — press `C` on an uplink and every 802.1Q VLAN carried on it is listed as it is discovered, with a frame count and the addressing seen inside each one. It reads the tags straight off the wire, so it works on **any** switch, managed or not — no LLDP required. When the switch does advertise, LLDP/CDP adds its name, port and management IP on top. Runs until you stop it. Not implemented on Windows (it would need tshark + Npcap); the app says so instead of failing. Measured behaviour and the evidence behind it: [docs/VLAN-FINDINGS.md](docs/VLAN-FINDINGS.md).
- **Active control** — roll a new (locally-administered) MAC, switch between DHCP and static profiles, create/edit profiles inline, and undo the last change.
- **WLAN mode** — the same idea pointed at the air. Every network in earshot, the access points behind each one, and per access point: channel, band, width, PHY generation with MIMO stream count (`802.11be, MIMO 4×4`), security read from the actual AKM suites, channel utilization, client count, country, and the
  manufacturer looked up from the IEEE OUI registries — including for the randomised BSSIDs modern
  access points use, where the maker is recovered from the beacon's own vendor elements instead. All of it is decoded from the raw beacon, so **scanning needs no monitor mode and never disconnects you** — your Wi-Fi keeps working while you scan; listening (`M`, Linux) is a separate key that does disconnect, and says so. Press `L` to record: it keeps scanning while you walk a site and gives min/max/average for signal, clients and channel load, keeping access points you have moved away from. macOS and Windows hand out this detail only to an app allowed to use your location, which magiceth asks for once on macOS and points you to in Settings on Windows; Linux reads it straight from `iw`. Verified live on macOS and Windows 11; on Linux a scan has run on Ubuntu 26.04, the rest not yet — see [docs/WIFI-FINDINGS.md](docs/WIFI-FINDINGS.md) for exactly what is and is not obtainable on each.

### Cheap things happen by themselves; expensive things need intent

Everything the tool does falls into one of two classes, and which one it is decides how it starts.

**Cheap enough to be automatic.** Reading OS state, a handful of ping packets, one DNS query — a
few kilobytes and a second or two, on a network that will not notice. These run on their own the
moment a port appears or its link changes, because "plug it in and see" is the entire promise. No
key needed, no permission needed.

**Expensive enough to want intent.** The speed test moves up to 400 MB across someone else's
uplink. The port survey wants an admin password and then captures traffic for as long as you leave
it running. Neither ever starts by itself, and neither starts on a single keystroke: **the first
press explains what it is about to do, the second press does it.** Any other key in between
cancels it.

That is also why those two have no standing hint text. Instead of a paragraph sitting on screen
being scrolled past forever, the explanation appears exactly when it is relevant — as the thing you
are agreeing to. The list stays short and the window stays readable.

**Changing configuration** is the same idea applied to risk rather than cost. `M`, `U` and applying
a profile act on the first press on a **dongle** — one-handed operation at a rack is the point —
but ask first on a **built-in** port, because that is the machine's own connection and a stray
keystroke should not be able to take it down.

## Hardware support

Most USB-ethernet dongles are built on a handful of chipsets. `magiceth` recognizes them via
`USB VID:PID` (see [`resources/chipsets.json`](resources/chipsets.json)) — including ASIX AX88179/772,
Realtek RTL8153/8152/8156, Microchip/SMSC LAN7500/7800, and Apple's USB adapter. Unknown dongles
usually work anyway via the OS's own driver — press `I` for their raw USB IDs, which is exactly
what a "please add this chipset" issue or PR needs.

<p align="center">
  <img src="docs/figure-ethernet-panels.png" alt="The chipset sub-view and the profile panel" width="840">
</p>

<p align="center">
  <em>The two Ethernet sub-views: the chipset readout (<code>I</code>) with capabilities and raw
  USB IDs, and the profile panel (<code>P</code>).</em>
</p>

## Platform status

| Platform                    | Status                                                                                                                                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **macOS 13+** (arm64/amd64) | Read-only diagnostics live-verified; privileged actions manually verified; **Wi-Fi mode** and **Configure mode** live-verified                                        |
| **Windows 11** (x64)        | Identification, diagnostics, ping, DHCP/static profile switching, MAC rolling and **Wi-Fi mode** all verified on real hardware; Configure mode not yet                |
| **Linux** (arm64/amd64)     | The `.deb` runs on Ubuntu 26.04 (x64): Ethernet readout and a Wi-Fi scan live; privileged actions, listening and Configure mode not yet — **verify on real hardware** |

On Linux the DHCP-vs-static readout is inferred from the address lifetime that `ip -j addr`
reports, which is the one part of the port readout that has not been checked against a live
machine yet.

## Installation

### Prebuilt binary

Download the latest build for your platform from [Releases](https://github.com/carlhannes/magiceth/releases).
The builds are ad-hoc signed and not notarized (internal tool, no developer certificate), so the
first launch asks for a confirmation — see [SECURITY.md](SECURITY.md).

- **macOS 13 or later.** Drag magiceth from the disk image into Applications first — opened
  straight from the image, the approval below cannot be saved and macOS asks again every time.
  Opening the app says "Apple could not verify…". Click Done, then System Settings → Privacy &
  Security → scroll to Security → **Open Anyway**; the button is there for about an hour after the
  attempt. Right-click → Open no longer works since macOS 15. The 0.5.0 and 0.6.0 downloads are
  refused as "damaged" instead, because their bundle shipped with a broken seal: fetch a newer
  build, or strip the quarantine flag before opening —
  `xattr -d com.apple.quarantine ~/Downloads/magiceth-0.6.0-arm64.dmg`.
- **Windows.** SmartScreen says "Windows protected your PC": More info → **Run anyway**.
- **Linux.** Install the `.deb` — `sudo apt install ./magiceth_<version>_amd64.deb` (or
  `_arm64`) — which puts in place the AppArmor profile Ubuntu 24.04 needs for Electron's sandbox
  and a launcher in the menu. The AppImage is for distributions without `.deb`; on Ubuntu 24.04 it
  needs `libfuse2t64` and still trips the sandbox restriction. The first screen lists anything the
  app leans on that is missing (`iw`, `curl`, `tcpdump`) and offers to install it.

### From source

```sh
git clone https://github.com/carlhannes/magiceth.git
cd magiceth
npm install
npm run dev        # starts the app in development mode
```

## Usage

Launch the app (does **not** require admin). It opens on a chooser with three modes — press `1`/`E`
for **Ethernet**, `2`/`W` for **Wi-Fi** or `3`/`C` for **Configure**. `Tab` cycles through them at
any time and `Esc` steps back out. Everything is controlled from the keyboard, or by touch: every
key in the legend is also a button — the arrows, `Enter`, `Esc` and `Tab` in a pad that stays in
the same place on every screen, each screen's own keys in the row at the bottom — the mode cards
and the list rows are tappable — tap a row to select it, tap it again to open it — and a pending
confirmation has its answer as a button beside the question. A profile is the exception: a tap
only selects it, and `Enter apply` or its number applies it. Used by touch the buttons show icons,
with the key in a corner; the first keystroke brings the keycaps back. `Keys` in the top bar
switches between three key sizes — large for a finger, medium, and small, a keyboard legend
without the pad — and the layout follows the window, down to a narrow column beside other work.
`On top` keeps the window above others (on GNOME under Wayland the desktop does that itself:
Alt+Space → Always on Top). A tap acts when the finger
lifts, on the same button, without sliding; and a tap on `M`, `U` or `Enter apply` asks first even
on a dongle.

If something the app leans on is missing — `iw` or `curl` on a fresh Ubuntu, `tcpdump` where it was
never installed — the start screen says so under the three modes, and `K` installs it with the
system's package manager (one admin prompt, or none after `A`, see
[Privileged actions](#privileged-actions)). On a Mac or a Windows machine those tools ship with the
system, so the card never appears there.

### Ethernet mode

With a dongle plugged in, identification and diagnostics are shown automatically.

| Key               | Action                                                       |
| ----------------- | ------------------------------------------------------------ |
| `↑` `↓`           | Switch selected port (or navigate the profile panel)         |
| `R` / space       | Re-run diagnostics                                           |
| `C`               | Start / stop the port survey (VLANs on the wire, LLDP/CDP)   |
| `T`               | Start / stop the speed test (real transfer, see above)       |
| `I`               | Open/close the chipset sub-view (capabilities + raw USB IDs) |
| `M`               | Roll a new MAC address                                       |
| `P`               | Open/close the profile panel                                 |
| `1`–`9` / `Enter` | Apply a profile to the adapter                               |
| `N` / `E`         | New / edit the selected profile                              |
| `Backspace`       | Delete the selected profile                                  |
| `S`               | Save the current config as a profile                         |
| `U`               | Undo the last change                                         |

### Wi-Fi mode

Entering the mode scans by itself. The list is networks; opening one shows the access points behind
it; opening an access point shows everything known about it.

<p align="center">
  <img src="docs/figure-wlan-detail.png" alt="One access point in full, and the list of saved recordings" width="840">
</p>

<p align="center">
  <em>Left: one access point in full — the manufacturer comes from the IEEE registry, security is
  read from the actual AKM suites, and the min/max/average figures are what the recording saw while
  walking around. Right: past recordings (<code>S</code>), which open through these same screens.</em>
</p>

| Key           | Action                                                                        |
| ------------- | ----------------------------------------------------------------------------- |
| `↑` `↓`       | Move through the list                                                         |
| `Enter` / `→` | Open the selected network, then the selected access point                     |
| `Esc` / `←`   | Back up a level; from the top, back to the mode chooser                       |
| `R` / space   | Scan again now                                                                |
| `L`           | Start / stop recording — keeps scanning and tracks min/max/avg while you move |
| `M`           | Linux, when the card can listen: start / stop listening (see below)           |
| `K`           | While listening, on an access point: hold its channel / sweep again           |
| `C`           | Channel view, then the same grouped into bands' blocks, then back             |
| `S`           | Saved recordings — open one to view it; `F` reveals it in the file manager    |
| `O`           | Windows only, after a refused scan: turn Location on (asks for admin)         |

**Listening (`M`, Linux).** A scan asks the radio what it found; listening puts a monitor interface
next to the Wi-Fi card, hears every Wi-Fi frame on every channel in turn, and adds what a scan
cannot know: how many frames per second each channel really carries and how many of them are
retries (next to the load each access point _claims_), channels that are quiet or that the card
refused, hidden networks, each access point's own share of the air, and how many deauthentications
and disassociations it has been seen sending or receiving. It asks first, because **Wi-Fi is off
while it runs** — it is put back when you stop or the app quits (if the app is killed instead, at the script's own
15-minute limit), and takes about ten seconds to reconnect — and because it needs admin (no prompt once the start screen's `A` has run).
Nothing is ever sent. Only radio information and the 802.11 headers are read: the contents of other
people's traffic and the addresses of the devices talking are not looked at, kept or shown. The
capture goes to a temporary file that is deleted when you stop. It needs a card with monitor mode
(the Intel AX201 of the Fortis laptop is the target), `iw` and `tcpdump`; where one is missing the
key is simply not offered. It stops by itself after 15 minutes or 256 MB.

**Recordings are saved to `Documents/magiceth`** as two CSVs you can open in any spreadsheet: a
time log written as you walk (one row per access point per snapshot, at least two seconds apart)
and an aggregate written when you stop (one row per access point with min/max/average signal,
clients and channel load, grouped so every access point of one network sits together). A run
shorter than three snapshots deletes itself, and quitting mid-recording still finalises the file.
The app reads those same files back, so nothing is stored anywhere else. Two things worth knowing:
macOS may ask once for permission to write to Documents, and if that folder syncs to iCloud your
recordings will sync with it.

<p align="center">
  <img src="docs/figure-wlan-spectrum.png" alt="Per-channel congestion, and the same grouped into band blocks" width="840">
</p>

<p align="center">
  <em><code>C</code> cycles through both. Left: each channel with the access points on it, the
  stations they are serving, the load they admit to, and how many more bleed onto it from
  neighbouring channels — the dot follows the advertised load, which is a measurement. Right: the
  same grouped into the non-overlapping thirds on 2.4 GHz and the named regulatory blocks above
  it, where the upper two thirds of 2.4 GHz sit near 50% load while 5 GHz carries more access
  points and more clients at a fraction of that.</em>
</p>

Client counts are what each access point advertises, de-duplicated per radio: one radio
broadcasting five SSIDs reports the same station count five times, so adding them up naively would
have read 30 clients where there were 6. A `≥` means only some of the access points on that
channel advertised a count, so the figure is a floor.

Scanning is passive and read-only: it never associates with anything and never disconnects you.
On macOS the first scan asks for Location access, and on Windows 11 a refused scan opens the
Location settings page and says which two switches to turn on — on both, that consent is the only
way the system will reveal access point identifiers. If Windows says those settings are "managed
by your organization" on a machine that has no organization, a privacy tool has pinned Location
off with a policy key; `O` offers to undo that for you, after a confirming press and a UAC prompt. On Linux the results are read from `iw`
without any privilege; NetworkManager triggers the sweep, and on a machine without it one `pkexec`
prompt does. See [docs/WIFI-FINDINGS.md](docs/WIFI-FINDINGS.md) for what each OS has been checked
against.

### Configure mode

A list of plugins, each a small program that uses the selected port to set something up. `↑`/`↓`
picks one, typing searches the list, `←`/`→` picks the port (the dongle is preselected), `Enter`
opens it and `Esc` leaves it — after a second press if the plugin has something running, because
leaving stops it. Plugins shipped with the app carry a `built in` mark; your own show their folder
and author. Nothing in a plugin folder is read beyond its `package.json` until you open it.

**UniFi adoption** (built in) points a factory-default UniFi device at a remote controller from
this port, without SSH — which is the only way in for a USW-Flex-Mini, a USW-Ultra or the Power
devices. Save a controller once (`N`, its inform URL or just its hostname), connect the device to
the port and **nothing else** (power it from a PoE injector or USB-C), and press `Enter`:

1. The app resolves the controller's address, puts an address on the port and shares this
   laptop's internet with it (one admin prompt), and answers the device's DHCP request with
   option 43 naming the controller and this laptop's DNS servers. Only clients that identify as
   Ubiquiti (`ubnt` vendor class) ever get a lease, and only this port's own broadcast ever
   carries one.
2. The device talks to the controller directly, through this laptop. It appears in the controller
   as pending — click **Adopt** there. It is adopted and provisioned while still on the bench.
3. The device keeps the controller's **Override Inform Host** and comes back online in the
   controller wherever it is cabled in afterwards. Set that override on the controller **once**,
   to its hostname.

| Key     | Action                                                          |
| ------- | --------------------------------------------------------------- |
| `↑` `↓` | Select a controller                                             |
| `Enter` | Start the session on the selected port (asks for admin once)    |
| `S`     | Stop the session; afterwards, back to the list                  |
| `N` `E` | New / edit a controller                                         |
| `D`     | Delete the selected controller (asks for a second press)        |
| `Esc`   | Leave the plugin (asks for a second press while a session runs) |

While it runs the screen shows the controller and its address, the address being served, which
interface the device's traffic leaves through, every lease handed out, and each UniFi device heard
by discovery on UDP 10001 — model, firmware, address and whether it is still factory default — so
you can see the device arrive before it has even asked for an address. A device that goes quiet on
discovery after its lease has taken the adoption; the screen says so.

The session caps itself at fifteen minutes, and the address, the forwarding and the NAT rule are
removed by the same elevated script that added them, even if the app has gone. Forwarding and NAT
are machine-wide while the session runs (see [SECURITY.md](SECURITY.md)); the laptop must be
online, and the start refuses, before any prompt, if it is not, if the selected port is the
laptop's own internet connection, or if the port already has a DHCP server on it. On Linux the
script also lowers `net.ipv4.ip_unprivileged_port_start` to 67 for the session, machine-wide, and
puts it back; on Windows it adds two firewall rules scoped to the app's executable and removes
them; sharing the internet is macOS-only so far, and those two refuse the start. Verified end to
end on macOS on 2026-10-28 with a USW-Flex-Mini and a self-hosted UniFi OS Server on the
internet, its Override Inform Host set to its hostname: lease, adopted and provisioned on the
bench, Online again from another network after a power cycle. Linux and Windows follow the same
procedure in [CONFIGURE-TEST.md](CONFIGURE-TEST.md).

**Writing a plugin.** A folder in `Documents/magiceth/plugins` with a `package.json` and a
CommonJS `index.js` exporting `activate(host)`; the app draws the blocks the plugin describes,
sends every key to it, and gives it the port, a log, a JSON store, command running without a shell
and a DHCP server that answers only what the plugin allows. [docs/PLUGINS.md](docs/PLUGINS.md) is
the complete reference for plugin API 1, which is locked; `examples/plugins/hello` is a finished
plugin to copy. A plugin dropped into the folder appears the next time the mode is opened, and an
edit takes effect the next time the plugin is opened. See the security note below: a plugin runs
with the app's own privileges.

`M`, `U` and applying a profile change real network configuration. On a **dongle** they act on the
first press — that is the one-handed point. On a **built-in** port they ask first and act on the
second press of the same key, because that is the machine's own connection; any other key cancels.

### Privileged actions

Reads/diagnostics run unprivileged. Actions that _change_ the adapter (MAC, IP config) or
capture packets (LLDP/CDP) require admin/root and request it **per action** via an OS prompt
(macOS password dialog, Linux `pkexec`, Windows UAC). A Configure-mode session asks once, to hold
an extra address on the port for its duration; the DHCP server itself runs unprivileged. See
[SECURITY.md](SECURITY.md).

**On Linux you can make the prompts go away.** The start screen offers `A` ("admin once"): one
`pkexec` prompt installs a rule in `/etc/sudoers.d` and a three-line helper in
`/usr/local/libexec`, and from then on every privileged action runs through `sudo -n` without
asking. Read [SECURITY.md](SECURITY.md) before pressing it — it is passwordless root for your
account through that helper, which is what a dedicated field laptop wants and a shared machine does
not. `sudo rm` of the two files puts things back. If your username is not a plain lower-case one the
app will not write the rule; the equivalent by hand is a file `/etc/sudoers.d/magiceth` holding
`<user> ALL=(root) NOPASSWD: /usr/local/libexec/magiceth-elevate` (root, mode 0440, checked with
`visudo -cf`) and the helper itself — `#!/bin/sh` and `exec /bin/sh -c "$1"` — root, mode 0755.

### What leaves the machine

Everything the tool does stays on the local link, with one exception you start yourself: the
speed test (`T`) transfers data to and from `speed.cloudflare.com`. Nothing about your network is
sent with it — it is a volume of filler bytes, timed — but it is outbound traffic to a third
party, it uses real bandwidth on the network under test, and it needs a working internet
connection. It runs only when you press `T`.

The second exception is a Configure-mode session you start: the UniFi plugin forwards the
device's inform packets — Ubiquiti's own encrypted management traffic — to the controller URL
you saved, and nothing else. A plugin of your own can do whatever it was written to do.

## Building & packaging

```sh
npm run build      # compile main/preload/renderer to out/
npm run package    # build an installable app with electron-builder (per platform)
npm run typecheck  # tsc --noEmit (main + renderer + tests)
npm run lint       # eslint
npm test           # vitest (pure parsers/functions)
```

There is no Developer ID and no Windows certificate. electron-builder ad-hoc signs the macOS bundle
as a whole (`identity: '-'` in `electron-builder.yml`), which is what gets a downloaded copy the
Open Anyway route instead of "damaged"; [docs/RELEASING.md](docs/RELEASING.md) has the checks that
prove the seal is complete before anything is published. Windows shows SmartScreen → More info →
Run anyway.

The macOS and Windows files, four in all, build from macOS, and so do the Linux ones
(`npm run package -- --linux`; a Linux host works too). The Windows ones need Rosetta on an
Apple Silicon Mac, because electron-builder stamps the version into the `.exe` through an x86 Wine
it fetches itself (`softwareupdate --install-rosetta`). Both Windows targets are listed in
`electron-builder.yml`, so one command always builds the installer **and** the portable `.exe` —
never build just one of them, a release is both. The order of operations around the builds —
version, tag, smoke test, checksums, notes, the GitHub release — is in
[docs/RELEASING.md](docs/RELEASING.md).

| Artifact                    | Built by                     | For                                                    |
| --------------------------- | ---------------------------- | ------------------------------------------------------ |
| `magiceth-<v>-arm64.dmg`    | `npm run package -- --mac`   | macOS, Apple Silicon                                   |
| `magiceth-<v>.dmg`          | `npm run package -- --mac`   | macOS, Intel                                           |
| `magiceth Setup <v>.exe`    | `npm run package -- --win`   | Windows installer, x64 + arm64                         |
| `magiceth-<v>-portable.exe` | `npm run package -- --win`   | Windows, runs without installing                       |
| `magiceth_<v>_amd64.deb`    | `npm run package -- --linux` | Linux x64: Ubuntu 24.04 and relatives                  |
| `magiceth_<v>_arm64.deb`    | `npm run package -- --linux` | Linux arm64                                            |
| `magiceth-<v>.AppImage`     | `npm run package -- --linux` | Linux x64 (`-arm64` too), distributions without `.deb` |

The `.deb` is the one to install on Ubuntu 24.04, for the reasons spelled out in
`electron-builder.yml`. **The Linux path is being verified on real hardware now**: the procedure and
its findings are in [LINUX-TEST.md](LINUX-TEST.md), and [docs/BACKLOG.md](docs/BACKLOG.md) lists
what is still open — so say what you find.

## How it works

`magiceth` runs the OS's own commands (`ifconfig`/`ipconfig`, `ip`, `networksetup`, `netsh`,
`ping`, `tcpdump`, …) via a shared, injection-safe helper and parses the output into typed
objects. Platform differences sit behind a `PlatformOps` interface. See
**[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for the full picture.

## Contributing

Contributions are welcome — new chipsets, platform verification, bug fixes. See
[CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Disclaimer

A tool for network troubleshooting on your own/authorized equipment. Active actions (MAC change,
IP reconfiguration) change your actual network configuration — use with good judgment.

## License

[WTFPL v2](LICENSE) © 2026 carlhannes
