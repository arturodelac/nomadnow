export type AccountStatus = "pending" | "approved" | "rejected";
export type UserRole = "resident" | "admin";

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  status: AccountStatus;
  role: UserRole;
  created_at: string;
  updated_at?: string;
}

export interface ResidentPrivate {
  user_id: string;
  apartment_number: string;
}

export interface AdminResident extends Profile {
  apartment_number: string;
}

export interface ConversationRow {
  id: string;
  user_a: string;
  user_b: string;
  origin: "match" | "dm";
  last_message_preview: string | null;
  last_message_sender_id: string | null;
  last_message_at: string;
  created_at: string;
}

export interface ConversationWithPeer extends ConversationRow {
  peer: Profile;
  unreadCount: number;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface EventRow {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  location: string;
  starts_at: string;
  image_url: string | null;
  last_message_preview: string | null;
  last_message_sender_name: string | null;
  last_message_at: string | null;
  created_at: string;
}

export interface EventParticipantRow {
  event_id: string;
  user_id: string;
  notifications_muted: boolean;
  last_read_at: string;
  joined_at: string;
}

export interface EventWithDetails extends EventRow {
  creator: Profile | null;
  participants: Profile[];
  isAttending: boolean;
  notificationsMuted: boolean;
  lastReadAt: string | null;
}

export interface EventMessageRow {
  id: string;
  event_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface DiscussionPostRow {
  id: string;
  author_id: string;
  title: string;
  body: string;
  image_url: string | null;
  created_at: string;
}

export interface DiscussionVoteRow {
  post_id: string;
  user_id: string;
  vote: -1 | 1;
  created_at: string;
}

export interface DiscussionCommentRow {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  created_at: string;
}

export type ProfileSummary = Pick<
  Profile,
  "id" | "username" | "display_name" | "avatar_url"
>;

export interface DiscussionCommentWithAuthor extends DiscussionCommentRow {
  author: ProfileSummary | null;
}

export interface DiscussionPostWithDetails extends DiscussionPostRow {
  author: ProfileSummary | null;
  likesCount: number;
  dislikesCount: number;
  myVote: -1 | 0 | 1;
  commentsCount: number;
}
