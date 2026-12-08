import { reactive } from 'vue'
import { beginReturnCacheSession } from './watchlist-return-cache'
import { browserSession } from './browser-session'
import type { User } from '../types'
export const session = reactive({ user: null as User | null, ready: false, expired: false, revision: 0, error: '' })
browserSession.subscribe(value => {
  if (session.revision !== value.revision) beginReturnCacheSession(value.user?.id ?? null)
  session.user = value.user; session.ready = value.ready; session.revision = value.revision; session.error = value.error
})
export function clearSession(expired = false) { browserSession.unauthorized(browserSession.state.revision); session.expired = expired }
