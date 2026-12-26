import { circuit } from './circuit.js'
import { walkthrough } from './walkthrough.js'
import { highlight, symbolFor } from './signal.js'
const symbol =
  '<svg class="brandIcon" aria-hidden="true" viewBox="0 0 38 38"><use href="#mark"/></svg>'
export function windowTitle() {
  return `<a class="brand" href="#" aria-label="BUDGET home">${symbol}<strong>BUDGET</strong></a>`
}
export function connectDesktop(title) {
  document.title = 'BUDGET · ' + (title || 'Programmable launches on Solana')
}

import { speedMark } from './speed.js'
function velocityLinks() {
  return `<a class="enter actionLink" href="#index">${speedMark('Explore tokens', 'explore')}</a>
          <a class="makeToken" href="#create">${speedMark('Create token', 'create', 'sprint')}</a>`
}

const keys = {
  docs: '<path d="M6 2h9l4 4v15H6ZM14 2v5h5M3 5v14"/><g><path d="M9 10h7m-7 3h7m-7 3h5"/></g>',
  wallet:
    '<path d="M3 7h17v13H3V6l14-3v4"/><g><path d="M21 11h-6l-2 2.5 2 2.5h6z"/></g>',
}
export function keyFace(k) {
  return `<svg class="keyFace" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${keys[k]}</svg>`
}
export function bindNav(nav) {
  function move(target) {
    const link = target?.closest('.deskLink')
    if (!link) return
    nav.style.setProperty('--x', link.offsetLeft + 'px')
    nav.style.setProperty('--w', link.offsetWidth + 'px')
    nav.style.setProperty('--on', 1)
  }
  nav.onpointerover = (e) => move(e.target)
  nav.onfocusin = (e) => move(e.target)
  nav.onpointerleave = nav.onfocusout = () => nav.style.setProperty('--on', 0)
}
export function welcome(root) {
  root.innerHTML = `<section class="cover machineCover" aria-label="Solana launchpad">
 <div class="pitch">
 <h1 aria-label="Set the terms. Launch on Pump.fun.">
 <svg viewBox="0 0 648 202" aria-hidden="true" class="speedTitle">
 <text id="launchLine" textLength="488" lengthAdjust="spacingAndGlyphs" transform="translate(2 73) skewX(-20)" fill="currentColor">SET THE TERMS.</text>
 <text id="rulesLine" textLength="625" lengthAdjust="spacingAndGlyphs" transform="translate(1 159) skewX(-20)" fill="var(--flame)">LAUNCH ON PUMP.FUN.</text>
 <defs>
   <linearGradient id="titleGlint"><stop stop-color="white" stop-opacity="0"/><stop offset=".5" stop-color="white" stop-opacity=".82"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
   <clipPath id="titleLines"><use href="#launchLine"/><use href="#rulesLine"/></clipPath>
 </defs>
 <g clip-path="url(#titleLines)"><rect x="-144" y="0" width="110" height="168" class="lightPass" fill="url(#titleGlint)"/></g>
 <path class="speedTail" fill="var(--flame)" d="M2 186Q239 167 544 170L550 176Q239 172 2 186ZM65 199Q287 181 546 181L536 188Q281 187 65 199ZM542 164L581 177 526 201 548 179Z"/>
 </svg></h1>
 <p>On Holders launches, lock $BUDGET to join a shared purchase with SOL. Everyone in the pool gets the same average entry price. <strong>Creators choose who joins, how their tokens unlock and when they earn fees.</strong></p>
 <div class="startActions">
 ${velocityLinks()}
 </div>
 </div>
 <div class="boardView">${circuit()}</div>
 </section>
 <section class="archiveNote" aria-labelledby="originTitle">
   <div><h2 id="originTitle">The original <br>Budget Program</h2><a href="#docs/origin">Read the history ${symbolFor('arrow')}</a></div>
   <div><p>Long before Pump.fun, Solana had a little program called Budget. It started with a simple question. What if you could send money today and decide exactly when someone could receive it?</p>
   <p>You could set SOL aside for a project and release it once someone signed off on the work. Solana retired the program in <a href="https://github.com/solana-labs/solana/pull/17816" target="_blank" rel="noopener">2021</a>, but we kept coming back to the idea.</p>
   <p>That’s where BUDGET gets its name. We built our own program for token launches that applies the same idea to the first purchase and to every creator fee payout.</p></div>
 </section>`
  root.querySelectorAll('.startActions a').forEach(highlight)
  walkthrough(root)
}
