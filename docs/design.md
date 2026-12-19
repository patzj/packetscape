# PacketScape design rules

These rules keep every series and chapter looking and behaving the same. Each rule says why it exists, so a new screen can follow the reasoning, not only the letter.

## 1. One pixel size on screen

Every sprite is drawn at 2×, so one sprite pixel is a 2 × 2 block of screen pixels. Everything drawn with hard edges uses that same 2 px pixel: borders, dividers, icons and shadows.

- Sprites use `PIXEL_SCALE` from `src/lib/renderer/sprites.ts`; components cannot choose another scale.
- The sprites' outlines are two sprite pixels thick, so objects you act on (windows, buttons, number tiles) have 4 px ink outlines to match. Wells you read from (fields, lists, the hex view) and dividers inside a window have a 2 px steel line, one sprite pixel. The two weights make the hierarchy visible at a glance. Bevels are 2 px; window shadows are a flat 4 px offset.
- Boxes have stepped pixel corners, not a smooth radius: one square the width of the box's line (`--notch`, 4 px or 2 px) is cut from each corner with a `clip-path`, as the sprites round their own corners. This covers windows (with their shadow), wells, buttons, fields, number tiles, name plates, badges and the XDR memory slots. The inner corner stays square, so title bars and bevels need nothing extra. A clip-path also clips outlines, so focus rings on buttons and fields sit inside the line. Sprites, the play field, its host zone and dividers stay square. Why: a smooth radius is drawn with anti-aliased curves that no sprite has; a stepped corner softens the frame on the same 2 px grid.
- An empty XDR memory slot is the size of a byte token, with the token's 4 px line, so a byte takes the slot's place rather than sitting inside a frame. The strip's rows match the Bytes panel's hex lines in that chapter: 8 bytes (two words) a row, led by the same hex offset, so a byte sits on the same line in both views. It has three rows (24 bytes), which hold every step's starting value and leave the strip as much floor above and below as the figures have.
- The server's service icons (Portmapper, MOUNT, NFS) are the one use of the sprite set's small size (1×, `size="small"`): they sit in compact slots beside their name plates, and all three share that size.
- Small icons (buttons, the file tree) are drawn as pixel paths on the same 2 px grid with the same two-pixel outline (`PixelIcon`, `NodeIcon`), not as sprites shrunk to 1×.
- Press Start 2P is drawn on an 8-unit grid, so it is crisp only at multiples of 8 px. It is used only at 16 px, where its pixels are 2 px like the sprites'. VT323 has no crisp size, so it is the reading face, and it is not used to imitate pixels. It is set at 18 px on 24 px rows. Its characters are 0.4 em wide: 7.2 px at 18 px, which browsers that round glyph positions (Chrome on Linux) draw as 7 px. Only 20 px would give whole pixels on every system (8 px); 18 px was kept because more text fits, and the face is not crisp at either size. Series and chapter names in lists use 22 px.
- Press Start 2P sets page titles and the brand only. Window titles use VT323 in capitals, so the page title stays the strongest text on screen and a row of windows does not compete with it.

Why: mixing pixel sizes on one screen ("mixels") is the most recognisable flaw in pixel-art interfaces. Each part can be correct alone and still clash next to the others. The fix is one base scale for the whole screen, interface included, with integer multiples only.

## 2. Colours come from the sprites

The sprite set's own previews show the sprites on a light steel-blue canvas (`#d6e2ef`) under a navy bar, with cyan as the one accent. The interface uses the same palette, and only it.

- **Neutrals (most of the screen).** One hue family, the sprites' steel blues: white wells, `#f3f7fc` panels, the `#d6e2ef` page and stage, `#a6bbd2` and `#7894af` lines, `#486381` quiet text, `#23394b` secondary text, and the sprites' ink `#101321` for text, outlines and title bars. Tinted neutrals rather than greys or black keep frames and sprites one picture; mixing in a foreign hue (the earlier brown) is what made the colours clash.
- **One working accent.** Cyan, the pipes' colour, marks actions (primary buttons, links, focus) and the network.
- **One signal colour.** Gold, the complement of the blue neutrals, marks only what is current or selected: the open step, the selected tab, the current timeline row, the selected bytes. It is never used for text.
- **Status and data.** Green, red, blue and violet come from the byte sprites, each as its own hue-shifted ramp (highlight, base, shade). Fills use the ramp; tints are pale; text uses a dark shade.
- **Contrast.** Every text colour has at least 4.5:1 against the surfaces it sits on (WCAG AA). For example, `#486381` on `#d6e2ef` is 4.7:1, and the darkest status text is at least 4.9:1.
- **No pattern.** Surfaces are flat; the stage is the plain canvas the sprites were drawn on.

