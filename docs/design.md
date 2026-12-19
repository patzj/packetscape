# PacketScape design rules

These rules keep every series and chapter looking and behaving the same. Each rule says why it exists, so a new screen can follow the reasoning, not only the letter.

## 1. One pixel size on screen

Every sprite is drawn at 2×, so one sprite pixel is a 2 × 2 block of screen pixels. Everything drawn with hard edges uses that same 2 px pixel: borders, dividers, icons and shadows.

- Sprites use `PIXEL_SCALE` from `src/lib/renderer/sprites.ts`; components cannot choose another scale.
- The sprites' outlines are two sprite pixels thick, so objects you act on (windows, buttons, number tiles) have 4 px ink outlines to match. Wells you read from (fields, lists, the hex view) and dividers inside a window have a 2 px steel line, one sprite pixel. The two weights make the hierarchy visible at a glance. Bevels are 2 px; window shadows are a flat 4 px offset.
- Boxes have stepped pixel corners, not a smooth radius: one square the width of the box's line (`--notch`, 4 px or 2 px) is cut from each corner with a `clip-path`, as the sprites round their own corners. This covers windows (with their shadow), wells, buttons, fields, number tiles, name plates, badges and the XDR memory slots. The inner corner stays square, so title bars and bevels need nothing extra. A clip-path also clips outlines, so focus rings on buttons and fields sit inside the line. Sprites, the play field, its host zone and dividers stay square. Why: a smooth radius is drawn with anti-aliased curves that no sprite has; a stepped corner softens the frame on the same 2 px grid.
- An empty XDR memory slot is the size of a byte token, with the token's 4 px line, so a byte takes the slot's place rather than sitting inside a frame. The strip's rows match the Bytes panel's hex lines in that chapter: 8 bytes (two words) a row, led by the same hex offset, so a byte sits on the same line in both views.
- The server's service icons (Portmapper, MOUNT, NFS) are the one use of the sprite set's small size (1×, `size="small"`): they sit in compact slots beside their name plates, and all three share that size.
- Small icons (buttons, the file tree) are drawn as pixel paths on the same 2 px grid with the same two-pixel outline (`PixelIcon`, `NodeIcon`), not as sprites shrunk to 1×.
- Press Start 2P is drawn on an 8-unit grid, so it is crisp only at multiples of 8 px. It is used only at 16 px, where its pixels are 2 px like the sprites'. VT323 has no crisp size, so it is the reading face, and it is not used to imitate pixels.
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
- The server host is a zone from the top of the stage to the bottom; pipe end caps sit on its edge like sockets. Each service is drawn with a sprite from the same 40-pixel class at the small size, so all of them show at the same size and scale, in slots of the same size whose line turns cyan while the connection is open. The pipes stop at the zone's edge with their full end caps, the same as at the client.
- A packet is a left cap, a repeated middle cell and a right cap. Its width grows with the logarithm of its size and stops at two pipe tiles (128 px), so a 24-byte reply and a 1168-byte READ reply both fit on a wire and still look different.
- Inside its body, a packet shows what it carries, as coloured bands in wire order and sized by bytes: the record mark (gold), the RPC header (blue), the credential and verifier (violet), and the arguments or results (green). The bands come from the decoded field tree, and the stage's title bar carries the key. The procedure's icon and name ride above the packet.
- Packets move along their pipe in whole sprite pixels and stop half a packet from each end. A wire takes all the room its row gives it, so travel is as long as the stage allows.

- A stage spreads its figures evenly over the floor; a part that can use the free width (a wire, the network) fills it instead. A row of byte tiles always shows all its positions, with empty ones drawn faintly, so short values do not sit off to one side.

## 4. One series and chapter template

PacketScape is organised in series, one per protocol stack (NFS first), and each series in chapters, one per layer. Every chapter has the same regions in the same places:

1. The header: a breadcrumb (PacketScape / series / chapter), always visible. The chapter name opens a menu of the series' chapters; chapters are not tabs. Moving between chapters happens here only.
2. Left, the lesson column: the chapter's number, title and summary, then its steps as a list. The open step expands in place with its objective first (so it stays put), then the explanation and its RFC sections. Back and Next are pinned at the foot of the column with fixed widths. They move between the chapter's steps only: on the last step Next is disabled, never a link to the next chapter.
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
- the objective box and its result line;
- the simulator's state panels, sized for the tallest last state among the chapter's starting scenarios (`stateHeight`), so playback never resizes them;
- lists the learner fills (scenario steps, operations), sized for typical use;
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

Small buttons are flat, with the outline and no bevel: inside the outline a 24 px button has 16 px, and VT323's ink runs 14 px from cap top to descender, so a bevel would cut into the text.

Why: the workbench is a tool, and what the learner compares (the stage, the bytes, the state) should share one screen. The body text stays 20 px; the room comes from chrome and spacing.

A form ends with an action row: its primary button at the left, then a status line (`StatusLine`) that keeps its height when empty. Labels wrap their fields (`<label class="px-label">Name <input></label>`), so every field has the same label spacing.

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
