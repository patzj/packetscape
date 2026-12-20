# PacketScape design rules

These rules keep every series and chapter looking and behaving the same. Each rule says why it exists, so a new screen can follow the reasoning, not only the letter.

## 1. One pixel size on screen

Every sprite is drawn at 2×, so one sprite pixel is a 2 × 2 block of screen pixels. Everything drawn with hard edges uses that same 2 px pixel: borders, dividers, icons and shadows.

- Sprites use `PIXEL_SCALE` from `src/lib/renderer/sprites.ts`; components cannot choose another scale.
- Major panels use four offset shadows to draw a stepped 4 px outline around their surfaces. This lets a nameplate cross the frame without clipping text or keyboard focus. The hard shadow extends 4 px past the lower and right edges.
- Buttons and tiles have a 4 px ink edge. Inset data views and fields use a quieter 2 px line. The clipped corners of controls have an inward focus ring.
- Center actual XDR bytes on the checkerboard. Use 32 px sprites with 8 px gaps, 24 px between four-byte words and 8 px below each row of hex labels. Match the inspector’s eight-byte lines with hexadecimal offsets in a separate gutter. Show up to three rows starting near the selected field or decoding failure. Gold links the selected field to its bytes. Frame the invalid word or individual byte with one 2 px red outline, leaving 4 px around the sprites. Place dark red hex labels 8 px below the sprites, outside the outline. In the inspector, frame the corresponding hex digits together. A dashed tile distinguishes unclassified data from padding.
- The server's service icons (Portmapper, MOUNT, NFS) are the one use of the sprite set's small size (1×, `size="small"`): they sit in compact slots beside their name plates, and all three share that size.
- Small icons (buttons, the file tree) are drawn as pixel paths on the same 2 px grid with the same two-pixel outline (`PixelIcon`, `NodeIcon`), not as sprites shrunk to 1×.
- Press Start 2P appears at 16 px for the brand, chapter numbers and page titles. VT323 sets lesson text at 20/26 px, technical data at 18/24 px, nameplates at 22/24 px and step titles at 24/26 px. Keep ligatures off so consecutive hex digits stay separate.

## 2. Colours come from the sprites

The sprite set's own previews show the sprites on a light steel-blue canvas (`#d6e2ef`) under a navy bar, with cyan as the one accent. The interface uses the same palette, and only it.

- **Neutrals (most of the screen).** One hue family, the sprites' steel blues: white wells, `#f3f7fc` panels, the `#d6e2ef` page and stage, `#a6bbd2` and `#7894af` lines, `#486381` quiet text, `#23394b` secondary text, and the sprites' ink `#101321` for text, outlines and title bars. Tinted neutrals rather than greys or black keep frames and sprites one picture; mixing in a foreign hue (the earlier brown) is what made the colours clash.
- **One working accent.** Cyan, the pipes' colour, marks actions (primary buttons, links, focus) and the network.
- **One signal colour.** Gold, the complement of the blue neutrals, marks only what is current or selected: the open step, the selected tab, the current timeline row, the selected bytes. It is never used for text.
- **Status and data.** Green, red, blue and violet come from the byte sprites, each as its own hue-shifted ramp (highlight, base, shade). Fills use the ramp; tints are pale; text uses a dark shade.
- **Contrast.** Every text colour has at least 4.5:1 against the surfaces it sits on (WCAG AA). For example, `#486381` on `#d6e2ef` is 4.7:1, and the darkest status text is at least 4.9:1.
- **Playfield.** Confine the subtle 32 px checker pattern to illustrations. Keep reading surfaces, forms and inspection panels solid.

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
- Pipes always use their own cyan tiles, the same as on the home page, and only for the network. An open connection is shown on the service it reaches, not on the pipe.
- Inside a host, data moves on a dotted path, never on pipe, so the host's edge keeps its meaning (`src/lib/renderer/dotted.ts`, `DottedPath`). Routes use the pipes' 16-pixel grid; each step holds two 4-pixel dots, 8 pixels apart, and a dot shared by several routes is drawn once. Behind a moving packet, the three nearest dots are lit and the next two fade; the rest stay idle. A return runs the route in reverse, trail included.
- Each service in the simulator's host zone is drawn with a sprite from the same 40-pixel class at the small size, so all of them show at the same size and scale, in slots of the same size whose line turns cyan while the connection is open.
- A packet is a left cap, a repeated middle cell and a right cap. Its width grows with the logarithm of its size and stops at four pipe tiles (128 px), so a 24-byte reply and a 1168-byte READ reply both fit on a wire and still look different.
- Inside its body, a packet shows what it carries, as coloured bands in wire order and sized by bytes: the record mark (gold), the RPC header (blue), the credential and verifier (violet), and the arguments or results (green). The bands come from the decoded field tree, and the stage's title bar carries the key. The procedure's icon and name ride above the packet.
- Packets move along their pipe in whole sprite pixels and stop half a packet from each end.
- Data that a receiving machine passes on inside its host travels the dotted path. It follows the network leg instead of playing alongside it, and the figure it reaches acts only once it arrives. What travels shows what is handed on, each in the path's 32 px packet box:
  - Into a buffer go raw bytes, not a message: a train of three byte tiles (blue, purple, green, the byte views' hues without cyan, which matches the path's packet), a tile apart, that comes out of the receiver and is taken in by the buffer.
  - Into a service goes the decoded call: the procedure's 16 × 16 icon, named after the procedure.
  - Back from a service comes the kind of result: a handle, attributes, data or an error. A 16 × 16 result icon (`Result handle`, `Result attributes`, `Result data`, `Result port`, `Result error`) is used when the sprite set has one; until then the 32 × 32 `File handle`, `Metadata`, `File` and `Error` sprites stand in at the small size.
  - With no sprite for it, the dotted path's own packet travels with a short label, such as `GETPORT call` or `port 20048`.
  - A call the RPC layer refuses never reaches a service, so it has no hand-off.
