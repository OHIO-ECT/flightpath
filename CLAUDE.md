# FlightPath project context

**IPv4 static routing, one hop at a time.**

An Izzy Tool @ ECT. This file is the durable design document and the agent's
memory. It travels with the repository so it is visible in review. Written
against the conventions in `w:\tools\CLAUDE.md`, with ENE (`w:\ene`) as the
reference implementation for look and behaviour and Hostbound
(`w:\tools\hostbound`) for the code model.

Section order: user preferences (hard rules), then working preferences, then
domain conventions, then reference.

---

## 1. User preferences (hard rules)

### Never use an em dash or an en dash

Never use an em dash (U+2014) or an en dash (U+2013) anywhere: not in code,
comments, UI text, documentation, or a commit message, and not as an HTML
entity or escape. Do not swap in a hyphen as a stand-in either; rewrite with a
comma, a colon, parentheses, or the word "to".

**Why:** Standing Izzy rule in `w:\tools\CLAUDE.md`, and the user's own
standing rule for all writing. `scan.py` fails a build over it.

**How to apply:** Every form of output, chat included. A hyphen in a
hyphenated word (double-click, hop-by-hop) is fine; a hyphen with spaces
around it doing a dash's job is not.

### No ellipsis on a label

Menu items, buttons, context-menu entries and dropdown labels carry no
ellipsis, neither the character nor three periods.

**Why:** Standing Izzy rule.

