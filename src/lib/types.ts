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
