// All illustrations are painted at 2172 × 724. Keep the current in the
// same coordinates as the shoreline so it follows parallax, zoom and cropping.
// Closed subpaths are dry areas (boats, rocks and islands).
const coast =
  'M18 462H390L445 467H938L927 486L885 492L871 500L838 497L824 504L876 512L838 527L794 536L920 542L1031 544L1157 556L1242 571L1321 597L1328 607L1258 621L1231 662L1166 665L1118 724H18Z' +
  'M569 467H595V478H569Z M694 467H744V503H694Z M807 467H855V480H807Z' +
  'M1099 610Q1133 554 1182 603L1210 612L1189 622L1051 620L1057 610Z' +
  'M860 677Q908 643 961 670L965 681Z M997 676Q1042 637 1085 670L1076 680Z'
const sea = 'M0 473H1210L1300 538H1680L1690 498H2172V724H0Z'
const lake =
  'M1068 542L1280 530L1475 521L1407 536L1353 541L1300 555L1354 560L1470 564L1410 582L1607 590L1563 636L1471 650L1458 600L1429 647L1410 612L1388 656L1350 665L1334 640L1326 665L1246 667L1147 678L1071 691L1031 694L1023 678L1009 698L879 676L1050 646L1000 608L1234 582L1170 569Z'
const { sin, cos, PI } = Math
const tau = 2 * PI
const frac = (x) => x - Math.floor(x)

// Travel expressed in painting pixels. The nearer crests are wider and
// faster. Only the small luminous tips change brightness at a high rate.
export function waveAt(layer, t, mountain, sailing = false) {
  const { depth, seed, offset } = layer
  const travel = frac(offset + t * (0.024 + depth * 0.036))
  const phase = seed + t * (1.13 + depth * 0.92)
  const x = sailing ? 540 + 1670 * travel : mountain ? 1570 - 650 * travel : 235 + 1110 * travel
  const y =
    (mountain ? 524 + depth * 172 : 465 + depth * 258) +
    (2 + depth * 8) * sin(phase * 0.63 + x * 0.009) +
    1.7 * cos(phase * 1.1)
  const bend = 1.9 * sin(phase - travel * tau) + 0.8 * cos(phase * 0.87)
  // Let the current dissolve under the pale text area on the left.
  const fade = Math.min(1, travel * 12, (1 - travel) * 12, mountain ? 1 : Math.max(0, (x - 245) / 335))
  return { x, y, bend, fade, phase }
}

export function water(mountain, sailing = false) {
  const mask = new Path2D(sailing ? sea : mountain ? lake : coast)
  const rows = Array.from({ length: mountain ? 85 : 156 }, (_, i) => ({
    offset: frac(0.273 + i * 0.6180339),
    seed: i * 2.438,
    depth: frac(i * 0.4142136 + 0.23),
    length: 16 + 72 * frac(i * 0.73205),
  }))
  // One tapered, slightly curved crest with a darker trough on its leading side.
  function crest(ctx, x, y, r, h, bend) {
    ctx.beginPath()
    ctx.moveTo(x - r, y)
    ctx.quadraticCurveTo(x, y + bend - h, x + r, y + 0.48 * bend)
    ctx.quadraticCurveTo(x + 0.14 * r, y + bend + h, x - r, y)
    ctx.fill()
  }
  return function draw(ctx, art, t, night) {
    const sun = sailing ? (night ? 1195 : 940) : mountain ? 1244 : night ? 826 : 770
    const ice = mountain ? (night ? '#7effff' : '#fff3cd') : night ? '#77d2ff' : '#e6ffff'
    const deep = mountain ? (night ? '#16419a' : '#47649c') : night ? '#06193d' : '#066490'
    ctx.save()
    ctx.translate(art.x, art.y)
    ctx.scale(art.width / 2172, art.height / 724)
    ctx.clip(mask, 'evenodd')
    for (const row of rows) {
      const { x, y, bend, fade, phase } = waveAt(row, t, mountain, sailing)
      const strength = (0.5 + 0.5 * sin(phase + x * 0.017)) ** 2
      const size = (0.42 + row.depth) * (0.8 + 0.23 * cos(phase * 0.82))
      const r = row.length * size,
        h = 0.66 + 1.95 * row.depth
      ctx.fillStyle = deep
      ctx.globalAlpha = fade * (0.06 + 0.18 * strength)
      crest(ctx, x, y + 2.8, r, h * 1.65, bend)
      ctx.fillStyle = ice
      ctx.globalAlpha = fade * (0.12 + 0.46 * strength)
      crest(ctx, x, y, r * 0.76, h, bend)
      if (strength > 0.5) {
        ctx.globalAlpha = fade * (strength - 0.5) * 1.21
        crest(ctx, x - r * 0.19, y + 4.8, r * 0.23, 0.8 * h, bend * 0.3)
      }
    }
    // Broken light follows a moving caustic down the sun/moon reflection.
    for (let i = 0; i < 86; i++) {
      const z = frac(i * 0.618034 + t * 0.047)
      const y = (mountain ? 525 : 466) + z * (mountain ? 162 : 253)
      const phase = t * 1.74 + i * 3.68
      const peak = (0.5 + 0.5 * sin(phase + sin(y * 0.083 + t))) ** 3
      const x = sun + sin(i * 17.43 + z * 3) * (36 + z * 91) + 14 * cos(t * 1.2 + y * 0.051)
      const strength = peak * Math.min(1, 12 * z, 12 * (1 - z))
      if (strength < 0.045) continue
      ctx.globalAlpha = 0.92 * strength
      ctx.fillStyle = night && mountain ? '#9dfff8' : '#fffef3'
      crest(ctx, x, y, (6 + z * 20) * (0.7 + 0.42 * cos(i)), 1.6 + z, 1.3 * sin(phase))
      if (peak > 0.84) {
        ctx.globalAlpha = (peak - 0.84) * 3.1
        crest(ctx, x, y, 2, 7 + 2 * z, 0)
      }
    }
    ctx.restore()
  }
}
