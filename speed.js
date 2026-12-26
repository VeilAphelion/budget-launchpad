import './button-orbit.js'
// Reusable ink marks. Only static interface labels belong in this helper.
const symbols = {
  back: '<path d="M29 16H4m10-10L4 16l10 10"/>',
  buy: '<path d="M5 27 26 6M7 6h19v19"/>',
  sell: '<path d="M5 5 26 26M7 26h19V7"/>',
  create:
    '<circle cx="15" cy="16" r="13"/><path class="needle" d="M8 16h14m-7-7v14"/>',
  wallet:
    '<path d="M3 10V8l22-5v6M4 10h24v17H3V10Z"/><path class="clasp" d="M29 15H19l-2 3 2 3h10Z"/>',
  tokens:
    '<ellipse cx="21" cy="10" rx="9" ry="4"/><path d="M30 10v6q-1 4-10 4M12 10v4M2 20v5c1 6 18 6 18 0v-5M6 24v4m4-4v5m5-5v4"/><ellipse cx="11" cy="20" rx="9" ry="4"/>',
  docs: '<path d="M6 2h13l7 7v21H6Zm13 0v8h7M10 15h12m-12 5h10m-10 5h6"/>',
  refresh:
    '<g class="wheel"><path d="M4 14a12 12 0 0 1 21-6l3 4m0-9v9h-9M28 18A12 12 0 0 1 7 24l-3-4m0 9v-9h9"/></g>',
  watch:
    '<path d="m16 2 4.5 9 10 1.3-7.3 7 1.8 10-9-4.6-9 4.6 1.8-10-7.3-7 10-1.3Z"/>',
  filters:
    '<path d="M1 6h11m7 0h12M1 16h18m7 0h5M1 26h5m7 0h18"/><circle cx="15.5" cy="6" r="3"/><circle cx="22.5" cy="16" r="3"/><circle cx="9.5" cy="26" r="3"/>',
  export:
    '<path d="M3 21v7h26v-7"/><path class="dropTip" d="M16 2v19m-8-8 8 8 8-8"/>',
  copy: '<rect x="4" y="10" width="17" height="19" rx="3"/><path d="M11 7V3h17v19h-4"/>',
  check: '<path stroke-width="4" d="m2 17 9 9L30 5"/>',
  review: '<circle cx="13" cy="13" r="11"/><path d="m21 21 9 9M7 13l4 4 8-8"/>',
  launch:
    '<g class="liftTip"><path d="M10 23 7 15Q14 4 30 2q-1 14-13 22ZM8 14l-6 2 6-6 5-1m5 14-2 7 7-8v-4M4 28l4-4"/><circle cx="21" cy="11" r="3"/></g>',
}
const lines = {
  default:
    'M3 13Q130 2 267 2L264 8Q140 7 3 15ZM50 23Q149 13 258 12L250 17Q148 17 50 24ZM263 0L294 5L250 24L269 7Z',
  buy: 'M0 24C113 -3 224 28 265 -13L250 -19 300 -27 284 1 277 -8C223 31 95 5 0 24ZM46 28Q204 12 253 8C225 23 132 14 46 28Z',
  sell: 'M0 12Q180 -22 271 10L276 0 300 27 258 26 267 18Q205 -8 0 12ZM40 18Q168 -2 251 17L239 21Q162 7 40 18Z',
  back: 'M0 9 27 0 35 0 16 9 33 19 20 19ZM24 9 47 0 55 0 38 9 54 18 42 18ZM50 7Q171 -2 300 2Q161 6 55 12ZM61 16Q155 9 254 12L68 21Z',
  claim:
    'M0 14Q119 0 246 1L240 6Q115 4 0 14ZM30 21Q199 9 239 10L232 15ZM246 -2H259L276 7 257 19H244L261 7ZM270 -2H283L300 7 281 19H268L285 7Z',
}
const primary = new Set(['explore', 'continue', 'review', 'split'])
const spark =
  '<path class="twinkle" fill="currentColor" d="M0-13Q1-1 13 0Q1 1 0 13Q-1 1-13 0Q-1-1 0-13"/>'
export function navOrbit() {
  const track = 'M4 11Q53 -1 100 8'
  return `<svg class="navOrbit" viewBox="0 0 110 14" preserveAspectRatio="none" fill="none" aria-hidden="true">
 <path d="${track}" stroke="#ff843d" stroke-width="1.5"/>
 <g transform="translate(100 8) scale(.58)">${spark}</g>
 </svg>`
}
export function speedMark(label, role, kind) {
  if (role === 'wallet' && label === 'Connect wallet')
    return `<span class="speedMark linkWallet">
    <svg class="walletEdge" viewBox="0 0 49 31" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round">
      <path fill="currentColor" stroke="none" d="M3 12l12-1-.4 2ZM0 16l14-1-.4 2ZM4 20l9-1-.4 2Z"/>
      <path d="M42 4V2L22 7q-3 1-1 4l2 1 21-4 2 1-2 14-2 2-23 5-3-3 3-17m0 19 2-14 19-4M23 9l20-5 1 2"/>
      <path d="M46 14l-8 2-1 4 1 1 7-2Z" fill="#081415"/>
      <path d="M23 24l3-4 2-.5-3 4zm4-1 3-4 2-.5-3 4z" fill="currentColor" stroke="none"/>
      <circle cx="41" cy="18" r="1.2" fill="#ff9d33" stroke="none"/>
    </svg>
    <span class="walletWord">Connect wallet</span>
    <svg class="walletArc" viewBox="0 0 143 14" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M1 13Q43 2 137 7Q55 6 1 13"/><g transform="translate(137 7) scale(.46)">${spark}</g></svg>
  </span>`
  const variant =
    kind ||
    (role === 'launch' || role === 'create'
      ? 'orbit'
      : primary.has(role)
        ? 'primary'
        : 'utility')
  const icon = variant === 'orbit' || role === 'review' ? null : symbols[role]
  const flare =
    variant === 'orbit'
      ? '<budget-orbit aria-hidden="true"></budget-orbit>'
      : role === 'split'
        ? `<svg class="forkArrows" viewBox="0 0 200 22" preserveAspectRatio="none" aria-hidden="true" fill="currentColor">
      <path d="M1 8 Q84 2 169 4 L165 1 L181 5 L164 10 L169 6 Q90 5 1 8Z"/>
      <path d="M20 19 Q104 13 186 15 L182 12 L198 16 L181 21 L186 17 Q118 16 20 19Z"/>
      </svg>`
        : variant === 'primary'
          ? `<svg class="speedLine" viewBox="0 -2 300 28" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" stroke="currentColor" stroke-width="1.05" vector-effect="non-scaling-stroke" stroke-linejoin="round" shape-rendering="geometricPrecision" d="${lines[role] || lines.default}"/></svg>`
          : ''
  return `<span class="speedMark sm-${role} mark-${variant}"><span class="speedInk">${label}</span>${flare}${icon ? `<svg aria-hidden="true" class="speedSign" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.45" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>` : ''}</span>`
}
