import { createApp } from 'vue'
import AntdvMobile from '@antdv-next/mobile'
import App from './App.vue'
import './styles/theme.css'
import { initSafeArea } from './lib/safeArea'

initSafeArea()

const app = createApp(App)
app.use(AntdvMobile)
app.mount('#app')
