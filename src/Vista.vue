<script setup>
import { ref, onBeforeUnmount, useId } from 'vue'
defineProps(['night'])
defineEmits(['toggle'])
const prefix = 'vista-' + useId().replace(/[^a-zA-Z0-9_-]/g, '') + '-'
const ids = Object.fromEntries(
  ['orb', 'snowcap', 'lake', 'firColor', 'fur', 'fir', 'copse', 'cloud', 'flower'].map((name) => [
    name,
    prefix + name,
  ])
)
const sky = ref(),
  flying = ref(false),
  waves = ref([])
let uid = 0,
  frame,
  hopTimer,
  flightTimer
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
function move(x, y) {
  cancelAnimationFrame(frame)
  if (reduce.matches) return
  frame = requestAnimationFrame(() => {
    sky.value?.style.setProperty('--dx', x + 'px')
    sky.value?.style.setProperty('--dy', y + 'px')
  })
}
function look(e) {
  if (e.pointerType === 'touch' || reduce.matches) return
  const r = e.currentTarget.getBoundingClientRect()
  move(((e.clientX - r.left) / r.width - 0.5) * 18, ((e.clientY - r.top) / r.height - 0.5) * 9)
}
function rest() {
  move(0, 0)
}
defineExpose({ look, rest })
const jump = ref(false)
function pet() {
  jump.value = true
  clearTimeout(hopTimer)
  hopTimer = setTimeout(() => (jump.value = false), 700)
}
function fly() {
  flying.value = true
  clearTimeout(flightTimer)
  flightTimer = setTimeout(() => (flying.value = false), 2300)
}
function splash(event) {
  if (reduce.matches) return
  const point = event.detail
    ? new DOMPoint(event.clientX, event.clientY).matrixTransform(sky.value.getScreenCTM().inverse())
    : { x: 506, y: 231 }
  waves.value = [...waves.value.slice(-4), { x: point.x, y: point.y, id: ++uid }]
}
function clearWave(id) {
  waves.value = waves.value.filter((w) => w.id !== id)
}
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  clearTimeout(hopTimer)
  clearTimeout(flightTimer)
})
</script>
<template>
  <svg
    ref="sky"
    class="vista"
    viewBox="0 0 900 280"
    xmlns="http://www.w3.org/2000/svg"
    role="group"
    aria-label="山湖风景"
  >
    <defs>
      <linearGradient :id="ids.orb" x2="0" y2="1">
        <stop stop-color="#fffdf3" />
        <stop offset="1" stop-color="#fff0c0" />
      </linearGradient>
      <linearGradient :id="ids.snowcap" x2=".2" y2="1">
        <stop stop-color="#ffac6d" />
        <stop offset="1" stop-color="#ffdfac" />
      </linearGradient>
      <linearGradient :id="ids.lake" x2="0" y2="1">
        <stop stop-color="#fff2c1" />
        <stop offset="1" stop-color="#ffb474" />
      </linearGradient>
      <linearGradient :id="ids.firColor" x2=".1" y2="1">
        <stop stop-color="#d76035" />
        <stop offset="1" stop-color="#8e4033" />
      </linearGradient>
      <linearGradient :id="ids.fur" x2=".15" y2="1">
        <stop stop-color="#ffb458" />
        <stop offset="1" stop-color="#f68132" />
      </linearGradient>
      <path
        :id="ids.fir"
        d="M0 0l-4 18 2-1-6 11 4-1-8 11 7-2-7 12 5-2-9 13 9-3-9 13 8-2-10 12 16-3-1 14h6L2 76l15 3-10-12 9 2-10-14 10 4-9-13 5 2-7-12 6 2-7-11 4 1-6-12 2 2z"
      />
      <g :id="ids.copse">
        <use :href="'#' + ids.fir" transform="translate(0 26) scale(.68)" />
        <use :href="'#' + ids.fir" x="14" />
        <use :href="'#' + ids.fir" transform="translate(32 20) scale(.8)" />
        <use :href="'#' + ids.fir" transform="translate(45 34) scale(.63)" />
      </g>
      <path :id="ids.cloud" d="M0 28q26-3 41-3 10-12 21-6 10-16 27-9 25-22 46 8 14-6 24 5l39 5z" />
      <g :id="ids.flower">
        <path d="M0 15Q-2 6 0 0" stroke="#87382d" stroke-width="1.4" />
        <path d="M0-2c-5-8-10 1-3 2-7 5 3 8 3 2 4 7 10 0 3-2 7-4-2-9-3-2" fill="#fff6c8" />
        <circle r="1.7" fill="#ff9a12" />
      </g>
    </defs>
    <g class="constellation" aria-hidden="true">
      <path
        v-for="i in 27"
        :key="i"
        fill="#fff9cd"
        d="M0 -4L1 -1 4 0 1 1 0 4 -1 1 -4 0 -1 -1Z"
        :transform="
          'translate(' +
          (285 + ((i * 139) % 550)) +
          ' ' +
          (9 + ((i * i * 31) % 97)) +
          ') scale(' +
          ((i % 3) * 0.3 + 0.42) +
          ')'
        "
        :style="{ animationDelay: -i * 0.45 + 's' }"
      />
      <path class="meteor" d="M570 0l90 -28 -86 31Z" fill="#fff2c4" />
    </g>
    <g
      role="button"
      tabindex="0"
      class="sun hotspot"
      :aria-label="night ? '切换为日景' : '切换为夜景'"
      @click="$emit('toggle')"
      @keydown.enter.prevent="$emit('toggle')"
      @keydown.space.prevent="$emit('toggle')"
    >
      <title>{{ night ? '点月亮看日出' : '点太阳看星空' }}</title>
      <circle cx="582" cy="103" r="78" fill="#fff6ca" :opacity="night ? 0.09 : 0.23" />
      <circle cx="582" cy="103" r="62" :fill="'url(#' + ids.orb + ')'" class="sunlight" />
      <path class="moon" d="M603 45a59 59 0 1 0 34 83A56 56 0 0 1 603 45" fill="#fff4d2" />
    </g>
    <g class="scenery">
      <g class="sky-depth">
        <g fill="#fff8e5">
          <g class="cloud far">
            <use :href="'#' + ids.cloud" transform="translate(153 50) scale(.97)" />
            <use :href="'#' + ids.cloud" transform="translate(584 59) scale(.76)" />
          </g>
          <g class="cloud">
            <use :href="'#' + ids.cloud" transform="translate(700 12) scale(.7)" />
            <use :href="'#' + ids.cloud" transform="translate(308 83) scale(.69)" />
            <use :href="'#' + ids.cloud" transform="translate(483 78) scale(.54)" />
          </g>
          <path d="M257 84h46l24 2h-50zm378 5h61l-15 2h-67zM489 98h73l-34 2h-49z" />
        </g>
        <g class="float-zone" transform="translate(334,27)">
          <g
            class="flight hotspot"
            role="button"
            tabindex="0"
            aria-label="放飞热气球"
            :class="{ flying }"
            @click="fly"
            @keydown.enter.prevent="fly"
            @keydown.space.prevent="fly"
          >
            <title>点一下，放飞热气球</title>
            <g class="balloon">
              <rect x="-7" y="-9" width="66" height="75" fill="transparent" />
              <path d="M6 13C11-6 41-5 46 13 51 27 38 37 31 46H21C14 36 2 28 6 13" fill="#ff7441" />
              <path d="M24 0Q1 9 23 46h2Q14 12 24 0m4 0q23 9 1 46h-2Q38 12 28 0" fill="#fff3d4" />
              <path d="m21 46 2 6h6l2-6" stroke="#a55632" fill="none" />
              <path d="M22 51h8l-1 6h-6z" fill="#b14f38" />
            </g>
          </g>
        </g>
        <g stroke="#b06344" stroke-linecap="round" stroke-width="2" fill="none">
          <path class="bird" d="M425 66q7-1 11 5 2-8 10-9M459 49q8 0 12 6 2-8 11-9M485 67q6 0 8 4 2-5 8-6" />
        </g>
      </g>
      <g class="mountains">
        <path
          fill="#ffdaa8"
          d="M0 145l110-17 42-20 23 5 37-10 12 4 60 20 54-13 10-5 31 11 59 11 54 10 26-8 36 5 32-12 42-6 33-18 22 4 31-10 46 17 40-16 23-13 36 8 41-14v170H0Z"
        />
        <path
          fill="#ffc28b"
          d="m0 197 158-49 63-12 10-8 50-6 86 28 80-30 36 14 72 19 29-16 81-14 20-10 38 11 53-2 44-25 80-10v145H0Z"
        />
        <path :fill="'url(#' + ids.snowcap + ')'" d="M176 192l114-33 40-12 39-15 42-28 6-1 13 1 39 25 65 27 76 20v39H176Z" />
        <path
          fill="#fff3d0"
          d="m318 152 51-20 42-28 6-1 13 1 39 25 46 20-60-17 18 10-44-22 8 11-16-12-13 17 6-21-25 21 6-11-44 22 21-15z"
        />
        <path
          fill="#ffa268"
          opacity=".5"
          d="M422 125l20 17 65 18-56-20 15 3-31-15 10 11zm-22 6-24 13-10 12 17-7z"
        />
        <path fill="#fff3cf" d="M272 155h66l28 3h-82zm146 1 56 1-25 3-48-1zM521 149h63l-15 2h-73Z" />
        <path
          fill="#ffae75"
          d="m240 194 104-22 40-3 41 5 45 7 69-6 37-12 25-4 76-19 77-6 36-18 63 2 47-21v106H240z"
        />
        <path
          fill="#ff9056"
          d="m97 224 52-73 101-9 40 9 28 7 39 13 70 16 52 6 35-2 87-22 70-13 52-17 57 2 120-32v114z"
        />
      </g>
      <path :fill="'url(#' + ids.lake + ')'" d="M126 195h723v85H126z" />
      <path
        fill="#fffbcd"
        class="shine"
        d="M516 197h124l-110 3 90 3-70 2 61 3-38 2 47 3-72 4 64 3-41 2 67 2-84 1 51 5-64-5 27-3-15-2 26-2-42-2 50-4-48-4 17-2-30-3 22-1-55-3z"
      />
      <path
        stroke="#fffbdd"
        stroke-width="2"
        stroke-linecap="round"
        fill="none"
        class="shine delayed"
        d="M370 204h54m16 6h65m18 22h55m-111 9h82m-22 6h64m-66 16h30m35-4h47m-38-19h18m-14-38h83m-342 12h70"
      />
      <g transform="translate(473 214)">
        <g class="boat">
          <path d="M-12 0h26l-4 4H-7z" fill="#ba5b37" />
          <path d="M1-26v24H-9z" fill="#fffdf5" />
          <path d="M3-22v20h10z" fill="#fc8d47" />
          <path d="M-15 6h22m-7 3h14" stroke="#fffcdb" stroke-width="1.6" stroke-linecap="round" />
        </g>
      </g>
      <g v-for="w in waves" :key="w.id" :transform="'translate(' + w.x + ' ' + w.y + ')'">
        <g class="ripple" fill="none" stroke="#fffbee" @animationend.self="clearWave(w.id)">
          <ellipse rx="43" ry="9" stroke-width="2.5" />
          <ellipse rx="27" ry="5" stroke-width="2" />
        </g>
        <path class="fish" fill="#dd6235" d="M-8 0Q0 -9 9 0Q0 8 -8 0L-14 5V-6Z" />
      </g>
      <path
        class="hotspot water"
        role="button"
        tabindex="0"
        aria-label="轻点湖面"
        @click="splash"
        @keydown.enter.prevent="splash"
        @keydown.space.prevent="splash"
        d="M349 195H618L565 280H298Z"
        fill="transparent"
      >
        <title>点湖面，找小鱼</title>
      </path>
      <g fill="#f37842">
        <use :href="'#' + ids.copse" transform="translate(227 150) scale(.5)" />
        <use :href="'#' + ids.copse" transform="translate(256 166) scale(.35)" />
        <use :href="'#' + ids.copse" transform="translate(276 174) scale(.29)" />
        <path d="M63 242v-88l120 6 64 28 48 6 47 11 59 8-84 9 17 17z" />
        <path d="m601 201 74-20 73-32 55-6 97-39v106z" />
        <use :href="'#' + ids.copse" transform="translate(651 157) scale(.33)" />
        <use :href="'#' + ids.copse" transform="translate(676 144) scale(.44)" />
        <use :href="'#' + ids.copse" transform="translate(739 89) scale(.8)" />
      </g>
      <g :fill="'url(#' + ids.firColor + ')'">
        <path d="M90 280v-80l112-3 45 12 42 6 78 21 94 7-95 11-52 26z" />
        <use :href="'#' + ids.copse" transform="translate(149 99) scale(1.3)" />
        <use :href="'#' + ids.copse" transform="translate(208 143) scale(.95)" />
        <use :href="'#' + ids.copse" transform="translate(266 176) scale(.63)" />
        <use :href="'#' + ids.copse" transform="translate(303 188) scale(.5)" />
        <use :href="'#' + ids.copse" transform="translate(790 21) scale(1.99)" />
        <use :href="'#' + ids.copse" transform="translate(848 -51) scale(2.88)" />
        <use :href="'#' + ids.copse" transform="translate(758 125) scale(.94)" />
        <path d="m635 231 60-29 44-4 77-38 84-35v155H659z" />
      </g>
      <path fill="#a03d27" d="m596 280 75-45 115-46 69-6 45-20v117z" />
      <path fill="#f79838" d="m580 280 37-26 9-11 43-12 17-9 95-9 21-10 98-32v109Z" />
      <path fill="#ffce62" d="m586 274 39-35 56-14 29-9 52 1 44-19 22 2-53 23-65 3-32 14-41 4-24 24z" />
      <path fill="#bd4926" d="m620 280 19-20 32-12 64 4 48-13 45-27 72-11v79z" />
      <path fill="#f9742c" d="m636 280 38-26 25 6 60-12 63-18 44-16-35 30-65 20-18 16z" />
      <g fill="#ffd05a">
        <circle
          v-for="i in 35"
          :key="i"
          :cx="628 + ((i * 97) % 266)"
          :cy="253 - ((i * 97) % 266) * 0.18 + ((i * 37) % 42)"
          :r="1 + (i % 4) * 0.55"
        />
      </g>
      <g fill="#ffa740">
        <path d="M769 239q-2-49 18-59l-8 30q16-31 37-28-3 17-28 29 16-9 26-3z" />
        <path d="M590 280q-1-30 6-40l4 20q6-24 22-32l-8 23q10-10 22-11l-17 23 24-6-13 23z" />
      </g>
      <g fill="#962f25"><path d="M807 280q13-28 31-26l-8 11q10-28 37-34l-12 22q15-17 45-20v47z" /></g>
      <use :href="'#' + ids.flower" x="632" y="235" />
      <use :href="'#' + ids.flower" x="648" y="242" />
      <use :href="'#' + ids.flower" x="801" y="220" />
      <use :href="'#' + ids.flower" transform="translate(824 205) rotate(25) scale(1.4)" />
      <use :href="'#' + ids.flower" x="849" y="214" />
      <use :href="'#' + ids.flower" transform="translate(662 230) scale(.7)" />
      <ellipse cx="721" cy="227" rx="51" ry="7" fill="#bd4822" opacity=".6" />
    </g>
    <g
      class="kitty hotspot"
      role="button"
      tabindex="0"
      aria-label="摸摸小猫"
      @click="pet"
      @keydown.enter.prevent="pet"
      @keydown.space.prevent="pet"
      :class="{ hop: jump }"
      @animationend.self="jump = false"
    >
      <title>摸摸小猫</title>
      <ellipse cx="718" cy="171" rx="51" ry="58" fill="transparent" />
      <g class="cat-tail" fill="none" stroke-width="16" stroke-linecap="round">
        <path d="M740 218q18 14 43 12t33 16q4 13 19 5" stroke="#c75628" stroke-width="19" />
        <path d="M740 218q18 14 43 12t33 16q4 13 19 5" stroke="#ff9939" />
        <path d="M816 246q4 13 19 5" stroke="#fff1ce" />
        <path d="m771 224-1 12m20-11-1 10m18 0-5 8" stroke="#df5821" stroke-width="6" />
      </g>
      <path
        d="M694 168q-11 19-8 42l-6 5q-6 12 7 12h56c12 0 17-15 12-29-3-8-11-20-18-31z"
        stroke="#bb4d27"
        stroke-width="2.3"
        :fill="'url(#' + ids.fur + ')'"
      />
      <path d="M694 173q-10 16-7 39l-6 5q-5 8 6 9h18q-4-10-4-22t-7-31" fill="#fff5d9" />
      <path
        d="M715 224q-9-2 0-7-6-16 7-20"
        stroke="#d46121"
        stroke-width="2.5"
        fill="none"
        stroke-linecap="round"
      />
      <path d="M747 185q-20 3-17 6t22 2zm7 14q-17 1-16 5t18 4z" fill="#e46123" />
      <g class="cat-face">
        <path
          d="M676 128q-3-16 0-26c3-8 20 8 24 11q11-3 23-1c8-5 22-18 25-14q3 4-1 31 13 24-10 39-25 12-56 0c-9-5-12-11-13-19l-4-2 6-5q0-8 6-14"
          :fill="'url(#' + ids.fur + ')'"
          stroke="#b74926"
          stroke-linejoin="round"
          stroke-width="2.4"
        />
        <path d="M678 125q-1-17 1-18l12 9zM730 115l15-12-2 20z" fill="#ed7741" />
        <path
          d="M700 113l9 15q4 2 1-16zm15-1 4 12 5-12zm32 17-17 9q-1 3 20-1zm3 14-13 4q-4 3 12 4z"
          fill="#eb6424"
        />
        <path d="M676 128q-5 6-5 15l-5 4 4 2q2 19 26 20l14-6q-28-5-34-35" fill="#fff4d7" />
        <g class="gaze">
          <ellipse class="eye" cx="681" cy="139" rx="3.2" ry="5.4" fill="#452e29" />
          <circle cx="680" cy="137" r="1.15" fill="#fff" />
        </g>
        <ellipse cx="690" cy="149" rx="5.5" ry="3" fill="#ff8d63" />
        <path d="m669 146-4 1 3 3" fill="#542823" />
        <path
          d="M679 151l-14 2m15 1-11 5"
          fill="none"
          stroke="#914325"
          stroke-width="1.3"
          stroke-linecap="round"
        />
      </g>
      <path class="scarf" d="M737 167q25-1 42-17 15-13 42-6l-11 4 8 5q-21-6-36 9t-47 13z" fill="#e3432a" />
      <path d="M683 166q29 8 57-4l5 11q-28 15-62 3z" fill="#fc5031" stroke="#bf391e" stroke-width="2" />
      <path d="M686 171q26 6 52-3" stroke="#ffad68" stroke-width="2" fill="none" />
      <circle cx="743" cy="168" r="7" fill="#df3d26" />
    </g>
    <path v-if="jump" class="love" d="M696 83C670 67 693 59 696 69 703 58 721 71 696 83" fill="#ff5434" />
    <path
      v-for="i in 5"
      :key="i"
      class="leaf"
      d="M0 0q11-3 14-9Q4-11 0 0"
      :style="{ '--start': i * 97 + 346 + 'px', '--delay': -i * 3.9 + 's' }"
    />
  </svg>
