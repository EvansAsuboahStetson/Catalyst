import type { Pool } from 'pg';
import type { RuntimeConfig } from '../../config/src/runtime.js';
import { assertDatabaseBinding } from './connection.js';
import { transaction } from './transaction.js';

export const demoOrganizerSubject = 'demo-organizer';
export const demoOrganizerId = 'aa000000-0000-4000-8000-000000000001';
export const demoStaffId = 'aa000000-0000-4000-8000-000000000002';
export const demoSecondOwnerId = 'aa000000-0000-4000-8000-000000000003';
export const demoOrganizationId = 'ab000000-0000-4000-8000-000000000001';
export const demoSecondOrganizationId = 'ab000000-0000-4000-8000-000000000002';

export async function seedDemo(database: Pool, config: RuntimeConfig): Promise<void> {
  if (config.environment !== 'local' || !config.demo) throw new Error('The local demo needs explicit opt-in');
  await assertDatabaseBinding(database, config, true);
  await transaction(database, async (client) => {
    await client.query(
      `INSERT INTO foundation_app.app_user (id, display_name, organizer_eligible)
         VALUES ($1, 'Demo organizer', true), ($2, 'Demo staff', false), ($3, 'Second demo owner', true)
       ON CONFLICT DO NOTHING`, [demoOrganizerId, demoStaffId, demoSecondOwnerId],
    );
    await client.query(
      `INSERT INTO foundation_app.external_identity (issuer, subject, user_id)
         VALUES ($1, $2, $3), ($1, 'demo-staff', $4), ($1, 'second-demo-owner', $5)
       ON CONFLICT DO NOTHING`,
      [config.auth.issuer, demoOrganizerSubject, demoOrganizerId, demoStaffId, demoSecondOwnerId],
    );
    await client.query(
      `INSERT INTO foundation_app.organization (id, name)
         VALUES ($1, 'Demo Organization'), ($2, 'Second Demo Organization') ON CONFLICT DO NOTHING`,
      [demoOrganizationId, demoSecondOrganizationId],
    );
    await client.query(
      `INSERT INTO foundation_app.organization_membership (organization_id, user_id, role)
         VALUES ($1, $3, 'owner'), ($1, $4, 'staff'), ($2, $5, 'owner') ON CONFLICT DO NOTHING`,
      [demoOrganizationId, demoSecondOrganizationId, demoOrganizerId, demoStaffId, demoSecondOwnerId],
    );
  });
}
