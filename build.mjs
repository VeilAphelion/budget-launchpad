import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
const poster = 'public/wake.webp'
const posterName =
  createHash('sha256').update(readFileSync(poster)).digest('hex') + '.webp'
buildSync({
  define: {
    __WAKE_POSTER__: JSON.stringify('/media/' + posterName),
  },
  entryPoints: ['ui.js'],
  bundle: true,
  outfile: 'public/app.js',
  minify: true,
})

// The preview server serves immutable illustrations by content hash.
mkdirSync('data', { recursive: true })

copyFileSync(poster, 'data/' + posterName)
