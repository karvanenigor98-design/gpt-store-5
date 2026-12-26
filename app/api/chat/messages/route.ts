import { NextRequest, NextResponse } from "next/server";

import { resolveGptStaffRole } from "@/lib/auth/resolve-gpt-staff-role";
import { canSendChatEmailNotification } from "@/lib/chat/email-notification-throttle";
import { markStaffChatNotificationsRead } from "@/lib/admin/mark-staff-notifications-read";
import { createAdminClient } from "@/lib/supabase/server";
import { createSubsStoreAdminClient } from "@/lib/supabase/subs-store-admin";
import { resolveHumanSenderType } from "@/lib/chat/messageSender";
import { isStaffSessionParticipant } from "@/lib/chat/staffSession";
import {
  isChatSessionForSubsStore,
  notifySubsStoreCustomerChatReply,
} from "@/lib/subs/subs-notifications";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { readGptCookieUser } from "@/lib/auth/read-gpt-cookie-user";
import { createClient } from "@/lib/supabase/server";
import { alertStaffOnClientSupportMessage } from "@/lib/notifications/client-chat-alert";
import { notifyCustomerAboutChatMessage } from "@/lib/telegram/notifications";
import { getMessageLengthError, isBlankMessage } from "@/lib/chat/message-validation";
import { deferWork } from "@/lib/runtime/defer-work";
import type { ChatMessage } from "@/types";
import type { Json } from "@/types/database";

export const maxDuration = 20;
export const dynamic = "force-dynamic";

const MESSAGE_PAGE_LIMIT = 2000;

type SessionAccessRow = {
  id: string;
  user_id: string | null;
  type: string;
  staff_peer_id: string | null;
  site_id: string | null;
};

function applyDeletedVisibility(message: ChatMessage): ChatMessage {
  if (!message.is_deleted) return message;
  return {
    ...message,
    content: "Сообщение удалено",
    attachments: null,
  };
}

function canAccessSupportSession(
  authUserId: string | null,
  sessionUserId: string | null,
  isStaff: boolean
): boolean {
  if (isStaff) return true;
  if (!authUserId) return !sessionUserId;
  if (!sessionUserId || sessionUserId === authUserId) return true;
  return false;
}

function canAccessSessionRow(
  authUserId: string | null,
  session: SessionAccessRow,
  isStaff: boolean
): boolean {
  if (session.type === "staff") {
    if (!authUserId) return false;
    return isStaffSessionParticipant(session, authUserId);
  }
  if (session.type !== "operator" && session.type !== "ai") {
    return false;
  }
  return canAccessSupportSession(authUserId, session.user_id, isStaff);
}

async function markSessionMessagesRead(params: {
  sessionId: string;
  siteId: string | null;
  isStaff: boolean;
  userId: string;
}): Promise<void> {
  if (params.isStaff) {
    await supabaseAdmin
      .from("chat_messages")
      .update({ is_read: true })
      .eq("session_id", params.sessionId)
      .eq("sender_type", "client")
      .eq("is_read", false);
    const subsChat =
      params.siteId != null ? await isChatSessionForSubsStore(params.siteId) : false;
    const notifAdmin = subsChat ? createSubsStoreAdminClient() : createAdminClient();
    if (notifAdmin) {
      await markStaffChatNotificationsRead(notifAdmin, {
        entityId: params.sessionId,
        userId: params.userId,
      });
    }
    return;
  }

  await supabaseAdmin
    .from("chat_messages")
    .update({ is_read: true })
    .eq("session_id", params.sessionId)
    .in("sender_type", ["operator", "admin", "auto", "ai"]);
}