Why: practitioners describe the 60-30-10 split as visual weight: mostly tinted neutrals, then secondary surfaces, then a little accent. Tinting the neutrals toward the main hue keeps a palette coherent, and one accent is usually enough. Material's guidance is that saturated colours vibrate against dark backgrounds, so the saturated sprite colours sit on light neutrals.

## 3. Same sizes for the same role

| Role          | Size on screen                          |
| ------------- | --------------------------------------- |
| Actor sprite  | 64 × 64 sprites, 128 px                 |
| Object sprite | 32-pixel-high sprites, 64 px high       |
| Chapter icon  | a 96 × 64 slot holding a 32 × 32 sprite |
| Inline icon   | 12 × 10 pixel path, 24 × 20 px          |
| Service slot  | 56 × 56 px, for every service           |
| Pipe tile     | 16 × 16 sprite pixels, 32 px            |
| Packet        | 16 sprite pixels high, 32 px            |
| Byte tile     | a 16 × 16 byte sprite, 32 px            |

A sprite never shares a slot with a sprite of another role, and a slot keeps its size when its sprite is narrower.

### Networks and packets are composed

Connections and packets are built from parts rather than drawn whole (`src/lib/renderer/pipes.ts`, `PipeNetwork`, `MessageSprite`):

- A connection is a run of grid points on a 32 px grid. Each cell gets the pipe tile for its open sides (north 1, east 2, south 4, west 8), so bends, tees and crossings join on their own.
- Pipes always use their own cyan tiles, the same as on the home page. An open connection is shown on the service it reaches, not on the pipe.
- Each service in the simulator's host zone is drawn with a sprite from the same 40-pixel class at the small size, so all of them show at the same size and scale, in slots of the same size whose line turns cyan while the connection is open.
- A packet is a left cap, a repeated middle cell and a right cap. Its width grows with the logarithm of its size and stops at two pipe tiles (128 px), so a 24-byte reply and a 1168-byte READ reply both fit on a wire and still look different.
- Inside its body, a packet shows what it carries, as coloured bands in wire order and sized by bytes: the record mark (gold), the RPC header (blue), the credential and verifier (violet), and the arguments or results (green). The bands come from the decoded field tree, and the stage's title bar carries the key. The procedure's icon and name ride above the packet.
- Packets move along their pipe in whole sprite pixels and stop half a packet from each end. A wire takes all the room its row gives it, so travel is as long as the stage allows.

### Every stage is composed the same way

