# FlightPath

A browser-based IPv4 static routing trainer for the ITS 2300 exercises. A
network code (`FP1-...`) builds a small network of routers, LANs and PCs,
drawn the way the exercises draw them, with every interface address, every
default route and the DNS server already set; the student adds the static
routes that let every PC reach every other PC and 8.8.8.8. Routes go in on a
router's Routes tab or in its VyOS-style terminal (`configure`, `set protocols
static route`, `commit`, `save`), and PCs answer like Linux hosts (`ping`,
`traceroute`, `ip a`, `ip route`, `nslookup`). Forwarding is worked out hop by
hop (longest match, connected before static, inactive routes, NAT at the edge
router, replies that need their own route home; with the IPv6 option, the
same again over IPv6 with no NAT), and every packet is replayed
as an ENE-coloured ball on the wires. A sniffer on any wire lists the packets
that cross it with Wireshark's columns. Terminals and sniffers float over the
canvas and dock along the bottom. Assignment codes (`FPO-..`) give each
student a network of their own; a student's work is saved in their browser
under the code. No build step, no framework, no external resources.

## Documentation

User-facing docs live in [`docs/`](docs/index.html), split by audience:

- **[docs/student.html](docs/student.html)**: reading the picture, the IP
  Grid, adding routes and why one goes inactive, the router and PC
  terminals, the packet colours, sniffers, the dock, and what each failure
  means.
- **[docs/faculty.html](docs/faculty.html)**: the levels and the routes each
  needs, network codes and assignment links, where a student's work lives
  and what to collect.
- **[docs/maintainer.html](docs/maintainer.html)**: the code grammar, the
  generator, the forwarding engine and NAT, saved edits, the replay hooks,
  sniffers, windows and the tests.

[`docs/index.html`](docs/index.html) is the entry tile page. This README is
the technical reference.

## Run

Open [`index.html`](index.html) directly (it works from `file://`), or serve
the folder. The live copy is `W:\tools\flightpath`, served at
`https://www.its.ohio.edu/tools/flightpath/`; every saved edit there is live.

Tests: `C:\Python314\python.exe W:\tools\flightpath\testing\sweep.py` runs
every harness headless and prints ALL PASS or SOME FAILED. After a change to
anything a finger touches, also run `testing\u1_touch_pass.py`, which drives
the page with real touch input on a phone and a tablet.

## Layout

