---
version: alpha
name: ForeLens
description: Desktop previs studio. A neutral, low-chroma workspace around a black 3D viewport, so nothing in the interface tints how a shot is judged.
---

# ForeLens design system

## Overview

ForeLens is where a user directs a crew of agents to block, shoot and cut a scene before any AI footage is generated. The 3D viewport is the subject; the interface around it is a quiet frame. Like the editors and 3D tools our users already know, surfaces are pure greys with no tint, as in Blender, Unity and Adobe's Spectrum, so the eye does not adapt to a colour beside the picture, accents are few and carry meaning (what is on air, what is selected, where a note was pinned), and the viewport and exported video never change with the theme.

Both a light and a dark theme exist. The theme follows the system unless the user picks one in Settings.

## Colors

Mode-dependent surfaces and text live under `light` and `dark`. Roles that mean the same thing in both themes (track colours, the viewport) stay at the top level.

- **surface**: the window background behind every panel.
- **surface-panel**: bars and panels (timeline, toolbars).
- **surface-control**: inputs, cards, the track of a segmented control and any button under the pointer.
- **surface-selected**: what is selected or switched on: the segment, scene, tab or toggle in use, and a button while its menu or drawer is open.
- **border**: hairlines between regions and around controls.
- **border-subtle**: the faint rule between timeline rows.
- **on-surface / on-surface-muted**: primary and secondary text.
- **primary**: a muted blue, the only colour the interface itself uses for "this one": focus, links, the chosen card or chip, the active tab line and the selected camera.
- **primary-fill / on-primary**: the filled Play button, the main action of a dialog or drawer, the chat Send button, the unread-notifications badge on the director's avatar and the question mark at the lower right of an agent's avatar while it waits for the user's answer; white text on it stays at 4.5:1 or more.
- **annotation**: annotate mode and the marks that ask for attention: the annotate toggle, highlight outlines, warning chips, task progress and the out-of-date dot. Pins and timeline note marks take the avatar colour of the agent the note went to.
- **on-air**: the playhead and other on-air marks drawn on interface surfaces.
- **on-air-viewport**: on-air text and the live camera frame drawn over the viewport or a camera thumbnail; it never changes with the theme because the viewport never does.
- **on-air-fill / on-on-air**: the filled "on air" badge on a thumbnail and the text on it (4.5:1 or more), the same split as primary and primary-fill.
- **on-viewport / viewport-scrim**: text and the translucent chip behind it for any label drawn over the viewport or a thumbnail.
- **viewport-line**: the outline of a bar or button drawn over the viewport, the same in both themes because the viewport is.
- **success / error**: the status line's finished work and failures (a project that could not be opened, an export that failed); error is its own role, apart from the on-air family.
- **shadow**: the colour of the shadow under floating menus and panels.
- **track-***: one colour per timeline row kind. A block is that colour mixed into `surface-panel`, with a full-strength bar at its start and `on-surface` text; the cut row is mixed stronger than the rest.
- **viewport**: the 3D viewport background, black in both themes.
- **avatar-***: the seven colours an agent's avatar can take; the letter on it uses `on-track`, so it reads the same in both themes. An emoji takes three fifths of the circle at every size.
- **scrollbar**: `on-surface` at a quarter strength, seen while the pointer is over the area it scrolls and stronger under the pointer; it lies in the area's right margin, so nothing moves when it appears.
- **paper / on-paper**: the script page, a light sheet in the light theme and a sheet one step above the panels in the dark theme, so it never glares in a dark room.
- **message-user**: the background of the user's own messages in an agent's chat.
- **count / on-count**: the small filled badge with the number of tasks an agent has left; `count` is the annotation colour's fill.

