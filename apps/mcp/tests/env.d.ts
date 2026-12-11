// Platformun global-setup'ı sağlar (../platform/tests/global-setup.ts).
import 'vitest'

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string
  }
}