| File | What it is for |
| --- | --- |
| `index.html` | The page: toolbar (level badge, code, Paths meter, IP Grid, Scenarios, menu), the menu drawer (Load a Code and IP Grid, the Network section with the Plan the IP Grid, Route by OSPF toggles and the IPv6 switch (Off, On, Dual), and the Share, Settings and Docs flyouts), the Scenarios pull-down with its Generated Networks flyout, and the goals list, the canvas SVG with its six layers (LANs, wires, packets, devices, labels, and the wires' keyboard stops, W16), the banner and hover card, the dock with its Consoles and Topology Summary tabs (W15), the router window with its Routes, Terminal, Configuration and VyOS tabs (R1), the canvas menu, the Getting Started, Load a Code, IP Grid, Start Over, Clear All Local Data and Help dialogs, and `#sr-status`, the one live region (W1). Settings has Animations and Background Traffic (W4); the canvas tools have pan buttons beside the zoom (W8). Script tags in dependency order. |
| `styles.css` | Every rule, written against tokens; `:root` holds the Light values and `body.dark` re-declares them. LAN pastels, ENE's terminal and packet colours, the sniffer row tints, and the phone and tablet breakpoints. |
| `src/` | The twenty modules, below, and `scenarios.js`, the drawn scenarios as data. |
| `images/` | Router, client and server (six colours each; the servers are ENE's) and cloud icons; `ducky-flightpath.png` is the logo, `favicon-32.png` and `icon-180.png` the tab and touch icons made from it. |
| `docs/` | The documentation pages (they link the shared `../../docs.css`) and `ipv4-static-routing-exercises.pdf`, the routing exercises handout that the Exercises flyout downloads. |
| `testing/` | The harness pages, `sweep.py` (runs them, serving the folder over http for the one that needs it), `shot.py` (headless screenshots into the scratch folder), `u1_touch_pass.py` (real touch input on a phone and a tablet, run by hand) and `browser.py` (finds a Chromium-family browser). |
| `scan-deps.json` | Each module's dependencies, which `scan.py` checks the script order against. |
| `CLAUDE.md`, `TODO.md` | Project memory (the standing rules) and the backlog. |
| `git-go.bat`, `LICENSE`, `.gitignore` | The user's commit script, MIT, and the scratch and bytecode ignores. |

### src modules

Each is an IIFE on `window.FlightPath`, with its public API in its header
comment.

| Module | What it does |
| --- | --- |
| `rng.js` | Seeded randomness: FNV-1a, mulberry32, `derive(seed, stream)` and the named per-pass streams that keep each generator pass's numbers independent. |
| `net.js` | IPv4 arithmetic: parse and format addresses, masks, alignment, ranges, the private blocks. `NS.net6` (V1): IPv6 as BigInts, parse and format (RFC 5952), prefixes, EUI-64, link-local. |
| `scenarios.js` | Data, not code: the drawn scenarios (L1 to L5, the topologies, the handout exercises and any added since), written by the Scenario Builder's Download (`scenfile.serialize`). |
| `levels.js` | The level templates, read from `scenarios.js` (and, at `?try`, from the builder's draft), with the generated sizes added: each LAN's kind, colour, box and text position, and each device with its interfaces and their roles. The topology lives here; the code only picks numbers. Also the routing exercises handout's four networks (S3), with their printed addresses, and `shape()`, which grows a generated level's drawing (G2, and G3's two-router Simple) from the seed on the hand-drawn levels' cell, with each size's own LAN odds and PC minimum. |
| `codes.js` | The code grammar: `FP1-LOSSSSSS` networks, `FPO-LO` assignments and `FPX-N` handout exercises, the Grid, OSPF and IPv6 option bits, encode, decode (case-insensitive, URLs accepted, unknown options refused), the Grid option bit (G1), random codes and the generation seed. |
| `gen.js` | A decoded code in, the starting network out: LAN sizes, the parent block (half private, half public, avoiding OU and the Internet hosts), largest-first carving (after `levels.shape` for a generated level), gateway and DHCP addressing, the WAN, default routes up the tree, each LAN's need (G1), a handout exercise built from its printed networks (S3), and `solution()` for the tests (it works on a student's grid as well). |
| `engine.js` | Pure forwarding: route tables with active and inactive statics, longest-prefix lookup, hop-by-hop walks with TTL, NAT at the edge router, the Internet cloud and its hosts, ping, traceroute, name resolution and the goals. Each hop records the packet's header on that wire. OSPF (O1): adjacencies, SPF and learned routes, ranked below connected and static ones. IPv6 (V1): the same code on the network's IPv6 face, no NAT, the ISP's route to the site, link-local next hops, the IPv6 goals. |
| `model.js` | The student's edits over the generated network (routes, interface addresses, DNS, positions and name spots), saved per code in localStorage and vetted on the way back in; `effective()` builds the network everything else reads, with DHCP filled in for the PCs; the IP Grid rows. In a Grid network (G1) the student's grid entries decide the LANs, the router addresses and the inner default routes, and `gridRows()` says what is wrong with each row. Each router's OSPF settings (O1), and in an OSPF network no starting routes but the edge router's default. Each router's IPv6 routes and `effective().v6`, the network's IPv6 face (V1). |
| `show.js` | Text formats: VyOS `show ip route` (with OSPF's `O` lines), `show interfaces`, `show configuration commands` (its routing lines alone are `routeCommands`, which the router window's VyOS tab lists, R1), FRR's `show ip ospf neighbor` and `show ip ospf route`; Linux `ip a`, `ip route`, `ifconfig`, `resolv.conf`. V1: `show ipv6 route`, the IPv6 lines in the others, `ip -6 route`. |
| `render.js` | Pure drawing: LAN boxes, wires with their hit lines, sniffer marks and keyboard stops (W16), icons, interface labels, device names on top (placed clear of labels, wires and LAN text, or where the student dragged them), the hover cards for devices and wires, and the IP Grid tables. |
| `packets.js` | The balls: flies a hop list centre to centre in ENE's colours and a shape for each kind (W5: dot, ring, diamond, triangle, square, a dashed ring for NAT), at Settings' Animations (W4: Full, Reduced, Off; Full until one is chosen), puffs for lost packets, flashes for refusals, sinks into the cloud, and calls `onHop` listeners with each hop and the packet's meta. |
| `sniff.js` | A capture on one LAN: listens to `onHop`, turns each crossing into a Wireshark-style row (ICMP, UDP, DNS, DHCP, OSPF, the errors, and ICMPv6 with an IPv6 header), with a detail pane and NAT marking. |
| `traffic.js` | The packets nobody typed (B1): DHCP leases for the PCs and the edge router's WAN address, OSPF hellos every ten seconds, the exchange when two routers become neighbours and the LS Updates flooded when one's networks change, flown as balls with their meta for the sniffers. It watches the model and plays only what changed. |
| `term.js` | The terminals: a Linux shell on PCs and a VyOS console on routers (operational and configuration mode, static routes and OSPF, commit, compare, save), with name lookups that ride the wires and per-packet meta for the replay. |
| `win.js` | Floating windows and the dock: drag, resize, raise, dock into a tab, float back where it was, close; reports the docked count, and a docked window brought to the front (W15). |
| `summary.js` | The Topology Summary (W15), the dock's second mode: a treegrid of every device (opening to its ports) and every LAN, walked by keyboard one focused row at a time, picking and opening on the canvas through ui.js. |
| `iz-about.js` | The canonical ECT About box, a byte-for-byte copy; never edit it here. |
| `scenfile.js` | The scenarios file: its one writer (`serialize`), the roles and LAN kinds worked out from the wiring (`derive`, cross links in a loop included), every rule a scenario keeps (`check`), and the signature that decides a practice level's codes. |
| `builder.js` | The Scenario Builder at `index.html#edit`: the canvas editor, the panel, the check and the answer routes, Undo, the draft in `flightpath.builder`, Download and Try It. Inert unless the page opens at `#edit`. |
| `theme.js` | Light, Dark and Auto, Light by default; the Dark Mode badge; Clear All Local Data. |
| `ui.js` | Every handler: canvas gestures, hover cards and the canvas menu, terminals and sniffers as windows, the dock, the router window, the Scenarios pull-down, the main menu and every flyout (`toggleFly`), the goals and banners, the dialogs, Getting Started, and the replay hooks the terminals call. |
| `app.js` | Boot and the address bar: the code in the fragment, assignment codes minting a fresh network, Getting Started on a first visit. |

## Conventions

- **A code names a network, never its state.** The generator must stay
  deterministic, and each pass draws only from its own rng stream; never
  reorder or share draws between passes, or every code already handed out
  changes its addresses.
- **Scenarios are data.** Change a drawn scenario in the builder (or in
  `scenfile.serialize`'s own format); a practice level's LANs, devices,
  ports and prefix choices decide its codes, so change them only on a new
  level.
- **The engine is the only simulation of a trip.** A typed command's
  terminal output, balls and sniffer rows all read the engine's hop lists.
  The one other source of packets is `traffic.js` (B1), the protocols' own
  one-wire messages (DHCP, OSPF), built from the effective network; ARP is
  never shown, and nothing else on screen invents a packet.
- **Saved data is outside input.** Everything read back from localStorage
  goes through `validEdits()`.
- **Pointer events only** on the canvas and the windows, so a mouse, a pen
  and a finger all work, and every gesture has a touch form (long press for
  hover and the canvas menu, double-tap to open).
- **SVG text is ASCII**, no em or en dashes and no ellipsis on labels.
- **Light is the default theme**, and the docs pages are light only.
- **Scratch lives in `W:\tools\fpdev`**, never in this folder, which is the
  public docroot.
