import { speedMark } from './speed.js'
import { inviteValues } from './pool-editor.js'
import { dialIcon, tokenSeal } from './instruments.js'
import { symbolFor, highlight } from './signal.js'
import { Trash2, ArrowLeft, FileImage } from 'lucide'

const encoder = new TextEncoder()
const bytes = (value) => encoder.encode(value).length
const address = (value) => {
  try {
    return new solanaWeb3.PublicKey(value).toBase58() === value
  } catch {
    return false
  }
}
const captions = {
  access: {
    0: ['public', 'Open to everyone'],
    1: ['invite', 'Invited wallets'],
    2: ['holders', 'BUDGET holders'],
  },
  pay: {
    8: ['share', 'Set your share of fees'],
    0: ['goal', 'Unlock at a market cap'],
    2: ['cap', 'Set a lifetime cap'],
    7: ['zero', 'Take no creator fees'],
  },
  route: { 0: ['wallet'], 1: ['burn'], 2: ['lock'], 3: ['holders'], 4: ['wallet'] },
  devAction: {
    1: ['lock', 'Set an unlock rule'],
    2: ['burn', 'Destroy a share'],
  },
}

export function studio(
  f,
  { config, ico, esc, kv, owner, access, policies, routes },
) {
  const $ = (s) => f.querySelector(s)
  const el = f.elements
  const summary = $('#summary')
  const tabs = f.previousElementSibling
  const panels = [...f.querySelectorAll(':scope>div>.panel')]
  panels.forEach((panel, i) => {
    const h = panel.querySelector('h3')
    h.className = 'deskBar'
    h.tabIndex = -1
    h.innerHTML =
      ['Token details', 'Launch settings', 'Creator fees'][i] +
      '<span>Step ' +
      (i + 1) +
      ' of 3</span>'
  })
  $('aside h3').className = 'deskBar'
  for (const btn of f.querySelectorAll('[data-choice]')) {
    const [icon, hint] =
      captions[btn.closest('[data-pick]').dataset.pick][btn.dataset.choice]
    if (
      btn.closest(
        '[data-pick="access"],[data-pick="devAction"],[data-pick="pay"]',
      )
    ) {
      const title = document.createElement('span')
      title.textContent = btn.textContent
      btn.replaceChildren(title)
    }
    btn.insertAdjacentHTML(
      'afterbegin',
      icon === 'wallet' ? symbolFor(icon) : dialIcon(icon, 21),
    )
    highlight(btn)
    if (hint) {
      btn.dataset.hint = hint
      const id =
        'hint-' +
        btn.closest('[data-pick]').dataset.pick +
        '-' +
        btn.dataset.choice
      btn.setAttribute('aria-describedby', id)
      btn
        .closest('fieldset')
        .insertAdjacentHTML(
          'beforeend',
          '<span hidden id="' + id + '">' + hint + '</span>',
        )
    }
  }
  const newIssue = () =>
    config.network && !el.existingMint?.value.trim() && !el.uri?.value.trim()
  const imageLabel = el.file.closest('label')
  imageLabel.insertAdjacentHTML(
    'beforebegin',
    '<div class="uploadTitle">Token image <small></small><button type="button" id="clearImage" hidden>' +
      ico(Trash2, 14) +
      'Remove</button></div>',
  )
  el.file.setAttribute('aria-label', 'Choose token image')
  const filetext = $('#filetext')
  let imageURL = '',
    fileError = '',
    busy = false
  window.addEventListener(
    'hashchange',
    () => {
      if (imageURL) URL.revokeObjectURL(imageURL)
    },
    { once: true },
  )
  function renderFile() {
    const file = el.file.files[0]
    $('#clearImage').hidden = !file && !fileError
    filetext.innerHTML =
      (imageURL
        ? '<img src="' + esc(imageURL) + '" alt="">'
        : file
          ? ico(FileImage, 32)
          : dialIcon('upload', 34)) +
      '<span><b>' +
      (file ? esc(file.name) : 'Drop an image here') +
      '</b><small>' +
      (file
        ? (file.size / 1024).toFixed(1) + ' KB'
        : 'PNG, JPG or WebP · Up to 1 MB') +
      '</small></span><strong>' +
      (file ? 'Replace' : 'Browse…') +
      '</strong>'
  }
  function removeFile() {
    el.file.value = ''
    busy = false
    if (imageURL) URL.revokeObjectURL(imageURL)
    imageURL = ''
    renderFile()
  }
  const changed = () => f.dispatchEvent(new Event('input'))
  $('#clearImage').onclick = () => {
    fileError = ''
    removeFile()
    touched.delete(el.file)
    changed()
    el.file.focus()
  }
  const receiveFile = async () => {
    const file = el.file.files[0]
    fileError = ''
    if (imageURL) URL.revokeObjectURL(imageURL)
    imageURL = ''
    busy = !!file
    renderFile()
    changed()
    if (!file) return
    try {
      if (
        !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
        file.size > 1048576 ||
        !file.size
      )
        throw Error()
      const img = new Image()
      imageURL = URL.createObjectURL(file)
      img.src = imageURL
      await img.decode()
      if (!f.isConnected || file !== el.file.files[0]) return
      busy = false
      renderFile()
    } catch {
      if (file !== el.file.files[0]) return
      fileError = 'Choose a valid PNG, JPG or WebP up to 1 MB.'
      touched.add(el.file)
      removeFile()
    }
    changed()
  }
  el.file.onchange = receiveFile
  for (const event of ['dragenter', 'dragover', 'dragleave', 'drop'])
    imageLabel.addEventListener(event, (e) => {
      e.preventDefault()
      imageLabel.classList.toggle(
        'dragging',
        event === 'dragenter' || event === 'dragover',
      )
      if (event === 'drop') importFile(e.dataTransfer.files)
    })
  function importFile(files) {
    if (files?.length !== 1) {
      fileError = 'Choose one image at a time.'
      touched.add(el.file)
      changed()
      return
    }
    el.file.files = files
    el.file.dispatchEvent(new Event('change', { bubbles: true }))
  }
  f.onpaste = (e) => {
    if (f.dataset.number === '01' && e.clipboardData?.files.length) {
      e.preventDefault()
      importFile(e.clipboardData.files)
    }
  }
  renderFile()
  const fields = [el.name, el.symbol, el.description]
  for (const node of fields) {
    node
      .closest('label')
      .insertAdjacentHTML('beforeend', '<small class="count"></small>')
    node.autocomplete = 'off'
  }
  el.symbol.spellcheck = false
  el.symbol.autocapitalize = 'characters'
  el.description.maxLength = 500
  el.symbol.addEventListener('input', (e) => {
    if (e.isComposing) return
    const start = el.symbol.selectionStart
    const value = el.symbol.value
      .replace(/^\s*\$/, '')
      .trim()
      .replace(/[a-z]/g, (c) => c.toUpperCase())
    if (value !== el.symbol.value) {
      const pos = Math.max(0, start - (el.symbol.value.length - value.length))
      el.symbol.value = value
      el.symbol.setSelectionRange(pos, pos)
    }
  })
  const touched = new WeakSet()
  const check = (node, reason) => {
    if (!node) return
    node.setCustomValidity(reason)
    const show = touched.has(node) && !!reason && !node.disabled
    const label = node.closest('label')
    const id = 'warning-' + node.name
    let err = $('#' + id)
    if (show && !err) {
      err = document.createElement('small')
      err.id = id
      err.className = 'fieldError'
      err.setAttribute('role', 'alert')
      if (label.parentElement.classList.contains('pair')) label.append(err)
      else label.after(err)
    }
    if (err) {
      err.hidden = !show
      if (err.textContent !== reason) err.textContent = reason
    }
    if (show) {
      node.setAttribute('aria-invalid', 'true')
      node.setAttribute('aria-errormessage', id)
    } else {
      node.removeAttribute('aria-invalid')
      node.removeAttribute('aria-errormessage')
    }
  }
  function validate() {
    const n = bytes(el.name.value.trim())
    const sym = el.symbol.value
    const counts = [
      n + ' / 32' + (n === el.name.value.trim().length ? '' : ' bytes'),
      sym.length + ' / 10',
      el.description.value.length + ' / 500',
    ]
    const usage = [n / 32, sym.length / 10, el.description.value.length / 500]
    fields.forEach((node, i) => {
      const counter = node.closest('label').querySelector('.count')
      counter.textContent = counts[i]
      counter.style.setProperty('--usage', Math.min(1, usage[i]))
      counter.classList.toggle('atLimit', usage[i] >= 1)
    })
    check(
      el.name,
      !n
        ? 'Enter a token name.'
        : n > 32
          ? 'Shorten the name to 32 bytes. Some characters use more than one byte.'
          : '',
    )
    check(
      el.symbol,
      !sym
        ? 'Enter a ticker.'
        : !/^[A-Z0-9]{1,10}$/.test(sym)
          ? 'Use up to 10 letters A–Z or digits, without spaces.'
          : '',
    )
    $('.uploadTitle small').textContent = newIssue() ? 'Required' : 'Optional'
    check(
      el.file,
      fileError ||
        (busy
          ? 'Checking image…'
          : newIssue() && !el.file.files.length
            ? 'Upload an image or provide a metadata URL.'
            : ''),
    )
    if (el.uri) {
      const url = el.uri.value
      let valid = !url
      if (url)
        try {
          const u = new URL(url)
          valid =
            url.startsWith('https://') &&
            !u.password &&
            !u.username &&
            !/\s/.test(url) &&
            bytes(url) <= 200
        } catch {}
      check(el.uri, valid ? '' : 'Use a public HTTPS URL up to 200 bytes.')
      check(
        el.existingMint,
        el.existingMint.value && !address(el.existingMint.value.trim())
          ? 'Enter a valid Solana token address.'
          : '',
      )
    }
    if (el.invites) {
      const invites = inviteValues(el.invites)
      const bad = invites.findIndex(
        (v) =>
          !address(v) ||
          !solanaWeb3.PublicKey.isOnCurve(
            new solanaWeb3.PublicKey(v).toBytes(),
          ) ||
          v === '11111111111111111111111111111111',
      )
      check(
        el.invites,
        !invites.length
          ? 'Add at least one wallet.'
          : bad >= 0
            ? 'Check wallet ' + (bad + 1) + '. Enter a valid Solana address.'
            : '',
      )
      $('#inviteCount').textContent =
        invites.length + ' unique wallet' + (invites.length === 1 ? '' : 's')
    }
    const wallet = el.community
    if (wallet)
      check(
        wallet,
        wallet.disabled
          ? ''
          : !wallet.value
            ? 'Enter the wallet that will receive these fees.'
            : !address(wallet.value)
              ? 'Enter a valid Solana wallet address.'
              : wallet.value === owner()
                ? 'Choose a different wallet from the creator.'
                : '',
      )
    if (el.target)
      check(
        el.target,
        /^\d+$/.test(el.target.value) && +el.target.value > 0
          ? ''
          : 'Enter a positive market cap in whole dollars.',
      )
    if (el.cap)
      check(
        el.cap,
        /^\d+(\.\d{1,9})?$/.test(el.cap.value) && +el.cap.value > 0
          ? ''
          : 'Enter a positive amount in SOL with up to 9 decimal places.',
      )
  }
  f.addEventListener('focusout', (e) => {
    if (!e.target.name) return
    touched.add(e.target)
    validate()
  })
  f.addEventListener(
    'invalid',
    (e) => {
      touched.add(e.target)
      validate()
    },
    true,
  )
  const tick = () => {
    const n = +f.dataset.number
    $('#next').innerHTML = speedMark(
      n === 1 ? 'Launch type' : 'Creator fees',
      'continue',
    )
    $('#back').innerHTML = speedMark('Back', 'back')
    $('#back').hidden = n === 1
    for (const btn of tabs.querySelectorAll('button')) {
      const panel = panels[+btn.dataset.step]
      btn.classList.toggle(
        'passed',
        +btn.dataset.step < n - 1 &&
          !panel.querySelector(':invalid,.conflict:not([hidden])'),
      )
      if (+btn.dataset.step === n - 1) btn.setAttribute('aria-current', 'step')
      else btn.removeAttribute('aria-current')
    }
  }
  tick()
  f.addEventListener('stepchanged', () => {
    tick()
    changed()
  })
  summary.innerHTML =
    '<div class="monitor"><div class="allocationArt" aria-hidden="true"></div><div class="tokenCaption"><h2></h2><div class="previewName"></div></div></div><p class="previewText"></p><div class="previewFacts"></div>'
  let artKey
  function shareControl() {
    const input = $('[data-unit=devBps]')
    if (!input) return
    if (!$('#feeRange')) {
      const box = $('#distribution')
      box.insertAdjacentHTML(
        'beforeend',
        '<input id="feeRange" type="range" min="0" max="100" step="1" aria-label="Adjust your share"><div class="scaleText"><span>0%</span><span>50%</span><span>100%</span></div>',
      )
      $('#feeRange').oninput = (e) => {
        input.value = e.target.value
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
    }
    const range = $('#feeRange')
    const sharing = $('#mode').value === '8'
    range.min = '1'
    input.required = true
    input.min = '0.01'
    input.max = sharing ? '99.99' : '100'
    range.max = sharing ? '99' : '100'
    $('.scaleText').firstElementChild.textContent = range.min + '%'
    $('.scaleText').lastElementChild.textContent = range.max + '%'
    range.value = String(input.valueAsNumber || 0)
    const position =
      (range.valueAsNumber - Number(range.min)) /
      (Number(range.max) - Number(range.min))
    range.style.setProperty('--percent', position * 100 + '%')
    range.setAttribute('aria-valuetext', input.value + '%')
  }
  function update({
    i,
    buying,
    locking,
    burning,
    burnShare,
    maxShare,
    validShare,
  }) {
    shareControl()
    validate()
    const step = +f.dataset.number
    const key = (!busy && imageURL) || 'seal'
    if (artKey !== key) {
      $('.allocationArt').innerHTML = tokenSeal(
        !busy && imageURL
          ? '<img alt="Selected token image" class="previewCoin" src="' +
              esc(imageURL) +
              '">'
          : '',
      )
      artKey = key
    }
    $('.previewName').textContent = el.name.value.trim() || 'Token name'
    $('#summary h2').textContent = '$' + (el.symbol.value || 'TICKER')
    const preview = $('.previewText')
    preview.textContent = el.description.value.trim()
    preview.hidden = !preview.textContent || step !== 1
    const pool = el.kind.selectedIndex
    let facts =
      step === 1
        ? kv('Network', 'Solana') +
          kv('Market', el.existingMint?.value ? 'Existing token' : 'Pump.fun')
        : ''
    if (step > 1)
      facts +=
        kv('Launch type', access[pool][0]) +
        (pool ? kv('Pool limit', (el.maximum.value || '—') + ' SOL') : '') +
        (buying
          ? kv(
              'Dev buy',
              el.dev.value +
                ' SOL · ' +
                (locking
                  ? $('#lockMode').selectedOptions[0].textContent
                  : burning && burnShare != null
                    ? 'Burn ' + burnShare / 100 + '%'
                    : 'Unlocked'),
            )
          : '')
    if (step === 3) {
      facts +=
        kv('Fee rule', policies[i][0]) +
        (i === 2
          ? kv(
              'Lifetime limit',
              el.cap.validity.valid ? el.cap.value + ' SOL' : '—',
            )
          : i === 0
            ? kv(
                'Target',
                el.target.validity.valid
                  ? '$' + Number(el.target.value).toLocaleString('en-US')
                  : '—',
              )
            : '')
      const platform = config.platformBps / 100
      const mine = Number((maxShare * (1 - platform / 100)).toFixed(6))
      const rest = Number((100 - mine - platform).toFixed(6))
      const route = el.buyback.disabled ? 0 : +el.buyback.value
      const variable = i === 0 || i === 2
      const valid =
        validShare && !(i === 8 && (maxShare <= 0 || maxShare >= 100))
      const header = variable ? 'Maximum creator share' : 'Creator fee split'
      facts += el.retainFees.checked ? kv('Treasury reserve', '100% · no payouts') : valid
        ? '<div class="receipt"><strong>' +
          header +
          '</strong><div class="feeMeter" aria-hidden="true"><i style="width:' +
          mine +
          '%"></i><i style="width:' +
          rest +
          '%"></i><i style="width:' +
          platform +
          '%"></i></div>' +
          kv(variable ? 'You · up to' : 'You', mine + '%') +
          (rest === 0 ? '' : kv(
            (route ? routes[route][0] : !el.holderFees.disabled ? 'Token holders' : 'Recipient wallet') +
              (variable ? ' · at least' : ''),
            rest + '%',
          )) +
          (!el.community.disabled && el.community.validity.valid
            ? kv('Recipient', esc(el.community.value.slice(0,5) + '…' + el.community.value.slice(-5)))
            : '') +
          kv('BUDGET', platform + '%') +
          (i === 0 ? kv('Before target', 'Held in treasury') : i === 2 ? kv('Excess fees', 'Retained') : '') +
          '</div>'
        : '<p>Check your percentage.</p>'
      if (config.priceRaw)
        facts += kv('Rule cost', config.priceRaw / 1e6 + ' BUDGET')
    }
    const previewFacts = $('.previewFacts')
    // Preserve the active bars when the form changes so their widths interpolate.
    const meter = previewFacts.querySelector('.feeMeter')
    previewFacts.innerHTML = facts
    const target = previewFacts.querySelector('.feeMeter')
    if (meter && target) {
      Array.from(target.children).forEach((bar, index) => {
        meter.children[index].style.width = bar.style.width
      })
      target.replaceWith(meter)
    }
  }
  return update
}
