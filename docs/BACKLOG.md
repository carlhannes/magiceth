# Backlog

Known issues and gaps that are understood but not yet fixed. Each one records what is wrong, where,
and why it is still open — so picking one up does not mean starting the investigation over.

Small enough to fix in one PR unless noted. See [CONTRIBUTING.md](../CONTRIBUTING.md) first.

## A single unmodified keypress changes real network configuration — on a dongle

**Partly addressed.** `M`, `U` and `1`–`9` now ask for a confirming second press when the selected
port is built-in Wi-Fi or Ethernet, so a stray keystroke can no longer reconfigure the machine's
own connection. On a **dongle** they still act immediately, with no modifier and no confirmation.
That is deliberate — the whole point is one-handed operation at a rack — but it means any stray
keystroke reaching the window reconfigures the port.

`S` (save profile) is deliberately outside the gate: it writes a profile and changes nothing on the
adapter.

This is not hypothetical: on 2026-08-04 `en9`'s MAC was found rolled to a locally-administered
address with nobody having pressed `M` on purpose. The likeliest explanation is characters landing
in the app while an authentication dialog was expected to have focus, and the app happens to sit
focused a lot while those dialogs come and go.

Still worth a deliberate decision for dongles rather than drift. Options, roughly in order of how
much they cost the one-handed workflow: ignore keystrokes for a moment after the window regains
focus; extend the confirm keypress to dongles as well; or leave it and document it. Note also that
`U` cannot rescue a mistake across a restart — `undoStore` (`reconfig.ts`) is in-memory only.

The confirmation is cleared by any other keypress and never by a timer, because self-clearing
notices are their own open question further down this file.

By touch the gate is closed: a tap on `M`, `U` or `Enter apply` asks first on a dongle too, and
the answer is a separate button in the notice. Two touch-specific holes are closed: a tap on a profile row
only selects it (applying takes `Enter` or the number), and a confirmation ignores auto-repeat and a
second press within 0.4 s. A tap on the selected row of a plugin's list is still `Enter`, so the
UniFi plugin starts an adoption session on a second tap.

Related, found while making rows tappable: a tap on an adapter chip is sent as arrow presses, and
each arrow re-runs the diagnostics, so on a machine with four or more ports two `runDiag` calls can
be in flight at once and the last to _finish_ wins — the same race a held `↓` key has always had.
Not seen on real hardware; a machine with that many ports has not been met.

## Touch: what is still open

The touch layout is sized for a 10" screen held in the hand (48 px targets, a fixed navigation pad,
icons by touch, a maximized window on a small work area), and nothing of it has met a real touch
screen: every check so far drove a hidden window on a Mac with synthetic pointer events. Whether
the pad sits where a thumb wants it, and whether the 10 px drift and 0.8 s hold limits of a tap
suit a real finger (`gesture.ts`), are the first things to watch. LINUX-TEST.md section 6 is the device check. Open after that:

- **The on-screen keyboard does not open for a field on Electron 45.** Read from source on
  2026-12-18: Chromium 156 never sends GNOME the show request for text-input-v3, and Chromium 160
  (Electron 46, in beta then) does. Until then a form on a tablet with no keyboard needs GNOME's
  Screen Keyboard accessibility setting or a swipe up from the bottom edge. Needs a decision:
  move to Electron 46 once stable, or draw a keypad of our own for the address fields.
- **Nothing says an action is running.** During a MAC roll (about 2.5 s) only the topbar spinner
  moves and the legend looks live; a tap on it is dropped without a word. A notice naming the
  action, and a dimmed legend while `busy`, would say so.
- **Configure's search has no field.** "type to search" reads keys on the document, so there is
  nothing to tap and no on-screen keyboard; with two plugins it barely matters.
- **A long recording is stopped by one tap.** `Esc` and `Tab` end a Wi-Fi recording or a port
  survey at once, and the pad sits where the hands hold a tablet. Configure already asks before
  leaving a running plugin (`LEAVE_EXPLAINER`); the same question would fit here.
