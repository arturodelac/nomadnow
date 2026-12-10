"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { compressImageFile, formatShortTime } from "@/lib/helpers";
import { createClient } from "@/lib/supabase/client";
import type {
  DiscussionCommentRow,
  DiscussionCommentWithAuthor,
  DiscussionPostRow,
  DiscussionPostWithDetails,
  DiscussionVoteRow,
  Profile,
  ProfileSummary,
} from "@/lib/types";
import { Avatar } from "./Avatar";

interface DiscussionScreenProps {
  currentUser: Profile;
  onThreadOpenChange?: (open: boolean) => void;
}

export function DiscussionScreen({
  currentUser,
  onThreadOpenChange,
}: DiscussionScreenProps) {
  const { t, locale } = useI18n();
  const [posts, setPosts] = useState<DiscussionPostWithDetails[]>([]);
  const profilesByIdRef = useRef<Map<string, ProfileSummary>>(new Map());
  const [loading, setLoading] = useState(true);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  // Comments state for selected post
  const [comments, setComments] = useState<DiscussionCommentWithAuthor[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [sendingComment, setSendingComment] = useState(false);

  // Create post modal state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Always revoke temporary object URLs when replaced or on unmount
  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const loadPosts = useCallback(async () => {
    const supabase = createClient();
    const [
      { data: postRows },
      { data: voteRows },
      { data: commentRows },
      { data: profileRows },
    ] = await Promise.all([
      supabase
        .from("discussion_posts")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("discussion_votes").select("post_id, user_id, vote"),
      supabase.from("discussion_comments").select("id, post_id"),
      supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url")
        .eq("status", "approved"),
    ]);

    const profileMap = new Map<string, ProfileSummary>();
    ((profileRows as ProfileSummary[]) ?? []).forEach((p) =>
      profileMap.set(p.id, p)
    );
    profilesByIdRef.current = profileMap;

    const likesMap = new Map<string, number>();
    const dislikesMap = new Map<string, number>();
    const myVoteMap = new Map<string, -1 | 1>();

    ((voteRows as Pick<DiscussionVoteRow, "post_id" | "user_id" | "vote">[]) ?? []).forEach((v) => {
      if (v.vote === 1) {
        likesMap.set(v.post_id, (likesMap.get(v.post_id) ?? 0) + 1);
      } else if (v.vote === -1) {
        dislikesMap.set(v.post_id, (dislikesMap.get(v.post_id) ?? 0) + 1);
      }
      if (v.user_id === currentUser.id) {
        myVoteMap.set(v.post_id, v.vote);
      }
    });

    const commentsCountMap = new Map<string, number>();
    ((commentRows as { id: string; post_id: string }[]) ?? []).forEach((c) => {
      commentsCountMap.set(
        c.post_id,
        (commentsCountMap.get(c.post_id) ?? 0) + 1
      );
    });

    const enriched: DiscussionPostWithDetails[] = (
      (postRows as DiscussionPostRow[]) ?? []
    ).map((p) => ({
      ...p,
      author: profileMap.get(p.author_id) ?? null,
      likesCount: likesMap.get(p.id) ?? 0,
      dislikesCount: dislikesMap.get(p.id) ?? 0,
      myVote: myVoteMap.get(p.id) ?? 0,
      commentsCount: commentsCountMap.get(p.id) ?? 0,
    }));

    setPosts(enriched);
    setLoading(false);
  }, [currentUser.id]);

  useEffect(() => {
    loadPosts();

    const supabase = createClient();
    let debounceId: ReturnType<typeof setTimeout> | null = null;
    const scheduleFeedRefresh = () => {
      if (debounceId) clearTimeout(debounceId);
      debounceId = setTimeout(() => {
        void loadPosts();
      }, 250);
    };

    const channel = supabase
      .channel(`discussions-feed:${currentUser.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "discussion_posts" },
        scheduleFeedRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "discussion_votes" },
        scheduleFeedRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "discussion_comments" },
        scheduleFeedRefresh
      )
      .subscribe();

    return () => {
      if (debounceId) clearTimeout(debounceId);
      supabase.removeChannel(channel);
    };
  }, [currentUser.id, loadPosts]);

  const loadCommentsForPost = useCallback(
    async (postId: string, showSpinner = false) => {
      if (showSpinner) setLoadingComments(true);
      const supabase = createClient();
      const { data } = await supabase
        .from("discussion_comments")
        .select("*")
        .eq("post_id", postId)
        .order("created_at", { ascending: true });

      const enriched: DiscussionCommentWithAuthor[] = (
        (data as DiscussionCommentRow[]) ?? []
      ).map((c) => ({
        ...c,
        author: profilesByIdRef.current.get(c.author_id) ?? null,
      }));
      setComments(enriched);
      if (showSpinner) setLoadingComments(false);
    },
    []
  );

  useEffect(() => {
    onThreadOpenChange?.(Boolean(selectedPostId));
    return () => {
      onThreadOpenChange?.(false);
    };
  }, [selectedPostId, onThreadOpenChange]);

  useEffect(() => {
    if (!selectedPostId) {
      setComments([]);
      return;
    }

    void loadCommentsForPost(selectedPostId, true);

    const supabase = createClient();
    let debounceId: ReturnType<typeof setTimeout> | null = null;
    const scheduleCommentsRefresh = () => {
      if (debounceId) clearTimeout(debounceId);
      debounceId = setTimeout(() => {
        void loadCommentsForPost(selectedPostId, false);
      }, 150);
    };

    const channel = supabase
      .channel(`discussion-comments:${selectedPostId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "discussion_comments",
          filter: `post_id=eq.${selectedPostId}`,
        },
        scheduleCommentsRefresh
      )
      .subscribe();

    return () => {
      if (debounceId) clearTimeout(debounceId);
      supabase.removeChannel(channel);
    };
  }, [selectedPostId, loadCommentsForPost]);

  const selectedPost = useMemo(
    () => posts.find((p) => p.id === selectedPostId) ?? null,
    [posts, selectedPostId]
  );

  const handleVote = async (post: DiscussionPostWithDetails, value: 1 | -1) => {
    const nextVote: -1 | 0 | 1 = post.myVote === value ? 0 : value;

    // Optimistic update
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== post.id) return p;
        let likes = p.likesCount;
        let dislikes = p.dislikesCount;
        if (p.myVote === 1) likes -= 1;
        if (p.myVote === -1) dislikes -= 1;
        if (nextVote === 1) likes += 1;
        if (nextVote === -1) dislikes += 1;
        return {
          ...p,
          myVote: nextVote,
          likesCount: Math.max(0, likes),
          dislikesCount: Math.max(0, dislikes),
        };
      })
    );

    const supabase = createClient();
    let voteError: unknown = null;

    if (nextVote === 0) {
      const { error } = await supabase
        .from("discussion_votes")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", currentUser.id);
      voteError = error;
    } else {
      const { error } = await supabase.from("discussion_votes").upsert(
        {
          post_id: post.id,
          user_id: currentUser.id,
          vote: nextVote,
        },
        { onConflict: "post_id,user_id" }
      );
      voteError = error;
    }

    if (voteError) {
      // Roll back optimistic state if the network/DB write failed
      void loadPosts();
    }
  };

  const handleDeletePost = async (post: DiscussionPostWithDetails) => {
    if (!window.confirm(t.discussions.deletePostConfirm)) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("discussion_posts")
      .delete()
      .eq("id", post.id);
    if (!error) {
      if (post.image_url) {
        const marker = "/storage/v1/object/public/discussion-images/";
        const idx = post.image_url.indexOf(marker);
        if (idx !== -1) {
          const storagePath = decodeURIComponent(
            post.image_url.slice(idx + marker.length)
          );
          await supabase.storage
            .from("discussion-images")
            .remove([storagePath])
            .catch(() => {});
        }
      }
      setSelectedPostId(null);
      await loadPosts();
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPostId) return;
    const trimmed = commentDraft.trim();
    if (!trimmed || sendingComment) return;

    setSendingComment(true);
    setCommentDraft("");

    try {
      const supabase = createClient();
      const { error } = await supabase.from("discussion_comments").insert({
        post_id: selectedPostId,
        author_id: currentUser.id,
        body: trimmed.slice(0, 1000),
      });
      if (error) {
        setCommentDraft(trimmed);
      } else {
        await loadCommentsForPost(selectedPostId, false);
      }
    } finally {
      setSendingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!selectedPostId) return;
    if (!window.confirm(t.discussions.deleteCommentConfirm)) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("discussion_comments")
      .delete()
      .eq("id", commentId);
    if (!error) {
      await loadCommentsForPost(selectedPostId, false);
    }
  };

  const handlePickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearCreateForm = () => {
    setTitle("");
    setBody("");
    setImageFile(null);
    setImagePreview(null);
    setCreateError(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setCreating(true);
    setCreateError(null);
    const supabase = createClient();

    try {
      let uploadedUrl: string | null = null;
      if (imageFile) {
        const compressed = await compressImageFile(imageFile, 1200);
        const path = `${currentUser.id}/post-${Date.now()}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from("discussion-images")
          .upload(path, compressed, {
            contentType: "image/jpeg",
            upsert: true,
          });
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage
          .from("discussion-images")
          .getPublicUrl(path);
        uploadedUrl = urlData.publicUrl;
      }

      const { error: insertError } = await supabase
        .from("discussion_posts")
        .insert({
          author_id: currentUser.id,
          title: title.trim().slice(0, 120),
          body: body.trim().slice(0, 2000),
          image_url: uploadedUrl,
        });

      if (insertError) throw insertError;

      clearCreateForm();
      setShowCreate(false);
      await loadPosts();
    } catch {
      setCreateError(t.common.errorGeneric);
    } finally {
      setCreating(false);
    }
  };

  // Post Detail + Comments View
  if (selectedPost) {
    const canDeletePost =
      selectedPost.author_id === currentUser.id || currentUser.role === "admin";

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
        <header className="px-4 pb-3 flex items-center gap-3 safe-top shrink-0 text-[#435A66] dark:text-white">
          <button
            type="button"
            onClick={() => setSelectedPostId(null)}
            aria-label={t.common.back}
            className="p-2 -ml-1 rounded-full hover:bg-[#435A66]/10 dark:hover:bg-white/15 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-sans text-lg font-bold uppercase tracking-wide truncate flex-1">
            {selectedPost.title}
          </h1>
          {canDeletePost && (
            <button
              type="button"
              onClick={() => handleDeletePost(selectedPost)}
              aria-label={t.discussions.deletePost}
              className="p-2 rounded-full bg-[#435A66]/12 hover:bg-[#A82337] text-[#435A66] hover:text-white dark:bg-white/15 dark:text-white transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </header>

        <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto px-5 pt-5 pb-4 space-y-4">
            {/* Author Row */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  avatarUrl={selectedPost.author?.avatar_url ?? null}
                  displayName={selectedPost.author?.display_name ?? "?"}
                  username={selectedPost.author?.username}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="font-sans text-sm font-bold text-neutral-900 dark:text-white leading-tight truncate">
                    {selectedPost.author?.display_name ?? "Resident"}
                  </p>
                  <p className="text-xs text-neutral-400 leading-tight mt-0.5 truncate">
                    @{selectedPost.author?.username ?? "user"}
                  </p>
                </div>
              </div>
              <span className="text-xs text-neutral-400 shrink-0 pt-0.5">
                {formatShortTime(selectedPost.created_at, locale)}
              </span>
            </div>

            {/* Post Content */}
            <h2 className="font-sans text-xl font-bold uppercase tracking-wide text-neutral-900 dark:text-white leading-snug">
              {selectedPost.title}
            </h2>

            {selectedPost.body && (
              <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap break-words">
                {selectedPost.body}
              </p>
            )}

            {selectedPost.image_url && (
              <div className="rounded-2xl overflow-hidden bg-neutral-100 dark:bg-[#32363B]">
                <img
                  src={selectedPost.image_url}
                  alt={selectedPost.title}
                  className="w-full max-h-80 object-cover"
                />
              </div>
            )}

            {/* Like / Dislike Bar */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleVote(selectedPost, 1)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selectedPost.myVote === 1
                    ? "bg-[#4BA572] text-white"
                    : "bg-[#D5DADF] dark:bg-[#363B40] text-neutral-700 dark:text-neutral-200 hover:bg-[#C6CDD1] dark:hover:bg-[#41474D]"
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" />
                {selectedPost.likesCount}
              </button>
              <button
                type="button"
                onClick={() => handleVote(selectedPost, -1)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selectedPost.myVote === -1
                    ? "bg-[#A82337] text-white"
                    : "bg-[#D5DADF] dark:bg-[#363B40] text-neutral-700 dark:text-neutral-200 hover:bg-[#C6CDD1] dark:hover:bg-[#41474D]"
                }`}
              >
                <ThumbsDown className="w-3.5 h-3.5" />
                {selectedPost.dislikesCount}
              </button>
              <span className="ml-auto text-xs font-semibold text-neutral-400 flex items-center gap-1">
                <MessageSquare className="w-3.5 h-3.5" />
                {comments.length} {t.discussions.commentsLabel}
              </span>
            </div>

            {/* Comments List */}
            <div className="pt-3 border-t border-[#CFD5D9] dark:border-white/10 space-y-3">
              {loadingComments ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-[#435A66] dark:text-[#8FB4C7]" />
                </div>
              ) : comments.length === 0 ? (
                <p className="text-center text-xs text-neutral-400 py-6">
                  {t.discussions.noComments}
                </p>
              ) : (
                comments.map((c) => {
                  const canDeleteComment =
                    c.author_id === currentUser.id ||
                    currentUser.role === "admin";
                  return (
                    <div
                      key={c.id}
                      className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#ECEFF1] dark:bg-[#2C3034]"
                    >
                      <Avatar
                        avatarUrl={c.author?.avatar_url ?? null}
                        displayName={c.author?.display_name ?? "?"}
                        username={c.author?.username}
                        size="sm"
                        className="!w-8 !h-8 !text-xs"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                            {c.author?.display_name ?? "Resident"}{" "}
                            <span className="font-normal text-neutral-400">
                              · {formatShortTime(c.created_at, locale)}
                            </span>
                          </p>
                          {canDeleteComment && (
                            <button
                              type="button"
                              onClick={() => handleDeleteComment(c.id)}
                              className="p-1 text-neutral-400 hover:text-[#A82337] dark:hover:text-[#f07587] cursor-pointer"
                              aria-label="Delete comment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm text-neutral-700 dark:text-neutral-300 leading-snug whitespace-pre-wrap break-words">
                          {c.body}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Comment Composer */}
          <form
            onSubmit={handleSendComment}
            className="px-3.5 pt-2.5 safe-bottom border-t border-[#CFD5D9] dark:border-white/10 bg-[#E2E6E8] dark:bg-[#232629] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
              placeholder={t.discussions.commentPlaceholder}
              maxLength={1000}
              className="flex-1 px-4 py-2.5 rounded-full bg-[#D1D7DB] dark:bg-[#32363B] text-[16px] sm:text-sm text-neutral-900 dark:text-white placeholder:text-neutral-500 dark:placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
            />
            <button
              type="submit"
              disabled={!commentDraft.trim() || sendingComment}
              aria-label={t.discussions.postComment}
              className="w-10 h-10 rounded-full bg-[#435A66] hover:bg-[#354852] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Main Discussions Feed
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#C6CDD1] dark:bg-[#435A66]">
      <header className="px-5 pb-4 safe-top shrink-0">
        <div className="h-[44px] flex items-center justify-between gap-3">
          <h1 className="font-display text-[32px] sm:text-[38px] tracking-tight text-[#435A66] dark:text-white uppercase leading-none select-none truncate">
            {t.discussions.title}
          </h1>
          <button
            type="button"
            onClick={() => {
              clearCreateForm();
              setShowCreate(true);
            }}
            className="px-3.5 py-2 rounded-full bg-[#435A66] dark:bg-[#232629] text-white text-xs font-bold uppercase tracking-wide flex items-center gap-1 shadow-xs hover:bg-[#354852] dark:hover:bg-[#2C3034] cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.8]" />
            {t.discussions.newPostBtn}
          </button>
        </div>
      </header>

      <div className="flex-1 bg-[#E2E6E8] dark:bg-[#232629] rounded-t-[28px] px-5 pt-5 pb-24 overflow-y-auto flex flex-col min-h-0">
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#435A66] dark:text-[#8FB4C7]" />
          </div>
        ) : posts.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
            <div className="w-14 h-14 rounded-full bg-[#435A66]/12 dark:bg-[#8FB4C7]/15 text-[#435A66] dark:text-[#8FB4C7] flex items-center justify-center mb-3">
              <MessageSquare className="w-7 h-7" />
            </div>
            <p className="font-sans text-lg font-bold uppercase tracking-wide text-neutral-800 dark:text-neutral-100">
              {t.discussions.emptyTitle}
            </p>
            <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400 max-w-[260px]">
              {t.discussions.emptySubtitle}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => (
              <div
                key={post.id}
                onClick={() => setSelectedPostId(post.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    setSelectedPostId(post.id);
                  }
                }}
                className="rounded-3xl border border-[#CFD5D9] dark:border-white/10 bg-[#ECEFF1] dark:bg-[#2C3034] shadow-xs p-4 space-y-3 hover:border-[#435A66]/50 dark:hover:border-[#8FB4C7]/40 transition-colors cursor-pointer"
              >
                {/* Author Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      avatarUrl={post.author?.avatar_url ?? null}
                      displayName={post.author?.display_name ?? "?"}
                      username={post.author?.username}
                      size="sm"
                      className="!w-9 !h-9 !text-xs"
                    />
                    <div className="min-w-0">
                      <p className="font-sans text-sm font-bold text-neutral-900 dark:text-white leading-tight truncate">
                        {post.author?.display_name ?? "Resident"}
                      </p>
                      <p className="text-xs text-neutral-400 leading-tight mt-0.5 truncate">
                        @{post.author?.username ?? "user"}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-neutral-400 shrink-0 pt-0.5">
                    {formatShortTime(post.created_at, locale)}
                  </span>
                </div>

                {/* Title + Body */}
                <div>
                  <h2 className="font-sans text-[17px] font-bold uppercase tracking-wide text-neutral-900 dark:text-white leading-snug">
                    {post.title}
                  </h2>
                  {post.body && (
                    <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300 line-clamp-3 leading-relaxed whitespace-pre-wrap break-words">
                      {post.body}
                    </p>
                  )}
                </div>

                {post.image_url && (
                  <div className="rounded-2xl overflow-hidden bg-neutral-100 dark:bg-[#32363B] aspect-[16/10] w-full">
                    <img
                      src={post.image_url}
                      alt={post.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                {/* Vote + Comment Action Bar */}
                <div className="pt-1 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleVote(post, 1);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      post.myVote === 1
                        ? "bg-[#4BA572] text-white"
                        : "bg-[#D5DADF] dark:bg-[#363B40] text-neutral-700 dark:text-neutral-200 hover:bg-[#C6CDD1] dark:hover:bg-[#41474D]"
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    {post.likesCount}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleVote(post, -1);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      post.myVote === -1
                        ? "bg-[#A82337] text-white"
                        : "bg-[#D5DADF] dark:bg-[#363B40] text-neutral-700 dark:text-neutral-200 hover:bg-[#C6CDD1] dark:hover:bg-[#41474D]"
                    }`}
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                    {post.dislikesCount}
                  </button>
                  <span className="ml-auto px-3 py-1.5 rounded-full bg-[#D5DADF] dark:bg-[#363B40] text-neutral-700 dark:text-neutral-200 text-xs font-semibold flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#435A66] dark:text-[#8FB4C7]" />
                    {post.commentsCount}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Discussion Post Modal */}
      {showCreate && (
        <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-[#E2E6E8] dark:bg-[#2C3034] rounded-t-[28px] sm:rounded-[28px] max-h-[90%] flex flex-col overflow-hidden shadow-2xl border border-[#CFD5D9] dark:border-white/10">
            <div className="px-5 py-4 border-b border-[#CFD5D9] dark:border-white/10 flex items-center justify-between shrink-0">
              <h2 className="font-sans text-lg font-bold uppercase tracking-wide text-neutral-900 dark:text-white">
                {t.discussions.createTitle}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-full text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleCreatePost}
              className="p-5 overflow-y-auto space-y-3.5 safe-bottom"
            >
              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1">
                  {t.discussions.fieldTitle}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t.discussions.fieldTitlePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400">
                    {t.discussions.fieldBody}
                  </label>
                  <span className="text-[11px] text-neutral-400">
                    {body.length}/2000
                  </span>
                </div>
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={t.discussions.fieldBodyPlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] text-neutral-900 dark:text-white placeholder:text-neutral-400 text-[16px] sm:text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#435A66] dark:focus:ring-[#8FB4C7]"
                />
              </div>

              {/* Optional Image */}
              <div>
                <label className="block text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 mb-1.5">
                  {t.discussions.fieldImage}
                </label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePickImage}
                  className="hidden"
                />
                {imagePreview ? (
                  <div className="relative rounded-2xl overflow-hidden aspect-[16/10] bg-[#D5DADF] dark:bg-[#232629]">
                    <img
                      src={imagePreview}
                      alt="Post preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setImagePreview(null);
                        setImageFile(null);
                        if (fileRef.current) fileRef.current.value = "";
                      }}
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="w-full py-3 rounded-2xl bg-[#D5DADF] dark:bg-[#232629] border-2 border-dashed border-neutral-300 dark:border-white/15 hover:border-[#435A66] dark:hover:border-[#8FB4C7] text-neutral-500 dark:text-neutral-300 hover:text-[#435A66] dark:hover:text-[#8FB4C7] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    {t.discussions.pickImage}
                  </button>
                )}
              </div>

              {createError && (
                <p className="text-xs font-semibold text-[#A82337] dark:text-[#f07587]">
                  {createError}
                </p>
              )}

              <button
                type="submit"
                disabled={creating}
                className="w-full py-3.5 rounded-2xl bg-[#435A66] hover:bg-[#354852] disabled:opacity-60 text-white font-condensed text-xl font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                {creating && <Loader2 className="w-5 h-5 animate-spin" />}
                {t.discussions.publishBtn}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
