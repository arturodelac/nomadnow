import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendPushToUsers } from "@/lib/push/server";

type NotifyRequest =
  | { type: "test" }
  | { type: "message"; conversationId: string; preview: string }
  | { type: "connection"; targetUserId: string; conversationId: string }
  | { type: "new_signup" }
  | { type: "approved"; targetUserId: string }
  | { type: "event_created"; eventId: string }
  | { type: "event_rsvp"; eventId: string }
  | { type: "event_message"; eventId: string; preview: string };

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as NotifyRequest;
    const admin = createAdminSupabaseClient();

    const { data: caller } = await admin
      .from("profiles")
      .select("id, username, display_name, status, role")
      .eq("id", user.id)
      .single();

    if (!caller) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    if (body.type === "test") {
      const result = await sendPushToUsers([caller.id], {
        title: "NomadNow",
        body: "Push notifications are working! / ¡Las notificaciones funcionan!",
        url: "/",
        tag: `test-${Date.now()}`,
      });
      return NextResponse.json(result);
    }

    if (body.type === "message") {
      if (caller.status !== "approved") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const { data: convo } = await admin
        .from("conversations")
        .select("id, user_a, user_b")
        .eq("id", body.conversationId)
        .single();

      if (!convo || (convo.user_a !== caller.id && convo.user_b !== caller.id)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const recipientId =
        convo.user_a === caller.id ? convo.user_b : convo.user_a;

      const { data: blockRow } = await admin
        .from("blocks")
        .select("blocker_id")
        .or(
          `and(blocker_id.eq.${caller.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${caller.id})`
        )
        .limit(1);

      if (blockRow && blockRow.length > 0) {
        return NextResponse.json({ sent: 0 });
      }

      const preview = (body.preview || "").trim().slice(0, 120);
      const result = await sendPushToUsers([recipientId], {
        title: caller.display_name,
        body: preview || "New message / Nuevo mensaje",
        url: "/",
        tag: `chat-${convo.id}`,
      });
      return NextResponse.json(result);
    }

    if (body.type === "connection") {
      if (caller.status !== "approved") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const [userA, userB] =
        caller.id < body.targetUserId
          ? [caller.id, body.targetUserId]
          : [body.targetUserId, caller.id];

      const { data: convo } = await admin
        .from("conversations")
        .select("id, origin")
        .eq("user_a", userA)
        .eq("user_b", userB)
        .single();

      if (!convo) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const result = await sendPushToUsers([body.targetUserId], {
        title: "NomadNow",
        body: `New connection with ${caller.display_name}! / ¡Nueva conexión con ${caller.display_name}!`,
        url: "/",
        tag: `connection-${convo.id}`,
      });
      return NextResponse.json(result);
    }

    if (body.type === "new_signup") {
      if (caller.status !== "pending") {
        return NextResponse.json({ sent: 0 });
      }
      const { data: admins } = await admin
        .from("profiles")
        .select("id")
        .eq("role", "admin")
        .eq("status", "approved");

      const adminIds = (admins ?? []).map((a: { id: string }) => a.id);
      const result = await sendPushToUsers(adminIds, {
        title: "NomadNow Admin",
        body: `${caller.display_name} (@${caller.username}) requested access`,
        url: "/",
        tag: `signup-${caller.id}`,
      });
      return NextResponse.json(result);
    }

    if (body.type === "approved") {
      if (caller.role !== "admin" || caller.status !== "approved") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const result = await sendPushToUsers([body.targetUserId], {
        title: "NomadNow",
        body: "You're approved! Welcome to NomadNow / ¡Cuenta aprobada! Ya puedes entrar",
        url: "/",
        tag: "account-approved",
      });
      return NextResponse.json(result);
    }

    if (body.type === "event_created") {
      if (caller.status !== "approved") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const { data: ev } = await admin
        .from("events")
        .select("id, creator_id, title, location")
        .eq("id", body.eventId)
        .single();

      if (!ev || ev.creator_id !== caller.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const { data: residents } = await admin
        .from("profiles")
        .select("id")
        .eq("status", "approved")
        .neq("id", caller.id);

      const recipientIds = (residents ?? []).map((r: { id: string }) => r.id);
      const result = await sendPushToUsers(recipientIds, {
        title: `New Event · ${ev.title}`,
        body: `${caller.display_name} posted an event at ${ev.location}`,
        url: "/",
        tag: `event-new-${ev.id}`,
      });
      return NextResponse.json(result);
    }

    if (body.type === "event_rsvp") {
      if (caller.status !== "approved") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const [{ data: ev }, { data: part }] = await Promise.all([
        admin
          .from("events")
          .select("id, creator_id, title")
          .eq("id", body.eventId)
          .single(),
        admin
          .from("event_participants")
          .select("user_id")
          .eq("event_id", body.eventId)
          .eq("user_id", caller.id)
          .single(),
      ]);

      if (!ev || !part || ev.creator_id === caller.id) {
        return NextResponse.json({ sent: 0 });
      }

      const result = await sendPushToUsers([ev.creator_id], {
        title: ev.title,
        body: `${caller.display_name} is attending! / ¡${caller.display_name} asistirá!`,
        url: "/",
        tag: `event-rsvp-${ev.id}`,
      });
      return NextResponse.json(result);
    }

    if (body.type === "event_message") {
      if (caller.status !== "approved") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const [{ data: ev }, { data: participants }] = await Promise.all([
        admin
          .from("events")
          .select("id, title")
          .eq("id", body.eventId)
          .single(),
        admin
          .from("event_participants")
          .select("user_id, notifications_muted")
          .eq("event_id", body.eventId),
      ]);

      const list = (participants ?? []) as {
        user_id: string;
        notifications_muted: boolean;
      }[];

      const isMember = list.some((p) => p.user_id === caller.id);
      if (!ev || !isMember) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const recipientIds = list
        .filter((p) => p.user_id !== caller.id && !p.notifications_muted)
        .map((p) => p.user_id);

      const preview = (body.preview || "").trim().slice(0, 120);
      const result = await sendPushToUsers(recipientIds, {
        title: ev.title,
        body: `${caller.display_name}: ${preview}`,
        url: "/",
        tag: `event-chat-${ev.id}`,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Invalid type" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    console.error("POST /api/push/notify error:", message);
    return NextResponse.json({ sent: 0, totalSubs: 0, error: message });
  }
}