- **A risky key's divider can stand alone** in the one-line key row of a wide window when it wraps;
  the tile layouts drop the divider and keep the amber edge.
- **A question pushes the screen down.** The notice is part of the flow, so a question moves the
  chips and rows by a line or two. A tap aimed just then lifts on something else and is dropped
  (the same-target rule), so nothing wrong fires, but it is a lost tap; overlaying the notice
  would keep things still.
- **A form spends the pad on two keys.** While editing only `Esc cancel` and `Enter save` are live;
  upright that is about 200 px for two buttons. Swapping the pad for two wide buttons would break
  "the same seven keys everywhere", so it is a deliberate call, not made yet.
- **The start screen's pad is mostly dimmed.** ↑↓ and `Enter` could pick a card, as in every list.
- **A form's own buttons and a plugin's keys are outside the deliberate-press rule.** A finger resting
  1.2 s on the form's Save still saves when it lifts (it is a plain button), and two quick taps on a
  plugin's `D` delete (the plugin asks for the second press, and a second tap is one). Routing the
  form's buttons through the press handler and holding a plugin's confirmation to the same 0.4 s as
  the app's own would close both.
- **Risky keys can sit beside the pad.** In the tile layouts the last tiles (`roll MAC`, `undo`) end
  up next to `Esc` and `Tab`. Nothing fires by mistake (a tap asks first), but a gap row before the
  pad, or the risky tiles first, would keep them out of the thumb's way.
- **`GLYPH`/`WORD` in plugin-view.ts is roughly the inverse of `KEY_NAMES` in view.ts**, the same
  rule kept in two places.
- **Opening the profile panel with no profiles** divides by zero in the arrow handlers (`% 0` is
  `NaN`); harmless while DHCP is always the first profile.

## Configure mode: verified on macOS, open elsewhere

On 2026-10-28 a factory-default USW-Flex-Mini was adopted end to end through the plugin on macOS
against a self-hosted controller on the internet, with the laptop sharing its internet and the
controller's Override Inform Host set to its hostname: lease with option 43 from the dongle,
adopted and provisioned on the bench, Online from another network after a power cycle. (The first
run, 2026-10-26, went through the relay the plugin had then, against a gateway on the home LAN.)
CONFIGURE-TEST.md has the runs; the captures are in `test/fixtures/flexmini-capture.ts`. Worth
knowing from them: the controller answers **404** to an unadopted device's inform while listing
it as pending, and **200** once it has something to say; once adopted the device stops announcing
on discovery but keeps informing through the laptop until the session ends.

Still open:

- **The address hold on Linux and Windows.** Linux `ip addr add` on a NetworkManager-managed port
  and the sysctl being put back; Windows `netsh interface ipv4 add address` on a DHCP-configured
  adapter (it may refuse, in which case the fallback is `winProfileScript` static → restore) and
  the firewall rules coming and going. Steps 2–4 of CONFIGURE-TEST.md on each.
- **A remote controller, done: the laptop shares its internet.** On 2026-10-27 a
  USW-Flex-2.5G-8-PoE adopted through the plugin's first design (an HTTP relay on the laptop)
  kept the laptop's address as its inform URL for good, because it could not reach the
  controller's own address from the dongle; the controller's log said `inform ip changed` the
  moment forwarding and NAT were turned on by hand, and the device came back Online from another
  network after a power cycle. That is why the session now shares the laptop's internet and
  option 43 names the controller; the relay is gone. The shipped script did the same for a Flex
  Mini on 2026-10-28, with the override set to the controller's hostname.
- **Sharing the internet on Linux and Windows** is not written: `net.ipv4.ip_forward` plus an
  `iptables -t nat … MASQUERADE` rule in the hold loop on Linux, Internet Connection Sharing or a
  NAT rule on Windows. Until then `shareInternet` refuses the start there, and so does the UniFi
  plugin.
