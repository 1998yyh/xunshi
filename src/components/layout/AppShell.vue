<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { NButton } from 'naive-ui'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '../../composables/useAuth'
import { useAssistant } from '../../composables/useAssistant'
import UiIcon from '../ui/UiIcon.vue'
import AssistantWidget from '../assistant/AssistantWidget.vue'
const auth = useAuth()
const assistant = useAssistant()
const router = useRouter()
const route = useRoute()
const logoutError = shallowRef('')
const bindingSummary = computed(() => {
  if (assistant.boundAgent.value) return assistant.boundAgent.value.name
  if (assistant.bindingState.value === 'unavailable') return '不可用'
  if (assistant.boundAgentId.value) return '已配置'
  return '未绑定'
})
async function logout() { try { await auth.logout(); await router.push('/signals') } catch (error) { logoutError.value = error instanceof Error ? error.message : '退出失败，请重试' } }
</script>
<template>
  <div class="app-shell">
    <aside class="sidebar">
      <router-link
        to="/signals"
        class="brand"
      >
        <span class="brand-symbol">循</span><span>循势<small>STOCK WORKSPACE</small></span>
      </router-link>
      <p class="nav-label">
        我的工作台
      </p>
      <nav aria-label="主导航">
        <router-link to="/signals">
          <UiIcon name="signals" /><span>信号筛选</span>
        </router-link>
        <router-link to="/lookup">
          <UiIcon name="search" /><span>个股查询</span>
        </router-link>
        <router-link to="/watchlist">
          <UiIcon name="pool" /><span>我的观察池</span>
        </router-link>
      </nav>
      <div class="sidebar-note">
        <span class="status-dot" />关注信号，保持节奏<p>从筛选到跟踪，让每一次观察都有记录。</p>
      </div>
      <button
        v-if="auth.state.user && assistant.canUse.value"
        type="button"
        class="sidebar-settings-btn"
        aria-label="打开设置"
        @click="assistant.openSettings"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle
            cx="12"
            cy="12"
            r="3"
          />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
        <span class="settings-btn-label">设置</span>
        <span
          class="settings-btn-state"
          :class="{ 'settings-btn-warn': assistant.bindingState.value === 'unavailable' }"
        >{{ bindingSummary }}</span>
      </button>
      <div class="account-box">
        <p
          v-if="logoutError || auth.state.error"
          role="alert"
        >
          {{ logoutError || auth.state.error }}
        </p>
        <template v-if="auth.state.user">
          <span class="avatar">{{ auth.state.user.username.slice(0, 1).toUpperCase() }}</span><div class="account-name">
            <strong>{{ auth.state.user.username }}</strong><small>个人工作台</small>
          </div><NButton
            v-if="assistant.canUse.value"
            text
            class="text-button mobile-settings-btn"
            @click="assistant.openSettings"
          >
            设置
          </NButton><NButton
            text
            class="text-button"
            @click="logout"
          >
            退出
          </NButton>
        </template>
        <template v-else>
          <span class="avatar">访</span><div class="account-name">
            <strong>访客模式</strong><small>登录同步个人观察池</small>
          </div><router-link
            :to="{ path: '/login', query: { redirect: route.fullPath } }"
            class="text-button"
          >
            登录
          </router-link>
        </template>
      </div>
    </aside>
    <div class="workspace">
      <div class="topbar">
        <span>工作台 <span class="breadcrumb-divider">/</span> <strong>{{ route.meta.title }}</strong></span><span class="data-source">信号数据 · 新浪财经</span>
      </div>
      <div
        v-if="auth.state.expired"
        class="session-banner"
        role="status"
      >
        登录已过期，重新登录后可继续管理观察池。<router-link :to="{ path: '/login', query: { redirect: route.fullPath } }">
          重新登录 →
        </router-link>
      </div>
      <main class="main-content">
        <slot />
      </main>
      <footer class="app-footer">
        信号用于辅助观察，不构成投资建议。 · 以实际交易与数据更新时间为准
      </footer>
    </div>
    <AssistantWidget v-if="route.path !== '/login'" />
  </div>
</template>

<style scoped>
.sidebar-settings-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-top: 14px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: #46536a;
  font-size: 12px;
  font-weight: 550;
  text-align: left;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.sidebar-settings-btn:hover {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
}

.settings-btn-label {
  flex-shrink: 0;
}

.settings-btn-state {
  margin-left: auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
}

.settings-btn-warn {
  color: #8c5a2f;
}

.mobile-settings-btn {
  display: none;
}

@media (max-width: 800px) {
  .sidebar-settings-btn {
    display: none;
  }

  .mobile-settings-btn {
    display: inline-flex;
    margin-right: 10px;
  }
}
</style>
