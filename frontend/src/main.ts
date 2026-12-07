import { createApp } from 'vue'
import AntdvMobile from '@antdv-next/mobile'
import App from './App.vue'
import './styles/theme.css'
import { installColorMixFallback } from './lib/colorMixFallback'
import { initSafeArea } from './lib/safeArea'

installColorMixFallback()
initSafeArea()

const app = createApp(App)
app.use(AntdvMobile)
app.mount('#app')
