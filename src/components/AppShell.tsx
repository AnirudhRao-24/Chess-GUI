"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  HelpCircle,
  Languages,
  LogOut,
  Mail,
  Menu,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  AnalysisNavIcon,
  ArchiveFolderIcon,
  BotHeadIcon,
  ChessComMark,
  CoachAvatar,
  CommunityNavIcon,
  LeaderboardPodiumIcon,
  MedalBadgeIcon,
  OpeningExplorerIcon,
  OtherNavIcon,
  PlayNavIcon,
  ProfileBadgeIcon,
  SettingsGearIcon,
  StatsChartIcon,
  TrainNavIcon,
} from "./ChessIcons";
import { useApp } from "./AppProvider";
import { BoardSettingsModal } from "./BoardSettingsModal";
import type { FriendRecord } from "@/types/models";
import { getFriendsList } from "@/lib/firestore-db";

interface SubNavLink {
  href: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  dividerBefore?: boolean;
  action?: "settings";
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  matchPrefix: string[];
  subLinks: SubNavLink[];
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/play",
    label: "Play",
    icon: PlayNavIcon,
    iconColor: "",
    matchPrefix: ["/play", "/games"],
    subLinks: [
      { href: "/play/online", label: "Play Online", icon: PlayNavIcon },
      { href: "/play/computer", label: "Play Bots", icon: BotHeadIcon },
      { href: "/play/coach", label: "Play Coach", icon: CoachAvatar },
      { href: "/play/stats", label: "Stats", icon: StatsChartIcon, dividerBefore: true },
      { href: "/play/online/tournaments", label: "Tournaments", icon: MedalBadgeIcon },
      { href: "/games/archive", label: "Game History", icon: ArchiveFolderIcon },
    ],
  },
  {
    href: "/analysis",
    label: "Game Review",
    icon: AnalysisNavIcon,
    iconColor: "",
    matchPrefix: ["/analysis"],
    subLinks: [
      { href: "/analysis", label: "Analysis & Review", icon: AnalysisNavIcon },
      { href: "/analysis?view=setup", label: "Set Up Position", icon: SettingsGearIcon },
      { href: "/analysis?view=collections", label: "Game Collections", icon: ArchiveFolderIcon },
      { href: "/analysis?view=search", label: "Game Search", icon: AnalysisNavIcon },
      { href: "/analysis?view=explore", label: "Explore Openings", icon: OpeningExplorerIcon },
      { href: "/analysis?view=saved", label: "Saved Analysis", icon: StatsChartIcon },
      { href: "/analysis?view=classroom", label: "Classroom", icon: CoachAvatar },
    ],
  },
  {
    href: "/analysis?view=explore",
    label: "Train",
    icon: TrainNavIcon,
    iconColor: "",
    matchPrefix: [],
    subLinks: [
      { href: "/analysis?view=explore", label: "Openings", icon: OpeningExplorerIcon },
      { href: "/analysis", label: "Practice Analysis", icon: AnalysisNavIcon },
    ],
  },
  {
    href: "/social",
    label: "Community",
    icon: CommunityNavIcon,
    iconColor: "",
    matchPrefix: ["/social", "/leaderboard", "/profile"],
    subLinks: [
      { href: "/social", label: "Players", icon: CommunityNavIcon },
      { href: "/leaderboard", label: "Leaderboards", icon: LeaderboardPodiumIcon },
      { href: "/profile", label: "Profile", icon: ProfileBadgeIcon },
    ],
  },
  {
    href: "/analysis",
    label: "Other",
    icon: OtherNavIcon,
    iconColor: "",
    matchPrefix: ["/analysis"],
    subLinks: [
      { href: "/analysis", label: "Game Review", icon: AnalysisNavIcon },
      { href: "/leaderboard", label: "Leaderboard", icon: LeaderboardPodiumIcon },
      { href: "#settings", label: "Settings", icon: SettingsGearIcon, action: "settings" },
    ],
  },
];