export async function GET(req: NextRequest) {
  try {
    const sessionId = req.nextUrl.searchParams.get("session_id")?.trim();
    if (!sessionId) {
      return NextResponse.json({ error: "session_id обязателен" }, { status: 400 });
    }

    const supabase = await createClient();
    const { user } = await readGptCookieUser(supabase);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = await resolveGptStaffRole(user);
    const isStaff = role === "admin" || role === "operator";

    const { data: sessionRow, error: sessionError } = await supabaseAdmin
      .from("chat_sessions")
      .select("id, user_id, type, staff_peer_id, site_id")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError || !sessionRow?.id) {
      return NextResponse.json({ error: "Сессия не найдена" }, { status: 404 });
    }

    const session = sessionRow as SessionAccessRow;

    if (!isStaff && session.type !== "operator" && session.type !== "ai") {
      return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    }

    if (!canAccessSessionRow(user.id, session, isStaff)) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
    }

    const { data: messages, error: msgError } = await supabaseAdmin
      .from("chat_messages")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_PAGE_LIMIT);

    if (msgError) {
      return NextResponse.json({ error: "Не удалось загрузить сообщения" }, { status: 500 });
    }

    const list = ((messages ?? []) as ChatMessage[]).slice().reverse();
    const byId = new Map(list.map((m) => [m.id, m]));
    const withReply = list.map((m) => {
      const replyToId =
        (m as ChatMessage & { reply_to_message_id?: string | null }).reply_to_message_id ?? null;
      const visibleMessage = applyDeletedVisibility(m);
      if (!replyToId) return visibleMessage;
      const target = byId.get(replyToId);
      return {
        ...visibleMessage,
        reply_to_message: target
          ? {
              id: target.id,
              sender_type: target.sender_type,
              content: applyDeletedVisibility(target).content,
              is_deleted: (target as ChatMessage & { is_deleted?: boolean }).is_deleted ?? false,
            }
          : {
              id: replyToId,
              sender_type: "auto",
              content: "Исходное сообщение недоступно",
              is_deleted: false,
            },
      } as ChatMessage;
    });

    deferWork(
      markSessionMessagesRead({
        sessionId,
        siteId: session.site_id,
        isStaff,
        userId: user.id,
      }).catch((err) => console.error("[chat/messages] mark read:", err)),
    );

    return NextResponse.json({ messages: withReply });
  } catch (err) {
    console.error("[chat/messages] GET", err);
    return NextResponse.json({ error: "Не удалось загрузить сообщения" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  let body: {
    session_id?: string;
    content?: string;
    attachment?: { url: string; type: string; name: string } | null;
    reply_to_message_id?: string | null;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Неверный формат запроса" }, { status: 400 });
  }
  try {
    return await postChatMessage(body);
  } catch (err) {
    console.error("[chat/messages] POST", err);
    return NextResponse.json({ error: "Не удалось отправить сообщение" }, { status: 500 });
  }
}

async function postChatMessage(body: {
  session_id?: string;
  content?: string;
  attachment?: { url: string; type: string; name: string } | null;
  reply_to_message_id?: string | null;
}) {

  const sessionId = body.session_id?.trim();
  const content = typeof body.content === "string" ? body.content : "";
  const contentLengthError = getMessageLengthError(content);
  if (!sessionId) {
    return NextResponse.json({ error: "session_id обязателен" }, { status: 400 });
  }
  if (contentLengthError) {
    return NextResponse.json({ error: contentLengthError }, { status: 400 });
  }
  if (isBlankMessage(content) && !body.attachment?.url) {
    return NextResponse.json({ error: "Пустое сообщение" }, { status: 400 });
  }

  const supabase = await createClient();
  const { user } = await readGptCookieUser(supabase);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: sessionRow, error: sessionError } = await supabaseAdmin
    .from("chat_sessions")
    .select("id, user_id, type, staff_peer_id, site_id")
    .eq("id", sessionId)
    .maybeSingle();

  if (sessionError || !sessionRow?.id) {
    return NextResponse.json({ error: "Сессия чата не найдена" }, { status: 404 });
  }

  const session = sessionRow as SessionAccessRow;

  const role = await resolveGptStaffRole(user);
  const isStaff = role === "admin" || role === "operator";

  if (!canAccessSessionRow(user.id, session, isStaff)) {
    return NextResponse.json({ error: "Нет доступа к этой сессии" }, { status: 403 });
  }

  if (!isStaff && session.type !== "operator" && session.type !== "ai") {
    return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
  }

  if (sessionRow.user_id && sessionRow.user_id !== user.id && !isStaff) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
  }

  if (!sessionRow.user_id || sessionRow.user_id === user.id) {
    if (!isStaff && (session.type === "operator" || session.type === "ai")) {
      await supabaseAdmin.from("chat_sessions").update({ user_id: user.id }).eq("id", sessionId);
    }
  }

  const senderType = resolveHumanSenderType(role);
  const attachments: Json | null = body.attachment ? (body.attachment as unknown as Json) : null;
  const replyToMessageId = body.reply_to_message_id?.trim() || null;

  const insertPayload = {
    session_id: sessionId,
    sender_id: user.id,
    sender_type: senderType,
    content: isBlankMessage(content) ? (body.attachment ? `📎 ${body.attachment.name}` : " ") : content,
    attachments,
    is_read: false,
    ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
  };

  const { data: inserted, error: insErr } = await supabaseAdmin
    .from("chat_messages")
    // reply_to/deleted columns are introduced by migration 015; generated types may lag.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .insert(insertPayload as any)
    .select("*")
    .single();

  if (insErr || !inserted) {
    return NextResponse.json({ error: "Не удалось отправить сообщение" }, { status: 500 });
  }

  const nowIso = new Date().toISOString();
  if (session.type === "operator" || session.type === "ai") {
    deferWork(
      (async () => {
        await supabaseAdmin
          .from("chat_sessions")
          .update({
            last_message_at: nowIso,
            ...(isStaff ? { last_operator_reply_at: nowIso } : {}),
          })
          .eq("id", sessionId);
        if (!isStaff) {
          await supabaseAdmin
            .from("chat_sessions")
            .update({ first_message_at: nowIso })
            .eq("id", sessionId)
            .is("first_message_at", null);
        }
      })(),
    );
  }

  const textForNotify = isBlankMessage(content) ? body.attachment?.name || "вложение" : content;
  if (session.type === "operator" || session.type === "ai") {
    deferWork(
      runChatMessageNotifications({
        sessionId,
        siteId: session.site_id,
        sessionUserId: session.user_id,
        senderType,
        senderUserId: user.id,
        senderEmail: user.email ?? null,
        textForNotify,
      }),
    );
  }

  return NextResponse.json({
    ok: true,
    message: inserted as ChatMessage,
    autoReply: null,
  });
}

