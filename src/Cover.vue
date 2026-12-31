<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { Sun, MoonStar } from 'lucide-vue-next'
import { read, write } from './session'
import { createMotion } from './sceneMotion'
import { skyLevel, clamp } from './sceneGeometry'

const props = defineProps({
  contest: Boolean,
  sailing: Boolean,
  dark: Boolean,
  active: Boolean,
  motion: Boolean,
})
const key = props.sailing ? 'sky-sailing' : props.contest ? 'sky-valley' : 'sky-coast'
const saved = read(key, null)
const night = ref(saved?.theme === props.dark ? !!saved.night : props.dark)
const scene = ref(null),
  plate = ref(null),
  ship = ref(null),
  canvas = ref(null)
const reacting = ref(false),
  dragging = ref(false),
  visited = ref(props.active)
const base = import.meta.env.BASE_URL
const scenes = props.sailing
  ? ['sailing', 'sailing-night']
  : props.contest
    ? ['valley', 'aurora']
    : ['coast', 'moonsea']
let motion, timer
let swipe = null,
  ignoreClick = false
function hover(subject, e, on) {
  if (e.pointerType !== 'touch') motion?.hold(subject, 'mouse', on)
}
function setLight(value) {
  if (night.value !== value) motion?.changeSky(value)
  night.value = value
  write(key, { night: value, theme: props.dark })
}
function beginSweep(e) {
  if (e.button !== 0 || !e.isPrimary) return
  ignoreClick = false
  if (e.target.closest('.cover-text,.cat-hit,.train-hit,.balloon')) return
  swipe = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    width: scene.value.clientWidth,
    dial: !!e.target.closest('.sky-mode'),
    start: night.value,
  }
}
function onMove(e) {
  if (!swipe || e.pointerId !== swipe.id) return motion?.pointer(e)
  const dx = e.clientX - swipe.x
  const root = scene.value
  if (!swipe.captured) {
    if (Math.abs(dx) < 6) return
    if (Math.abs(dx) < Math.abs(e.clientY - swipe.y)) {
      swipe = null
      return
    }
    swipe.captured = true
    root.setPointerCapture(e.pointerId)
    motion.rest()
    root.classList.add('sweeping')
  }
  const level = skyLevel(swipe.start, dx, swipe.width, swipe.dial)
  swipe.level = level
  root.style.setProperty('--reveal', level * 100 + '%')
  root.style.setProperty('--shade', clamp((level - 0.55) * 4.7, 0, 1))
  root.classList.toggle('moon-type', level > 0.65)
}
function endSweep(e) {
  if (!swipe || (e && e.pointerId !== swipe.id)) return
  if (e?.type === 'lostpointercapture' && e.target !== scene.value) return
  const done = swipe
  swipe = null
  if (!done.captured) return
  const root = scene.value
  if (root.hasPointerCapture(done.id)) root.releasePointerCapture(done.id)
  ignoreClick = true
  if (e?.type === 'pointerup') setLight(done.level >= 0.5)
  root.classList.remove('sweeping', 'moon-type')
  root.style.removeProperty('--shade')
  root.style.removeProperty('--reveal')
}
function preventDragClick(e) {
  if (ignoreClick && e.detail > 0) {
    e.preventDefault()
    e.stopPropagation()
    ignoreClick = false
  }
}
function leave() {
  motion?.rest()
  if (!swipe?.captured) swipe = null
}
function clearReaction() {
  clearTimeout(timer)
  reacting.value = false
}
function react() {
  clearTimeout(timer)
  reacting.value = true
  timer = setTimeout(clearReaction, 1600)
}
watch(() => props.dark, setLight)
watch(
  [() => props.active, () => props.motion],
  ([on, enabled]) => {
    if (on) visited.value = true
    else {
      clearReaction()
      endSweep()
    }
    motion?.configure(on, enabled)
  },
  { flush: 'post' }
)
onMounted(() => {
  motion = createMotion({
    root: scene.value,
    plate: plate.value,
    ship: ship.value,
    sailing: props.sailing,
    canvas: canvas.value,
    night: () => night.value,
    react,
    dragging: (value) => (dragging.value = value),
  })
  motion.configure(props.active, props.motion)
})
onBeforeUnmount(() => {
  endSweep()
  motion?.destroy()
  clearReaction()
})
</script>

<template>
  <section
    ref="scene"
    class="landscape"
    :class="{ sunset: contest, sailing, night, 'in-view': active, reacting, dragging }"
    :aria-label="sailing ? '远帆与灯塔' : contest ? '山谷热气球' : '海岸与橘猫'"
    @pointerdown="beginSweep"
    @pointermove="onMove"
    @pointerup="endSweep"
    @pointercancel="endSweep"
    @lostpointercapture="endSweep"
    @pointerleave="leave"
    @click.capture="preventDragClick"
    @click="motion?.tap($event)"
  >
    <div ref="plate" class="panorama">
      <template v-if="visited">
        <div
          v-for="(name, i) of scenes"
          :key="name"
          class="paint"
          :class="{ moonlit: i === 1 }"
          aria-hidden="true"
        >
          <img
            :src="base + name + '.webp'"
            :fetchpriority="night === !!i ? 'high' : 'low'"
            draggable="false"
            alt=""
          />
          <template v-if="sailing"><canvas class="sail-layer" width="780" height="490"></canvas></template>
          <template v-else-if="!contest">
            <canvas class="rail-layer" width="540" height="132"></canvas>
            <canvas class="cat-layer" width="570" height="420"></canvas>
          </template>
        </div>
      </template>
      <template v-if="!contest">
        <button
          v-for="subject in sailing ? ['sail'] : ['cat', 'train']"
          :key="subject"
          :class="subject + '-hit'"
          type="button"
          :aria-label="
            sailing
              ? '扬帆乘风，掀起浪花'
              : subject === 'cat'
                ? '让橘猫的围巾随风飘动'
                : '让列车驶向橘猫，从村庄开回'
          "
          @pointerenter="hover(subject, $event, true)"
          @pointerleave="hover(subject, $event, false)"
          @pointercancel="hover(subject, $event, false)"
          @focus="$event.target.matches(':focus-visible') && motion?.hold(subject, 'key', true)"
          @blur="motion?.hold(subject, 'key', false)"
          @click.stop="motion?.pulse(subject)"
        ></button>
      </template>
    </div>
    <button
      v-if="contest"
      ref="ship"
      class="balloon"
      type="button"
      aria-label="让热气球升空，也可以按住拖动"
      @pointerdown="motion?.beginDrag($event)"
      @pointerup="motion?.endDrag($event)"
      @pointercancel="motion?.endDrag($event)"
      @lostpointercapture="motion?.endDrag($event)"
      @click.stop="motion?.launch($event)"
      @dragstart.prevent
    >
      <span class="envelope">
        <img v-if="visited" :src="base + 'airship.webp'" alt="" draggable="false" />
        <i aria-hidden="true"></i>
      </span>
    </button>
    <canvas ref="canvas" class="air" aria-hidden="true"></canvas>
    <div class="cover-text"><slot /></div>
    <div class="sky-mode" role="group" aria-label="头图光线">
      <i aria-hidden="true"></i>
      <button aria-label="切换到日景" :aria-pressed="!night" @click="setLight(false)">
        <Sun />
      </button>
      <button aria-label="切换到夜景" :aria-pressed="night" @click="setLight(true)">
        <MoonStar />
      </button>
    </div>
  </section>
</template>
