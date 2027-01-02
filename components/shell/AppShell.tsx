'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { presenceAction } from '@/app/actions';
import { Avatar } from '@/components/brand/Avatar';
import { Logo } from '@/components/brand/Logo';
import { CopyButton } from '@/components/office/CopyButton';
import { LangSwitch } from '@/components/shell/LangSwitch';
import { UserMenu } from '@/components/shell/UserMenu';
import { NewTable } from '@/components/tables/TableList';
import { messages, type Locale } from '@/lib/i18n';
import type { SidebarPerson, SidebarWorkspace } from '@/lib/sidebar';
import { SIDEBAR_COOKIE } from '@/lib/sidebarCookie';
import { chooseWorkspace, WORKSPACE_COOKIE } from '@/lib/workspaceChoice';
import { CommandPalette, PALETTE_EVENT } from './CommandPalette';

const TEAM_SHOWN = 12;

type Account = { name: string; email: string; image: string | null; isAdmin: boolean };

// The app frame: a sidebar (workspace, pages, tables, team, account) beside
// the page. On wide screens the sidebar can be hidden (⌘\), remembered in a
// cookie so the server draws the right frame; below 900px it is a drawer
// behind a ☰ button.
export function AppShell({
  workspaces,
  account,
  locale,
  collapsed: initialCollapsed,
  remembered,
  baseUrl,
  children,
}: {
  workspaces: SidebarWorkspace[];
  account: Account;
  locale: Locale;
  collapsed: boolean;
  remembered: string | null;
  baseUrl: string;
  children: ReactNode;
}) {
  const t = messages(locale).shell;
  const path = usePathname();
  const params = useSearchParams();
  const inAddress = params.get('w');
  const [last, setLast] = useState(remembered);
  const wsId = chooseWorkspace(workspaces, inAddress, last);
  const ws = workspaces.find((w) => w.id === wsId) ?? null;
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [drawer, setDrawer] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);

  const setCollapse = useCallback((next: boolean) => {
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? 'closed' : 'open'}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, []);

  // Remember the workspace being looked at, for the next address without one.
  // Written on every move, not only on a switch: another tab may have
  // remembered a different workspace since.
  useEffect(() => {
    if (!inAddress || inAddress !== wsId) return;
    setLast(wsId);
    document.cookie = `${WORKSPACE_COOKIE}=${encodeURIComponent(wsId)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [inAddress, wsId, path, params]);

  // Going somewhere closes the drawer.
  useEffect(() => setDrawer(false), [path, params]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        if (window.matchMedia('(max-width: 899px)').matches) setDrawer((d) => !d);
        else setCollapse(!collapsed);
      }
      if (drawer && e.key === 'Escape') {
        setDrawer(false);
        menuBtn.current?.focus();
      }
      // Keep focus inside the open drawer.
      if (drawer && e.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input')].filter((x) => x.offsetParent);
        const first = items[0];
        const last = items[items.length - 1];
        const wrapTo = e.shiftKey ? (document.activeElement === first ? last : null) : document.activeElement === last ? first : null;
        if (wrapTo) {
          e.preventDefault();
          wrapTo.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [collapsed, drawer, setCollapse]);

  useEffect(() => {
    if (drawer) panel.current?.querySelector<HTMLElement>('a, button')?.focus();
  }, [drawer]);

  return (
    <div className="app" data-sb={collapsed ? 'closed' : 'open'} data-drawer={drawer ? 'open' : undefined}>
      <header className="mbar">
        <button
          ref={menuBtn}
          type="button"
          className="mbar-btn"
          aria-label={t.open}
          aria-expanded={drawer}
          aria-controls="sidebar"
          onClick={() => setDrawer(true)}
        >
          ☰
        </button>
        <Logo locale={locale} href={ws ? `/?w=${ws.id}` : '/'} />
      </header>
      {collapsed && (
        <button type="button" className="sb-reopen" aria-label={t.expand} title={`${t.expand} (⌘\\)`} onClick={() => setCollapse(false)}>
          ☰
        </button>
      )}
      {drawer && <button type="button" className="sb-scrim" aria-label={t.close} tabIndex={-1} onClick={() => setDrawer(false)} />}
      <aside ref={panel} id="sidebar" className="sb" aria-label={t.nav}>
        <div className="sb-top">
          <Logo locale={locale} href={ws ? `/?w=${ws.id}` : '/'} />
          <button type="button" className="sb-hide" aria-label={t.collapse} title={`${t.collapse} (⌘\\)`} onClick={() => (drawer ? setDrawer(false) : setCollapse(true))}>
            {drawer ? '✕' : '⇤'}
          </button>
        </div>
        {ws && <WorkspaceSwitcher workspaces={workspaces} current={ws} locale={locale} />}
        {ws && (
          <button type="button" className="sb-search" onClick={() => window.dispatchEvent(new Event(PALETTE_EVENT))}>
            <span>{t.search}</span>
            <kbd>⌘K</kbd>
          </button>
        )}
        {ws && <Nav ws={ws} locale={locale} />}
        {ws?.reconnect.needed && <ReconnectCard ws={ws} locale={locale} baseUrl={baseUrl} />}
        <div className="sb-account">
          <UserMenu {...account} locale={locale} up />
          <LangSwitch initial={locale} />
        </div>
      </aside>
      <div className="app-main">{children}</div>
      {ws && <CommandPalette ws={ws} locale={locale} />}
    </div>
  );
}

function WorkspaceSwitcher({ workspaces, current, locale }: { workspaces: SidebarWorkspace[]; current: SidebarWorkspace; locale: Locale }) {
  const t = messages(locale);
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Switching keeps you on the same kind of page; a table or a person belongs
  // to one workspace, so from those you land on the list or on Today.
  const base = path.startsWith('/office-hours') ? '/office-hours' : path.startsWith('/tables') ? '/tables' : '/';
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const single = workspaces.length < 2;
  return (
    <div className="sb-ws" ref={ref}>
      <button
        type="button"
        className="sb-ws-btn"
        aria-haspopup={single ? undefined : 'listbox'}
        aria-expanded={single ? undefined : open}
        disabled={single}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="keep-case sb-ws-name">{current.name}</span>
        <span className="sb-ws-count num">{t.people(current.members)}</span>
        {!single && <span aria-hidden="true">{open ? '▴' : '▾'}</span>}
      </button>
      {open && (
        <ul className="sb-ws-pop" role="listbox" aria-label={t.shell.workspaces}>
          {workspaces.map((w) => (
            <li key={w.id}>
              <Link
                role="option"
                aria-selected={w.id === current.id}
                className="sb-ws-opt"
                href={`${base}?w=${w.id}`}
                onClick={() => setOpen(false)}
                aria-label={t.shell.switchTo(w.name)}
              >
                <span className="keep-case">{w.name}</span>
                <span className="num">{t.people(w.members)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Nav({ ws, locale }: { ws: SidebarWorkspace; locale: Locale }) {
  const t = messages(locale).shell;
  const path = usePathname();
  const q = `?w=${encodeURIComponent(ws.id)}`;
  const [people, setPeople] = useState(ws.people);
  const [all, setAll] = useState(false);

  // Presence comes with each page render; between renders it refreshes every
  // minute while the tab is visible.
  useEffect(() => setPeople(ws.people), [ws.people]);
  useEffect(() => {
    const tick = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      presenceAction(ws.id)
        .then((p) => p && setPeople(p))
        .catch(() => {});
    }, 60_000);
    return () => clearInterval(tick);
  }, [ws.id]);

  const active = people.filter((p) => p.active).length;
  const shown = all ? people : people.slice(0, TEAM_SHOWN);
  const me = ws.people.find((p) => p.id === ws.me);
  const here = (href: string, exact = true) => (exact ? path === href : path.startsWith(href)) || undefined;

  return (
    <nav className="sb-nav" aria-label={t.nav}>
      <ul className="sb-pages">
        <li>
          <Link className="sb-item" href={`/${q}`} aria-current={here('/') && 'page'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></svg>
            {t.today}
            <span className="sb-count num" title={t.teamCount(active, people.length)}>{active}/{people.length}</span>
          </Link>
        </li>
        <li>
          <Link className="sb-item" href={`/office-hours${q}`} aria-current={here('/office-hours', false) && 'page'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
            {t.office}
          </Link>
        </li>
        {ws.me && (
          <li>
            <Link className="sb-item" href={`/users/${ws.me}${q}`} aria-current={here(`/users/${ws.me}`) && 'page'}>
              <Avatar name={me?.name ?? t.me} className="sb-av" />
              {t.me}
            </Link>
          </li>
        )}
      </ul>

      <div className="sb-sec">
        <Link className="sb-sec-title" href={`/tables${q}`} aria-current={here('/tables') && 'page'}>
          {t.tables}
        </Link>
        <NewTable workspaceId={ws.id} locale={locale} compact />
      </div>
      <ul className="sb-list">
        {ws.tables.map((tb) => (
          <li key={tb.id}>
            <Link className="sb-sub" href={`/tables/${tb.id}${q}`} aria-current={here(`/tables/${tb.id}`) && 'page'}>
              <span className="sb-emoji" aria-hidden="true">{tb.icon || '📄'}</span>
              <span className="sb-label">{tb.name}</span>
            </Link>
          </li>
        ))}
        {ws.tables.length === 0 && <li className="sb-none">{t.noTables}</li>}
      </ul>

      <div className="sb-sec">
        <span className="sb-sec-title is-static">
          {t.team} <span className="num">· {t.teamCount(active, people.length)}</span>
        </span>
      </div>
      <ul className="sb-list">
        {shown.map((p) => (
          <TeamLink key={p.id} p={p} href={`/users/${p.id}${q}`} you={p.id === ws.me} current={here(`/users/${p.id}`)} locale={locale} />
        ))}
        {people.length > TEAM_SHOWN && (
          <li>
            <button type="button" className="sb-more" onClick={() => setAll((a) => !a)}>
              {all ? t.showLess : t.showAll(people.length)}
            </button>
          </li>
        )}
      </ul>
    </nav>
  );
}

function TeamLink({ p, href, you, current, locale }: { p: SidebarPerson; href: string; you: boolean; current?: true; locale: Locale }) {
  const t = messages(locale).shell;
  return (
    <li>
      <Link className="sb-sub" href={href} aria-current={current && 'page'}>
        <span className="sb-dot" data-on={p.active || undefined} aria-label={p.active ? t.activeNow : t.away} role="img" />
        <span className="sb-label">{p.name}</span>
        {you && <span className="sb-you">{t.you}</span>}
      </Link>
    </li>
  );
}

// The "Activate updated" notice as a small card at the foot of the sidebar:
// a one-click reconnect for those who can, a message to forward for the rest.
function ReconnectCard({ ws, locale, baseUrl }: { ws: SidebarWorkspace; locale: Locale; baseUrl: string }) {
  const t = messages(locale).reconnect;
  const r = ws.reconnect;
  return (
    <aside className="sb-card" aria-labelledby="sb-card-title">
      <p className="sb-card-kicker" id="sb-card-title">{t.title}</p>
      {r.canReconnect ? (
        <>
          <p>{t.adminShort}</p>
          <a className="btn btn-pop sb-card-btn" href={`/api/slack/install?team=${encodeURIComponent(ws.id)}`}>
            {t.adminButton}
          </a>
        </>
      ) : (
        <>
          <p>{t.memberShort(r.admins.join(', '))}</p>
          <CopyButton text={t.message(`${baseUrl}/?w=${encodeURIComponent(ws.id)}`)} label={t.copyShort} done={t.copied} />
        </>
      )}
    </aside>
  );
}