```yaml
colors:
  viewport: "#000000"
  on-viewport: "#ffffff"
  viewport-scrim: "#000000a6"
  viewport-line: "#ffffff40"
  on-air-viewport: "#ff6b6b"
  on-air-fill: "#c93a3a"
  on-on-air: "#ffffff"
  on-track: "#111111"
  track-camera: "#7c6cf0"
  track-character: "#e0729b"
  track-prop: "#d6b64c"
  track-dialogue: "#7fb2e5"
  track-sound: "#4fb3bf"
  track-music: "#8fc06c"
  track-light: "#e8cf7a"
  avatar-blue: "#5b8def"
  avatar-green: "#4fbf8a"
  avatar-orange: "#f0a35b"
  avatar-pink: "#e0729b"
  avatar-purple: "#9b8cf5"
  avatar-teal: "#4fb3bf"
  avatar-yellow: "#d6b64c"
  count: "#f0a35b"
  on-count: "#111111"
  on-primary: "#ffffff"
  light:
    surface: "#f5f5f5"
    surface-panel: "#ffffff"
    surface-control: "#eeeeee"
    surface-selected: "#d9d9d9"
    border: "#d9d9d9"
    border-subtle: "#eeeeee"
    on-surface: "#1e1e1e"
    on-surface-muted: "#646464"
    primary: "#3a64a6"
    primary-fill: "#3f6bb0"
    annotation: "#a35a18"
    on-air: "#c93a3a"
    success: "#1f7a52"
    error: "#c4321f"
    shadow: "#0000001f"
    message-user: "#eaeaea"
    paper: "#fbfaf7"
    on-paper: "#222222"
  dark:
    surface: "#131313"
    surface-panel: "#1b1b1b"
    surface-control: "#242424"
    surface-selected: "#3c3c3c"
    border: "#323232"
    border-subtle: "#262626"
    on-surface: "#e8e8e8"
    on-surface-muted: "#969696"
    primary: "#7fa6de"
    primary-fill: "#4772b3"
    annotation: "#f0a35b"
    on-air: "#ff6b6b"
    success: "#4fbf8a"
    error: "#ff8f73"
    shadow: "#00000066"
    message-user: "#303030"
    paper: "#262626"
    on-paper: "#e8e8e8"
```

## Typography

One family, the platform UI font, so every supported language (English, Simplified and Traditional Chinese, Japanese, Korean) gets the system's own glyphs; the document's `lang` attribute selects the right CJK font. Times and frame counters use tabular figures so they do not jitter while playing, and are drawn in `on-surface` so the current time stands out from hints next to it. The interface uses two weights only, 400 and 600.

```yaml
typography:
  display:
    fontFamily: system-ui
    fontSize: 22px
    fontWeight: 600
    lineHeight: 1.3
  title:
    fontFamily: system-ui
    fontSize: 15px
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: system-ui
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
  body-strong:
    fontFamily: system-ui
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.5
  label:
    fontFamily: system-ui
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: system-ui
    fontSize: 11px
    fontWeight: 400
    lineHeight: 1.4
  timecode:
    fontFamily: system-ui
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: '"tnum"'
```

## Layout

The main screen is a column: viewport area on top, timeline below. Inside the viewport area a 172px column of camera thumbnails sits left of the main viewport. Every camera view is locked to the project's frame aspect and letterboxed, so the user sees exactly what will be exported. Every element sizes with `box-sizing: border-box`. The timeline grows with its rows up to `spacing-timeline-max-height` and scrolls past that, with the time ruler kept on top. Timeline clips sit `spacing-2xs` apart so neighbouring clips, and the cut points between them, stay visible, and the lanes end `spacing-xl` before the panel edge so the last clip's end is in view. Spacing follows a small scale used throughout.

```yaml
spacing:
  2xs: 2px
  xs: 4px
  sm: 6px
  md: 8px
  lg: 10px
  xl: 14px
  thumbs-column: 172px
  timeline-max-height: 320px
  panel-width: 320px
  select-width: 140px
  shadow-offset: 8px
  shadow-blur: 24px
  timeline-row: 24px
  track-name-column: 150px
  topbar-height: 44px
  rail-width: 64px
  agent-panel-width: 340px
  agent-panel-min: 280px
  header-row: 48px
  toolbar-row: 40px
  control: 28px
  icon: 16px
  icon-small: 14px
  scrollbar: 10px
  drawer-width: 340px
  script-column: 260px
  annotation-box-width: 280px
  dialog-width: 560px
  settings-dialog-width: 400px
  script-dialog-width: 760px
  picture-dialog-width: 960px
  player-controls: 64px
  avatar: 42px
  avatar-small: 34px
  pin: 22px
  target: 24px
```

