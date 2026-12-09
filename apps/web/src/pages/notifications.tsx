import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { listNotifications, listOrders, markNotificationRead } from '@/lib/api';
import { notificationLabel } from '@/lib/activity';
import { displayOrderReference, formatDateTime, relativeTime, shortId } from '@/lib/format';
import type { NotificationRecord } from '@/lib/types';
import { useWorkspace } from '@/components/app-shell';
import { EmptyState, ErrorPanel, LoadingTable, Notice, PageHeader, useDocumentTitle } from '@/components/states';
import { Badge, Button, Card, CardHeader, Select } from '@/components/ui';
import { cn } from '@/lib/utils';

const pageSize = 100;

export function NotificationsPage() {
  useDocumentTitle('Notifications');
  const { org } = useWorkspace();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const after = pages.at(-1);

  const notifications = useQuery({
    queryKey: after ? ['notifications', after] : ['notifications'],
    queryFn: () => listNotifications({ after, limit: pageSize }),
    refetchInterval: 30_000
  });
  const orders = useQuery({
    queryKey: ['orders', org.id, 'notifications'],
    queryFn: () => listOrders(org.id, { limit: 100 })
  });

  const references = useMemo(
    () => new Map((orders.data ?? []).map((order) => [order.id, order.public_reference])),
    [orders.data]
  );

  const rows = useMemo(() => [...(notifications.data ?? [])].reverse(), [notifications.data]);
  const unread = rows.filter((row) => !row.read_at);
  const visible = filter === 'unread' ? unread : rows;
  const next = rows.length === pageSize ? rows[0].id : undefined;
  const paginated = Boolean(after || next);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['work-queue', org.id] })
    ]);
  };

  const markRead = async (row: NotificationRecord) => {
    if (row.read_at || busy) return;
    setError('');
    try {
      await markNotificationRead(row.id);
      await refresh();
    } catch {
      setError('That notification could not be marked as read. Try again.');
    }
  };

  const markAll = async () => {
    setBusy(true);
    setError('');
    try {
      for (const row of unread) await markNotificationRead(row.id);
    } catch {
      setError('Some notifications could not be marked as read. Wait a moment, then try again.');
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notifications"
        meta={
          !notifications.isSuccess || !rows.length ? undefined : unread.length ? (
            <Badge tone="info" dot={false}>
              {unread.length} unread{paginated ? ' on this page' : ''}
            </Badge>
          ) : (
            <Badge tone="neutral" dot={false}>
              {paginated ? 'All read on this page' : 'All read'}
            </Badge>
          )
        }
        description="Confirmed actions on purchase orders you have access to."
        actions={
          unread.length ? (
            <Button variant="secondary" loading={busy} onClick={() => void markAll()}>
              <CheckCheck className="size-4" aria-hidden="true" />
              {paginated ? 'Mark page read' : 'Mark all read'}
            </Button>
          ) : null
        }
      />

      <Notice tone="neutral">
        This inbox is always available. If email delivery is configured, important updates may also arrive by email.
      </Notice>

      {error ? (
        <Notice tone="danger" title="Notifications were not updated">
          {error}
        </Notice>
      ) : null}

      <Card>
        <CardHeader
          title="Order updates"
          description="Confirmed updates by other accounts on orders you have access to."
          actions={
            <div className="w-[150px]">
              <Select
                aria-label="Filter notifications"
                value={filter}
                onChange={(event) => setFilter(event.target.value as 'all' | 'unread')}
              >
                <option value="all">All notifications</option>
                <option value="unread">Unread only</option>
              </Select>
            </div>
          }
        />

        {notifications.isPending ? (
          <div className="p-4">
            <LoadingTable rows={4} columns={2} />
          </div>
        ) : notifications.isError ? (
          <div className="p-4">
            <ErrorPanel error={notifications.error} onRetry={() => void notifications.refetch()} />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            className="rounded-none border-0"
            icon={<Bell className="size-5" />}
            title={after ? 'No more notifications' : 'No notifications yet'}
            description={after ? 'There are no more updates on this page.' : 'Pactora doesn’t send you notifications for your own actions. This applies even when you switch organisations or use the same account in another browser profile.'}
            action={
              <Link
                to="/app/orders"
                className="inline-flex h-11 items-center rounded-md border border-line bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-2 sm:h-9"
              >
                View purchase orders
              </Link>
            }
          />
        ) : visible.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-ink">Nothing unread</p>
            <p className="mt-1 text-[13px] text-ink-2">{paginated ? 'There are no unread notifications on this page.' : 'Every notification has been marked as read.'}</p>
            <Button className="mt-4" variant="secondary" size="sm" onClick={() => setFilter('all')}>
              Show all notifications
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {visible.map((row) => {
              const reference = references.get(row.order_id);
              return (
                <li key={row.id} className={cn('flex flex-wrap items-start gap-3 px-5 py-4', !row.read_at && 'bg-primary-soft/35')}>
                  <span
                    className={cn('mt-1.5 size-2 shrink-0 rounded-full', row.read_at ? 'bg-line' : 'bg-primary')}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-5 font-medium text-ink">
                      {notificationLabel(row.kind)}
                      <span className="font-normal text-ink-2"> on </span>
                      <Link to={`/app/orders/${row.order_id}`} title={reference} onClick={() => void markRead(row)} className="font-medium wrap-anywhere text-primary underline hover:text-primary-strong">
                        {reference ? displayOrderReference(reference) : `Order ${shortId(row.order_id, 8)}`}
                      </Link>
                    </p>
                    <p className="mt-0.5 text-[11.5px] leading-4 text-ink-3">
                      <span title={formatDateTime(row.created_at)}>{relativeTime(row.created_at)}</span>
                      {row.read_at ? ' · Read' : ' · Unread'}
                    </p>
                  </div>
                  {row.read_at ? (
                    <span className="text-[11.5px] text-ink-3">Read</span>
                  ) : (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => void markRead(row)}>
                      Mark read
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {paginated ? (
          <nav aria-label="Notification pages" className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
            <Button disabled={!after || busy} onClick={() => setPages((current) => current.slice(0, -1))}>
              Previous page
            </Button>
            <span className="text-sm text-ink-2">Page {pages.length}</span>
            <Button disabled={!next || busy} onClick={() => { if (next) setPages((current) => [...current, next]); }}>
              Next page
            </Button>
          </nav>
        ) : null}
      </Card>
    </div>
  );
}