- **Sharing through a VPN** whose `utun` holds the default route is unverified; the session
  allows it. And the upstream's DNS servers come from `ipconfig getsummary`, which sees what DHCP
  handed the interface and not a statically set or VPN-pushed resolver; `scutil --dns` would.
- **The plugin API is locked at version 1** (`docs/PLUGINS.md`, "Stability"): additions only, which
  a plugin feature-detects. Additions worth making when a second plugin needs them: a way for a
  plugin to ask for a confirmation in the notice bar, an optional host-managed selection for `list`
  blocks, a `run` that can elevate through a plan the host builds, and a shell-side safety where a
  second `Esc` leaves a form the plugin kept open.
- **Candidates for a second plugin:** `set-inform` over SSH for devices that have it (needs
  password automation — `ssh` alone cannot take `ubnt`/`ubnt` non-interactively), and adopting
  through the controller's API so the click in the controller goes away.
- **The Linux sysctl relaxation is machine-wide** for the session. A capability on the binary or a
  helper owning the socket would be narrower; both are more machinery than this warranted before
  the feature has been seen working.
- **Pre-existing, noticed while reading:** `macProfileScript` passes `''` as the router to
  `networksetup -setmanual` for a static profile without a gateway, which `networksetup` may
  reject. Untouched; a static profile without a gateway has never been verified on any OS.

## WLAN mode: what is missing

The scanner works on macOS and is verified end to end ([WIFI-FINDINGS.md](WIFI-FINDINGS.md)). What
is still open:

- **Linux is implemented but has not been run on hardware; Windows has run on one machine.** Every
  claim they rest on, and what to measure first, is listed in [WIFI-FINDINGS.md](WIFI-FINDINGS.md).
  Until then the `iw` fixture in `test/iw.test.ts` and the Windows entries in
  `test/wifi-helper.test.ts` are documented format rather than captures. Listening (monitor mode) on Linux is built for
  the AX201 — see below — and the same goes for it: nothing has run on the card, and
  `test/iw.test.ts`'s `iw phy info` is documented format. It disconnects Wi-Fi and needs root, which
  is why it is a separate key; scanning stays the default and never disconnects.
- **Linux without NetworkManager asks for a password** — unless the start screen's admin rule is
  installed, in which case the loop runs through `sudo -n` and asks nothing. Triggering a sweep
  needs `CAP_NET_ADMIN`, so the fallback is one prompt for a loop that scans every few seconds until a stop file, a
  3600 s cap, or five idle minutes. Those two numbers are guesses at what feels right: too short and
  a once-scan a minute after the last one prompts again, too long and the radio stays off-channel
  for nothing. `iwctl` (iwd) and `wpa_cli` could trigger without root on some systems and were left
  out to keep one fallback. NetworkManager is detected by `nmcli --version` alone, so a machine
  with `nmcli` installed but the service stopped takes the NetworkManager path and only ever sees
  what the kernel cache happens to hold.
- **Linux cadence is one sweep per ~10 s**, because NetworkManager rejects a rescan inside ten
  seconds of the last one. A recording on Linux therefore has coarser snapshots than on macOS.
- **The Windows helper cannot raise the consent prompt.** Windows only shows it for a process
  outside `System32`, and the helper is hosted by `powershell.exe`. A compiled helper `.exe` shipped
  in the app's resources would get the prompt; it needs a .NET toolchain at build time and an
  unsigned binary SmartScreen may flag, so for now a refusal opens the Location settings page.
- **The `O` Location fix edits HKCU as whoever answered the UAC prompt.** On a machine where the
  user is not an administrator and a different account approves the elevation, the user-level
  consent switches land in that administrator's hive, and the user still has to flip them in
  Settings. The machine-wide switch and the policy keys are fixed either way.
