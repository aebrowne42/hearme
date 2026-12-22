// The fonts that come with the builder. All are open source (see shared/fonts/licences).
//
// w       weights: [lightest, heaviest] for a variable font, or the exact ones with `only`
// head    weight used for headlines unless the author picks another
// italic  has real italics; otherwise the browser slants the letters
// k       headline size compared with an ordinary sans, so narrow fonts aren't tiny
// lead, track   headline line height and letter spacing
// cap, x, mid, drop   measured from the font files, in ems: height of capitals, height of
//         small letters, middle of the line above the baseline, room below for g, p and y

export const FONTS = [
  { id: 'source-serif-4', label: 'Source Serif 4', kind: 'serif', w: [400, 700], head: 700, italic: true, k: 0.98, lead: 1, track: -0.015, cap: 0.67, x: 0.5, mid: 0.35, drop: 0.17 },
  { id: 'literata', label: 'Literata', kind: 'serif', w: [400, 700], head: 700, italic: true, k: 0.99, lead: 1, track: -0.015, cap: 0.7, x: 0.52, mid: 0.43, drop: 0.24 },
  { id: 'libre-caslon-text', label: 'Libre Caslon Text', kind: 'serif', w: [400, 700], only: true, head: 700, italic: true, k: 0.98, lead: 1, track: -0.015, cap: 0.78, x: 0.53, mid: 0.35, drop: 0.19 },
  { id: 'eb-garamond', label: 'EB Garamond', kind: 'serif', w: [400, 800], head: 500, italic: true, k: 1.15, lead: 1.02, track: -0.015, cap: 0.66, x: 0.41, mid: 0.35, drop: 0.22 },
  { id: 'lora', label: 'Lora', kind: 'serif', w: [400, 700], head: 700, italic: true, k: 0.99, lead: 1, track: -0.015, cap: 0.7, x: 0.5, mid: 0.37, drop: 0.22 },
  { id: 'newsreader', label: 'Newsreader', kind: 'serif', w: [300, 800], head: 600, italic: true, k: 1.09, lead: 1, track: -0.015, cap: 0.69, x: 0.45, mid: 0.23, drop: 0.07 },
  { id: 'crimson-pro', label: 'Crimson Pro', kind: 'serif', w: [300, 900], head: 600, italic: true, k: 1.13, lead: 1, track: -0.015, cap: 0.58, x: 0.42, mid: 0.34, drop: 0.14 },
  { id: 'bitter', label: 'Bitter', kind: 'serif', w: [300, 900], head: 700, italic: true, k: 1.01, lead: 1, track: -0.015, cap: 0.7, x: 0.53, mid: 0.34, drop: 0.15 },
  { id: 'playfair-display', label: 'Playfair Display', kind: 'serif', w: [400, 900], head: 800, italic: true, k: 1.02, lead: 1.04, track: -0.015, cap: 0.72, x: 0.52, mid: 0.42, drop: 0.17 },
  { id: 'cormorant', label: 'Cormorant', kind: 'serif', w: [300, 700], head: 600, italic: true, k: 1.13, lead: 1, track: -0.015, cap: 0.63, x: 0.39, mid: 0.32, drop: 0.17 },
  { id: 'libre-caslon-condensed', label: 'Libre Caslon Condensed', kind: 'serif', w: [400, 700], head: 500, k: 1.16, lead: 0.98, track: -0.01, cap: 0.77, x: 0.53, mid: 0.38, drop: 0.22 },
  { id: 'libre-franklin', label: 'Libre Franklin', kind: 'sans', w: [400, 800], head: 700, k: 1, lead: 1, track: -0.015, cap: 0.75, x: 0.53, mid: 0.36, drop: 0.12 },
  { id: 'schibsted-grotesk', label: 'Schibsted Grotesk', kind: 'sans', w: [400, 900], head: 800, italic: true, k: 1, lead: 1, track: -0.015, cap: 0.7, x: 0.53, mid: 0.36, drop: 0.15 },
  { id: 'work-sans', label: 'Work Sans', kind: 'sans', w: [300, 900], head: 800, italic: true, k: 0.99, lead: 1, track: -0.015, cap: 0.67, x: 0.5, mid: 0.34, drop: 0.13 },
  { id: 'public-sans', label: 'Public Sans', kind: 'sans', w: [300, 900], head: 700, italic: true, k: 1.01, lead: 1, track: -0.015, cap: 0.73, x: 0.52, mid: 0.36, drop: 0.1 },
  { id: 'ibm-plex-sans', label: 'IBM Plex Sans', kind: 'sans', w: [300, 700], head: 700, italic: true, k: 1.04, lead: 1, track: -0.015, cap: 0.7, x: 0.52, mid: 0.38, drop: 0.16 },
  { id: 'open-sans', label: 'Open Sans', kind: 'sans', w: [300, 800], head: 700, italic: true, k: 1.03, lead: 1, track: -0.015, cap: 0.72, x: 0.53, mid: 0.39, drop: 0.21 },
  { id: 'karla', label: 'Karla', kind: 'sans', w: [300, 800], head: 700, italic: true, k: 1.03, lead: 1, track: -0.015, cap: 0.63, x: 0.48, mid: 0.33, drop: 0.15 },
  { id: 'archivo', label: 'Archivo', kind: 'sans', w: [300, 900], head: 800, italic: true, k: 1.07, lead: 1, track: -0.015, cap: 0.69, x: 0.53, mid: 0.33, drop: 0.09 },
  { id: 'atkinson-hyperlegible-next', label: 'Atkinson Hyperlegible Next', kind: 'sans', w: [300, 800], head: 700, italic: true, k: 1.06, lead: 1, track: -0.015, cap: 0.67, x: 0.5, mid: 0.33, drop: 0.09 },
  { id: 'bricolage-grotesque', label: 'Bricolage Grotesque', kind: 'sans', w: [300, 800], head: 800, k: 1, lead: 1, track: -0.015, cap: 0.67, x: 0.52, mid: 0.33, drop: 0.09 },
  { id: 'syne', label: 'Syne', kind: 'sans', w: [400, 800], head: 800, k: 1.05, lead: 1, track: -0.015, cap: 0.66, x: 0.5, mid: 0.33, drop: 0.1 },
  { id: 'league-gothic', label: 'League Gothic', kind: 'display', w: [400], only: true, head: 400, k: 1.42, lead: 0.94, track: 0, cap: 0.73, x: 0.55, mid: 0.37, drop: 0.15 },
  { id: 'besley', label: 'Besley', kind: 'display', w: [500, 900], head: 800, k: 0.86, lead: 1.04, track: -0.022, cap: 0.75, x: 0.53, mid: 0.41, drop: 0.25 },
  { id: 'anton', label: 'Anton', kind: 'display', w: [400], only: true, head: 400, k: 1.1, lead: 1.06, track: 0, cap: 0.86, x: 0.73, mid: 0.42, drop: 0.13 },
  { id: 'bebas-neue', label: 'Bebas Neue', kind: 'display', w: [400], only: true, head: 400, k: 1.22, lead: 0.95, track: 0, cap: 0.7, x: 0.7, mid: 0.3, drop: 0.04 },
  { id: 'oswald', label: 'Oswald', kind: 'display', w: [300, 700], head: 600, k: 1.25, lead: 1.12, track: 0, cap: 0.81, x: 0.58, mid: 0.45, drop: 0.23 },
  { id: 'abril-fatface', label: 'Abril Fatface', kind: 'display', w: [400], only: true, head: 400, k: 1.01, lead: 1.05, track: 0, cap: 0.7, x: 0.48, mid: 0.38, drop: 0.2 },
  { id: 'alfa-slab-one', label: 'Alfa Slab One', kind: 'display', w: [400], only: true, head: 400, k: 0.9, lead: 1.08, track: 0, cap: 0.78, x: 0.56, mid: 0.35, drop: 0.16 },
  { id: 'dm-serif-display', label: 'DM Serif Display', kind: 'display', w: [400], only: true, head: 400, italic: true, k: 1.03, lead: 1, track: -0.015, cap: 0.67, x: 0.48, mid: 0.35, drop: 0.17 },
  { id: 'caveat', label: 'Caveat', kind: 'hand', w: [400, 700], head: 700, k: 1.24, lead: 0.98, track: 0, cap: 0.7, x: 0.36, mid: 0.33, drop: 0.22 },
  { id: 'patrick-hand', label: 'Patrick Hand', kind: 'hand', w: [400], only: true, head: 400, k: 1.19, lead: 1.05, track: 0, cap: 0.67, x: 0.47, mid: 0.36, drop: 0.25 },
  { id: 'pacifico', label: 'Pacifico', kind: 'hand', w: [400], only: true, head: 400, k: 1.08, lead: 1.35, track: 0, cap: 0.89, x: 0.47, mid: 0.42, drop: 0.46 },
  { id: 'courier-prime', label: 'Courier Prime', kind: 'mono', w: [400, 700], only: true, head: 700, italic: true, k: 0.82, lead: 1.08, track: 0, cap: 0.58, x: 0.45, mid: 0.22, drop: 0.04 },
  { id: 'ibm-plex-mono', label: 'IBM Plex Mono', kind: 'mono', w: [400, 700], only: true, head: 700, italic: true, k: 0.82, lead: 1.1, track: 0, cap: 0.7, x: 0.52, mid: 0.38, drop: 0.16 },
  { id: 'jetbrains-mono', label: 'JetBrains Mono', kind: 'mono', w: [300, 800], head: 700, italic: true, k: 0.82, lead: 1.12, track: 0, cap: 0.73, x: 0.56, mid: 0.36, drop: 0.12 },
  { id: 'vt323', label: 'VT323', kind: 'mono', w: [400], only: true, head: 400, k: 1.11, lead: 0.95, track: 0, cap: 0.56, x: 0.41, mid: 0.3, drop: 0.04 },
];

export const KINDS = { serif: 'Serif', sans: 'Sans', display: 'Headline', hand: 'Handwritten', mono: 'Typewriter' };