The project page is three columns under a `topbar-height` bar: the agent avatar rail (`rail-width`), the selected agent's panel (`agent-panel-width`, dragged by its right line from `agent-panel-min` to half the window, double-clicked to go back) and the main area. The three columns share their first two rows: `header-row` holds the add-agent button, the agent's name and the scenes, `toolbar-row` the agent's tabs and the view bar, so their bottom lines run straight across the window. The main area stacks the scenes, the view bar, the viewport area and the timeline, all starting `spacing-xl` from its edge. A crew notice takes the right end of the scenes row, so nothing below it moves. The generation inspector opens as a drawer, a fourth column at `drawer-width`, and the main area narrows, so the picture and its buttons stay in sight. The asset library takes the whole main area with the chat still beside it: search and scene above, kinds at the left, cards in a grid. The whole-film view puts the script (`script-column`) left of the storyboard map.

## Elevation & Depth

Depth comes from surface brightness and hairline borders. Shadows appear only on things that float over the layout: menus, dialogs and the annotation box. A floating surface casts one shadow straight down: offset `spacing.shadow-offset`, blur `spacing.shadow-blur`, colour `shadow`, and it opens next to the control that opened it.

## Shapes

```yaml
rounded:
  sm: 4px
  md: 6px
  lg: 8px
  full: 9999px
```

## Motion & Micro-interaction

Interface motion is limited to hover and state feedback, to drawers sliding in, and to one mark of an agent at work: a band of light through the words that say what it is doing (thinking, using a tool), or a dot at the end of the line it is writing. Playback and scrubbing are never animated by the interface: the viewport shows exactly the evaluated frame. `prefers-reduced-motion` removes the drawer slide and stills the agent's mark.

```yaml
motion:
  state-change:
    duration: 100ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    timingFunction: ease-out
  surface-exit:
    duration: 150ms
    timingFunction: ease-in
```

## Components

```yaml
components:
  button:
    backgroundColor: "transparent"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.md}"
    typography: "{typography.label}"
  play-button:
    backgroundColor: "{colors.dark.primary-fill}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    typography: "{typography.label}"
    padding: "0 {spacing.lg}"
  status-success:
    textColor: "{colors.dark.success}"
    typography: "{typography.label}"
  status-error:
    textColor: "{colors.dark.error}"
    typography: "{typography.label}"
  viewport-label:
    backgroundColor: "{colors.viewport-scrim}"
    textColor: "{colors.on-viewport}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
    padding: "{spacing.2xs} {spacing.sm}"
  on-air-badge:
    backgroundColor: "{colors.on-air-fill}"
    textColor: "{colors.on-on-air}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  camera-thumbnail:
    backgroundColor: "{colors.viewport}"
    rounded: "{rounded.sm}"
  viewport:
    backgroundColor: "{colors.viewport}"
    rounded: "{rounded.md}"
  timeline-block-camera:
    backgroundColor: "{colors.track-camera}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  timeline-block-character:
    backgroundColor: "{colors.track-character}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  timeline-block-prop:
    backgroundColor: "{colors.track-prop}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  timeline-block-dialogue:
    backgroundColor: "{colors.track-dialogue}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  timeline-block-sound:
    backgroundColor: "{colors.track-sound}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  timeline-block-music:
    backgroundColor: "{colors.track-music}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  timeline-block-light:
    backgroundColor: "{colors.track-light}"
    rounded: "{rounded.sm}"
    typography: "{typography.caption}"
  avatar:
    rounded: "{rounded.full}"
    textColor: "{colors.on-track}"
    typography: "{typography.body-strong}"
    size: "{spacing.avatar}"
  count-badge:
    backgroundColor: "{colors.count}"
    textColor: "{colors.on-count}"
    rounded: "{rounded.lg}"
    typography: "{typography.caption}"
  message-user:
    backgroundColor: "{colors.dark.message-user}"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.lg}"
    typography: "{typography.body}"
  script-page:
    backgroundColor: "{colors.dark.paper}"
    textColor: "{colors.dark.on-paper}"
    typography: "{typography.body}"
  annotation-pin:
    textColor: "{colors.on-count}"
    size: "{spacing.pin}"
```