- **`Add-Type` fails under Constrained Language Mode** (AppLocker/WDAC policies), which the Windows
  helper reports as an error rather than working around.
- **No noise figure off macOS.** `iw` reports noise per channel (`iw dev <if> survey dump`), not per
  access point, and the Windows API reports none; the Noise row is simply absent there.
- **No 6 GHz width on Linux.** The HE Operation element's 6 GHz information is decoded from bytes
  (macOS, Windows) but not yet from `iw`'s text, whose format for it has not been seen.
- **Listening: what is left.** Per-device views (stations per access point, devices looking for a
  network) were deliberately not built: nothing stores a client's address (see SECURITY.md). Airtime
  from rate and length (the radiotap HE/VHT/MCS fields are skipped; the app reads only the first six
  radiotap fields) instead of frames per second; 160 MHz pin where the card allows; a macOS source
  (`tcpdump -I` plus a channel switch from the helper); a stations CSV (not built on purpose);
  evil-twin hints (same SSID, different security or maker) which need no monitor mode and belong in
  `groupBySsid`; the kernel regression bugzilla 217051 on 5 GHz; and the fallback of switching the
  station itself to monitor (`iw dev <if> set type monitor`) if the AX201 will not take a second
  interface next to it. `shared/mac.ts` and `wifi-model.ts` each have an `isLocallyAdministered` — one
  should go before a second caller appears.
- **Listening after the app crashes.** A quit writes the stop file and the script restores within a
  dwell, but an app that dies without quitting leaves its script running until the 15-minute cap,
  with Wi-Fi down. The next session removes that session's files (its pid is gone) and starts a
  second script beside it, and the two fight over `magicmon0`. Writing the dead session's stop file
  and waiting for its journal to go quiet before starting would end it cleanly.
- **A beacon longer than the capture length reads low.** With `-s 1024` a beacon is cut only past
  about a kilobyte; when it is, the elements after the cut are missing, so its Wi-Fi generation and
  width can read lower than they are until a complete frame of the same access point is heard.
- **Only Linux can tell WEP from open.** The elements alone cannot; `iw` prints the Privacy
  capability bit, the other two helpers do not pass it on.
- **Two Ethernet screenshots are from v0.2.0.** `docs/shots/screenshot.png` and
  `screenshot-vlan.png` predate the mode chooser, the speed test and the current footer, so they
  show keys and hints that no longer exist. Reproducing them needs hardware: a dongle with link
  into a port with no DHCP server for the first, and a trunk plus an admin capture for the second.
  The chipset and profile shots have the same problem _and_ the chipset one was captured
  mid-scroll, so its heading is cut off — those two only need a dongle plugged into USB, no cable.
  Every shot also predates the legend becoming buttons, so their footers look different from the
  app's.
- **Radio de-duplication is a heuristic.** Per-channel client totals treat two access points as
  one radio when they advertise the same station count and their BSSIDs differ in at most two
  octets. It is right on every case in the captures taken so far, but it will merge two genuine
  neighbours that happen to serve the same number of clients from similar hardware, and it will
  fail to merge a multi-SSID radio whose addresses differ more widely. The alternative — trusting
  the raw sum — was measured reporting 98 clients where there were 37.
- **Channel overlap assumes a wide access point is centred on its primary channel.** Every source
  reports the primary, so a 40/80/160 MHz span is placed symmetrically around it; at 160 MHz that
  can be out by up to 70 MHz. `ie80211.ts` now decodes the VHT/HE Operation elements for the width,
  and the centre segments are read in the same place — carrying one more field through the track
  and the CSV is all that is left.
- **320 MHz (802.11be) is not decoded.** It lives in the EHT Operation element, which nothing here
  reads yet; such an access point shows the width its VHT/HE elements claim.
- **The OUI database goes stale.** `resources/oui.json` is generated by `scripts/fetch-oui.mjs`
  from the IEEE registries and committed; nothing reminds anyone to regenerate it, and a block
  assigned after the last run resolves to nothing. Re-running the script is the whole fix.
