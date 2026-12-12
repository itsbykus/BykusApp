import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "domains" ADD COLUMN "cloudflare_id" varchar;
  ALTER TABLE "domains" ADD COLUMN "ssl_status" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "domains" DROP COLUMN "cloudflare_id";
  ALTER TABLE "domains" DROP COLUMN "ssl_status";`)
}
