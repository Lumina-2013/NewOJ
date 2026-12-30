// A per-account, local presentation preference. Never use it to grant access to
// school data or privileged APIs. Only the salted verifier ships in the app.
const salt = 'Q5+YVlOd00qtJfq+pFmrLA=='
const verifier = '39dVI28ov2+3JZE2nj4PnEHb46RK2Hsyc5S9PootlpY='

function bytes(base64) {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

export async function verifyMaxPassword(password) {
  if (!password || password.length > 128) return false
  const input = new TextEncoder().encode(password)
  try {
    const key = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveBits'])
    const expected = bytes(verifier)
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: bytes(salt), iterations: 600000, hash: 'SHA-256' },
      key,
      expected.length * 8
    )
    const actual = new Uint8Array(bits)
    let difference = 0
    for (let i = 0; i < expected.length; i++) difference |= actual[i] ^ expected[i]
    return difference === 0
  } finally {
    input.fill(0)
  }
}