- **`UNINFORMATIVE_OUIS` is a judgement call.** Vendor elements from Microsoft (WPS/WMM), the
  Wi-Fi Alliance, Qualcomm, Broadcom and MediaTek are filtered out when naming the maker of an
  access point with a randomised BSSID, because they answer "whose protocol" or "whose chipset"
  rather than "whose product". The list is hand-picked and will be wrong for some vendor that
  genuinely builds access points under one of those OUIs.
- **AP model is still almost never available.** Only a WPS element carries a self-declared model
  name, and none of the access points seen so far broadcast one. Some vendors put model
  information in their own elements — Ubiquiti's `00:15:6d` payload is the obvious one to decode
  next — but that is per-vendor reverse engineering, not a general solution.
- **No card selection.** The interface is whichever port enumerates as Wi-Fi, or the OS's default
  when none does. Every platform half accepts a name and reports the interfaces it can see, so the
  plumbing exists. A USB Wi-Fi stick enumerates as a dongle, not as Wi-Fi, so on a machine with
  both the built-in card is the one scanned.
- **No channel-overlap view.** The next question after "who else is on channel 6" is the spectrum
  picture, which needs the channel/width pairs drawn rather than listed.
- **Unverified against enterprise networks, captive portals, or WPS-broadcasting access points.**
  The AKM parser handles 802.1X suites but has never met one.
- **A TCC grant is keyed to a code signature.** The app and the helper are ad-hoc signed, and an
  ad-hoc signature changes with every build, so an upgrade may re-prompt for Location access once.
  Not measured across a version bump yet. A designated requirement by bundle identifier
  (`mac.requirements` in electron-builder) would keep the grant across builds; a Developer ID would
  too.
- **Recordings are never pruned or deleted from the app.** They accumulate in
  `~/Documents/magiceth` until removed by hand. Each is small — a ten-minute walk with twenty
  access points is well under a megabyte — so this is untidiness rather than a problem, but a
  delete key in the saved list is the obvious fix.
- **The snapshot interval is a floor, not a cadence.** Snapshots can only be taken when a scan
  returns, and a full channel sweep sometimes takes six seconds, so real gaps vary between two and
  about seven. Measured on 2026-09-29: `0 6 8 10 13 19 22 25 27 33`. Filling them would mean
  re-emitting a reading the radio never took.
- **Nothing ties a recording to where you were standing.** The obvious next step for a site survey
  is a position, whether a label typed per room or taken from Core Location.
- **The scan cadence is not adaptive.** A recording scans as fast as the radio allows, which moves
  it off-channel continuously and will cost throughput on the machine's own connection.

## Port survey: gaps left after the rebuild

The survey works and is verified against a synthetic trunk
([VLAN-FINDINGS.md](VLAN-FINDINGS.md) §5). What is still open:

- **Quitting mid-survey is untested.** `before-quit` writes the sentinel and the capture script caps
  itself at 10 minutes, so a leak is bounded either way, but the path has never been exercised.
- **No real managed switch has been seen.** In particular Cisco PVST+ sends a BPDU per VLAN every
  2 s, which would enumerate an entire trunk — the parser has never met one.
- **STP as a switch-identity fallback.** When LLDP is off, the root-bridge MAC in a BPDU still
  identifies the switch. The frames are already being captured; only a parser is missing.
- **Windows.** `discover()` returns `no-tool` there; it needs tshark + Npcap.
- **Active VLAN probing** — tag an interface and try DHCP on it, to prove a VLAN is usable from this
  port rather than merely present. Feasible: both dongles are confirmed to pass 802.1Q. It changes
  real network config, so it wants its own design pass.

## Speed test: what the figures do and do not cover

The test works and is verified end to end on macOS (556 Mbit/s down, 331 up over `en0`, both caps
holding exactly). What is still open:

