// MCP HTTP sunucusu: POST /mcp (Streamable HTTP, durumsuz), Authorization: Bearer bk_...
import { createServer, type IncomingMessage } from 'node:http'
import { markdownConverters } from '@bykus/platform/markdown'
import { clientIp, createRateLimiter } from '@bykus/sdk'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Payload } from 'payload'
import { resolveApiKey, resolvePlatformKey } from './context'
import { createPlatformMcpServer } from './platform'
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

const ipOf = (req: IncomingMessage) =>
  clientIp({
    get: (name) => {
      const value = req.headers[name]
      return Array.isArray(value) ? value.join(',') : (value ?? null)
    },
  }) ??
  req.socket.remoteAddress ??
  'bilinmiyor'

/** HTTP sunucusu; testler rastgele portta açar. */
export const createHttpServer = async (payload: Payload) => {
  const md = await markdownConverters(payload.config)
  // IP başına (anahtar denemesi dahil, veritabanını korur) ve anahtar başına (ajan döngüsü).
  const allowIp = createRateLimiter(300, 60_000)
  const allowKey = createRateLimiter(120, 60_000)
  const tooMany = () =>
    jsonError(429, 'Çok fazla istek. Biraz sonra deneyin.', { 'Retry-After': '60' })
  return createServer(async (req, res) => {
    const send = (r: ReturnType<typeof jsonError>) => res.writeHead(r.status, r.headers).end(r.body)
    const path = new URL(req.url ?? '/', 'http://x').pathname
    if (path === '/health') return res.writeHead(200).end('ok')
    if (path !== '/mcp') return send(jsonError(404, 'Bulunamadı'))
    // Durumsuz sunucu: SSE akışı (GET) ve oturum silme (DELETE) yok.
    if (req.method !== 'POST') return send(jsonError(405, 'Yalnızca POST', { Allow: 'POST' }))

    if (!allowIp(ipOf(req))) return send(tooMany())
    const token = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
    // `bka_`: platform geneli (süper yönetici) anahtar; `bk_`: site anahtarı.
    const platformCtx = await resolvePlatformKey(payload, token)
    const ctx = platformCtx ? null : await resolveApiKey(payload, token)
    if (!ctx && !platformCtx) {
      return send(jsonError(401, 'Geçersiz API anahtarı', { 'WWW-Authenticate': 'Bearer' }))
    }
    const keyId = platformCtx ? `p${platformCtx.keyId}` : String(ctx?.keyId)
    if (!allowKey(keyId)) return send(tooMany())

    let body: unknown
    try {
      body = await readJson(req)
    } catch (err) {
      const large = (err as Error).message === 'too-large'
      return send(jsonError(large ? 413 : 400, large ? 'İstek çok büyük' : 'Geçersiz JSON'))
    }

    const server = platformCtx
      ? createPlatformMcpServer(payload, platformCtx)
      : createMcpServer(payload, ctx as NonNullable<typeof ctx>, md)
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
