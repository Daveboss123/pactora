import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  X
} from 'lucide-react';
import { isUnauthorised, listAuditOrders, listOrganizations, me } from '@/lib/api';
import { useUnreadNotifications } from '@/lib/notifications';
import { signOut } from '@/lib/auth';
import { chainRegistered } from '@/lib/signing';
import type { Me, Organization } from '@/lib/types';
import { cn } from '@/lib/utils';
import { BrandLogo, BrandMark } from './brand';
import { Badge, Button, MenuItem, MenuLabel, MenuSeparator, Popover, Spinner } from './ui';
import { ErrorPanel } from './states';
import { modeLabels, roleLabels } from './status';

type WorkspaceValue = {
  me: Me;
  organizations: Organization[];
  org: Organization;
  switchOrg: (orgId: string) => void;
  refresh: () => Promise<unknown>;
};

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside the workspace shell');
  return value;
}

export function canManage(role: Organization['role']) {
  return role === 'owner' || role === 'admin' || role === 'supplier_admin';
}

export function canCreateOrder(org: Organization) {
  if (org.mode === 'supplier') return false;
  return org.role === 'owner' || org.role === 'admin' || org.role === 'purchasing';
}

const STORAGE_ORG = 'pactora:active-org';
const STORAGE_SIDEBAR = 'pactora:sidebar';

export function WorkspaceLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: me });
  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: listOrganizations,
    enabled: meQuery.isSuccess
  });

  const [orgId, setOrgId] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_ORG) ?? '';
    } catch {
      return '';
    }
  });
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_SIDEBAR) === 'compact';
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);

  const organizations = organizationsQuery.data ?? [];
  const auditAccess = useQuery({
    queryKey: ['audit-orders', 'entry'],
    queryFn: () => listAuditOrders({ limit: 1 }),
    enabled: organizationsQuery.isSuccess && organizations.length === 0
  });
  const org = useMemo(
    () => organizations.find((candidate) => candidate.id === orgId) ?? organizations[0],
    [organizations, orgId]
  );

  useEffect(() => {
    if (!org || org.id === orgId) return;
    setOrgId(org.id);
    try {
      localStorage.setItem(STORAGE_ORG, org.id);
    } catch {
      /* storage can be unavailable in private modes */
    }
  }, [org, orgId]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const toggleCompact = () => {
    setCompact((value) => {
      const next = !value;
      try {
        localStorage.setItem(STORAGE_SIDEBAR, next ? 'compact' : 'full');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  if (meQuery.isPending) return <FullPageLoading />;
  if (meQuery.isError) {
    if (isUnauthorised(meQuery.error)) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
    return (
      <div className="mx-auto max-w-lg px-6 py-24">
        <ErrorPanel error={meQuery.error} onRetry={() => void meQuery.refetch()} />
      </div>
    );
  }
  if (organizationsQuery.isPending) return <FullPageLoading />;
  if (organizationsQuery.isError) {
    if (isUnauthorised(organizationsQuery.error)) return <Navigate to="/sign-in" replace />;
    return (
      <div className="mx-auto max-w-lg px-6 py-24">
        <ErrorPanel error={organizationsQuery.error} onRetry={() => void organizationsQuery.refetch()} />
      </div>
    );
  }
  if (!org) {
    if (auditAccess.isPending) return <FullPageLoading />;
    if (auditAccess.isError) return <div className="mx-auto max-w-lg px-6 py-24"><ErrorPanel error={auditAccess.error} onRetry={() => void auditAccess.refetch()} /></div>;
    return <Navigate to={auditAccess.data.length ? '/audit' : '/setup'} replace />;
  }

  const switchOrg = (nextId: string) => {
    setOrgId(nextId);
    try {
      localStorage.setItem(STORAGE_ORG, nextId);
    } catch {
      /* ignore */
    }
  };

  const workspace: WorkspaceValue = {
    me: meQuery.data,
    organizations,
    org,
    switchOrg,
    refresh: async () => {
      await Promise.all([meQuery.refetch(), organizationsQuery.refetch()]);
    }
  };

  const onSignOut = async () => {
    try {
      await signOut();
    } finally {
      queryClient.clear();
      navigate('/', { replace: true });
    }
  };

  return (
    <WorkspaceContext.Provider value={workspace}>
      <div className="min-h-screen bg-canvas">
        <a
          href="#main"
          className="sr-only-focusable fixed top-3 left-3 z-[60] rounded-md bg-primary px-4 py-2 text-sm font-medium text-white"
        >
          Skip to content
        </a>
        <DesktopSidebar
          org={org}
          organizations={organizations}
          compact={compact}
          onToggle={toggleCompact}
          onSwitchOrg={switchOrg}
          onSignOut={onSignOut}
        />
        {drawerOpen ? (
          <MobileDrawer
            org={org}
            organizations={organizations}
            onClose={() => setDrawerOpen(false)}
            onSwitchOrg={switchOrg}
            onSignOut={onSignOut}
          />
        ) : null}
        <div className={cn('flex min-h-screen flex-col', compact ? 'lg:pl-[76px]' : 'lg:pl-[248px]')}>
          <TopBar org={org} onOpenDrawer={() => setDrawerOpen(true)} />
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1280px] flex-1 scroll-mt-16 px-4 py-6 sm:px-6 lg:px-8 lg:py-9">
            <Outlet />
          </main>
        </div>
      </div>
    </WorkspaceContext.Provider>
  );
}

function FullPageLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas" role="status" aria-label="Loading workspace">
      <div className="flex items-center gap-3 text-ink-2">
        <BrandMark />
        <Spinner label="Loading workspace" />
      </div>
    </div>
  );
}

function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/app" className={cn('inline-flex min-h-11 items-center rounded-md', compact && 'min-w-11 justify-center')} aria-label="Pactora overview">
      <BrandLogo compact={compact} />
    </Link>
  );
}