- **Upload is counted at the pipe, not the wire.** `speedtest.ts` counts bytes handed to `curl`;
  the pipe and curl's own buffer hold a constant amount back, so the final total overstates by
  roughly one buffer. It cancels out of a trailing-window rate, which is why the headline is a
  windowed peak — but `bytes` itself is very slightly generous.
- **Request boundaries cost a little.** The download chains 50 MB requests over one reused
  connection; each boundary is a brief gap, and one was measured depressing a quarter-second
  window to 134 Mbit/s on a link doing 550. Larger chunks would mean fewer boundaries, but the
  endpoint refuses 100 MB and 50 MB keeps headroom if that limit ever tightens. The figure errs
  low, which is the safe direction.
- **Latency under load (bufferbloat) is not measured.** It is what a technician actually wants
  next — "the uplink is 100/100 but ping goes to 900 ms while it is busy". macOS `networkQuality`
  measures exactly this, so a cross-platform version needs the pings to run _during_ a transfer.
- **Windows and Linux are unverified.** The code paths are shared and only the bind value differs
  (`speedTestBind`), but neither has been run on real hardware.
- **Only tested against Cloudflare.** A captive portal or transparent proxy is handled as an error
  rather than a wrong number, but no such network has actually been tried.

## Ping: worst-case RTT is parsed and thrown away

`parsePing` reads `min/avg/max/stddev` and keeps the average and the deviation. The maximum is the
one that spots an intermittently bad port — a 15 ms average with a 900 ms outlier is a very
different port from a steady 15 ms — but showing it needs a rule for when it is worth the width,
so it was left out rather than guessed at.

Related and older: the regexes assume English output. `Minimum`/`Maximum`/`Average` are localized
on non-English Windows, so latency would be missing there while loss (a bare `%`) still parses.

## Built-in ports: only macOS has been seen working

Built-in Wi-Fi is verified live on macOS, where the rule leaves exactly the one real port on the
development machine. What is still open:

- **Built-in Ethernet has never been seen.** The development Mac is a laptop with none. The rule
  that classifies it (a hardware port named `Ethernet` with a network service) is unit-tested
  against a hand-built fixture, not real output from a Mac mini or iMac.
- **Linux and Windows enumeration are unverified on hardware.** Both changed shape: Linux now
  filters on the sysfs `device` entry instead of running `udevadm` per interface, and Windows now
  filters on `Virtual`/`HardwareInterface` and classifies Wi-Fi from the physical medium. The
  parsers are unit-tested; nothing has been run on a real machine.
- **Wi-Fi has no link rate on macOS.** `ifconfig` prints no `baseT` media for it, so the Link row
  says `up` with no speed. `system_profiler SPAirPortDataType` knows the rate but takes seconds,
  which is too slow for the enumeration poll. SSID, channel and signal strength are missing for the
  same reason — every OS answers differently and macOS removed `airport`.
- **A Mac where the user deleted a port's network service** will not list that built-in port, since
  the service list is half the rule. Dongles are unaffected — they are found through `ioreg`.

## Linux profiles: NetworkManager path unverified, the bare path still drops DNS

On an Ethernet port NetworkManager manages, a profile is now a NetworkManager connection
(`nmProfileScript`, `src/main/platform/nm.ts`) with the DNS servers in `ipv4.dns`, which closes the
DNS gap there — on paper. Nothing of it has run on hardware: the `nmcli connection add save no`
form, whether `connection.autoconnect-priority` really brings the profile back on a replug, how
long `connection up` takes on a port without DHCP, and whether NetworkManager leaves a MAC set
with `ip link` alone (`cloned-mac-address=preserve` is the default, but a distribution can change
it). LINUX-TEST.md step 3 covers each.

On a port nobody manages, `linuxProfileScript` still applies the address and default route and
never touches DNS: `/etc/resolv.conf` may be a symlink managed by `systemd-resolved` or a plain
file, and there is no single right way. Low impact now that desktops take the other path.

