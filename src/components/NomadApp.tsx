"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { compressImageFile } from "@/lib/helpers";
import { createClient } from "@/lib/supabase/client";
import type { EventWithDetails, Profile } from "@/lib/types";
import { AdminScreen } from "./AdminScreen";
import { AuthScreen } from "./AuthScreen";
import { BottomNav, type AppTab } from "./BottomNav";
import { ChatsScreen } from "./ChatsScreen";
import { ChatThread } from "./ChatThread";
import { DiscoverScreen } from "./DiscoverScreen";
import { DiscussionScreen } from "./DiscussionScreen";
import { EventChatThread } from "./EventChatThread";
import { EventsScreen } from "./EventsScreen";
import { PendingScreen } from "./PendingScreen";
import { ProfileScreen } from "./ProfileScreen";

export function NomadApp() {
  const [initializing, setInitializing] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("discover");
  const [activeChat, setActiveChat] = useState<{
    conversationId: string;
    peer: Profile;
  } | null>(null);
  const [activeEventChat, setActiveEventChat] = useState<{
    event: EventWithDetails;
    returnTab: "events" | "chats";
  } | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [discoverRefresh, setDiscoverRefresh] = useState(0);
  const [hideBottomNav, setHideBottomNav] = useState(false);
  const pendingSignupPhotoRef = useRef<File | null>(null);
  const photoUploadPromiseRef = useRef<Promise<void> | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const inFlightLoadRef = useRef<Promise<void> | null>(null);

  const resetSignedOutState = useCallback(() => {
    loadedUserIdRef.current = null;
    setSessionUserId(null);
    setProfile(null);
    setLoadError(null);
    setActiveChat(null);
    setActiveEventChat(null);
    setUnreadCount(0);
    setPendingCount(0);
    setInitializing(false);
  }, []);

  const refreshBadgeCounts = useCallback(
    async (userId: string, role: Profile["role"]) => {
      const supabase = createClient();

      const [{ count: dmUnread }, { data: myParts }] = await Promise.all([
        supabase
          .from("messages")
          .select("id", { count: "exact", head: true })
          .neq("sender_id", userId)
          .is("read_at", null),
        supabase
          .from("event_participants")
          .select("event_id, last_read_at")
          .eq("user_id", userId),
      ]);

      let eventUnread = 0;
      const parts =
        (myParts as { event_id: string; last_read_at: string }[]) ?? [];
      if (parts.length > 0) {
        const readMap = new Map<string, number>();
        let earliestMs = Infinity;
        parts.forEach((p) => {
          const ms = new Date(p.last_read_at).getTime();
          readMap.set(p.event_id, ms);
          if (ms < earliestMs) earliestMs = ms;
        });

        const { data: evMsgs } = await supabase
          .from("event_messages")
          .select("event_id, created_at")
          .in("event_id", Array.from(readMap.keys()))
          .neq("sender_id", userId)
          .gt("created_at", new Date(earliestMs).toISOString());

        (
          (evMsgs as { event_id: string; created_at: string }[]) ?? []
        ).forEach((m) => {
          const lastRead = readMap.get(m.event_id);
          if (
            lastRead !== undefined &&
            new Date(m.created_at).getTime() > lastRead
          ) {
            eventUnread += 1;
          }
        });
      }

      setUnreadCount((dmUnread ?? 0) + eventUnread);

      if (role === "admin") {
        const { count: pCount } = await supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending");
        setPendingCount(pCount ?? 0);
      }
    },
    []
  );

  const loadSessionAndProfile = useCallback(
    async (options?: { knownUserId?: string; force?: boolean }) => {
      const force = options?.force ?? false;

      if (!force && inFlightLoadRef.current) {
        return inFlightLoadRef.current;
      }

      if (
        !force &&
        options?.knownUserId &&
        loadedUserIdRef.current === options.knownUserId &&
        !pendingSignupPhotoRef.current
      ) {
        setInitializing(false);
        return;
      }

      const task = (async () => {
        const supabase = createClient();
        let userId = options?.knownUserId ?? null;

        if (!userId) {
          const {
            data: { user },
            error: userError,
          } = await supabase.auth.getUser();

          if (userError || !user) {
            resetSignedOutState();
            return;
          }
          userId = user.id;
        }

        setSessionUserId(userId);

        // If the resident selected an optional photo during signup, upload it now
        // and ensure concurrent auth callbacks wait for it before reading profiles.
        const signupPhoto = pendingSignupPhotoRef.current;
        if (signupPhoto) {
          pendingSignupPhotoRef.current = null;
          photoUploadPromiseRef.current = (async () => {
            try {
              const compressed = await compressImageFile(signupPhoto);
              const path = `${userId}/avatar-${Date.now()}.jpg`;
              const { error: uploadError } = await supabase.storage
                .from("avatars")
                .upload(path, compressed, {
                  contentType: "image/jpeg",
                  upsert: true,
                });
              if (!uploadError) {
                const { data: urlData } = supabase.storage
                  .from("avatars")
                  .getPublicUrl(path);
                await supabase
                  .from("profiles")
                  .update({ avatar_url: urlData.publicUrl })
                  .eq("id", userId);
              } else {
                console.error("Signup avatar upload failed:", uploadError);
              }
            } catch (err) {
              console.error("Signup avatar processing failed:", err);
            } finally {
              photoUploadPromiseRef.current = null;
            }
          })();
        }

        if (photoUploadPromiseRef.current) {
          await photoUploadPromiseRef.current;
        }

        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", userId)
          .single();

        if (profileError || !data) {
          console.error("Failed to load profile:", profileError);
          loadedUserIdRef.current = null;
          setProfile(null);
          setLoadError(
            profileError?.message ||
              "Signed in, but no profile row was found. Make sure supabase/migrations/001_init.sql has been executed in Supabase SQL Editor."
          );
          setInitializing(false);
          return;
        }

        setLoadError(null);
        const loaded = data as Profile;
        loadedUserIdRef.current = loaded.id;
        setProfile(loaded);

        if (loaded.status === "approved") {
          await refreshBadgeCounts(loaded.id, loaded.role);
        }

        setInitializing(false);
      })();

      inFlightLoadRef.current = task;
      try {
        await task;
      } finally {
        if (inFlightLoadRef.current === task) {
          inFlightLoadRef.current = null;
        }
      }
    },
    [refreshBadgeCounts, resetSignedOutState]
  );

  useEffect(() => {
    let active = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const supabase = createClient();

    const scheduleLoad = (userId: string) => {
      const id = setTimeout(() => {
        if (active) {
          void loadSessionAndProfile({ knownUserId: userId });
        }
      }, 0);
      timers.push(id);
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event: AuthChangeEvent, session: Session | null) => {
        if (!active) return;

        if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
          return;
        }

        if (event === "SIGNED_OUT") {
          resetSignedOutState();
          return;
        }

        if (event === "INITIAL_SESSION") {
          if (!session?.user) {
            resetSignedOutState();
            return;
          }
          scheduleLoad(session.user.id);
          return;
        }

        if (event === "SIGNED_IN" && session?.user) {
          if (
            loadedUserIdRef.current === session.user.id &&
            !pendingSignupPhotoRef.current
          ) {
            return;
          }
          scheduleLoad(session.user.id);
        }
      }
    );

    return () => {
      active = false;
      timers.forEach(clearTimeout);
      subscription.unsubscribe();
    };
  }, [loadSessionAndProfile, resetSignedOutState]);

  const profileId = profile?.id ?? null;
  const profileStatus = profile?.status ?? null;
  const profileRole = profile?.role ?? null;

  // Keep Chats & Admin nav badges live across every tab
  useEffect(() => {
    if (!profileId || profileStatus !== "approved" || !profileRole) return;

    const supabase = createClient();
    let debounceId: ReturnType<typeof setTimeout> | null = null;

    const scheduleBadgeRefresh = () => {
      if (debounceId) clearTimeout(debounceId);
      debounceId = setTimeout(() => {
        void refreshBadgeCounts(profileId, profileRole);
      }, 250);
    };

    const channel = supabase
      .channel(`nav-badges:${profileId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages" },
        scheduleBadgeRefresh
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "event_messages" },
        scheduleBadgeRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "event_participants",
          filter: `user_id=eq.${profileId}`,
        },
        scheduleBadgeRefresh
      );

    if (profileRole === "admin") {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        scheduleBadgeRefresh
      );
    }

    channel.subscribe();

    return () => {
      if (debounceId) clearTimeout(debounceId);
      supabase.removeChannel(channel);
    };
  }, [profileId, profileStatus, profileRole, refreshBadgeCounts]);

  // Match mobile iOS bottom safe-area gutter to slate on Discover vs sheet tabs
  useEffect(() => {
    const isDiscover =
      profileStatus === "approved" &&
      !activeChat &&
      !activeEventChat &&
      activeTab === "discover";
    document.documentElement.toggleAttribute("data-discover-tab", isDiscover);
    return () => {
      document.documentElement.removeAttribute("data-discover-tab");
    };
  }, [profileStatus, activeChat, activeEventChat, activeTab]);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    resetSignedOutState();
    setActiveTab("discover");
  };

  if (initializing) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#C6CDD1] dark:bg-[#435A66] text-[#435A66] dark:text-white gap-4">
        <h1 className="font-display text-4xl tracking-tight">
          <span className="text-[#435A66] dark:text-white">NOMAD</span>
          <span className="text-[#997F46]">NOW</span>
        </h1>
        <Loader2 className="w-6 h-6 animate-spin text-[#435A66]/80 dark:text-white/85" />
      </div>
    );
  }

  if (sessionUserId && loadError) {
    return (
      <div className="flex-1 flex flex-col bg-[#C6CDD1] dark:bg-[#435A66] text-[#435A66] dark:text-white">
        <header className="px-5 pb-4 safe-top">
          <h1 className="font-display text-3xl tracking-tight">
            <span className="text-[#435A66] dark:text-white">NOMAD</span>
            <span className="text-[#997F46]">NOW</span>
          </h1>
        </header>
        <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] text-neutral-800 dark:text-neutral-100 rounded-t-[28px] p-6 space-y-4">
          <h2 className="font-condensed text-2xl font-extrabold uppercase text-[#A82337] dark:text-[#f07587]">
            Profile Load Error
          </h2>
          <p className="text-sm text-neutral-700 dark:text-neutral-200 bg-[#D5DADF] dark:bg-[#2C3034] p-3.5 rounded-2xl break-words">
            {loadError}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loadSessionAndProfile({ force: true })}
              className="flex-1 py-3 rounded-2xl bg-[#435A66] text-white text-sm font-bold cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex-1 py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#2C3034] text-neutral-700 dark:text-neutral-200 text-sm font-bold cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <AuthScreen
        onAuthenticated={() => loadSessionAndProfile()}
        onQueueSignupPhoto={(file) => {
          pendingSignupPhotoRef.current = file;
        }}
      />
    );
  }

  if (profile.status !== "approved") {
    return (
      <PendingScreen
        profile={profile}
        onRefresh={() => loadSessionAndProfile({ force: true })}
        onSignOut={handleSignOut}
      />
    );
  }

  if (activeChat) {
    return (
      <ChatThread
        conversationId={activeChat.conversationId}
        peer={activeChat.peer}
        currentUserId={profile.id}
        onBack={() => {
          setActiveChat(null);
          setActiveTab("chats");
          void refreshBadgeCounts(profile.id, profile.role);
        }}
        onBlocked={() => {
          setActiveChat(null);
          setDiscoverRefresh((n) => n + 1);
          setActiveTab("chats");
          void refreshBadgeCounts(profile.id, profile.role);
        }}
      />
    );
  }

  if (activeEventChat) {
    return (
      <EventChatThread
        event={activeEventChat.event}
        currentUserId={profile.id}
        onBack={() => {
          const backTab = activeEventChat.returnTab;
          setActiveEventChat(null);
          setActiveTab(backTab);
          void refreshBadgeCounts(profile.id, profile.role);
        }}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
      {activeTab === "discover" && (
        <DiscoverScreen
          currentUser={profile}
          refreshTrigger={discoverRefresh}
          onOpenChat={(conversationId, peer) =>
            setActiveChat({ conversationId, peer })
          }
        />
      )}

      {activeTab === "discussions" && (
        <DiscussionScreen
          currentUser={profile}
          onThreadOpenChange={setHideBottomNav}
        />
      )}

      {activeTab === "events" && (
        <EventsScreen
          currentUser={profile}
          onOpenEventChat={(event) =>
            setActiveEventChat({ event, returnTab: "events" })
          }
        />
      )}

      {activeTab === "chats" && (
        <ChatsScreen
          currentUserId={profile.id}
          onOpenChat={(conversationId, peer) =>
            setActiveChat({ conversationId, peer })
          }
          onOpenEventChat={(event) =>
            setActiveEventChat({ event, returnTab: "chats" })
          }
          onUnreadCountChange={setUnreadCount}
        />
      )}

      {activeTab === "profile" && (
        <ProfileScreen
          profile={profile}
          onProfileUpdated={() => loadSessionAndProfile({ force: true })}
          onSkippedReset={() => setDiscoverRefresh((n) => n + 1)}
          onSignOut={handleSignOut}
        />
      )}

      {activeTab === "admin" && profile.role === "admin" && (
        <AdminScreen
          currentUserId={profile.id}
          onPendingCountChange={setPendingCount}
        />
      )}

      {!hideBottomNav && (
        <BottomNav
          activeTab={activeTab}
          onSelect={(tab) => {
            setHideBottomNav(false);
            setActiveTab(tab);
          }}
          isAdmin={profile.role === "admin"}
          unreadCount={unreadCount}
          pendingCount={pendingCount}
        />
      )}
    </div>
  );
}
