import './styles/main.css'

import { setLucideProps } from '@lucide/vue'

import App from './App.vue'
import { i18n } from './i18n'
import { sentryPlugin } from './plugins/sentry.plugin'
import router from './router'
import { useSessionStore } from './shared/stores/session.store'

// One stroke and size for every icon (the visual world's line icons).
setLucideProps({ size: 18, strokeWidth: 1.75 })

const app = createApp(App)
// First, so errors during start-up are reported too.
app.use(sentryPlugin)
const pinia = createPinia()

app.use(pinia)
app.use(i18n)

// The route guard needs to know who is signed in before the first navigation.
await useSessionStore(pinia).restore()

app.use(router)

document.title = i18n.global.t('app.title')

app.mount('#app')
