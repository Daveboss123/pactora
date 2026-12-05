import type { Mail } from './auth.js';
import type { Config } from './config.js';
import { one, sql } from './db.js';
import type { Db } from './db.js';

const pending = ['create','amend','accept','receive','raise','contest_receipt','respond','resolve_propose','resolve_accept','close_propose','close_accept','cancel_propose','cancel_accept'];

export async function deliverNotifications(db: Db,c: Config,send: Mail, max = 4) {
  for (let n=0;n<max;n++) {
    const sent = await db.transaction(async tx=>{
      const notice = await one<{id:string; email:string; order_id:string; email_attempts:number}>(tx,sql`select n.id,n.order_id,n.email_attempts,u.email
        from notifications n join "user" u on n.user_id=u.id join orders p on p.id=n.order_id
        where n.email_sent_at is null and n.email_due_at<=now() and n.email_attempts<6 and u."emailVerified"
          and n.kind in (${sql.join(pending.map(k=>sql`${k}`),sql`,`)})
          and exists(select 1 from memberships m join organizations o on o.id=m.org_id where m.user_id=n.user_id and m.active
            and m.org_id in (p.buyer_id,p.supplier_id) and (o.scoped_order_id is null or o.scoped_order_id=p.id))
        order by n.email_due_at,n.id limit 1 for update of n skip locked`);
      if (!notice) return false;
      try {
        await send({to:notice.email, subject:'A purchase has an update in Pactora',
          text:`Sign in to Pactora to view the purchase update. ${c.APP_ORIGIN}/api/v1/purchase-orders/${notice.order_id}`});
      } catch {
        const seconds = 60 * 2 ** notice.email_attempts;
        await tx.execute(sql`update notifications set email_attempts=email_attempts+1,email_due_at=now()+${seconds}*interval '1 second' where id=${notice.id}::bigint`);
        return 'retry';
      }
      await tx.execute(sql`update notifications set email_sent_at=now() where id=${notice.id}::bigint`);
      return 'sent';
    });
    if (!sent) break;
  }
}
