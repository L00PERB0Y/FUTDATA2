import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { proxyGeminiRequest } from './server/gemini-proxy'

function geminiDevApi(apiKey: string | undefined): Plugin {
  return {
    name: 'gemini-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/gemini', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end()
          return
        }
        let raw = ''
        for await (const chunk of req) raw += chunk
        const { status, body } = await proxyGeminiRequest(raw, apiKey)
        res.statusCode = status
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(body))
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), geminiDevApi(env.GEMINI_API_KEY)],
    server: {
      host: true,
      port: 5173,
      allowedHosts: true,
    },
  }
})