**How to apply:** Labels only. Terminal output that quotes a command form
(`ping -c 10 ...` in the PC's help) is terminal text, not a label.

### TODO.md follows ENE's format

`TODO.md` uses the shape of `w:\ene\TODO.md`: the legend preamble, then
`## Remaining` (`| ID | Feature | Tier | Notes |`, sorted S to M to L, then by
ID), `## Deferred`, `## Done` (newest first), `## Suggested next pick`.

**Why:** Izzy standard (`w:\tools\CLAUDE.md`, TODO.md section).

**How to apply:** When the user asks to see the TODOs, use the user's global
"show todos" format (`C:\Users\bowie\.claude\CLAUDE.md`, section 8.3): a short
Completed summary with no table, then the numbered To do table, then the
numbered Suggestions table, with deferred rows never offered. Re-sort
Remaining on every edit.

**Superseded rule (history, 2026-10-24):** show Deferred first, then
Remaining, and leave out Done. Replaced 2026-12-17.

### The first-run colour scheme is Light

A new user lands on Light whatever their system says. A stored choice is
honoured; the cycle is Auto, Dark, Light.

**Why:** Izzy family default since 2026-09 (the user: "default color scheme
should be light").

**How to apply:** `theme.DEFAULT_THEME` is the one place it lives. The docs
pages are light only.

### The duck is the user's image

The application icon is the user's duck (`W:\tools\fpdev\duck.png`),
resized to `images/ducky-flightpath.png` (256 px, the toolbar mark, the
Getting Started logo and the About logo), `images/favicon-32.png` (the tab
icon) and `images/icon-180.png` (the touch icon).

**Why:** User, 2026-11-03: "Use image as icon and resize for fav icon for
application." then "duck.png is there".

**How to apply:** Never draw or generate a replacement. A new size is made
from `duck.png` by resizing, nothing else.

### Listed in the portal since 2026-11-03

FlightPath is built in `w:\tools\flightpath` with scratch in `w:\tools\fpdev`,
and is listed in `w:\tools\apps.json` (the portal tiles) as "FlightPath,
Static Routing Trainer".

**Why:** User, 2026-11-03: "Do u2, then g1, then p1" (P1 being the portal
tile), after it had been held back until they said it was ready.

**How to apply:** The `<title>` stays "FlightPath | Interactive Zone @ ECT",
the form `scan.py` checks now that it is registered. The Izzy tile (Izzy's own
launcher on apps-01, ServiceTile 43) is separate and public too.

**Superseded rule (history, 2026-11-03):** "Not in apps.json until the user
says it is ready": the user's "4 yes" to leaving it out until then. Lifted
the same day by "Do u2, then g1, then p1".

### Never commit unless asked; never push

`git-go.bat` is the user's to run.

**Why:** Izzy standard.

**How to apply:** Finish the edit and stop.

---

## 2. Working preferences

### This folder is live

`W:\tools\flightpath` is served as `https://www.its.ohio.edu/tools/flightpath/`
the moment a file is saved. Scratch, screenshots and helper scripts go to
`W:\tools\fpdev`, never here.

**Why:** Izzy standard: the docroot is public, and `_`-prefixed scratch is
gitignored here only as a safety net.

**How to apply:** `testing/shot.py` writes its PNGs to `fpdev`;
`fpdev/_dump.py <test>` prints a harness's output (serving http for f4).

### Touch changes get the touch pass

After a change to anything a finger meets (gestures, windows, menus, the
toolbar, dialogs), run `testing/u1_touch_pass.py` as well as the sweep.

**Why:** U1, 2026-11-03 ("Do u1"): the HTML harnesses send synthetic pointer
events, which never meet the browser's own tap, long press, click and fling
handling. Real touch input found three bugs on its first run that every
harness had passed.

**How to apply:** All three devices must pass. It is Chromium only; Safari
(WebKit) is TODO U3.

### Check a layout by screenshot, not by asking

**Why:** Izzy standard.

**How to apply:** `testing/shot.py [#CODE] [step ...]`, then read the PNG.
Check a phone size (`size:390x844 touch`) and Dark after any layout change.

---

## 3. Domain conventions

### Network codes, not state codes

A code (`FP1-LOSSSSSS`) names a network: the level, the option bits and a
seed. It never carries a student's work. `FPO-LO` assignment codes mint a
fresh network per student.

**Why:** User, 2026-11-03: "I don't want to use state codes (like ENE); I
want the application to use network codes (like w:\tools\hosthound). This
way, faculty can provide a known starting point for a homework."

**How to apply:** The generator stays deterministic, and each pass draws
only from its own rng stream (`rng.STREAM`). Never reorder or share draws
between passes, or every code already handed out changes. A new option goes
in a new option bit; `decode` refuses bits it does not know.

### The basic levels hand out everything but the routes

In L1 to L4 the IP Grid is complete, every router interface has its static
address, and every router has its gateway (its default route up the tree)
and DNS. The student adds static routes, nothing else.

**Why:** User, 2026-11-03: "The basic starting version should provide a
completed IP Grid and have the static IPs assigned to routers with gateways.
Students will only need to set up the routes to get it to work."

**How to apply:** The Configuration tab exists to show what breaks, not as a
required step. Student-entered IP Grid levels come later (see below).

### The release order

First L1 to L4 with a filled IP Grid; then levels where students enter the
IP Grid, which relabels the LAN squares; then larger generated networks.

**Why:** User, 2026-11-03, answering "First release scope ... Ship L1 to L4
with a filled-in IP Grid first. Then add the student-entered IP Grid levels.
Then the larger generated networks" with "3 yes". The original request:
"Use the Draw.IO file as the most basic network and the picture provided as
a slightly more advanced network. This should go on to be much more complex
networks." and "More advanced versions will allow students to input the IP
Grid, and that will change the labeling on the LAN Squares."

**How to apply:** L1 is the BASIC drawio, L2 the user's picture, L3 Exercise
1, L4 Exercise 4. The student-entered grid shipped 2026-11-03 as G1 (the
Grid option, code option bit 1); larger generated networks shipped the same
day as G2, offered in Scenarios as S4.

### The OSPF option starts the routers bare

In an OSPF network only the edge router starts with a route, its default to
the ISP; the student turns OSPF on (network statements, default-information
originate on the edge, passive interfaces) in the Configuration tab or with
the VyOS 1.4 commands.

**Why:** User, 2026-11-03: "An ospf option". Starting bare makes every route
OSPF's, so the student sees what each setting does; starting with static
defaults would hide the originate step.

**How to apply:** OSPF is a code option bit (2), combinable with Grid.
FlightPath models one OSPF domain: a link with different areas at its two
ends forms no adjacency (the lesson), and there is no area border routing.
Cost 10 a link, connected over static over OSPF, router ID highest address
unless set. Commands and displays follow VyOS 1.4 and FRR.

### IPv6 is Off, On or Dual, static, and has no NAT

The menu's IPv6 item steps Off (IPv4 only), On (IPv6 only) and Dual (dual
stack). With IPv6 every LAN gets a /64 of a /48 from 2001:db8::/32, numbered
as the LAN is, ::1 on a gateway port, SLAAC PCs whose default route is their
router's link-local address. The ISP routes the /48 to the edge router;
there is no NAT66.

**Why:** User, 2026-11-03: "IPv6 option", then "Do V1", then "Change 'Use
IPv6 Too' to 'IPv6' it should be a three way toggle. Off/On/Dual". Dual stack
keeps every IPv4 lesson as it was; IPv6 only is IPv6 alone; no NAT is the
IPv6 lesson: the replies need routes down from the edge router, which IPv4's
NAT hid.

**How to apply:** Dual is option bit 4, On is 4 and 8. IPv6 routes are
static, OSPF network or not (FlightPath's OSPF is IPv4's), and IPv6 On goes
with neither Grid nor OSPF (decode refuses 8 with 1 or 2, and the menu greys
them out). IPv6 addresses are generated, never edited, so the Grid option
plans IPv4 only. In Dual, DNS travels over IPv4 and answers AAAA for `-6`, and
a name without `-6` means IPv4, so the IPv4 lessons read as they did; in On,
everything is IPv6, DNS included. A link-local next hop is refused: it needs
its interface named.

### Accessibility follows the 2026-11-03 audit

A WCAG 2.2 AA audit found 25 things; the user had the first batch done (W1),
put the rest in TODO.md (W2 to W14), then had those done too.

**Why:** User, 2026-11-03: "Do 1, 3, 4, 5, 7, 10, 11, 12, 13, 15, 17 and 18
and put the rest in the TODO list", then "do todos 2-14", and "Settings ->
Animation default should be on" "or full", then "do todos 2-3" (W16 and
W15).

