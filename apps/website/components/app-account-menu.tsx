"use client";
import { useAppLabel } from "../lib/i18n/app-label";
import { useT } from "../lib/i18n/client";


import { AvatarWithFrame } from "./avatar-with-frame";
import { useMemberCosmetics } from "./reward-cosmetics";
import type { ReactElement } from "react";
import type { accountMenuLinks } from "../lib/app-account-menu";
import { AppLanguageSwitch } from "./app-language-switch";
import { AppLink } from "./app-link";
import { ClassInvitationsBadge } from "./navigation-counts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui-app/dropdown-menu";
import { MaterialIcon } from "./ui-app/material-icon";

export type AccountMenuProps = {
  trigger: ReactElement;
  /** The header menu also shows the account summary and settings; the sidebar menu is the short one. */
  full: boolean;
  avatarInitial: string;
  displayName: string;
  email: string;
  links: ReturnType<typeof accountMenuLinks>;
  onLogout: () => void;
};

/** Loaded by app-shell on demand: the menu library is not needed to show a screen. */
export function AccountMenu({
  trigger, full, avatarInitial, displayName, email, links: { profile, history }, onLogout, defaultOpen,
}: AccountMenuProps & { defaultOpen: boolean }) {
  const label = useAppLabel();
  const t = useT("app");
  const cosmetics = useMemberCosmetics();
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        side={full ? "bottom" : "top"}
        align={full ? "end" : "start"}
        sideOffset={8}
        className={`app-account-panel ${full ? "min-w-[280px] max-w-[320px]" : "min-w-[232px]"} rounded-2xl p-0`}
      >
        {full && (
          <>
            <div className="flex items-center gap-3 px-3 py-2">
              <AvatarWithFrame
                avatarKey={cosmetics.picture?.avatarKey}
                initial={avatarInitial}
                name={displayName}
                frameStyle={cosmetics.frame?.frameStyle}
                size={52}
                backgroundColor="var(--button-hover, #2958d8)"
                decorative
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-foreground">{displayName}</div>
                {cosmetics.title?.name && (
                  <div className="mt-0.5 truncate text-xs font-semibold text-primary">{cosmetics.title.name}</div>
                )}
                {email && <div className="mt-0.5 truncate text-xs text-muted-foreground">{email}</div>}
              </div>
            </div>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem asChild className="gap-3">
          <AppLink data-slot="dropdown-menu-item" href={profile.href} className="no-underline">
            <MaterialIcon name="person_outline" className="size-5 shrink-0 text-muted-foreground" />
            <span>{label(profile.label)}</span>
            <ClassInvitationsBadge />
          </AppLink>
        </DropdownMenuItem>
        {full && (
          <>
            {history && (
              <DropdownMenuItem asChild className="gap-3">
                <AppLink data-slot="dropdown-menu-item" href={history.href} className="no-underline">
                  <MaterialIcon name="history" className="size-5 shrink-0 text-muted-foreground" />
                  <span>{label(history.label)}</span>
                </AppLink>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild className="gap-3">
              <AppLink data-slot="dropdown-menu-item" href="/app/ho-so/giong-doc" className="no-underline">
                <MaterialIcon name="headphones_outlined" className="size-5 shrink-0 text-muted-foreground" />
                <span>{t("voiceSettings")}</span>
              </AppLink>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="gap-3">
              <AppLink data-slot="dropdown-menu-item" href="/app/ho-so/giao-dien" className="no-underline">
                <MaterialIcon name="accessibility_new_outlined" className="size-5 shrink-0 text-muted-foreground" />
                <span>{t("appearanceAccessibility")}</span>
              </AppLink>
            </DropdownMenuItem>
            <div className="app-account-lang-overflow" data-testid="app-account-language-overflow">
              <span className="app-account-lang-label">{t("language")}</span>
              <AppLanguageSwitch className="app-lang-switch-menu" testId="app-language-switch-menu" />
            </div>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          data-testid="app-logout"
          onSelect={onLogout}
          className="gap-3 text-[var(--ui-destructive-text)] focus:text-[var(--ui-destructive-text)]"
        >
          <MaterialIcon name="logout" className="size-5 shrink-0" />
          <span>{t("signOut")}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
