<script setup>
import { portraits, portrait } from './portraits'
import { Check } from 'lucide-vue-next'
const model = defineModel({ type: String, default: 'tangerine' })
</script>
<template>
  <section class="portraits" aria-label="头像">
    <div class="portrait-caption">
      头像 <span>{{ portraits.find(([id]) => id === model)?.[1] }}</span>
    </div>
    <div class="portrait-options">
      <button
        v-for="[id, name] in portraits"
        type="button"
        :key="id"
        :aria-pressed="model === id"
        :aria-label="name"
        @click="model = id"
      >
        <img :src="portrait(id)" draggable="false" alt="" />
        <i v-if="model === id"><Check /></i>
      </button>
    </div>
  </section>
</template>
<style scoped>
.portraits {
  margin: 18px 0 4px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--rule);
  container-type: inline-size;
}
.portrait-caption {
  font-size: 14px;
  font-weight: 560;
  color: var(--body);
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.portrait-caption span {
  font-size: 12px;
  font-weight: 450;
  color: var(--muted);
}
.portrait-options {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: clamp(6px, 2cqi, 12px);
  padding: 2px 3px;
}
.app .portrait-options button {
  width: 100%;
  max-width: 56px;
  height: auto;
  min-height: 0;
  aspect-ratio: 1;
  border-radius: 100%;
  background: none;
  position: relative;
  padding: 2px;
  border: 0;
  display: block;
  transition:
    box-shadow 0.24s,
    transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1.26);
}
.app .portrait-options button:hover {
  background: var(--soft);
  transform: translateY(-3px) rotate(-5deg);
}
.app .portrait-options button:active {
  transform: scale(0.96);
}
.app .portrait-options button[aria-pressed='true'] {
  box-shadow: 0 0 0 2px var(--brand);
}
.app .portrait-options img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
}
.portrait-options i {
  position: absolute;
  bottom: -2px;
  right: -2px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--brand);
  box-shadow: 0 0 0 2px var(--surface);
}
.app .portrait-options svg.lucide {
  width: 11px;
  height: 11px;
  color: #fff;
  stroke-width: 3;
}
@container (max-width:352px) {
  .portrait-options {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    row-gap: 12px;
  }
  .app .portrait-options button {
    justify-self: center;
  }
}
</style>