**How to apply:** Keep what W1 set up when adding to the page: a new dialog
goes through `ui.modal()` (it makes the rest of the page inert); news a
screen reader should hear goes through `announce()` into `#sr-status`, which
stays a direct child of body; a window or drawer opened from the keyboard
puts focus in it; tabs follow the tab pattern (roving Tab stop, arrow keys);
a refused field gets `aria-invalid` and names its message; a button is a
`<button>`, at least 24px each way; something that opens calls
`remember(key)` and, as it closes, `giveBack(key, from)`; a ball's kind is
its shape as well as its colour, and anything that moves honours Settings'
Animations (`packets.motion()`, Full until chosen, whatever the system's
reduce motion setting says); a device is named with what it is; nothing
that can be dragged is drag only (arrow keys, Move, pan buttons); a banner
holding a button never times out. `w1_access_test` and `w2_access_test`
check them. A wire is a keyboard stop in `#layer-wires`, drawn last (W16),
and anything new on the canvas that a student opens needs a keyboard way to
it too; the Topology Summary (W15, `summary.js`) is the dock's second mode,
so a new kind of device or port also gets its row there. `w3_access_test`
checks those. `W:\tools\docs.css` is shared by every Izzy guide, so a change
there needs the user's OK (given for W13).

### Generated networks keep the exercises' look

Generated Simple, Small, Medium and Large (levels 8, 15, 6 and 7; G3, G2 and
S4) grow their shape from the seed: a chain of routers with LANs left and
right, interconnects between them, and branches to the right, every piece
placed on the cell the hand-drawn levels use. Simple is two routers, as L1
Basic.

**Why:** User, 2026-11-03: "This should go on to be much more complex
networks." and "Add to todo option for procedurally generated scenerios".
Simple (G3): "Add option under Generated network for "Simple" which would
generate a networks similar to L1 Basic".
Keeping the cell geometry is what keeps a large network readable as the
exercises are.

**How to apply:** New shape features go into `levels.shape` on the same cell,
with their own draws from `rng.STREAM.shape` only, and `g2_generated_test`
and `u2_device_names_test` must stay clean on every size. A size's own LAN
odds and PC minimum are fields on its level (`odds`, `minPcs`); changing an
existing size's values moves its codes, so a new feel is a new size.

