import * as migration_20261212_112249_initial from './20261212_112249_initial';
import * as migration_20261212_125617_domain_cloudflare from './20261212_125617_domain_cloudflare';

export const migrations = [
  {
    up: migration_20261212_112249_initial.up,
    down: migration_20261212_112249_initial.down,
    name: '20261212_112249_initial',
  },
  {
    up: migration_20261212_125617_domain_cloudflare.up,
    down: migration_20261212_125617_domain_cloudflare.down,
    name: '20261212_125617_domain_cloudflare'
  },
];