- Sprites still to request: 16 × 16 icons for `NULL`, `GETPORT` and `MNT`, and the five result icons above.

### Illustrations and trust

Read a call from left to right and a reply from right to left. Keep the checkerboard continuous behind both machines. A dashed vertical line one pipe tile before the destination marks the receiving host’s edge. A translucent blue tint groups its services and machine. The line denotes a host boundary. Crossing it does not establish trust. Explain trust decisions in text where the lesson teaches them. For example, AUTH_SYS supplies a client claim and the simulated server decides whether to accept the credential.

Inside a host zone, place figures left to right in the order they act on an arriving message. The machine that receives it stands first, at the host edge, and the parts it hands the message to follow: the RPC server passes a call to its RPC layer and receives the reply back, the receiver fills its own buffer, and the service simulator dispatches a call to one of its services. Leave 16 px of clearance around the composition and end the pipe at the receiving machine. The hand-off from the server to its service slots happens inside the host, so draw it as a dotted path: a stem from the server, a spine, and a branch ending at each service slot. Keep the client and server figures centered on the same line. Simple wires use six or eight 32 px tiles. At floor widths of 904 px and above, use eight network tiles and five dotted columns so the stem and branches each span four dot intervals. Below 904 px, shorten the stem by two dots. Reduce to six network tiles and three dotted columns below 872 px, then five and three below 776 px. The trunk follows the middle of seven rows and the service slots align with rows 1, 3 and 5. Center the whole illustration and allow local horizontal scrolling when its logical width exceeds the space available. Local operations such as XDR encoding and filesystem changes have no network boundary.

## 4. Reading and experimenting

The breadcrumb switches chapters. Present the current step alongside its illustration and experiment. Keep direct step selection, task feedback, optional references and Back and Next with the reading. A single-step chapter needs no step navigation.

The header follows the content width, up to 1280 px on index pages and 1720 px in a chapter. Its right end, outside the breadcrumb, links the released version to its release notes and the source to GitHub; on narrow screens the version drops out. The 360–408 px lesson column stacks above the experiment below 1160 px. The series index compares saved task keys with the current task IDs collected at prerender time. The final sandbox is free practice.

The bench uses its own width for layout. Below 56rem, switch between controls, the timeline where available and bytes. From 56rem, keep the editor on the left and inspection on the right. In the simulator Bytes aligns with Setup and the playback toolbar switches the inspector between Bytes and Timeline. The simulator's illustration always has a full row of its own, so the trunk is long enough for its packets to travel. Keep inactive regions mounted to preserve edits and selections.

## 5. Natural document flow

Let the content determine panel heights. Keep the figures anchored during playback. A growing list or explanation can use document space. The timeline, hex data and field tree have bounded scrolling regions. Short values occupy only the rows they need. Hex lines shrink from 16 to 8 or 4 bytes in narrow panels and always break on word boundaries. Keep empty states short. Preserve the order of fields and actions even when a longer form extends below the fold.

## 6. Spacing and hierarchy

Use 8 px between closely related items, 16 px between groups and 24 px between reading and experiment columns. Use 4 px inside small controls. Standard buttons are at least 40 px tall, small buttons 28 px and single-line fields 36 px. Give reading surfaces and data panels quiet backgrounds and thin dividers. Reserve heavy frames for interactive controls and illustrated objects.

## 7. Form and inspection patterns

Name each experiment for the operation. Follow the fields with the action and local feedback. Place playback below the illustration and above its feedback. Keep changing transaction IDs in a separate header cell from the packet legend so the controls stay under the pointer. Put editable steps after the add form. Open RPC field groups according to the lesson, retaining values when collapsed. Clearly separate generated data, edits, the last transmitted call and the reply. A local parsing failure cannot produce a server response.

## Sources

- [Pivot Quest](https://pivot.pond.ltd/) inspired the stepped frames, raised panel labels and playback placement.
- [WCAG 2.2 target sizes](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [WCAG 2.2 reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)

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