- Figures stand in the order a call travels: the side that starts it (client, sender, encoder) on the left, the side that answers (server, receiver, decoder) on the right. A stage spreads its figures evenly over the floor; a part that can use the free width (a wire, the network) fills it instead.
- Where a network joins two machines, the far machine is a host zone: the panel colour, from the top of the floor to the bottom and out to its right edge, with a 4 px ink line on the network side (`HostZone`; the simulator's scene draws the same zone on its pipe grid). The wire ends on that line, its end cap sitting on it like a socket. What runs on that machine (the RPC layer, the receive buffer, the services) stands inside the zone. The near side is the bare floor. A stage with no network, such as XDR's encoder and decoder or chapter 4's server and its file system, has no zone. Why: the line is where the network ends, so every stage shows the same boundary in the same place.
- Content is centred on the floor with room above and below it: 32 px for figures and 28 px for the byte strip. The simulator's scene is the exception: its pipe grid fills the floor, and its service slots and plates keep 16 to 20 px.
- A row of byte tiles always shows all its positions, with empty ones drawn faintly, so short values do not sit off to one side.
- The status line under the floor says what just happened, in one or two plain sentences. Before anything has happened, it says how to start. Protocol status values (`MSG_ACCEPTED`, `NFS3_OK`, `NFS3ERR_STALE`) are badges, green for success and red for an error; nothing else in the line is a badge. A line that reports what one machine said starts with its name as a heading (`SERVER:`), as the simulator's captions do. On failure, the error sprite shows in the slot at the line's right.

## 4. One series and chapter template

PacketScape is organised in series, one per protocol stack (NFS first), and each series in chapters, one per layer. Every chapter has the same regions in the same places:

1. The header: a breadcrumb (PacketScape / series / chapter), always visible. The chapter name opens a menu of the series' chapters; chapters are not tabs. Moving between chapters happens here only.
2. Left, the lesson column: the chapter's number, title and summary, then its steps as a list. The open step expands in place: the explanation, its RFC sections, then its task, with the task's result under it. The lesson comes before the task, as a course section ends with its questions, and the explanation does not end by repeating the task. Back and Next are pinned at the foot of the column with fixed widths. They move between the chapter's steps only: on the last step Next is disabled, never a link to the next chapter.
3. Right, the workbench, in this order:
   - **Stage**: the actors on the floor, joined by pipes, with a status line under them.
   - **Controls**: what you change.
   - **Bytes**: the packet inspector, with tabs when there is more than one message.
   - **State**: the server and client, in chapters where they change.

The workbench is a 12-column grid inside a size container (`.bench` in `src/app.css`), so it follows the room the lesson column leaves, not the window's width. A narrow bench stacks the regions in order. From 72rem (1152 px) controls and bytes share a row, half each, and the server and client state pair up the same way; the simulator also puts its timeline beside the stage from 80rem (1280 px). At 1920 × 1080 every chapter shows its stage, controls and bytes (and the simulator its timeline) without scrolling, and chapters 1 to 3 show the whole workbench.

The page scrolls as one. On wide screens the lesson column stays beside the workbench as a side pane, scrolling on its own only when the open step is too long to fit. On narrow screens they stack.

Why: consistency research (Nielsen's fourth heuristic) and lesson-platform practice agree. Recurring elements stay in the same place, and every lesson uses one base layout with its content in fixed regions. That way the learner learns the layout once and then thinks only about the protocol.

## 5. Nothing grows or shrinks, and few things scroll

Regions whose content changes reserve their size before it appears:

- the stage (a 224 px floor), and its status line of two lines;
- the task box and its result line of three lines;
- the simulator's state panels, sized for the tallest last state among the chapter's starting scenarios (`stateHeight`), so playback never resizes them;
- lists the learner fills (scenario steps, actions), with room for four items;
- error and status lines, which reserve their space even when empty.

Only content with no upper bound scrolls inside its region: the message timeline, the hex view, the field tree and file contents. Everything else is sized to fit, so the page has one scroll and the inner scroll bars stay few. Only something the learner does (adds a step, edits the server) may grow a region. Motion is limited to sprites playing their animation and packets travelling a pipe. Animation timing is presentation only and never changes what the simulation computed. Panels do not animate their size, and `prefers-reduced-motion` stops sprite animation.

Why: content that moves when nothing asked it to is disorienting. Baymard's usability testing found that inline scroll areas cost overview, trap scrolling and confuse which region moves, while side-by-side panes avoid most of those problems. Web guidance on layout shift says to reserve space for dynamic content before it appears. Large, zooming or swooping motion is the most common trigger for people with vestibular disorders.

## 6. Spacing on an 8 px grid

Gaps and padding are multiples of 8 px, with 4 px only inside small controls. Each size has one job:

- 24 px: padding in windows of prose (the home and series pages).
- 16 px: page gutters, the gap between windows, padding in tool windows, gaps between groups inside a window, and the gap between fields in a row.
- 8 px: between paragraphs and between wrapped rows of fields.
- 4 px: between a label and its field.
- Heights: the header 48 px; title bars, fields and buttons 32 px; small buttons 24 px; list rows that hold buttons 32 px; text rows 24 px.

Small buttons are flat, with the outline and no bevel: inside the outline a 24 px button has 16 px, and VT323's ink runs 13 px from cap top to descender, so a bevel would cut into the text.

Why: the workbench is a tool, and what the learner compares (the stage, the bytes, the state) should share one screen.

## 7. Every window is laid out the same way

- **Title bar.** The window's name, one noun (Stage, Timeline, Controls, Bytes, Server, Client, Receiver); then, at the right, its meta; then its actions, such as a legend or tabs. The meta says what the window holds now or how to read it, in a few words ("68-byte call", "After event 6"). It never says what to do.
- **Body.** Tool windows have 16 px padding. The body is a column of groups 16 px apart. When a window has more than one group, every group has a heading (`px-heading`) 8 px above its content. Headings separate groups; there are no divider lines inside a window. A group's own buttons (Clear, the preset scenarios) sit on its heading's line, at the right. Tabs in the title bar switch the whole body.
- **Controls, in order.** The fields, in the order the message carries them. Then, in chapters that build a message, the bytes those fields make, in a hex field the learner can edit (`HexField`). Then the action row, in chapters that send something. Chapters that change the server instead list the learner's actions first, then the form that adds one.
- **Fields.** Labels wrap their fields (`<label class="px-label">Name <input></label>`), so every field has the same label spacing. Fields sit in rows that wrap. A form is as tall as its fields: it does not keep room for a second row that only some operations need, so its button sits right under the fields.
- **Action row.** A form ends with its primary button at the left, then a status line (`StatusLine`) that keeps its height when empty.
- **Lists the learner fills** are white wells with 32 px rows and room for four: a number at the left, the item, and small buttons at the right.
- **Data views** (the hex view, the field tree, the timeline, the state trees) are wells that scroll inside. Groups inside a well are parent rows with their items 16 px in, as in the field tree, not headings. The Bytes and Timeline windows start with a caption line: what the view shows, its size in muted text, and at the right the selection as a gold badge, or a muted hint for making one ("Select a field or a byte", "Select an event to go to it"). With nothing to show, the caption line holds the empty sentence and the wells stay. The Bytes window's wells have a minimum (five hex lines over six field rows) and take any height their window has beyond its content. When Controls and Bytes share a row, the taller window sets its height, and the Bytes wells fill the rest rather than leaving an empty band.
- **Empty states** are one muted sentence that says what will appear and how.

Why: the same reason as the chapter template. A learner who has read one window can read them all.

## Sources

- [Mixels: pixels of different sizes combined together](https://yari-pixels.github.io/Articles/mixels.html)
- [Keep pixel sizes the same throughout each layer (Flowlab community)](https://community.flowlab.io/t/mini-rant-stop-using-mixels/38287)
- [Unity: pixel perfect 2D](https://blog.unity.com/games/pixel-perfect-2d)
- [GUI for pixel art games (Defold forum)](https://forum.defold.com/t/gui-for-pixel-art-games-heres-how/77704)
- [Press Start 2P at multiples of 8 px (Fontsource)](https://fontsource.org/fonts/press-start-2p/about)
- [NN/g: Consistency and standards](https://www.nngroup.com/articles/consistency-and-standards/)
- [web.dev: Optimize Cumulative Layout Shift](https://web.dev/articles/optimize-cls)
- [W3C: Understanding SC 2.3.3 Animation from Interactions](https://w3.org/WAI/WCAG21/Understanding/animation-from-interactions)
- [Atlassian: spacing on an 8 px base unit](https://atlassian.design/foundations/spacing)
- [UX Planet: the 60-30-10 rule](https://uxplanet.org/the-60-30-10-rule-a-simple-way-to-creating-catchy-user-interfaces-e9e2cf957213)
- [UXPin: choosing a UI colour palette](https://www.uxpin.com/studio/blog/choose-color-pallete/)
- [Material Design: dark theme (saturated colours on dark surfaces)](https://m2.material.io/design/color/dark-theme)
- [Baymard Institute: avoid inline scroll areas](https://baymard.com/blog/inline-scroll-areas)
- [GameDev.net: colour palettes and hue shifting](https://www.gamedev.net/articles/visual-arts/color-palettes-r4964/)
