import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { preventFocusZoom } from './lib/utils/ios'

preventFocusZoom()

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
