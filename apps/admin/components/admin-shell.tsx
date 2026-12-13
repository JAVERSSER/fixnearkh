"use client";

import { useRef, useState, type ReactNode } from "react";
import { Menu, Search } from "lucide-react";
import { ROLE_LABEL, type AdminRole } from "@fixnear/core";
import { Avatar, Drawer, IconButton, Logo, Sidebar, Topbar, type NavSection } from "@fixnear/ui";
import { LanguageSwitch } from "@fixnear/ui/i18n";
import { CommandPalette, PaletteTrigger, useAdminShortcuts } from "./command-palette";
import { NotificationBell, type NotificationBellHandle } from "./notification-bell";

type Props = { nav: NavSection[]; admin: { name: string; email?: string; role: AdminRole }; title: string; children: ReactNode };

export function AdminShell({ nav, admin, title, children }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const bell = useRef<NotificationBellHandle>(null);
  useAdminShortcuts({ nav, onPalette: () => setPaletteOpen((o) => !o), onNotifications: () => bell.current?.toggle() });
  const footer = (
    <div className="flex items-center gap-2.5">
      <Avatar name={admin.name} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium" title={admin.email}>{admin.name}</p>
        <p className="text-2xs text-ink-subtle">{ROLE_LABEL[admin.role]}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh min-w-0 overflow-x-clip lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-r border-line lg:block">
        <Sidebar header={<Logo suffix="Admin" />} sections={nav} footer={footer} />
      </aside>
      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title="Navigation">
        <Sidebar header={<Logo suffix="Admin" />} sections={nav} footer={footer} onNavigate={() => setMenuOpen(false)} />
      </Drawer>
      <div className="flex min-w-0 flex-col">
        <Topbar
          left={<IconButton className="-ml-2 lg:hidden" label="Open navigation" icon={<Menu />} onClick={() => setMenuOpen(true)} />}
          title={<span className="lg:hidden">{title}</span>}
          right={
            <>
              <PaletteTrigger onOpen={() => setPaletteOpen(true)} />
              <IconButton className="md:hidden" label="Search" icon={<Search />} onClick={() => setPaletteOpen(true)} />
              <NotificationBell ref={bell} />
              <LanguageSwitch className="hidden sm:inline-flex" />
            </>
          }
        />
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} nav={nav} />
        <main className="min-w-0 flex-1 overflow-x-clip px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</main>
      </div>
    </div>
  );
}
