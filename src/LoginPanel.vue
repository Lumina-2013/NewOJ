<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ArrowRight,
  ChevronDown,
  CircleAlert,
  Eye,
  EyeOff,
  IdCard,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  ShieldAlert,
  X,
} from 'lucide-vue-next'
import { bridge, needsBridge } from './session'
import { verifyMaxPassword } from './maxMode'

const props = defineProps({ login: { type: Function, required: true }, busy: Boolean, error: String })
const emit = defineEmits(['close', 'edit'])
const form = ref(null)
const account = ref(null)
const password = ref(null)
const developer = ref(null)
const expanded = ref(false)
const visible = ref(false)
const caps = ref(false)
const checking = ref(false)
const issue = ref('')
const locked = computed(() => props.busy || checking.value)
const problem = computed(() => issue.value || props.error)

function edit() {
  issue.value = ''
  if (props.error) emit('edit')
}
function conceal() {
  visible.value = caps.value = false
}
function wipeFields() {
  conceal()
  if (password.value) password.value.value = ''
  if (developer.value) developer.value.value = ''
}
onMounted(() => window.addEventListener('blur', conceal))
onBeforeUnmount(() => {
  window.removeEventListener('blur', conceal)
  wipeFields()
})
function checkCaps(event) {
  caps.value = event.getModifierState('CapsLock')
}
async function toggleOptions() {
  if (locked.value) return
  if (developer.value) developer.value.value = ''
  expanded.value = !expanded.value
  issue.value = ''
  if (expanded.value) {
    await nextTick()
    developer.value?.focus()
  }
}

async function submit() {
  if (locked.value) return
  edit()
  conceal()
  const user = account.value.value.trim()
  if (!user) {
    issue.value = '请输入学号。'
    account.value.focus()
    return
  }

  // Keep both secrets out of reactive state. The optional input is outside
  // the school form and can never become part of its submission.
  const enableMax = Boolean(developer.value?.value)
  if (enableMax) {
    checking.value = true
    try {
      if (!(await verifyMaxPassword(developer.value.value))) {
        issue.value = '开发者密码不正确。请重试，或留空后普通登录。'
      }
    } catch {
      issue.value = '当前环境无法在本机验证。收起开发者选项即可普通登录。'
    } finally {
      checking.value = false
      if (developer.value) developer.value.value = ''
    }
    if (!form.value) return
    if (issue.value) {
      await nextTick()
      developer.value?.focus()
      return
    }
  }
  const pending = props.login({ user, password: password.value.value }, enableMax)
  wipeFields()
  await pending
  await nextTick()
  if (props.error) password.value?.focus()
}
</script>