function OrgSwitcher({
  org,
  organizations,
  compact,
  onSwitchOrg,
  placement = 'sidebar'
}: {
  org: Organization;
  organizations: Organization[];
  compact: boolean;
  onSwitchOrg: (orgId: string) => void;
  placement?: 'sidebar' | 'drawer';
}) {
  return (
    <Popover
      ariaLabel="Switch organisation"
      triggerLabel={`${initials(org.profile.name)} ${org.profile.name} ${roleLabels[org.role]} ${modeLabels[org.mode]} Switch organisation`}
      width={264}
      label={
        <span
          className={cn(
            'flex items-center rounded-md border border-line bg-canvas text-left transition-colors hover:border-control hover:bg-surface-2',
            compact ? 'size-11 justify-center' : 'w-full gap-2.5 p-2'
          )}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-xs font-semibold text-primary-strong">
            {initials(org.profile.name)}
          </span>
          {!compact ? (
            <>
              <span className="min-w-0 flex-1">
                {' '}
                <span className="block truncate text-[13px] leading-4 font-medium text-ink">{org.profile.name}</span>{' '}
                <span className="mt-0.5 block truncate text-[11.5px] leading-4 text-ink-2">
                  {roleLabels[org.role]} · {modeLabels[org.mode]}
                </span>
              </span>
              <ChevronDown className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
            </>
          ) : null}
        </span>
      }
    >
      <MenuLabel>{placement === 'drawer' ? 'Switch organisation' : 'Organisations for this account'}</MenuLabel>
      {organizations.map((candidate) => (
        <MenuItem key={candidate.id} selected={candidate.id === org.id} onSelect={() => onSwitchOrg(candidate.id)}>
          <span className="block truncate">{candidate.profile.name}</span>
          <span className="mt-0.5 block text-[11.5px] leading-4 text-ink-3">{modeLabels[candidate.mode]} · {roleLabels[candidate.role]}</span>
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem icon={<Plus className="size-4" />} to="/setup">
        Create organisation
      </MenuItem>
    </Popover>
  );
}

function AccountMenu({ me, org, onSignOut, compact }: { me: Me; org: Organization; onSignOut: () => Promise<void>; compact: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <Popover
      ariaLabel="Account menu"
      triggerLabel={`${initials(me.name)} ${me.name} ${me.email} Account menu`}
      width={248}
      align="start"
      label={
        <span
          className={cn(
            'flex items-center rounded-md text-left transition-colors hover:bg-surface-2',
            compact ? 'size-10 justify-center' : 'w-full gap-2.5 px-2 py-2'
          )}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11.5px] font-semibold text-primary-strong">
            {initials(me.name)}
          </span>
          {!compact ? (
            <>
              <span className="min-w-0 flex-1">
                {' '}
                <span className="block truncate text-[13px] leading-4 font-medium text-ink">{me.name}</span>{' '}
                <span className="mt-0.5 block truncate text-[11.5px] leading-4 text-ink-2">{me.email}</span>
              </span>
              <ChevronDown className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
            </>
          ) : null}
        </span>
      }
    >
      <MenuLabel>
        <span className="block">Signed in as</span>
        <span className="mt-0.5 block text-[13px] wrap-anywhere text-ink">{me.email}</span>
      </MenuLabel>
      <MenuLabel>
        <span className="block">Acting for</span>
        <span className="mt-0.5 block text-[13px] wrap-anywhere text-ink">{org.profile.name}</span>
        <span className="block">{modeLabels[org.mode]}</span>
      </MenuLabel>
      <MenuLabel>Switching organisations does not change your sign-in or linked wallets.</MenuLabel>
      <MenuSeparator />
      <MenuItem icon={<Settings className="size-4" />} to="/app/settings">
        Account and organisation
      </MenuItem>
      <MenuItem icon={<FileText className="size-4" />} to="/audit">
        Orders shared with you
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        icon={<LogOut className="size-4" />}
        disabled={busy}
        onSelect={() => {
          setBusy(true);
          void onSignOut();
        }}
      >
        {busy ? 'Signing out…' : 'Sign out'}
      </MenuItem>
    </Popover>
  );
}

const navItems = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/orders', label: 'Purchase orders', icon: FileText, end: false },
  { to: '/app/suppliers', label: 'Suppliers', icon: Building2, end: false },
  { to: '/app/notifications', label: 'Notifications', icon: Bell, end: true },
  { to: '/app/settings', label: 'Settings', icon: Settings, end: false }
];

function Navigation({ scoped, unread, onNavigate }: { scoped: boolean; unread: number; onNavigate?: () => void }) {
  return (
    <nav className="px-3 py-4" aria-label="Primary">
      <p className="mb-1 px-2 text-[11.5px] leading-4 font-medium text-ink-3">Workspace</p>
      <ul className="space-y-0.5">
        {navItems.slice(0, scoped ? 2 : 3).map((item) => (
          <li key={item.to}>
            <NavItem item={item} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
      <p className="mt-6 mb-1 px-2 text-[11.5px] leading-4 font-medium text-ink-3">Organisation</p>
      <ul className="space-y-0.5">
        <li>
          <NavItem item={navItems[3]} badge={unread} onNavigate={onNavigate} />
        </li>
        <li>
          <NavItem item={navItems[4]} onNavigate={onNavigate} />
        </li>
      </ul>
    </nav>
  );
}

function NavItem({ item, badge = 0, onNavigate }: { item: (typeof navItems)[number]; badge?: number; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      aria-label={badge > 0 ? `${item.label}, ${badge} unread` : undefined}
      className={({ isActive }) =>
        cn(
          'relative flex min-h-11 items-center gap-2.5 rounded-md px-2.5 text-[13px] leading-5 transition-colors lg:min-h-9',
          isActive ? 'bg-primary-soft font-semibold text-primary-strong' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive ? <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-primary" aria-hidden="true" /> : null}
          <Icon className={cn('size-4 shrink-0', !isActive && 'text-ink-3')} aria-hidden="true" />
          <span className="truncate">{item.label}</span>{' '}
          {badge > 0 ? (
            <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10.5px] leading-4 font-semibold text-white tabular">
              {badge > 99 ? '99+' : badge}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}

function SidebarBody({
  org,
  organizations,
  me,
  compact,
  onSwitchOrg,
  onSignOut,
  onNavigate
}: {
  org: Organization;
  organizations: Organization[];
  me: Me;
  compact: boolean;
  onSwitchOrg: (orgId: string) => void;
  onSignOut: () => Promise<void>;
  onNavigate?: () => void;
}) {
  const { unread } = useUnreadNotifications();
  return (
    <div className="flex h-full flex-col bg-surface">
      <div className={cn('flex h-14 shrink-0 items-center border-b border-line', compact ? 'justify-center px-2' : 'justify-between px-4')}>
        <Wordmark compact={compact} />
      </div>
      <div className={cn('shrink-0', compact ? 'flex justify-center pt-4 pb-2' : 'px-3 pt-4 pb-2')}>
        <OrgSwitcher org={org} organizations={organizations} compact={compact} onSwitchOrg={onSwitchOrg} placement="sidebar" />
      </div>
      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto">
        {compact ? (
          <nav className="px-3 py-4" aria-label="Primary">
            <ul className="space-y-1">
            {navItems.filter((item) => !org.scoped_order_id || item.to !== '/app/suppliers').map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={onNavigate}
                      title={item.label}
                      aria-label={`${item.label}${item.to === '/app/notifications' && unread > 0 ? `, ${unread} unread` : ''}`}
                      className={({ isActive }) =>
                        cn(
                          'relative flex size-10 items-center justify-center rounded-md transition-colors',
                          isActive ? 'bg-primary-soft text-primary-strong' : 'text-ink-3 hover:bg-surface-2 hover:text-ink'
                        )
                      }
                    >
                      <Icon className="size-4" aria-hidden="true" />
                      {item.to === '/app/notifications' && unread > 0 ? (
                        <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary" aria-hidden="true" />
                      ) : null}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : (
          <Navigation scoped={Boolean(org.scoped_order_id)} unread={unread} onNavigate={onNavigate} />
        )}
      </div>
      <div className={cn('shrink-0 border-t border-line bg-canvas', compact ? 'flex justify-center py-3' : 'px-3 py-3')}>
        <AccountMenu me={me} org={org} onSignOut={onSignOut} compact={compact} />
      </div>
    </div>
  );
}

function DesktopSidebar(props: {
  org: Organization;
  organizations: Organization[];
  compact: boolean;
  onToggle: () => void;
  onSwitchOrg: (orgId: string) => void;
  onSignOut: () => Promise<void>;
}) {
  const { me } = useWorkspace();
  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-30 hidden border-r border-line lg:block',
        props.compact ? 'w-[76px]' : 'w-[248px]'
      )}
    >
      <SidebarBody
        org={props.org}
        organizations={props.organizations}
        me={me}
        compact={props.compact}
        onSwitchOrg={props.onSwitchOrg}
        onSignOut={props.onSignOut}
      />
      <button
        type="button"
        onClick={props.onToggle}
        aria-label={props.compact ? 'Expand sidebar' : 'Collapse sidebar'}
        title={props.compact ? 'Expand sidebar' : 'Collapse sidebar'}
        className="pressable absolute top-3 -right-4 flex size-8 items-center justify-center rounded-full border border-line bg-surface text-ink-3 hover:border-control hover:text-ink"
      >
        {props.compact ? <ChevronsRight className="size-3.5" aria-hidden="true" /> : <ChevronsLeft className="size-3.5" aria-hidden="true" />}
      </button>
    </aside>
  );
}

function MobileDrawer({
  org,
  organizations,
  onClose,
  onSwitchOrg,
  onSignOut
}: {
  org: Organization;
  organizations: Organization[];
  onClose: () => void;
  onSwitchOrg: (orgId: string) => void;
  onSignOut: () => Promise<void>;
}) {
  const { me } = useWorkspace();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.body.style.overflow;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    panel.current?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel.current) return;
      const focusable = Array.from(panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div className="absolute inset-0 bg-ink/25" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        className="absolute inset-y-0 left-0 w-[286px] max-w-[85vw] border-r border-line bg-surface shadow-overlay"
      >
        <button
          type="button"
          onClick={onClose}
          className="pressable absolute top-1.5 right-2 z-10 flex size-11 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2"
          aria-label="Close navigation"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        <SidebarBody
          org={org}
          organizations={organizations}
          me={me}
          compact={false}
          onSwitchOrg={(id) => {
            onSwitchOrg(id);
            onClose();
          }}
          onSignOut={onSignOut}
          onNavigate={onClose}
        />
      </div>
    </div>
  );
}

function TopBar({ org, onOpenDrawer }: { org: Organization; onOpenDrawer: () => void }) {
  const registered = chainRegistered(org);
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface">
      <div className="mx-auto flex h-14 w-full max-w-[1280px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Button variant="ghost" size="sm" className="-ml-2 size-11 shrink-0 px-0 lg:hidden" onClick={onOpenDrawer} aria-label="Open navigation" aria-haspopup="dialog">
          <Menu className="size-5" aria-hidden="true" />
        </Button>
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary-soft text-[11px] font-semibold text-primary-strong lg:hidden" aria-hidden="true">
            {initials(org.profile.name)}
          </div>
          <span className="hidden shrink-0 text-xs text-ink-3 sm:inline">Acting for</span>
          <span className="truncate text-sm font-semibold text-ink">{org.profile.name}</span>
          <span className="hidden sm:inline">
            <Badge tone="neutral" dot={false}>
              {roleLabels[org.role]}
            </Badge>
          </span>
        </div>
        <Link
          to="/app/settings"
          className={cn(
            'ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors',
            registered ? 'text-success hover:bg-success-soft' : 'text-warning hover:bg-warning-soft'
          )}
          title={registered ? 'This organisation has a registered on-chain identity' : 'This organisation is not registered on-chain yet'}
        >
          <span className={cn('size-1.5 rounded-full', registered ? 'bg-success' : 'bg-warning')} aria-hidden="true" />
          <span className="hidden sm:inline">{registered ? 'Registered on-chain' : 'Not registered on-chain'}</span>
          <span className="sm:hidden">{registered ? 'Registered' : 'Not registered'}</span>
        </Link>
      </div>
    </header>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
