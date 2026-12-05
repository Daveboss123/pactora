import { one, sql } from './db.js';
import type { Queryable } from './db.js';

// Even a failed submitted hash is not proof that the underlying authorisation
// cannot be signed; only an indexed deadline, confirmation or a newer realm
// revision releases the hold. Callers scope this to the relevant revision.
export const liveIntent = sql`i.state not in ('CONFIRMED','EXPIRED')`;

export async function closeHold(db: Queryable, orderId: string, revision: number) {
  return !!await one(db,sql`select 1 from chain_intents i where i.order_id=${orderId} and i.revision=${revision}
    and i.operation in ('close_propose','cancel_propose') and ${liveIntent} limit 1`);
}

export async function advanceExpirations(db: Queryable, chain: string, realm: string) {
  await db.execute(sql`update chain_intents i set state='EXPIRED',failure='SIGNING_DEADLINE_ELAPSED',updated_at=now()
    from chain_cursors c where c.chain_id=${chain} and c.realm_path=${realm}
    and i.chain_id=c.chain_id and i.realm_path=c.realm_path and i.sign_until<=c.last_block_at and ${liveIntent}`);
}
