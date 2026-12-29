"use client";

import { LogOut } from "lucide-react";
import { HelpItem } from "@/modules/guide/ui/HelpButton";
import { Avatar } from "@/shared/ui/Avatar";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/shared/ui/Menu";
import { SETTINGS } from "@/shared/ui/nav";
import { usePerson } from "@/shared/ui/shell/Shell";
import { BAR_GAP } from "@/shared/ui/shell/TopBar";
import { toast } from "@/shared/ui/Toast";
import { useSignOut } from "./useSignOut";

/** The picture at the end of the bar: who is signed in, Settings and signing out. */
export function AccountMenu() {
  const { name, email } = usePerson();
  const { busy, signOut } = useSignOut((title) => toast({ title, tone: "error" }));
  return (
    <Menu align="end" gap={BAR_GAP} trigger={<button type="button" aria-label={`Tài khoản của ${name}`} className="flat-button relative shrink-0 rounded-full"><Avatar name={name} className="size-11" /></button>}>
      <MenuLabel>
        <span className="block max-w-64 truncate text-sm text-foreground">{name}</span>
        <span className="block max-w-64 truncate font-medium">{email}</span>
      </MenuLabel>
      <MenuSeparator />
      <MenuItem href={SETTINGS.href} icon={<SETTINGS.icon aria-hidden />}>{SETTINGS.label}</MenuItem>
      <HelpItem />
      <MenuItem icon={<LogOut aria-hidden />} disabled={busy} onSelect={() => void signOut()}>Đăng xuất</MenuItem>
    </Menu>
  );
}
