---
name: "Komoot Outdoor Design System"
description: "High-legibility outdoor navigation and route-planning design system inspired by Komoot's modern trail aesthetic, pairing crisp daylight surfaces with a high-contrast dark turn-by-turn HUD."
---

## Overview

Komoot Outdoor is built for hikers, road and gravel cyclists, and mountain bikers who read maps in bright trail sunlight and glance at turn-by-turn cues mid-ride. The visual language is grounded, utilitarian, and energetic: crisp topographic whites and soft moss-tinted neutrals keep route cards and elevation profiles effortless to scan, while Komoot's signature trail-olive green anchors primary actions, active route lines, and navigation states. A dedicated high-contrast dark surface system powers the active Turn-by-Turn & Voice Navigation HUD so directional arrows, distance-to-turn callouts, and weather alerts stay unmistakable at a glance.

## Colors

The palette centers on **Trail Olive** (`#3D6000` / `#4F7B00`) for primary route actions and brand identity, paired with **Summit Terracotta** (`#A04100`) for difficulty badges, steep-grade warnings, and mountain biking highlights, and **Alpine Stream** (`#005C84`) for water crossings, weather telemetry, and wearable sync indicators.

- **Primary & Primary Container:** Drives primary CTAs ("Start Navigation", "Save Route", "Download Offline"), active bottom-nav states, and planned route strokes.
- **Secondary:** Highlights elevation peaks, technical trail warnings, and community Pioneer badges.
- **Tertiary:** Marks live weather overlays, hydration/water POIs, and Bluetooth wearable sync status.
- **Light & Dark Surfaces:** Light mode (`#F7FBEF` / `#FFFFFF`) is the default for planning, discovery, and offline management; dark mode (`#10150E` / `#181D16`) powers the Turn-by-Turn & Voice Navigation HUD and night-ride mode.

```yaml
colors:
  brand-olive: "#4F7B00"
  brand-lime: "#A3D65C"
  trail-orange: "#C85A17"
  alpine-blue: "#1E6B94"
  light:
    primary: "#3D6000"
    on-primary: "#FFFFFF"
    primary-container: "#4F7B00"
    on-primary-container: "#DCFFAA"
    secondary: "#A04100"
    on-secondary: "#FFFFFF"
    secondary-container: "#FF8340"
    on-secondary-container: "#682800"
    tertiary: "#005C84"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#2C759F"
    on-tertiary-container: "#E9F4FF"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD5"
    on-error-container: "#930009"
    background: "#F7FBEF"
    on-background: "#181D16"
    surface: "#F7FBEF"
    surface-dim: "#D7DCD0"
    surface-bright: "#F7FBEF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F5E9"
    surface-container: "#EBEFE4"
    surface-container-high: "#E5EADE"
    surface-container-highest: "#E0E4D9"
    on-surface: "#181D16"
    surface-variant: "#DFE5CF"
    on-surface-variant: "#434939"
    outline: "#737967"
    outline-variant: "#C3C9B4"
    inverse-surface: "#2D322A"
    inverse-on-surface: "#EEF2E7"
    inverse-primary: "#A3D65C"
  dark:
    primary: "#A3D65C"
    on-primary: "#203600"
    primary-container: "#4F7B00"
    on-primary-container: "#DCFFAA"
    secondary: "#FFB693"
    on-secondary: "#562000"
    secondary-container: "#AF4800"
    on-secondary-container: "#FFE2D6"
    tertiary: "#8CCEFC"
    on-tertiary: "#00344D"
    tertiary-container: "#2C759F"
    on-tertiary-container: "#E9F4FF"
    error: "#FFB4AB"
    on-error: "#690004"
    error-container: "#930009"
    on-error-container: "#FFDAD5"
    background: "#10150E"
    on-background: "#E0E4D9"
    surface: "#10150E"
    surface-dim: "#10150E"
    surface-bright: "#363B33"
    surface-container-lowest: "#0B0F09"
    surface-container-low: "#181D16"
    surface-container: "#1C211A"
    surface-container-high: "#262B24"
    surface-container-highest: "#31362E"
    on-surface: "#E0E4D9"
    surface-variant: "#434939"
    on-surface-variant: "#C3C9B4"
    outline: "#8D9380"
    outline-variant: "#434939"
    inverse-surface: "#E0E4D9"
    inverse-on-surface: "#2D322A"
    inverse-primary: "#436900"
```

## Typography

**Mona Sans** anchors headlines, route titles, and turn-by-turn distance callouts with athletic geometric clarity. **Commissioner** handles all UI labels, community stories, and trail descriptions with high x-height legibility on compact mobile screens. **Source Code Pro** renders tabular elevation gain, speed, heart rate, and GPS coordinates so live telemetry never jitters.

```yaml
typography:
  display-lg:
    fontFamily: "Mona Sans"
    fontSize: 40px
    fontWeight: 800
    lineHeight: 44px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Mona Sans"
    fontSize: 30px
    fontWeight: 800
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Mona Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Mona Sans"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Mona Sans"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Commissioner"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  title-md:
    fontFamily: "Commissioner"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Mobile screens target a `390px` viewport with a fluid single-column layout, `16px` horizontal page margins (`page-margin`), and a strict `4px` / `8px` spacing rhythm. Map-first views (Route Planner and Turn-by-Turn Navigation) use full-bleed map canvases with floating top search/telemetry pills and a draggable-style bottom sheet anchored above the persistent `64px` bottom navigation bar (or full-screen focus in active navigation).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy relies on **tonal surface stepping** (`surface` -> `surface-container-low` -> `surface-container-lowest`) paired with crisp `1px` `outline-variant` hairlines on cards and subtle ambient shadows only on floating map controls and bottom sheets so map labels remain readable beneath them.

## Shapes

Generous, friendly outdoor geometry: pill-shaped (`full`) sport selector chips, search bars, and primary action buttons; `16px` (`lg`) cards and route summary tiles; `24px` (`xl`) top corners on map bottom sheets; and `8px` (`DEFAULT`) surface/waytype breakdown bars.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel immediate and tactile—sport pills and map layer toggles snap within `100ms`, while bottom sheets and navigation drawers decelerate smoothly over `240ms`. Nothing loops continuously except subtle live GPS location pulse rings when actively recording.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy is encouraging, trail-smart, and concise—written like a knowledgeable local riding or hiking partner. Use sentence case across headings, buttons, and sport chips. Always pair distance (`km`), elevation gain (`m`), and duration (`h min`) with clear units and `tabular-nums`, and label buttons with concrete outcomes (`Start Navigation`, `Download Region`, `Save Route`) rather than generic verbs.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