</template>
<style scoped>
.vista {
  height: 100%;
  position: absolute;
  right: 0;
  bottom: 0;
  width: auto;
  overflow: visible;
  pointer-events: none;
  mask-image: linear-gradient(to right, transparent 15%, #000 43%);
}
@media (max-width: 580px) {
  .float-zone {
    transform: translate(708px, 6px) scale(1.15);
  }
  .vista {
    mask-image: linear-gradient(to right, transparent 5%, #000 28%);
  }
}
.scenery {
  transition: filter 0.65s;
}
.twilight .scenery {
  filter: hue-rotate(201deg) saturate(0.69) brightness(0.78);
}
.hotspot {
  pointer-events: visiblePainted;
  cursor: pointer;
  outline: none;
}
.hotspot:focus-visible {
  outline: 2px dashed #fc7837;
  outline-offset: 3px;
}
.sky-depth,
.mountains,
.gaze,
.sun {
  transition: translate 0.6s cubic-bezier(0.2, 0.75, 0.25, 1);
}
.sky-depth {
  translate: var(--dx, 0px) var(--dy, 0px);
}
.mountains {
  translate: calc(var(--dx, 0px) * 0.38) calc(var(--dy, 0px) * 0.26);
}
.gaze {
  translate: calc(var(--dx, 0px) * 0.3) calc(var(--dy, 0px) * 0.4);
}
.sun {
  translate: calc(var(--dx, 0px) * 0.24) 0;
}
.sunlight,
.moon,
.constellation {
  transition:
    opacity 0.55s,
    transform 0.6s var(--ease);
  transform-origin: 582px 103px;
}
.moon,
.twilight .sunlight,
.constellation {
  opacity: 0;
}
.moon,
.twilight .sunlight {
  transform: translateY(65px) scale(0.55);
}
.twilight .moon,
.twilight .constellation {
  opacity: 1;
  transform: none;
}
.constellation path {
  animation: twinkle 2.8s infinite alternate ease-in-out;
}
.constellation .meteor {
  animation: streak 8s infinite;
  opacity: 0;
}
.sun:hover .sunlight,
.twilight .sun:hover .moon {
  scale: 1.05;
  transform-origin: 582px 103px;
}
.flight:hover .balloon,
.kitty:hover {
  filter: drop-shadow(0 3px 6px #ffad5d99);
}
.flight.flying {
  animation: lift 2.25s var(--ease) both;
}
.ripple {
  animation: rings 0.98s ease-out forwards;
}
.fish {
  animation: leap 0.76s linear forwards;
}
@keyframes lift {
  0%,
  100% {
    transform: none;
  }
  38% {
    transform: translate(57px, -130px) rotate(14deg);
  }
  39% {
    opacity: 0;
  }
  40% {
    transform: translate(-46px, 70px);
    opacity: 0;
  }
  65% {
    opacity: 1;
  }
  85% {
    transform: translate(4px, -8px);
  }
}
@keyframes rings {
  0% {
    transform: scale(0.12);
    opacity: 1;
  }
  100% {
    transform: scale(1.4);
    opacity: 0;
  }
}
@keyframes leap {
  0% {
    opacity: 0;
    transform: translate(-14px, 4px) rotate(-50deg);
  }
  16% {
    opacity: 1;
    transform: translate(-9px, -16px) rotate(-37deg);
  }
  46% {
    opacity: 1;
    transform: translate(3px, -25px) rotate(0);
  }
  85% {
    opacity: 1;
    transform: translate(16px, 0) rotate(61deg);
  }
  86%,
  100% {
    opacity: 0;
    transform: translate(16px, 4px);
  }
}
@keyframes twinkle {
  from {
    opacity: 0.22;
  }
  to {
    opacity: 1;
  }
}
@keyframes streak {
  0%,
  79% {
    opacity: 0;
    transform: translate(175px, -30px);
  }
  83% {
    opacity: 0.85;
  }
  93%,
  100% {
    opacity: 0;
    transform: translate(-159px, 109px);
  }
}
.cloud {
  animation: drift 26s ease-in-out infinite alternate;
}
.far {
  animation-direction: alternate-reverse;
  animation-duration: 39s;
}
.balloon {
  animation: bob 6s ease-in-out infinite;
  transform-origin: 26px 18px;
}
.bird {
  animation: drift 16s ease-in-out infinite alternate-reverse;
}
.shine {
  animation: glimmer 5s ease-in-out infinite alternate;
}
.delayed {
  animation-delay: -4s;
}
.boat {
  animation: sail 21s ease-in-out infinite alternate;
}
.kitty,
.cat-face,
.cat-tail,
.scarf,
.eye,
.love {
  transform-box: fill-box;
}
.kitty {
  pointer-events: auto;
  cursor: pointer;
  transform-origin: center bottom;
}
.cat-face {
  animation: look 6s ease-in-out infinite;
  transform-origin: center 90%;
}
.eye {
  animation: blink 5.3s infinite;
  transform-origin: center;
}
.cat-tail {
  animation: swish 3.6s ease-in-out infinite alternate;
  transform-origin: 4% 20%;
}
.scarf {
  animation: wave 2s ease-in-out infinite alternate;
  transform-origin: left bottom;
}
.hop {
  animation: hop 0.62s ease;
}
.love {
  animation: love 0.62s ease both;
}
.leaf {
  animation: float 15s linear var(--delay) infinite;
  fill: #ff8436;
}
@keyframes drift {
  from {
    transform: translateX(-32px);
  }
  to {
    transform: translateX(40px);
  }
}
@keyframes bob {
  50% {
    transform: translate(7px, 10px) rotate(6deg);
  }
}
@keyframes sail {
  from {
    transform: translateX(-34px);
  }
  to {
    transform: translateX(55px);
  }
}
@keyframes glimmer {
  to {
    opacity: 0.33;
    transform: translateX(9px);
  }
}
@keyframes blink {
  0%,
  45%,
  49%,
  100% {
    transform: scaleY(1);
  }
  47% {
    transform: scaleY(0.04);
  }
}
@keyframes look {
  0%,
  56%,
  100% {
    transform: rotate(0);
  }
  34%,
  44% {
    transform: rotate(-6deg) translateY(-3px);
  }
  74% {
    transform: translateY(2px);
  }
}
@keyframes swish {
  from {
    transform: rotate(-3deg);
  }
  to {
    transform: rotate(-17deg);
  }
}
@keyframes wave {
  from {
    transform: rotate(5deg);
  }
  to {
    transform: rotate(-6deg) scaleX(0.93);
  }
}
@keyframes hop {
  15% {
    transform: scale(1.07, 0.91);
  }
  48% {
    transform: translateY(-18px) scale(0.96, 1.07);
  }
  78% {
    transform: scale(1.05, 0.94);
  }
}
@keyframes love {
  from {
    opacity: 0;
    transform: scale(0.3);
  }
  50% {
    opacity: 1;
  }
  to {
    opacity: 0;
    transform: translateY(-32px);
  }
}
@keyframes float {
  0% {
    opacity: 0;
    transform: translate(var(--start), -5px);
  }
  9%,
  76% {
    opacity: 0.8;
  }
  40% {
    transform: translate(calc(var(--start) - 64px), 113px) rotate(200deg);
  }
  to {
    opacity: 0;
    transform: translate(calc(var(--start) - 136px), 239px) rotate(490deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .vista * {
    animation: none !important;
  }
  .leaf,
  .love {
    display: none;
  }
  .ripple,
  .fish {
    display: none;
  }
}
</style>