function ChessPawnLogo() {
  return (
    <div className="flex items-center gap-[3px]">
      <ChessComMark className="w-[26px] h-[30px] shrink-0" />
      <span className="font-black text-[20px] leading-none tracking-[-0.03em] text-white">
        Chess<span className="font-bold text-[15px] text-white/95">.com</span>
      </span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    logout,
    settingsOpen,
    setSettingsOpen,
  } = useApp();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [footerPopover, setFooterPopover] = useState<
    "friends" | "messages" | "notifications" | "settings" | null
  >(null);
  const [friendsTab, setFriendsTab] = useState<"friends" | "requests">("friends");
  const [friendsSearch, setFriendsSearch] = useState("");
  const [friendsList, setFriendsList] = useState<FriendRecord[]>([]);
  const [messagesTab, setMessagesTab] = useState<"messages" | "chat">("messages");
  const [unreadOnly, setUnreadOnly] = useState(true);
  const footerPopoverRef = useRef<HTMLDivElement>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) {
        clearTimeout(hoverCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        footerPopoverRef.current &&
        !footerPopoverRef.current.contains(e.target as Node)
      ) {
        setFooterPopover(null);
      }
    }
    if (footerPopover) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [footerPopover]);

  useEffect(() => {
    if (!user || footerPopover !== "friends") return;
    let active = true;
    getFriendsList(user.id)
      .then((friends) => {
        if (active) setFriendsList(friends);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, footerPopover]);

  const openNavFlyout = (label: string) => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setHoveredNav(label);
  };

  const scheduleCloseNavFlyout = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = setTimeout(() => {
      setHoveredNav(null);
      hoverCloseTimerRef.current = null;
    }, 120);
  };

  const closeNavFlyoutNow = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setHoveredNav(null);
  };

  const sidebarContent = (isMobile = false) => {
    return (
      <div
        className={`flex flex-col h-full bg-[#262421] text-white ${
          isMobile
            ? "w-[232px] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            : "w-[170px] pt-2 pb-3"
        } px-2 select-none relative z-40 overflow-y-auto`}
      >
        {/* Top Brand Link */}
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center h-[52px] px-2 rounded-[5px] hover:bg-white/[0.04] transition"
        >
          <ChessPawnLogo />
        </Link>

        {/* Primary 7 Nav Items */}
        <nav className="mt-1 space-y-0.5 flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.matchPrefix.some((p) => pathname.startsWith(p));

            return (
              <div
                key={item.label}
                className="relative"
                onMouseEnter={() => !isMobile && openNavFlyout(item.label)}
                onMouseLeave={() => !isMobile && scheduleCloseNavFlyout()}
              >
                <Link
                  href={item.href}
                  onClick={() => {
                    closeNavFlyoutNow();
                    setMobileOpen(false);
                  }}
                  className={`flex items-center h-10 gap-3 px-2 rounded-[5px] text-[14px] font-semibold transition ${
                    active
                      ? "bg-white/[0.08] text-white"
                      : "text-white/[0.72] hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <Icon className={`w-6 h-6 shrink-0 ${item.iconColor}`} />
                  <span className="truncate">{item.label}</span>
                </Link>

                {/* Desktop Flyout Submenu with continuous hover bridge */}
                {!isMobile && hoveredNav === item.label && (
                  <div
                    className="absolute left-[calc(100%-4px)] -top-1 pt-1 pl-3 pr-2 pb-2 z-50"
                    onMouseEnter={() => openNavFlyout(item.label)}
                    onMouseLeave={scheduleCloseNavFlyout}
                  >
                    <div className="w-52 bg-[#262421] border border-white/10 shadow-2xl rounded-lg py-1.5">
                      {item.subLinks.map((sub) => {
                        const SubIcon = sub.icon;
                        return (
                          <React.Fragment key={sub.label}>
                            {sub.dividerBefore && (
                              <div className="my-1.5 border-t border-white/10" />
                            )}
                            {sub.action === "settings" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  closeNavFlyoutNow();
                                  setSettingsOpen(true);
                                }}
                                className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 text-[13px] font-semibold text-white/85 hover:bg-white/[0.06] hover:text-white transition"
                              >
                                {SubIcon && <SubIcon className="w-4 h-4 shrink-0" />}
                                <span>{sub.label}</span>
                              </button>
                            ) : (
                              <Link
                                href={sub.href}
                                onClick={closeNavFlyoutNow}
                                className="flex items-center gap-2.5 px-3.5 py-2 text-[13px] font-semibold text-white/85 hover:bg-white/[0.06] hover:text-white transition"
                              >
                                {SubIcon && (
                                  <SubIcon className="w-5 h-5 shrink-0 rounded-sm" />
                                )}
                                <span>{sub.label}</span>
                              </Link>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="flex-1" />

        {/* Bottom Stack: Search, Auth Buttons, Help & Support, English */}
        {/* Bottom Sidebar Footer matching Chess.com Screenshots 2..5 */}
        <div
          ref={!isMobile ? footerPopoverRef : undefined}
          className="relative mt-auto pt-2 space-y-1.5"
        >
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setFooterPopover(null);
              setSearchOpen(true);
            }}
            className="w-full h-9 flex items-center gap-3 px-2 rounded-[5px] text-white/[0.72] hover:bg-white/[0.05] hover:text-white text-[13px] font-semibold transition"
          >
            <Search className="w-[17px] h-[17px] shrink-0" />
            <span>Search</span>
          </button>

          {user ? (
            <>
              {/* Compact Profile Line */}
              <Link
                href="/profile"
                onClick={() => {
                  setMobileOpen(false);
                  setFooterPopover(null);
                }}
                className="w-full h-9 flex items-center gap-2.5 px-2 rounded-[5px] hover:bg-white/[0.05] transition group"
              >
                <div
                  className="w-6 h-6 rounded-[3px] flex items-center justify-center font-bold text-[11px] text-white shrink-0 overflow-hidden"
                  style={{ backgroundColor: user.avatar_color }}
                >
                  {user.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatar_url}
                      alt={user.display_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    user.display_name.slice(0, 1).toUpperCase()
                  )}
                </div>
                <span className="text-[13px] font-semibold text-white/85 group-hover:text-white truncate">
                  {user.display_name}
                </span>
              </Link>

              {/* 4 Bottom Utility Icons: Friends | Messages | Notifications | Settings */}
              <div className="grid grid-cols-4 gap-0.5 pt-0.5">
                {[
                  { id: "friends" as const, label: "Friends", Icon: Users },
                  { id: "messages" as const, label: "Messages", Icon: Mail },
                  { id: "notifications" as const, label: "Notifications", Icon: Bell },
                  { id: "settings" as const, label: "Settings", Icon: Settings },
                ].map(({ id, label, Icon }) => {
                  const active = footerPopover === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={label}
                      title={label}
                      onClick={() => {
                        if (isMobile) {
                          setMobileOpen(false);
                          if (id === "settings") setSettingsOpen(true);
                          else if (id === "friends") router.push("/social");
                          else if (id === "messages") router.push("/social");
                          else router.push("/profile");
                          return;
                        }
                        setFooterPopover((cur) => (cur === id ? null : id));
                      }}
                      className={`h-9 rounded-[5px] flex items-center justify-center transition ${
                        active
                          ? "bg-white/10 text-white"
                          : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      <Icon className="w-[17px] h-[17px]" />
                    </button>
                  );
                })}
              </div>

              {isMobile && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void logout();
                  }}
                  className="w-full mt-1 h-9 px-2.5 rounded-[5px] bg-white/[0.06] hover:bg-red-500/20 text-xs font-bold text-white/85 hover:text-red-300 flex items-center justify-center gap-2 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Log Out</span>
                </button>
              )}

              {/* Desktop Bottom Utility Popovers matching Screenshots 2..5 */}
              {!isMobile && footerPopover === "friends" && (
                <div className="absolute left-[calc(100%+8px)] bottom-0 w-[300px] bg-[#262421] border border-white/15 rounded-lg shadow-2xl overflow-hidden z-50">
                  <div className="grid grid-cols-2 border-b border-white/10 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setFriendsTab("friends")}
                      className={`py-3 text-center transition ${
                        friendsTab === "friends"
                          ? "text-white border-b-2 border-white"
                          : "text-[#9e9c98] hover:text-white"
                      }`}
                    >
                      Friends
                    </button>
                    <button
                      type="button"
                      onClick={() => setFriendsTab("requests")}
                      className={`py-3 text-center transition ${
                        friendsTab === "requests"
                          ? "text-white border-b-2 border-white"
                          : "text-[#9e9c98] hover:text-white"
                      }`}
                    >
                      Requests
                    </button>
                  </div>

                  <div className="p-3 space-y-2.5 max-h-[260px] overflow-y-auto">
                    {friendsTab === "friends" ? (
                      <>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#8b8985] absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={friendsSearch}
                            onChange={(e) => setFriendsSearch(e.target.value)}
                            placeholder="Search Friends"
                            className="w-full bg-[#312e2b] border border-white/10 rounded pl-8 pr-2.5 py-1.5 text-xs text-white placeholder-[#8b8985] focus:outline-none"
                          />
                        </div>
                        {(() => {
                          const q = friendsSearch.trim().toLowerCase();
                          const shown = friendsList.filter(
                            (f) =>
                              !q ||
                              f.display_name.toLowerCase().includes(q) ||
                              f.username.toLowerCase().includes(q)
                          );
                          if (shown.length === 0) {
                            return (
                              <div className="py-6 text-center text-xs text-[#9e9c98]">
                                {friendsList.length === 0
                                  ? "No friends added yet."
                                  : "No matching friends."}
                              </div>
                            );
                          }
                          return shown.map((f) => (
                            <div
                              key={f.id}
                              className="flex items-center justify-between gap-2 py-1"
                            >
                              <Link
                                href={`/profile?user=${encodeURIComponent(f.username)}`}
                                onClick={() => setFooterPopover(null)}
                                className="flex items-center gap-2.5 min-w-0 hover:opacity-90"
                              >
                                <div
                                  className="w-7 h-7 rounded flex items-center justify-center text-xs font-bold text-white shrink-0 overflow-hidden"
                                  style={{ backgroundColor: f.avatar_color }}
                                >
                                  {f.avatar_url ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={f.avatar_url}
                                      alt={f.display_name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    f.display_name.slice(0, 1).toUpperCase()
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white truncate">
                                    {f.username}
                                  </div>
                                  <div className="text-[11px] text-[#8b8985] truncate">
                                    {f.display_name}
                                  </div>
                                </div>
                              </Link>
                              <Link
                                href="/play/online?friend=1"
                                onClick={() => setFooterPopover(null)}
                                title="Challenge Friend"
                                className="p-1.5 rounded hover:bg-white/10 text-[#9e9c98] hover:text-white"
                              >
                                <UserPlus className="w-4 h-4" />
                              </Link>
                            </div>
                          ));
                        })()}
                      </>
                    ) : (
                      <div className="py-8 text-center text-xs text-[#9e9c98]">
                        No pending friend requests.
                      </div>
                    )}
                  </div>

                  <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#21201d]">
                    <Link
                      href="/social"
                      onClick={() => setFooterPopover(null)}
                      className="text-xs font-bold text-[#c7c5c0] hover:text-white"
                    >
                      See All Friends
                    </Link>
                  </div>
                </div>
              )}

              {!isMobile && footerPopover === "messages" && (
                <div className="absolute left-[calc(100%+8px)] bottom-0 w-[300px] bg-[#262421] border border-white/15 rounded-lg shadow-2xl overflow-hidden z-50">
                  <div className="grid grid-cols-2 border-b border-white/10 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setMessagesTab("messages")}
                      className={`py-3 text-center transition ${
                        messagesTab === "messages"
                          ? "text-white border-b-2 border-white"
                          : "text-[#9e9c98] hover:text-white"
                      }`}
                    >
                      Messages
                    </button>
                    <button
                      type="button"
                      onClick={() => setMessagesTab("chat")}
                      className={`py-3 text-center transition ${
                        messagesTab === "chat"
                          ? "text-white border-b-2 border-white"
                          : "text-[#9e9c98] hover:text-white"
                      }`}
                    >
                      Chat
                    </button>
                  </div>
                  <div className="py-12 px-5 text-center space-y-1.5">
                    <Mail className="w-8 h-8 text-[#8b8985] mx-auto" />
                    <div className="text-sm font-bold text-white">No messages yet</div>
                    <p className="text-xs text-[#9e9c98]">
                      Messages with other players and game invites will appear here.
                    </p>
                  </div>
                  <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#21201d] flex items-center justify-between">
                    <Link
                      href="/social"
                      onClick={() => setFooterPopover(null)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#c7c5c0] hover:text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Message</span>
                    </Link>
                  </div>
                </div>
              )}

              {!isMobile && footerPopover === "notifications" && (
                <div className="absolute left-[calc(100%+8px)] bottom-0 w-[300px] bg-[#262421] border border-white/15 rounded-lg shadow-2xl overflow-hidden z-50">
                  <div className="py-14 px-6 text-center space-y-2">
                    <Bell className="w-10 h-10 text-[#9e9c98] mx-auto" fill="currentColor" />
                    <div className="text-sm font-extrabold text-white">
                      You&apos;re All Caught Up!
                    </div>
                    <p className="text-xs text-[#9e9c98] leading-relaxed">
                      Notifications about players you follow, games, and more will appear here
                    </p>
                  </div>
                  <div className="px-3.5 py-2.5 border-t border-white/10 bg-[#21201d] flex items-center justify-between">
                    <MoreHorizontal className="w-4 h-4 text-[#9e9c98]" />
                    <button
                      type="button"
                      onClick={() => setUnreadOnly((v) => !v)}
                      className="flex items-center gap-2 text-xs font-semibold text-[#c7c5c0]"
                    >
                      <span>Only show unread</span>
                      <span
                        className={`relative w-9 h-5 rounded-full transition-colors ${
                          unreadOnly ? "bg-[#81b64c]" : "bg-[#4d4a46]"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                            unreadOnly ? "left-[18px]" : "left-0.5"
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {!isMobile && footerPopover === "settings" && (
                <div className="absolute left-[calc(100%+8px)] bottom-0 w-[230px] bg-[#262421] border border-white/15 rounded-lg shadow-2xl py-1.5 z-50 text-[13px] font-semibold text-[#dad8d4]">
                  <button
                    type="button"
                    onClick={() => {
                      setFooterPopover(null);
                      setSettingsOpen(true);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/[0.06] hover:text-white text-left transition"
                  >
                    <Settings className="w-4 h-4 text-[#9e9c98]" />
                    <span>All Settings</span>
                  </button>
                  <Link
                    href="/profile"
                    onClick={() => setFooterPopover(null)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/[0.06] hover:text-white transition"
                  >
                    <SlidersHorizontal className="w-4 h-4 text-[#9e9c98]" />
                    <span>Customize Sidebar</span>
                  </Link>
                  <Link
                    href="/social"
                    onClick={() => setFooterPopover(null)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/[0.06] hover:text-white transition"
                  >
                    <HelpCircle className="w-4 h-4 text-[#9e9c98]" />
                    <span>Help &amp; Support</span>
                  </Link>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={() => {
                      setFooterPopover(null);
                      void logout();
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/[0.06] hover:text-white text-left transition"
                  >
                    <LogOut className="w-4 h-4 text-[#9e9c98]" />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="space-y-2 pt-1">
                <Link
                  href="/auth?mode=register"
                  onClick={() => setMobileOpen(false)}
                  className="chess-btn-green w-full h-10 flex items-center justify-center rounded-xl text-[14px]"
                >
                  Sign Up
                </Link>
                <Link
                  href="/auth?mode=login"
                  onClick={() => setMobileOpen(false)}
                  className="chess-btn-secondary w-full h-10 flex items-center justify-center rounded-xl text-[14px]"
                >
                  Log In
                </Link>
              </div>

              <div className="pt-1 space-y-0.5 text-[13px] font-semibold text-white/[0.72]">
                <Link
                  href="/social"
                  onClick={() => setMobileOpen(false)}
                  className="w-full h-9 flex items-center gap-3 px-2 rounded-[5px] hover:bg-white/[0.05] hover:text-white transition"
                >
                  <HelpCircle className="w-[18px] h-[18px] shrink-0" />
                  <span className="truncate">Help &amp; Support</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="w-full h-9 flex items-center gap-3 px-2 rounded-[5px] hover:bg-white/[0.05] hover:text-white transition"
                >
                  <Languages className="w-[18px] h-[18px] shrink-0" />
                  <span className="truncate">English</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="w-full h-9 flex items-center gap-3 px-2 rounded-[5px] hover:bg-white/[0.05] hover:text-white transition"
                >
                  <Settings className="w-[18px] h-[18px] shrink-0" />
                  <span>Settings</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#302e2b]">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 bg-[#262421] border-b border-black/40 sticky top-0 z-40">
        <Link href="/">
          <ChessPawnLogo />
        </Link>
        <div className="flex items-center gap-2">
          {!user ? (
            <Link
              href="/auth?mode=register"
              className="chess-btn-green px-3 py-1 rounded-[5px] text-xs"
            >
              Sign Up
            </Link>
          ) : (
            <Link
              href="/profile"
              className="px-2.5 py-1 rounded bg-white/10 text-xs font-bold text-white max-w-[145px] truncate"
            >
              {user.display_name} ({user.rapid_rating})
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="p-1.5 rounded bg-white/10 text-white"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="relative z-10">{sidebarContent(true)}</div>
          <div
            className="flex-1 bg-black/60"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Desktop Fixed Rail */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen z-40">
        {sidebarContent(false)}
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 overflow-x-hidden px-3 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5 lg:px-8">{children}</main>

      {/* Quick Search Modal */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center pt-20 p-4">
          <div className="bg-[#262421] border border-white/15 rounded-xl p-4 max-w-md w-full space-y-3 shadow-2xl">
            <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
              <Search className="w-4 h-4 text-white/60" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && searchQuery.trim()) {
                    setSearchOpen(false);
                    router.push(
                      `/profile?user=${encodeURIComponent(searchQuery.trim())}`
                    );
                  }
                }}
                placeholder="Search player username (e.g. MagnusCarlsen)..."
                className="flex-1 bg-transparent text-sm text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="text-white/60 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {[
                { label: "Play Online", href: "/play?mode=online" },
                { label: "Play Bots", href: "/play?mode=bot" },
                { label: "Game Review", href: "/analysis" },
                { label: "Leaderboard", href: "/leaderboard" },
              ].map((shortcut) => (
                <Link
                  key={shortcut.label}
                  href={shortcut.href}
                  onClick={() => setSearchOpen(false)}
                  className="px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-white/85"
                >
                  {shortcut.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Board & Game Settings Modal */}
      {settingsOpen && <BoardSettingsModal />}
    </div>
  );
}