### A Grid network accepts any valid plan

In a Grid network the student's IP Grid decides the LANs and the router
addresses. Any plan is right that keeps every LAN in the block, aligned,
without overlaps, big enough for its need, with a usable gateway; nothing is
graded against the generated grid.

**Why:** The user, 2026-11-03: "More advanced versions will allow students
to input the IP Grid, and that will change the labeling on the LAN Squares."
Grading against one answer would fail correct plans; a plan that works on
the wire is the lesson.

**How to apply:** Too small is a warning (applied, not done), not an error,
because it still routes. The gateway router takes the gateway, the router
below the first usable (the last if the gateway took it), and an inner
router's default route follows the grid until the student sets one. Answers
for a student's plan come from `gen.solution(model.effective())`. The student
types only Network # and Gateway; Usable IPs, Broadcast Address and Hosts
fill in from them, never typed (the user, 2026-11-03: "no, have students
only type in Network # and Gateway").

### The topology is fixed by the code; icons are draggable

**Why:** User, 2026-11-03, answering "Can students change the topology, or is
it fixed by the code? My pick: fixed by the code, but students can drag icons
around." with "2 yes".

**How to apply:** Positions are saved as edits; Reset Layout puts them back.
No adding or removing devices or wires.

### NAT is always on at the edge router

The edge router (the one on the WAN) source-NATs everything leaving by its
WAN interface. Students never configure it.

**Why:** User, 2026-11-03, chose option a: "the edge router does NAT to the
Internet, as your VyOS labs must for exercise 4's 10.76.x networks".

**How to apply:** The ISP has no routes to the exercise networks. A reply
comes back to the edge router's WAN address and still needs the inside routes
to reach the PC, which is the lesson.

### Hover shows route tables

**Why:** User, 2026-11-03: "As this is a learning tool for static routing, I
want mouse-overs of objects to show route tables."

**How to apply:** A router's card is its `show ip route`; a PC's card is its
DHCP settings; a wire's card is its network. Touch gets the same cards by a
long press.

### PCs take DHCP from their router; everything can ping and traceroute

PCs have Linux terminals and take their address, gateway and DNS from their
router's LAN, as DHCP would. Routers have static addresses. Both can ping and
traceroute anywhere in the network and to 8.8.8.8.

**Why:** User, 2026-11-03: "Client devices ... are assumed to be getting DHCP
from the connected router with all correct gateway settings (IP, gateway, DNS
etc.). Clients should be able to ping/tracerout to parts of the network and
8.8.8.8 for internet. Routers have static IPs and can also ping/traceroute to
the same destinations."

**How to apply:** PCs are never edited directly; a router address change
moves its PC with it.

### Router window: Routes (default), Terminal, Configuration

**Why:** User, 2026-11-03: "Default tab is Routes to edit the routes ...
Terminal tab to issue commands like a client ping/traceroute, etc. ...
Configuration tab to change basic configuration of the router (IP, Gateway,
DNS, etc.)"

**How to apply:** The Terminal tab speaks VyOS so the answer sheets'
`set protocols static route X next-hop Y` works as typed.

### A fourth router tab, VyOS, lists the route commands

The router window's last tab, VyOS, lists the commands that give the
router the routes it has now, inside configure, commit and save.

**Why:** User, 2026-11-05: "Add a new tab for routers called VyOS. In
that tab show the vyos CLI commands that would be used to set the route
commands. They would look like this. set protocols static route
<NETWORK #>/<MASK> next-hop <IP>".

**How to apply:** The lines come from `show.routeCommands`, which
`show configuration commands` also uses, so the tab, the Terminal and the
Routes tab always agree. The mask is the prefix length, as VyOS takes it.
The default route is listed like any other; IPv6 adds `static route6`
lines and OSPF its `set protocols ospf` lines. Copy Commands copies them.
`r1_vyos_test` holds it.

### Interfaces are eth0, eth1, eth2

**Why:** User, 2026-11-03: "All interface names that are used will follow the
eth0, eth1, eth2, etc. convention."

**How to apply:** Templates number them as the exercise drawings do (eth5,
eth7 and so on are fine).

### The IP Grid is in the main menu

**Why:** User, 2026-11-03: "There should be an option in the main menu to
show the IP Grid for the networks in use."

**How to apply:** It is on the toolbar too. Its columns are Label, Network
#, Usable IPs, Broadcast Address, Hosts and Gateway (a Grid network's editor
adds Needs): no subnet mask columns. User, 2026-11-03: "When showing IP Grid
remove Subnet Mask Binary and Subnet Mask Dotted Decimal".

