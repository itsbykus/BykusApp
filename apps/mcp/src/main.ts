// MCP sunucusunu başlatır. Ortam: DATABASE_URL, PAYLOAD_SECRET (platformla aynı), MCP_PORT.
import config from '@bykus/platform/payload.config'
import { getPayload } from 'payload'
import { createHttpServer } from './http'

const payload = await getPayload({ config })
const port = Number(process.env.MCP_PORT ?? 3100)
;(await createHttpServer(payload)).listen(port, () => {
  payload.logger.info(`MCP sunucusu: http://localhost:${port}/mcp`)
})
