import {
  convertLexicalToMarkdown,
  convertMarkdownToLexical,
  editorConfigFactory,
} from '@payloadcms/richtext-lexical'
import type { SanitizedConfig } from 'payload'

type Lexical = Parameters<typeof convertLexicalToMarkdown>[0]['data']

/** Rich text ↔ Markdown (MCP araçları için: ajanlar Lexical JSON yerine Markdown yazar/okur). */
export const markdownConverters = async (config: SanitizedConfig) => {
  const editorConfig = await editorConfigFactory.default({ config })
  return {
    toLexical: (markdown: string) => convertMarkdownToLexical({ editorConfig, markdown }),
    toMarkdown: (data: Lexical) => convertLexicalToMarkdown({ editorConfig, data }),
  }
}