### A /30 interconnect is valid

**Why:** User, 2026-11-03: "A /30 should work based on RFCs." (A test had used
a seed where a /30 left no third address; the fix was a better seed, never
ruling /30 out.)

**How to apply:** Interconnect sizes run /26 to /30.

### Packet balls as in ENE

**Why:** User, 2026-11-03: "I want the student to see packet balls on links
as seen in ENE", and on the traffic nobody types (B1): "anything that would
generate a packet (so not ARP) should show up as a pakcket ball(s)."

**How to apply:** ENE's colours (request #79C0FF, after NAT #F2C744, reply
#3FB950, reply carrying the translated address #FF8C42, error #F85149, TTL
#E3B341, OSPF #FFB454). A typed command's balls replay the engine's hop list.
Everything else a real network would send shows too, from `traffic.js`:
DHCP for each PC and the WAN, OSPF's hellos, neighbour exchanges and
floods. A new protocol that puts packets on a wire gets balls and sniffer
rows; ARP never does.

### Terminals float first, dock if wanted; sniffers on the wires; the dock starts folded

Terminals and sniffers open as floating, movable windows over the canvas.
Their Dock button parks them in the dock along the bottom; a docked tab's
pop-out floats them again. The dock is collapsible and folded by default.

**Why:** User, 2026-11-03: "The terminal windows be more like ENEs. Start out
unattached and movable and then be dockable if needed." "Add sniffer to links
(also dockable)." "Dock should be collapsible (default is closed)."

**How to apply:** `win.js` owns both; the dock opens when a window docks and
folds when the last leaves. The router window floats but does not dock.

### Device names look like ENE's and can be moved

A device's name is drawn on top of everything in ENE's label style (bold,
dark green, a halo), in a spot clear of the interface labels, wires and LAN
text, and the student can drag it anywhere; it travels with its icon.

**Why:** User, 2026-11-03: "Object name styles like in ENE. Sometimes the name
is covered up by things. I need to be able to move it. in FP1-10UNM2IJ R2's
name is covered by the LAN3 LAN square." (R2's eth5 label, drawn above the
name, was the thing covering it.)

**How to apply:** `render.nameSpots` places names; a new label of any kind
goes into its obstacle list. The cloud's name stays inside the cloud.
`u2_device_names_test` must stay clean on every level.

### Scenarios is a pull-down, as in ENE

The toolbar's "Scenarios" button (a chevron, ENE's drawer) replaced the New
Network button and dialog. The drawer is four flyouts and nothing else:
Practice Networks (L1 to L5), Exercises, Topologies (A2) and Generated
Networks (Simple, Small, Medium, Large), each row with a Link button.

**Why:** User, 2026-11-03: "New Network should be a pull down like Scenerio
in ENE." and "Rename New Network to Scenerio". ENE's button reads
"Scenarios", so that is the spelling. Then (S5): "remove "Generated Networks
a new shape each time" divider text", "Create a Flyout menu option called
Generated Networks at the bottom of the Scenario menu", "Rename them to
Small, Medium and Large" and "Remove "Routing exercises the handout's own
numbers" divider". Then (S7): remove the options line and the "Practice
networks" heading, "Put all LX into a fly-out menu and put all Exercises
into their own flyout".

**How to apply:** A new kind of scenario is a flyout of its own, never rows
or text in the drawer itself. A generated size's row reads the bare size,
its badge "Generated <size>".
Load a Code is in the main menu (M3), not here. Never bring back a separate
New Network dialog.

### The Grid and OSPF options live in the main menu

"Plan the IP Grid" and "Route by OSPF" are On/Off toggles in the main menu,
like the theme. Flipping one switches the network on screen to the same
level and seed with that option changed; new practice and generated networks
from Scenarios get the same options.