## Windows: only the first DNS server is applied

`winProfileScript` (`src/main/platform/win32.ts`) emits `netsh interface ip set dns … static
<dns[0]>` and ignores the rest of `profile.dns`. The fix is presumably a follow-up
`netsh interface ip add dns name="…" <addr> index=2`, but that is unverified command emission on
an elevated path, so it wants a Windows box to test against before shipping.

Low impact — it only bites profiles with two or more DNS servers.

## Linux: DHCP detection is inferred, not verified

`parseIpAddr` (`src/main/platform/linux.ts`) reads the `dynamic` flag that `ip -j addr` reports for
addresses with a finite lifetime, which is what a DHCP lease produces. This has not been checked
against a real machine across dhclient / NetworkManager / dhcpcd.

The failure mode is bounded: if the flag never appears the result is `false`, which is what the
code did before the inference existed. If it turns out unreliable, `ip -j route show default` also
carries `"protocol": "dhcp"` as a second signal.

## Distribution: ad-hoc signed, not notarized

- **No Developer ID.** Downloads get "Apple could not verify" and need Open Anyway; SmartScreen warns
  on Windows. Fixing that on macOS means the Apple Developer Program, a "Developer ID Application"
  certificate in the build machine's keychain (electron-builder finds it on its own once
  `identity: '-'` is removed), `notarize: true` with an App Store Connect API key in the
  environment, hardened runtime back on with the Location entitlement
  (`com.apple.security.personal-information.location`) for the Wi-Fi helper, and a
  `syspolicy_check distribution` that comes back clean. Windows needs an Authenticode certificate or
  Azure Artifact Signing; SmartScreen reputation builds over time either way.
- **The dev toolchain is a generation behind.** electron-vite 2, vite 5 and vitest 2 still build and
  test the app, and `npm audit` flags all three (dev-time only; nothing of theirs ships). Moving on
  means electron-vite 6 with vite 6–8 and vitest 5, and the bundle check in
  `electron.vite.config.ts` has to be re-verified against whichever bundler that brings.

## The start screen's setup card: edges

- **Windows has no row for the port survey yet.** It would be Wireshark + Npcap through `winget`
  (`WiresharkFoundation.Wireshark`, and Npcap interactively — the free Npcap cannot be installed
  silently, only the OEM build can), and it waits for a Windows port survey (tshark) to exist at all.
- **The admin rule assumes Ubuntu's sudo defaults**: `requiretty` off and `secure_path` with the
  sbin directories. A hardened sudoers makes the `sudo -n` probe fail, the app silently stays on
  `pkexec`, and the row keeps showing as not done; the detail text should then say the rule is
  installed but refused, which needs the probe to tell the two apart.
- **tcpdump under AppArmor on Ubuntu is unverified with the new file handling.** Root's shell
  creates the output file in the user's scratch directory and tcpdump, which drops to its own user,
  writes through the inherited descriptor. If AppArmor denies that, `journalctl -k -g apparmor`
  says so and `tcpdump … | cat >> file` is the fallback. LINUX-TEST.md step 3.5 checks it.
- **Linux builds have not been built on a Linux host or installed on one yet.** Whether
  `npm run package -- --linux` works from macOS (electron-builder's darwin `fpm`) is also
  unverified; LINUX-TEST.md says to build on the laptop if it does not.

## Notices never clear on their own

`notice` in `src/renderer/src/main.ts` persists until some other action replaces it, so a message
like "That profile cannot be deleted." can still be on screen several diagnostics runs later.

Deliberately left alone for now because the fix is a design choice, not a bug fix: auto-dismiss on
a timer, clear on the next successful action, or clear on any keypress. Note that `runDiag` must
_not_ clear it on success — `runReconfig` calls `runDiag` immediately after setting its own result
message, and clearing there would wipe it.
