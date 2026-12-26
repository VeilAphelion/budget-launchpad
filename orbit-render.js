export function orbitLayers() {
  return [
    [28, '#f6450d', 0.135, 0],
    [14, '#ff5606', 0.24, 0],
    [6, '#ff6605', 0.31, 0],
    [2.5, '#ff9930', 0.88, 0],
    [1.1, '#ffaf74', 0.98, 0],
    ...[1, -1, 2, -2, 3, -3].map((i) => [0.8, '#ff9940', 0.64, i]),
  ]
}
function glow(q, x, y, r, color, a) {
  const g = q.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.22, color + '6c')
  g.addColorStop(1, color + '00')
  q.globalAlpha = a
  q.fillStyle = g
  q.fillRect(x - r, y - r, r * 2, r * 2)
}
export function flare(q, x, y, r) {
  q.globalCompositeOperation = 'lighter'
  glow(q, x, y, r * 2.9, '#ff620e', 0.56)
  glow(q, x, y, r * 1.15, '#ff8a23', 0.95)
  q.save()
  q.translate(x, y)
  for (const s of [1, 0.59]) {
    q.scale(s, s)
    q.globalAlpha = 1
    q.fillStyle = s === 1 ? '#ffb040' : '#fffde1'
    q.beginPath()
    q.moveTo(0, -r * 1.38)
    for (let j = 0; j < 4; j++) {
      q.quadraticCurveTo(r * 0.03, -r * 0.04, r * 1.38, 0)
      q.rotate(Math.PI / 2)
    }
    q.fill()
  }
  q.restore()
}
// Same transparent back and front passes for the processor film and live buttons.
export function orbitRenderer(far, near, chip = null) {
  const layers = orbitLayers()
  let q = far,
    seed = 417
  const { sin, cos, PI } = Math,
    tau = 2 * PI
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const dust = Array.from({ length: 900 }, () => [
    rnd(),
    rnd(),
    rnd(),
    rnd(),
    rnd(),
  ])
  function point(t, j = 0) {
    const f = sin(t * 3 + j * 0.7)
    return [(262 + 1.6 * j) * cos(t), (62 + j * 1.6) * sin(t) + j * 0.85 * f]
  }
  return function orbit(u) {
    const a = 0.66 - tau * u
    for (const front of [false, true]) {
      q = front ? near : far
      q.save()
      q.translate(306, 146)
      q.rotate(-0.281)
      q.globalCompositeOperation = 'lighter'
      q.beginPath()
      q.rect(-325, front ? 0 : -156, 650, 156)
      q.clip()
      for (let j = -4; j <= 4; j++) {
        q.lineWidth = j === 0 ? 1.6 : 0.46
        q.strokeStyle = j === 0 ? '#ff7020' : '#ff8230'
        q.globalAlpha = (front ? 0.84 : 0.67) / (Math.abs(j) * 1.45 + 1)
        q.beginPath()
        for (let l = 0; l <= 420; l++) q.lineTo(...point((l * tau) / 420, j))
        q.stroke()
      }
      for (const [i, k, b, h, v] of dust) {
        const t = i * tau + u * tau
        const [x, y] = point(t, (k - 0.5) * 11)
        const rad = 0.32 + v * 0.84
        q.globalAlpha = (0.22 + 0.72 * h) * (0.57 + 0.42 * cos(4 * t + b * 25))
        q.fillStyle = b > 0.74 ? '#ffb260' : '#ff6514'
        q.fillRect(x, y + (b - 0.5) * 10, rad, rad)
      }
      for (const [width, color, alpha, j] of layers) {
        q.strokeStyle = color
        q.lineWidth = width
        q.lineCap = width > 4 ? 'butt' : 'round'
        for (let l = 0; l < 110; l++) {
          const f = l / 110,
            at = (k) => point(a + 2.65 * k, j * 1.75 * Math.sin(2.4 * k + 0.15))
          q.globalAlpha = alpha * (1 - f) ** 2
          q.beginPath()
          for (let k = 0; k <= 3; k++) q.lineTo(...at(f + k / 330))
          q.stroke()
        }
      }
      q.restore()
      if (!front && sin(a) < 0) {
        q.save()
        q.translate(306, 146)
        q.rotate(-0.281)
        q.translate(...point(a))
        q.rotate(0.281)
        flare(q, 0, 0, 18 + sin(a * 3) * 2)
        q.restore()
      }
      if (!front && chip) {
        q.globalAlpha = 1
        q.drawImage(chip, 0, 0, 612, 290)
      }
    }
    q.save()
    q.translate(306, 146)
    q.rotate(-0.281)
    const [x, y] = point(a)
    if (y < 0) {
      q.restore()
      return
    }
    if (y > 0) {
      q.globalCompositeOperation = 'lighter'
      glow(q, x, Math.min(y, 62), 68, '#ff620f', 0.34 * Math.min(1, y / 30))
    }
    q.translate(x, y)
    q.rotate(0.281)
    flare(q, 0, 0, 18 + sin(a * 3) * 2)
    q.restore()
  }
}