**Why:** User, 2026-11-03: "Move the Grid and OSPF options to the Main Menu"
(they had been checkboxes at the top of the Scenarios drawer).

**How to apply:** A new option is a new toggle there, never a checkbox or a
line of text in the drawer. A handout exercise has no options: on one, a
toggle only sets what the next new network gets.

### Scenarios are data, edited in the Scenario Builder

The drawn scenarios (L1 to L5, the topologies, the handout exercises and any
added since) live in `src/scenarios.js`, data only, written by
`scenfile.serialize`. The Scenario Builder at `index.html#edit` edits them,
adds new ones, checks and routes each by its answer, and downloads a new
file for the author to put in place of the old.

**Why:** User, 2026-11-03: "I need a way to edit the Scenarios. Things like
moving the default placement of text or updating the scenario somenow."
Asked how far it goes, how it saves and who opens it, they chose a full
builder, a downloaded file, and a link flag only.

Names are placed and styled as ENE does it (A4): the nine-cell Name position
picker (`namePos`, round an icon or inside a LAN's box), and Text style's Font
(Sans, Serif, Mono) and Size; the user, 2026-11-03: "Update the editor to
allow for Name Position, Text Style for objects in a similar way that ENE
does it." A LAN's numbers are text the author writes (A6): a template whose
fields in braces ({cidr}, {first}, {last}, {gateway} and so on) fill in with
each code's numbers, styled on its own (Font, Bold, Italic, Size, Align);
the user, 2026-11-03: "I need to be able to edit the text and change the
formatting." A name an author places is theirs: the automatic placement's
rule (nothing covers a name) holds only for the names it places.

**How to apply:** Change a drawn scenario in the builder, or by hand in the
serializer's own format (`a1_builder_test` fails if the file does not round
trip byte for byte). Roles are derived from the wiring, never typed. A
practice level's signature (its LANs, devices, ports and prefix choices)
decides every one of its codes: change it only on a new level, which the
builder warns about. The builder stays off the menus; W: is live, so a
downloaded file is live the moment it is put in place.

### L5 is the Many Routers drawing, its ports named by where they sit

L5 Many Routers is `R:\My Drive\Bowie - Lectures\ITS 2300\Static-Routing-Many-1.drawio`:
nine routers in three rows, five PCs, two servers. Each port is named by
where it sits on its router, as R1's labels are in the drawing: eth0 up,
eth1 left or lower left, eth2 down, eth3 right or lower right, eth4 a
server's.

**Why:** User, 2026-11-03: "Using draw.io diagram attached build an L5
scenario. Use the interface names shown on R1 as placement example for all
other routers." Level 5 was Generated Small's until then; the user chose to
renumber Small (now 15), since nobody had used FlightPath yet.

**How to apply:** Moving a router keeps its port names; a new link gets the
name of the side it leaves from. Servers are PCs with `icon: "server"`
(ENE's icons): they count in every path, as PCs do.

### Topologies may loop

The Topologies flyout holds Star, Bus, Ring, Partial Mesh, Full Mesh and
Hybrid (L9 to L14). A LAN that closes a loop is a cross link: addressed like
a router below, never a way up, and with a loop the answer key routes by
shortest paths.

**Why:** User, 2026-11-03: "Create additional scenerios based on topology
types ring, mesh, hybrid etc", and yes to a full mesh beside the partial one.

**How to apply:** Links between routers stay horizontal or vertical where
they can, so no wire crosses a box's text; a diagonal (only the full mesh's
X needs one) gets a box beside one end of the wire, its text clear of every
line. A new type joins the flyout with `group: "Topologies"` and is checked
by `a2_topologies_test` and `u2_device_names_test`. `gen.solution` keeps the tree answer for a network
without a loop, so no older answer changes.

### The main menu is laid out as ENE's

Top to bottom: Load a Code, IP Grid; a Network section (Plan the
IP Grid, Route by OSPF, Start This Network Over); the Share, Settings and
Docs flyouts; About last. Share holds the copy items, Settings holds Dark
Mode, Reset Layout and Clear All Local Data, Docs holds Getting Started,
Help and the User Guide.

