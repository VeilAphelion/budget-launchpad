const times = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
function metal(id, tones) {
  return `<linearGradient id="${id}">${tones
    .split(' ')
    .map(
      (c, i, a) => `<stop offset="${i / (a.length - 1)}" stop-color="#${c}"/>`,
    )
    .join('')}</linearGradient>`
}
function plate(r, y, thickness, fill, outline) {
  const h = r / 2
  return `<g transform="translate(0 ${y})">
 <path fill="url(#machined)" d="M-${r} 0v${thickness}L0 ${h + thickness} ${r} ${thickness}V0L0 ${h}Z"/>
 <path d="M0 ${h}v${thickness}" stroke="#91a7ac" stroke-width=".8"/>
 <path fill="${fill}" stroke="${outline}" d="M-${r} 0L0 -${h} ${r} 0 0 ${h}Z"/></g>`
}
function core() {
  const contacts = times(10, (i) => {
    const x = 13 + i * 12
    return `<g transform="translate(${x} ${70 - x / 2})">
  <path d="M-4 2L4-2l17 8.5v6l6 3-8 4-6-3v-6Z" fill="#92a8b2" stroke="#071317" stroke-width="1.2"/>
  <path d="M-4 2L4-2l17 8.5-8 4Z" fill="#dae5e8"/>
  <path d="M13 10.5l8-4v6l-8 4Z" fill="#40555d"/>
  <path d="M13 16.5l8-4 6 3-8 4Z" fill="#cbdbe0"/></g>`
  })
  return `<g transform="translate(306 146)">
 <ellipse rx="166" ry="85" cy="20" fill="url(#phosphor)"/>
 ${[1, -1].map((k) => `<g transform="scale(${k} 1)">${contacts}</g>`).join('')}
 ${plate(134, -7, 12, '#1d313a', '#81989b')}
 <path d="M-131 0L0 65.5 131 0" stroke="#39665f" fill="none" stroke-width="3"/>
 <path class="chipLed" d="M-131 0L0 65.5 131 0" stroke="#83ffd7" fill="none" stroke-width="2"/>
 ${plate(134, -22, 14, '#15262c', '#8fa8a8')}
 <path d="M-123-22L0-83.5 123-22 0 39.5Z" stroke="#4c656b" fill="none"/>
 ${[1, -1].map((a) => `<g transform="translate(0 -22) scale(${a} 1)">${times(9, (j) => `<path d="M${16 + j * 10} ${50 - j * 5}l5 2.5" stroke="${j === 4 ? '#ff8753' : '#79989c'}" stroke-width="2"/>`)}</g>`).join('')}
 ${plate(96, -30, 8, '#334950', '#69868b')}
 ${plate(91, -35, 5, '#0d171d', '#91a6a7')}
 <path d="M-81-35L0-75.5 81-35 0 5.5Z" stroke="#395259" fill="#111f24"/>
 <g transform="translate(0 -35)">
 ${times(5, (j) => `<g transform="translate(0 -${j}) matrix(1 -.5 1 .5 0 0)"><use href="#mark" x="-32" y="-32" width="64" height="64" color="${['#723718', '#9f401c', '#b75022', '#d0592b', '#ff824d'][j]}"/></g>`)}
 </g></g>`
}
export function chipArt() {
  return `<svg viewBox="0 0 612 290" aria-hidden="true" stroke-linejoin="round" shape-rendering="geometricPrecision">
      <defs>${metal('machined', '283d47 1d3037 294149 324751 1c2c33 13232b 26373f')}
        <radialGradient id="phosphor"><stop stop-color="#05090d"/><stop offset="1" stop-color="#060e10" stop-opacity="0"/></radialGradient>
      </defs>${core()}</svg>`
}
// Small instances share one definition on the home page.
export function chipLibrary() {
  return chipArt()
    .replace('<svg ', '<svg width="0" height="0" style="position:absolute" ')
    .replace(
      '</defs>',
      '</defs><g id="presetDie" transform="translate(-306 -146)">',
    )
    .replace('</svg>', '</g></svg>')
}
export function die(x, y, scale, led) {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><use href="#presetDie"/><path d="M-131 0L0 65.5 131 0" stroke="${led}" fill="none" stroke-width="4"/></g>`
}
export const orbitFilm = `<video class="orbitFilm" muted loop playsinline preload="none" aria-hidden="true" poster="/perihelion.webp" data-src="/perihelion.mp4?v=3"></video>`
export function circuit() {
  return `<div class="feeCircuit" role="group" aria-label="Example launch presets">
    ${orbitFilm}
    <button type="button" class="chipLedger tryLaunch" aria-label="Try a launch example">
     <span class="lane"><span id="buyCaption">First buy</span><strong id="launchLabel">Holders</strong></span>
     <span class="lane">Dev buy<strong id="lockLabel">30d vest</strong></span>
     <span class="lane">Creator fees<strong id="ruleLabel">$50K goal</strong></span>
    </button>
  </div>`
}

export function processorStack(c) {
  return `${die(0, 0, 0.49, c)}
 ${Array.from(
   { length: 8 },
   (_, j) => `<g class="layer" style="--step:${j + 1}">
 <path d="M-66 -11L0 -44 66 -11V5L0 38 -66 5Z" fill="#182b33" stroke="#66828a"/>
 <path d="M0 22L66 -11V5L0 38Z" fill="#0a141a"/>
 <path d="M-66 1L0 34 66 1" fill="none" stroke="currentColor" stroke-width="3"/>
 </g>`,
 ).join('')}
 <g class="topDie"><path d="M-66 -11L0 -44 66 -11 0 22Z" fill="#192932" stroke="#8fa8ad"/>
 <path d="M-55 -12L0 -39.5 55 -12 0 15.5Z" fill="#0a161e" stroke="#597783"/>
 <g transform="translate(0 -12) matrix(1 -.5 1 .5 0 0)"><use href="#mark" x="-21" y="-21" width="42" height="42" color="#ff8547"/></g></g>`
}
