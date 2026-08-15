import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const jackfruit = {
  '@jackfruit/actuator': resolve(__dirname, '../../packages/actuator/src/index.ts'),
  '@jackfruit/mcp-server': resolve(__dirname, '../../packages/mcp-server/src/index.ts'),
  '@jackfruit/acp-host': resolve(__dirname, '../../packages/acp-host/src/index.ts'),
  '@jackfruit/providers': resolve(__dirname, '../../packages/providers/src/index.ts'),
  '@jackfruit/memory': resolve(__dirname, '../../packages/memory/src/index.ts'),
  '@jackfruit/companion-ui': resolve(__dirname, '../../packages/companion-ui/src/index.ts')
}

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin({
        exclude: [
          '@jackfruit/actuator',
          '@jackfruit/mcp-server',
          '@jackfruit/acp-host',
          '@jackfruit/providers',
          '@jackfruit/memory',
          '@modelcontextprotocol/sdk',
          'zod'
        ]
      })
    ],
    resolve: { alias: jackfruit },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          'mcp-stdio': resolve(__dirname, 'src/main/mcp-stdio.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts')
        }
      }
    }
  },
  renderer: {
    plugins: [react(), tailwindcss()],
    resolve: { alias: jackfruit },
    build: {
      rollupOptions: {
        input: {
          chrome: resolve(__dirname, 'src/renderer/chrome.html'),
          newtab: resolve(__dirname, 'src/renderer/newtab.html'),
          settings: resolve(__dirname, 'src/renderer/settings.html'),
          table: resolve(__dirname, 'src/renderer/table.html'),
          hud: resolve(__dirname, 'src/renderer/hud.html'),
          deck: resolve(__dirname, 'src/renderer/deck.html')
        }
      }
    }
  }
})
