import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

const agentProxyPaths = ['/api/agents', '/api/agent/v2', '/api/conversations', '/api/stock-research/conversations']

function isLocalUrl(value: string): boolean {
  try {
    return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(value).hostname)
  } catch {
    return false
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.API_PROXY_TARGET || 'http://127.0.0.1:3000'
  const useAgentProxy = Boolean(env.AGENT_API_PROXY_TARGET) || (mode !== 'online' && isLocalUrl(apiTarget))
  const agentApiTarget = env.AGENT_API_PROXY_TARGET || 'http://127.0.0.1:3001'
  return {
    base: env.VITE_BASE_PATH || '/',
    plugins: [vue()],
    server: {
      host: '127.0.0.1',
      port: 5212,
      strictPort: true,
      proxy: {
        ...(useAgentProxy
          ? Object.fromEntries(agentProxyPaths.map((path) => [path, { target: agentApiTarget, changeOrigin: true }]))
          : {}),
        '/api': { target: apiTarget, changeOrigin: true },
      },
    },
  }
})