**Why:** User, 2026-11-03: "Reorganize the main menu options. It's way to
confusing. Look at W:\ene's main menu for examples.", then "Settings and
Docs should be flyout menus", "Combine all options under "Share" to a flyout
menu called "Share".", "Move Dark Mode to Settings" and "Move Load a code
from Scenarios menu to main menu", and later "Remove Scenarios from main
menu" (the toolbar button and the level badge open it; on a phone, where
the button is hidden, the level badge).

**How to apply:** A new item joins the group it belongs to instead of the
top level. Flyouts are ENE's popouts through `toggleFly`: to the left of the
drawer, under the row where there is no room, hover or click to open, one at
a time, Escape shuts the flyout before the menu. `s1_scenarios_test` holds
the layout.

### The handout exercises keep the handout's numbers

The routing exercises handout's four networks are fixed scenarios (FPX-1 to
FPX-4) with every printed address and the router names VyOS-1 and on.

**Why:** User, 2026-11-03: "Use networks in PDF to create new scnerios", with
`R:\My Drive\Bowie - Lectures\ITS 2300\Week 11 - Lab 9 - Static Routing\Public Slides\ITS 2300 - Day 1.1 - Routing Excersices.pdf`.
A fixed network lets a student check the worksheet answer for answer.

**How to apply:** Three readings of the handout, stated in `levels.js` and
the faculty guide, are settled (the user, 2026-11-03: "yes the readings of
the numbers are right"): Exercise 1's WAN is a /25 (its range, not its
printed /24); Exercise 4's LAN5 is 10.76.6.0/24 (its printed range ending
.7.254 is a slip); and the /30 WANs put the ISP at the last usable address.
Where the handout leaves an address out, FlightPath's conventions fill it
in.

The handout itself is `docs/ipv4-static-routing-exercises.pdf`, the last
row of the Exercises flyout, saved as "IPv4 Static Routing Exercises.pdf"
(the user, 2026-11-04: "For exercises provide a link to download this
PDF", with `IPv4 Static Routing Excersices.pdf` from the Desktop). It is
served as printed, slips and all; a newer handout replaces that file under
the same name.

### Getting Started, as PolAI has it

A Getting Started card (logo, title, numbered steps, callouts, a Get Started
button) opens on a first visit and is in the menu.

**Why:** User, 2026-11-03: "Add a better Getting Started page like PolAi. The
blue bubble is nice but not enough".

**How to apply:** PolAI's card is in `~/polai/static/index.html` on apps-01.
The first visit is recorded on dismissal (`flightpath.welcome`), so a tab
closed mid-read shows it again.

---

## 4. Reference

- Levels: L1 Basic (R1, R2, LAN3), L2 Two LANs (adds LAN1 on R1), L3 Three
  LANs (Exercise 1), L4 Three Routers (Exercise 4, R3 under R2), L5 Many
  Routers (the Static-Routing-Many-1 drawing), the
  topologies L9 Star, L10 Bus, L11 Ring, L12 Partial Mesh, L14 Full Mesh and
  L13 Hybrid, and the
  generated L8 Simple, L15 Small, L6 Medium and L7 Large. Handout exercises
  `FPX-1` to `FPX-4`. The drawn ones are in `src/scenarios.js`.
- localStorage: `flightpath.progress` (edits per code, 25 kept),
  `flightpath.theme`, `flightpath.welcome`.
- The Internet: dns.google 8.8.8.8, google.com 142.250.191.46, 1.1.1.1,
  9.9.9.9; core hops 72.14.215.85 and 108.170.252.129.
- Tests: `testing/sweep.py` runs f1 codes and generator, f2 engine, f3
  terminals, f4 the booted page, u2 names, g1 Grid, s1 Scenarios and the
  menu, s3 exercises, g2 generated sizes, o1 OSPF and b1 background traffic
  (f4, u2, g1, s1, o1 and b1 over http), a1 the Scenario Builder and a2 the
  topologies (both over http). `testing/u1_touch_pass.py` by hand after
  touch changes.
- localStorage also holds `flightpath.builder`, the builder's draft.