<template>
  <div class="login-panel" :aria-busy="locked" @input="edit">
    <div class="login-scene">
      <img src="/airship.webp" alt="" draggable="false" />
      <div class="login-heading">登录 LBOJ</div>
      <div class="login-caption">同步比赛作业和评测记录</div>
      <button
        class="icon close-login"
        type="button"
        aria-label="关闭登录"
        :disabled="busy"
        @click="emit('close')"
      >
        <X />
      </button>
    </div>
    <div class="login-content">
      <div v-if="needsBridge" class="connection">
        在电脑上运行 <b>connect-pages.cmd</b> 并保持窗口开启。
        <a href="https://github.com/Lumina-2013/NewOJ#readme" target="_blank" rel="noopener noreferrer"
          >查看连接说明</a
        >
      </div>
      <div v-else-if="bridge.startsWith('https:')" class="connection">连接服务 {{ bridge }}</div>
      <form id="school-access" ref="form" method="post" @submit.prevent="submit">
        <label for="school-account">学号</label>
        <div class="field">
          <IdCard />
          <input
            id="school-account"
            ref="account"
            name="username"
            autocomplete="username"
            placeholder="输入 LBOJ 学号"
            required
            maxlength="100"
            :disabled="locked"
            spellcheck="false"
            autocapitalize="none"
          />
        </div>
        <div class="label-row">
          <label for="school-password">密码</label>
          <span v-if="caps" role="status">大写锁定已开启</span>
        </div>
        <div class="field">
          <LockKeyhole />
          <input
            id="school-password"
            ref="password"
            :type="visible ? 'text' : 'password'"
            name="password"
            autocomplete="current-password"
            required
            maxlength="200"
            :disabled="locked"
            placeholder="输入学校密码"
            spellcheck="false"
            autocapitalize="none"
            @keydown="checkCaps"
            @keyup="checkCaps"
            @blur="caps = false"
          />
          <button
            class="icon reveal-password"
            type="button"
            :aria-label="visible ? '隐藏密码' : '显示密码'"
            :aria-pressed="visible"
            :disabled="locked"
            @mousedown.prevent
            @click="visible = !visible"
          >
            <EyeOff v-if="visible" /><Eye v-else />
          </button>
        </div>
      </form>
      <button
        type="button"
        class="options-toggle"
        :aria-expanded="expanded"
        aria-controls="developer-options"
        :disabled="locked"
        @click="toggleOptions"
      >
        <ChevronDown /> 开发者选项
      </button>
      <div id="developer-options" :hidden="!expanded">
        <template v-if="expanded">
          <div class="field">
            <KeyRound />
            <input
              ref="developer"
              type="password"
              aria-label="开发者密码（选填）"
              autocomplete="off"
              data-1p-ignore
              data-lpignore="true"
              placeholder="开发者密码（选填）"
              maxlength="128"
              :disabled="locked"
              aria-describedby="local-only"
              @keydown.enter.prevent="!$event.isComposing && form.requestSubmit()"
            />
          </div>
          <div id="local-only">仅在本机验证。此账号开启 Max 后，下次登录可留空。</div>
        </template>
      </div>
      <div class="login-error" v-if="problem" role="alert"><CircleAlert />{{ problem }}</div>
      <button class="primary sign-in-button" form="school-access" type="submit" :disabled="locked">
        <LoaderCircle class="spin" v-if="locked" />
        {{ checking ? '本机验证中…' : busy ? '正在登录…' : '登录并同步作业' }}
        <ArrowRight v-if="!locked" />
      </button>
      <div class="network-notice">
        <ShieldAlert />
        <span>学校使用未加密的 HTTP 连接。请在可信网络登录，避免使用与其他网站相同的密码。</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-panel {
  --inset: clamp(20px, 6vw, 30px);
  --scene: url('/valley.webp');
  --sky: #fff2dd;
  --title: #3c281f;
  --caption: #694b3b;
  color: var(--ink);
}
.dark .login-panel {
  --scene: url('/aurora.webp');
  --sky: #111e37;
  --title: #fff;
  --caption: #d5e4ff;
}
.login-scene {
  padding: 0 var(--inset);
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  height: clamp(112px, 30vw, 137px);
  background:
    linear-gradient(
      90deg,
      var(--sky) 2%,
      color-mix(in srgb, var(--sky) 81%, transparent) 29%,
      transparent 69%
    ),
    var(--scene) 53% 44% / cover;
  overflow: hidden;
}
.login-scene img {
  position: absolute;
  height: 77%;
  width: auto;
  left: 66%;
  top: 10%;
  animation: drift 7s ease-in-out infinite;
  pointer-events: none;
}
@keyframes drift {
  0%,
  100% {
    transform: translate(0, 2px) rotate(-3deg);
  }
  50% {
    transform: translate(2px, -4px) rotate(3deg);
  }
}
.login-heading {
  font-size: 26px;
  font-weight: 760;
  color: var(--title);
  letter-spacing: -0.4px;
}
.login-caption {
  color: var(--caption);
  font-size: 13px;
  margin-top: 4px;
}
button.close-login {
  position: absolute;
  top: 12px;
  right: 12px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--surface) 80%, transparent);
  color: var(--ink);
  backdrop-filter: blur(6px);
  width: 30px;
  height: 30px;
}
button.close-login:hover:not(:disabled) {
  background: var(--surface);
}
.login-content {
  padding: 22px var(--inset) 24px;
}
.login-content label {
  font-size: 14px;
  font-weight: 620;
}
.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 17px;
}
.label-row span {
  color: var(--accent);
  font-size: 12px;
}
.field {
  margin-top: 7px;
  display: flex;
  align-items: center;
  border-radius: 11px;
  padding: 0 8px 0 14px;
  gap: 11px;
  border: 1px solid color-mix(in srgb, var(--rule) 84%, var(--muted));
  background: var(--surface);
  color: var(--muted);
  transition:
    box-shadow 0.18s,
    border-color 0.18s,
    color 0.18s;
}
.field:focus-within {
  color: var(--accent);
  border-color: var(--brand);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--brand) 13%, transparent);
}
.field input:not([type='checkbox']) {
  background: transparent;
  color: var(--ink);
  min-width: 0;
  flex: 1;
  height: 44px;
  border: 0;
  outline: none;
  padding: 0;
  font-size: 15px;
}
.field input::placeholder {
  color: var(--dim);
  font-size: 14px;
}
.field input::-ms-reveal {
  display: none;
}
.options-toggle {
  margin: 9px -4px;
  height: 34px;
  padding: 0 4px;
  gap: 5px;
  font-size: 13px;
  color: var(--muted);
}
.options-toggle svg {
  width: 15px;
  height: 15px;
  transform: rotate(-90deg);
  transition: transform 0.25s var(--ease);
}
.options-toggle[aria-expanded='true'] svg {
  transform: none;
}
#developer-options:not([hidden]) {
  animation: unfold 0.24s var(--ease);
  margin: -5px 0 17px;
}
#local-only {
  margin-top: 7px;
  color: var(--muted);
  font-size: 12px;
}
@keyframes unfold {
  from {
    opacity: 0;
    transform: translateY(-5px);
  }
}
.login-error,
.connection,
.network-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--muted);
}
.login-error {
  color: var(--rose);
  margin-bottom: 12px;
  overflow-wrap: anywhere;
}
.connection {
  display: block;
  margin-bottom: 16px;
  overflow-wrap: anywhere;
}
.connection a {
  color: var(--blue);
}
button.sign-in-button {
  min-height: 45px;
  border-radius: 11px;
  width: 100%;
  font-size: 15px;
  gap: 10px;
}
.sign-in-button:hover:not(:disabled) svg {
  transform: translateX(3px);
}
.network-notice {
  margin-top: 17px;
  font-size: 12px;
}
.network-notice svg,
.login-error svg {
  width: 16px;
  height: 16px;
  margin-top: 2px;
}
@media (max-height: 580px) {
  .login-scene {
    height: 86px;
  }
  .login-content {
    padding-block: 14px;
  }
  .network-notice,
  .label-row {
    margin-top: 10px;
  }
}
</style>
