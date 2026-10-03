import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import pkg from './package.json' with { type: 'json' }

// "2.0.0-beta.1+abc1234" on Vercel (commit sha), "2.0.0-beta.1+local" elsewhere
const APP_VERSION = `${pkg.version}+${(process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7)}`

// https://vite.dev/config/
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
})