async function runChatMessageNotifications(params: {
  sessionId: string;
  siteId: string | null;
  sessionUserId: string | null;
  senderType: string;
  senderUserId: string;
  senderEmail: string | null;
  textForNotify: string;
}): Promise<void> {
  const subsStoreChat =
    params.siteId != null ? await isChatSessionForSubsStore(params.siteId) : false;
  const siteSlug: "gpt-store" | "subs-store" = subsStoreChat ? "subs-store" : "gpt-store";

  if (params.senderType === "client") {
    await alertStaffOnClientSupportMessage({
      siteSlug,
      sessionId: params.sessionId,
      clientUserId: params.sessionUserId ?? params.senderUserId,
      clientEmail: params.senderEmail,
      messagePreview: params.textForNotify,
    }).catch((err) => console.error("[chat/messages] staff alert:", err));
    return;
  }

  if (
    (params.senderType !== "operator" && params.senderType !== "admin") ||
    !params.sessionUserId
  ) {
    return;
  }

  const { count: unreadForCustomer } = await supabaseAdmin
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("session_id", params.sessionId)
    .in("sender_type", ["operator", "admin"])
    .eq("is_read", false);

  const { data: customerProfile } = await supabaseAdmin
    .from("profiles")
    .select("email")
    .eq("id", params.sessionUserId)
    .maybeSingle();

  const customerEmail = customerProfile?.email?.trim();
  if (customerEmail && (unreadForCustomer ?? 0) > 0) {
    if (canSendChatEmailNotification(`customer:${siteSlug}:${params.sessionId}`)) {
      await notifyCustomerAboutChatMessage({
        customerEmail,
        customerUserId: params.sessionUserId,
        senderRoleLabel: params.senderType === "admin" ? "Администратор" : "Оператор",
        messagePreview: params.textForNotify,
        sessionId: params.sessionId,
        siteSlug,
      }).catch(() => undefined);
    }
  }

  if (subsStoreChat) {
    await notifySubsStoreCustomerChatReply({
      sessionId: params.sessionId,
      customerUserId: params.sessionUserId,
      messagePreview: params.textForNotify,
    }).catch(() => undefined);
    return;
  }

  const { notifyGptCustomerChatReply } = await import(
    "@/lib/notifications/gpt-customer-notifications"
  );
  await notifyGptCustomerChatReply({
    sessionId: params.sessionId,
    customerUserId: params.sessionUserId,
    messagePreview: params.textForNotify,
  }).catch(() => undefined);
}

export async function PATCH(req: NextRequest) {
  let body: { id?: string; action?: "delete" };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Неверный формат запроса" }, { status: 400 });
  }

  const messageId = body.id?.trim();
  if (!messageId || body.action !== "delete") {
    return NextResponse.json({ error: "Нужны id и action=delete" }, { status: 400 });
  }

  const supabase = await createClient();
  const { user } = await readGptCookieUser(supabase);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const role = await resolveGptStaffRole(user);
  const isStaff = role === "admin" || role === "operator";
  if (!isStaff) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 403 });
  }

  const { data: row, error: rowErr } = await supabaseAdmin
    .from("chat_messages")
    .select("id")
    .eq("id", messageId)
    .maybeSingle();
  if (rowErr || !row?.id) {
    return NextResponse.json({ error: "Сообщение не найдено" }, { status: 404 });
  }

  const deletePayload = {
    is_deleted: true,
    deleted_at: new Date().toISOString(),
    deleted_by: user.id,
  };

  let { error: updateErr } = await supabaseAdmin
    .from("chat_messages")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .update(deletePayload as any)
    .eq("id", messageId);

  if (updateErr) {
    const { error: retryErr } = await supabaseAdmin
      .from("chat_messages")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .update({ is_deleted: true, deleted_at: deletePayload.deleted_at } as any)
      .eq("id", messageId);
    updateErr = retryErr;
  }

  if (updateErr) {
    return NextResponse.json({ error: "Не удалось удалить сообщение" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
