#!/usr/bin/env node
// scripts/check-carto-key.mjs
// Proves VITE_CARTO_BASEMAPS_KEY actually unlocks CARTO's map tiles.
//
// Since 25 Sep 2026 CARTO serves an "API KEY REQUIRED" placeholder image (HTTP
// 200) for every raster tile requested without a valid key, so a missing or
// mistyped key doesn't error: the app just shows blank maps on every device.
// This fetches one Holon tile with and without the key; if both come back
// byte-identical, the key isn't working.
//
// Reads the key from the environment (Codemagic `mulu_env` group) and falls
// back to the local .env (update.ps1 / release-android.ps1 builds).
// Usage: node scripts/check-carto-key.mjs   (or: npm run check:map-key)
// Exit code 1 = missing or rejected key.

import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const NAME = 'VITE_CARTO_BASEMAPS_KEY'
const TILE = 'https://basemaps.cartocdn.com/rastertiles/light_all/14/9775/6652.png' // Holon

function keyFromDotEnv() {
  const path = resolve(process.cwd(), '.env')
  if (!existsSync(path)) return ''
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line.startsWith(`${NAME}=`)) continue
    return line.slice(NAME.length + 1).replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '')
  }
  return ''
}

const key = (process.env[NAME] || keyFromDotEnv()).trim()

if (!key) {
  console.error(`  ✗  ${NAME} is missing. Without it every map shows "API KEY REQUIRED".`)
  console.error('     Get a free key at https://carto.com/basemaps/apikey, then add it to .env,')
  console.error('     the Vercel project env and the Codemagic mulu_env group.')
  process.exit(1)
}

async function get(url) {
  const res = await fetch(url)
  return { status: res.status, bytes: Buffer.from(await res.arrayBuffer()) }
}

// Set exitCode instead of calling process.exit() once fetch has run: on
// Windows, exiting with undici sockets still open aborts Node (libuv assert).
function fail(...lines) {
  for (const l of lines) console.error(l)
  process.exitCode = 1
}

try {
  const [bare, keyed] = await Promise.all([
    get(TILE),
    get(`${TILE}?key=${encodeURIComponent(key)}`),
  ])

  if (keyed.status === 403) {
    // A key locked to websites / app IDs rejects this header-less request,
    // which is expected and says nothing about whether the key is valid.
    console.warn(`  !  CARTO answered 403: ${NAME} has restrictions, so it can't be verified from here.`)
    console.warn('     Open a map on a phone after the build to confirm tiles load.')
  } else if (keyed.status !== 200) {
    fail(`  ✗  CARTO answered HTTP ${keyed.status} for the keyed tile.`)
  } else if (keyed.bytes.equals(bare.bytes)) {
    fail(
      `  ✗  CARTO rejected ${NAME}: the keyed tile is still the "API KEY REQUIRED" placeholder.`,
      '     Re-copy the key from the CARTO email.',
    )
  } else {
    console.log(`  ✓  ${NAME} works (real map tile, ${keyed.bytes.length} bytes).`)
  }
} catch (err) {
  // Network trouble isn't a key problem; don't block a build on it.
  console.warn(`  !  Couldn't reach CARTO to verify ${NAME}: ${err.message}`)
}
