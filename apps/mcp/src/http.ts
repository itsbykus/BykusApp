// MCP HTTP sunucusu: POST /mcp (Streamable HTTP, durumsuz), Authorization: Bearer bk_...
import { createServer, type IncomingMessage } from 'node:http'
import { markdownConverters } from '@bykus/platform/markdown'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Payload } from 'payload'
import { resolveApiKey } from './context'
import { createMcpServer } from './server'

const MAX_BODY = 15 * 1024 * 1024 // base64 medya (10 MB dosya) sığsın

const readJson = (req: IncomingMessage) =>
  new Promise<unknown>((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error('too-large'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('bad-json'))
      }
    })
    req.on('error', reject)
  })

const jsonError = (status: number, message: string, headers: Record<string, string> = {}) => ({
  status,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }),
})

/** HTTP sunucusu; testler rastgele portta açar. */
export const createHttpServer = async (payload: Payload) => {
  const md = await markdownConverters(payload.config)
  return createServer(async (req, res) => {
    const send = (r: ReturnType<typeof jsonError>) => res.writeHead(r.status, r.headers).end(r.body)
    const path = new URL(req.url ?? '/', 'http://x').pathname
    if (path === '/health') return res.writeHead(200).end('ok')
    if (path !== '/mcp') return send(jsonError(404, 'Bulunamadı'))
    // Durumsuz sunucu: SSE akışı (GET) ve oturum silme (DELETE) yok.
    if (req.method !== 'POST') return send(jsonError(405, 'Yalnızca POST', { Allow: 'POST' }))

    const token = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
    const ctx = await resolveApiKey(payload, token)
    if (!ctx) {
      return send(jsonError(401, 'Geçersiz API anahtarı', { 'WWW-Authenticate': 'Bearer' }))
    }

    let body: unknown
    try {
      body = await readJson(req)
    } catch (err) {
      const large = (err as Error).message === 'too-large'
      return send(jsonError(large ? 413 : 400, large ? 'İstek çok büyük' : 'Geçersiz JSON'))
    }

    const server = createMcpServer(payload, ctx, md)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    try {
      await server.connect(transport)
      await transport.handleRequest(req, res, body)
    } catch (err) {
      payload.logger.error({ err }, 'MCP isteği başarısız')
      if (!res.headersSent) send(jsonError(500, 'Sunucu hatası'))
    }
  })
}
