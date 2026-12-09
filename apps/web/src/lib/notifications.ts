import { useQuery } from '@tanstack/react-query';
import { listNotifications } from './api';

/** Shares the notifications cache with the inbox so the badge clears immediately. */
export function useUnreadNotifications() {
  const query = useQuery({
    queryKey: ['notifications'],
    queryFn: () => listNotifications({ limit: 100 }),
    staleTime: 30_000,
    refetchInterval: 60_000
  });
  return {
    query,
    unread: query.data?.filter((row) => !row.read_at).length ?? 0
  };
}