Buttons, inputs, selects and segments are all `spacing-control` high, so controls in a row share a top and a bottom line. Buttons inside a bar (top bar, scenes, view bar, film bar) have no outline and show `surface-control` under the pointer; buttons in dialogs, cards and drawers keep the outline. Icons come from `lucide-react`, `spacing-icon` in a button of their own and `spacing-icon-small` before a word; a typed character is never used as an icon.

What is selected looks one way: a segment, scene, toggle or open button is filled with `surface-selected`. A card or chip chosen from a set takes a `primary` ring. An agent chosen in the rail has a `primary` bar at the window's edge, 32px tall and 12px while only pointed at, and an outline round its avatar. A filled button darkens when pressed.

An avatar in the rail says what its agent is doing, each mark in a corner of its own so they show together: the number of tasks left at the upper right, background jobs at the lower left (their number with a `primary` arc turning round it), and at the lower right a question mark while the agent waits for the user, else a check in `success` or a cross in `error` once all its work has ended, until the user opens the agent. While it works its name carries the same wave as every other running line.

A disabled control draws its text in `on-surface-muted` and its border in `border-subtle`, and does not react to hover. A status message sits on one line next to what it reports on, in `success` or `error`, cut with an ellipsis and complete on hover: a project that could not be opened in the top bar after the page switch, an export result in the view bar before Export. Menu items are borderless rows aligned left. Clip labels on the timeline start at the clip's left edge, end in an ellipsis and show in full on hover, and a clip too narrow for a word shows none; any label cut with an ellipsis elsewhere shows in full on hover too. Actions of one person that overlap in time take a line each, and the row grows with them. A light, sound or notes row is shown once something is in it. Every control the mouse aims at is hit over at least `spacing-target` square, however small the mark drawn inside it. The on-air mark looks the same on the viewport and on a thumbnail: the `on-air-badge`.

An agent's reply is plain text on the panel; the user's own messages sit in a bubble. A task shows its first three lines and opens on a click, with a dot in the colour of the agent it is for.

An annotation pin is filled with the avatar colour of the agent the note went to; avatar colours are the same in both themes, so pins over the viewport never change with the theme.

Bars over the picture (the generation status, the path being adjusted, a refused change) stack up from the bottom left of the picture in one column: each is `viewport-scrim` with a `border` outline, `rounded.lg` and `typography.label`, its words and then one outlined button, which moves under the words when the bar is narrow and wraps its own words only when it is wider than the bar. A refusal adds an `error` outline and the problem dot before its words.

A physics problem on the timeline is an `error` outline over its frames with an `error` band along the bottom, at least `spacing-target` wide and centred on its frames, so the label of the block under it stays readable. Problems of a row whose frames meet share one mark, turned through in one box that opens above the mark. A mark whose problems a story reason keeps is drawn in `on-surface-muted`, and one whose reason is no longer needed has a dashed outline.

Component colours above name the dark-theme tokens; in the light theme each component uses the same role from the `light` group. Two borders carry state: the live camera thumbnail is framed in `on-air-viewport`, a selected thumbnail in `primary`; timeline rows are divided by `border-subtle`.

## Do's and Don'ts

- Do take every interface colour, size, radius and duration from these tokens; never write a literal value in a stylesheet.
- Do keep the viewport, camera thumbnails and exported video identical in both themes.
- Do use the on-air family only for what is on air: `on-air-viewport` over pictures, `on-air` for the playhead, `on-air-fill` for the badge.
- Do keep the primary fill for Play, the main action of a dialog or drawer, Send, the unread-notifications badge and the question mark on an avatar; every other action uses the plain `button`.
- Do mark selection and on-air with the border colour; never with a shadow.
- Don't use saturated colour for surfaces or large areas; colour carries meaning, not decoration.
- Don't add a shadow to anything that rests in the layout.
