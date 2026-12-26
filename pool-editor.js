import { presets, tierWords } from './tiers.mjs'
export const inviteFields = `<div class="walletEditor"><label>Invited wallets <small id="inviteCount"></small>
<span class="entryLine"><input name="invites" autocomplete="off" spellcheck="false" placeholder="Paste one or more addresses"><button type="button" id="addInvite">Add</button></span></label>
<div id="inviteList"></div><small role="status" id="inviteResult"></small></div>`
export const levelFields = `<div class="levelEditor"><strong>Holder levels</strong><p>Set how much BUDGET each wallet locks to join.</p>
<div class="levelRow levelTitles"><span>BUDGET locked</span><span>Max SOL</span></div>
<div id="levelRows"></div><input type="hidden" name="holderTiers">
<button type="button" id="levelAdd">+ Add level</button>
<button type="button" id="levelReset">Reset</button><small id="levelError" role="alert"></small></div>
<input type="hidden" name="hold" value="1800">`
export const deliveryFields = `<fieldset class="deliveryFields"><legend>Send tokens</legend>
<label><input type="radio" name="deliveryTime" value="now" checked>Right after launch</label>
<label><input type="radio" name="deliveryTime" value="later">After a delay</label>
<div class="pair" id="delayFields" hidden>
<label>Hours<input type="number" min="0" max="8760" step="1" value="0" required></label>
<label>Minutes<input type="number" min="0" max="59" step="1" value="30" required></label></div>
<small role="alert" id="delayError"></small><input name="lock" type="hidden" value="0"></fieldset>`
const parts = (v) => v.split(/[\s,;]+/).filter(Boolean)
export const inviteValues = (input) => [
  ...new Set([...(input.invited || []), ...parts(input.value)]),
]
export function connectPool(form) {
  form.addEventListener('formdata', ({ formData }) => {
    formData.delete('deliveryTime')
    if (form.elements.invites)
      formData.set('invites', inviteValues(form.elements.invites).join('\n'))
  })
}
export function setupPool(root, mode) {
  const $ = (id) => root.querySelector('#' + id)
  const event = () => root.dispatchEvent(new Event('input', { bubbles: true }))
  if (mode === 1) {
    const input = root.querySelector('[name=invites]'),
      list = $('inviteList')
    input.invited = new Set()
    const paint = () => {
      list.replaceChildren()
      for (const wallet of input.invited) {
        const row = document.createElement('div'),
          text = document.createElement('span'),
          remove = document.createElement('button')
        text.textContent = wallet
        remove.textContent = '×'
        remove.type = 'button'
        remove.setAttribute('aria-label', 'Remove ' + wallet)
        remove.onclick = () => {
          input.invited.delete(wallet)
          $('inviteResult').textContent = ''
          paint()
          input.focus()
        }
        row.append(text, remove)
        list.append(row)
      }
      event()
    }
    const add = (text) => {
      const bad = []
      let skipped = 0
      for (const k of parts(text)) {
        try {
          const pub = new solanaWeb3.PublicKey(k)
          if (
            pub.toBase58() !== k ||
            !solanaWeb3.PublicKey.isOnCurve(pub.toBytes()) ||
            pub.equals(solanaWeb3.PublicKey.default)
          )
            throw Error()
          if (input.invited.has(k)) skipped++
          input.invited.add(k)
        } catch {
          bad.push(k)
        }
      }
      input.value = bad.join(', ')
      $('inviteResult').textContent = bad.length
        ? 'Check the remaining addresses.'
        : skipped
          ? 'Duplicates skipped.'
          : ''
      paint()
      input.focus()
    }
    $('addInvite').onclick = () => add(input.value)
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        add(input.value)
      }
    })
    input.addEventListener('paste', (e) => {
      const text = e.clipboardData?.getData('text')
      if (
        !text ||
        input.selectionStart !== 0 ||
        input.selectionEnd !== input.value.length
      )
        return
      e.preventDefault()
      add(text)
    })
  } else {
    const rows = $('levelRows'),
      hidden = root.querySelector('[name=holderTiers]')
    const update = () => {
      const values = [...rows.children].map((r) =>
        [...r.querySelectorAll('input')].map((i) => i.value),
      )
      hidden.value = JSON.stringify(values)
      let err = ''
      try {
        tierWords(values)
      } catch (e) {
        err = e.message
      }
      rows.querySelector('input').setCustomValidity(err)
      $('levelError').textContent = err
      $('levelAdd').disabled = values.length === 4
      rows
        .querySelectorAll('button')
        .forEach((b) => (b.disabled = values.length === 1))
    }
    const append = ([a, b]) => {
      const row = document.createElement('div')
      row.className = 'levelRow'
      row.innerHTML =
        '<input type="number" aria-label="BUDGET locked" required min="1" max="1000000000" step="1"><input type="number" aria-label="Max SOL" required min="0.001" max="500" step="0.001"><button type="button" aria-label="Remove level">×</button>'
      row.children[0].value = a
      row.children[1].value = b
      row.lastElementChild.onclick = () => {
        if (rows.children.length > 1) {
          row.remove()
          update()
          event()
        }
      }
      rows.append(row)
    }
    rows.addEventListener('input', update)
    $('levelAdd').onclick = () => {
      if (rows.children.length === 4) return
      append(['', ''])
      update()
      rows.lastElementChild.firstChild.focus()
      event()
    }
    const reset = () => {
      rows.replaceChildren()
      presets.forEach(append)
      update()
    }
    $('levelReset').onclick = () => {
      reset()
      event()
    }
    reset()
  }
  const box = $('delayFields'),
    [hours, minutes] = box.querySelectorAll('input'),
    lock = root.querySelector('[name=lock]')
  function delay() {
    const later = root.querySelector('[value=later]').checked
    box.hidden = !later
    hours.disabled = minutes.disabled = !later
    const n = +hours.value * 60 + +minutes.value
    const error =
      later && (!Number.isInteger(n) || n <= 0 || n > 525600)
        ? 'Choose a delay between 1 minute and 365 days.'
        : ''
    minutes.setCustomValidity(error)
    $('delayError').textContent = error
    lock.value = later && !error ? n * 60 : 0
  }
  root.querySelector('.deliveryFields').addEventListener('input', delay)
  delay()
}
