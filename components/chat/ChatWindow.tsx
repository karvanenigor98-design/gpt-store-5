"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { tryCreateSubsBrowserClient } from "@/lib/supabase/subs-browser-client";
import type { ChatMessage, Profile } from "@/types";
import { MessageBubble, type ChatUiVariant } from "@/components/chat/MessageBubble";
import { ChatInput } from "@/components/chat/ChatInput";
import { formatDate } from "@/lib/chat/constants";
import {
  FAQ_QUICK_REPLY_DELAY_MS,
  getInstantFaqAnswer,
  OPERATOR_CHAT_QUICK_REPLIES,
} from "@/lib/chat/scriptedFaq";
import { firstUnreadMessageId, replyAuthorLabel } from "@/lib/chat/message-utils";
import {
  STAFF_CHAT_QUICK_REPLIES,
  staffQuickReplyTargetStatus,
  type StaffQuickReply,
} from "@/lib/chat/staff-quick-replies";
import { playChatMessagePing } from "@/lib/admin/notification-sound";
import { refreshStaffNavBadges } from "@/lib/admin/staff-nav-badges-client";
import { cn } from "@/lib/utils";
import type { ChatRoomListItem } from "@/types/chat-ui";
import { ChatExportMenu } from "@/components/chat/ChatExportMenu";
import { chatNetworkError, fetchChat, isChatNetworkError } from "@/lib/chat/fetch-chat";

type RoomStatus = NonNullable<ChatRoomListItem["status"]> | "open" | "closed" | "waiting";

interface ChatWindowProps {
  currentUser: Profile;
  sessionId: string;
  roomStatus?: RoomStatus;
  otherPartyName?: string;
  /** Для подзаголовка: клиент в ЛК или сотрудник в админке */
  viewerIsStaff: boolean;
  /** При выборе Subs Store в общей админке — отдельный API и БД */
  siteSlug?: string;
  /** Скрыть шапку (если заголовок уже в родителе, напр. боковая панель) */
  hideHeader?: boolean;
  /** Focus-заказ из карточки клиента — для quick-replies → PATCH статуса */
  focusOrderId?: string | null;
  /** После успешной смены статуса quick-reply (refetch карточки). */
  onFocusOrderStatusChange?: (nextStatus: string) => void;
}

function messageIsOwn(msg: ChatMessage, currentUserId: string, viewerIsStaff: boolean, siteSlug?: string): boolean {
  if (msg.sender_id && msg.sender_id === currentUserId) return true;
  if (
    siteSlug === "subs-store" &&
    viewerIsStaff &&
    (msg.sender_type === "operator" || msg.sender_type === "admin")
  ) {
    return true;
  }
  return false;
}

export function ChatWindow({
  currentUser,
  sessionId,
  roomStatus = "open",
  otherPartyName,
  viewerIsStaff,
  siteSlug,
  hideHeader = false,
  focusOrderId = null,
  onFocusOrderStatusChange,
}: ChatWindowProps) {
  /** Тёмная тема Subs — только клиентский кабинет; в админке всегда светлый GPT-стиль */
  const isSubsClient = siteSlug === "subs-store" && !viewerIsStaff;
  const chatVariant: ChatUiVariant = isSubsClient ? "subs" : "gpt";
  const isSubs = chatVariant === "subs";
  const accent = siteSlug === "subs-store" ? "#1DB954" : "#10a37f";
  const staffSiteSlug: "gpt-store" | "subs-store" =
    siteSlug === "subs-store" ? "subs-store" : "gpt-store";
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickReplyStatusError, setQuickReplyStatusError] = useState<string | null>(null);
  const [quickReplyStatusBusy, setQuickReplyStatusBusy] = useState(false);
  const [headerPulse, setHeaderPulse] = useState(false);
  const [faqTyping, setFaqTyping] = useState(false);
  const [faqSending, setFaqSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [staffInsertText, setStaffInsertText] = useState<string | null>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [initialScrollDone, setInitialScrollDone] = useState(false);
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const forceScrollRef = useRef(false);
  const lastSeenMessageIdRef = useRef<string | null>(null);
  const supabase = useMemo(() => createClient(), []);
  const subsSupabase = useMemo(() => tryCreateSubsBrowserClient(), []);

  const mergeById = useCallback((prev: ChatMessage[], additions: ChatMessage[]) => {
    const map = new Map<string, ChatMessage>();
    for (const m of prev) map.set(m.id, m);
    for (const m of additions) map.set(m.id, m);
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
  }, []);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "nearest" });
  }, []);

  const isNearBottom = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return true;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    return distanceToBottom < 120;
  }, []);

  const updateScrollDownVisible = useCallback(() => {
    setShowScrollDown(!isNearBottom());
  }, [isNearBottom]);

  const firstUnreadId = useMemo(
    () => firstUnreadMessageId(messages, viewerIsStaff),
    [messages, viewerIsStaff],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && replyTo) setReplyTo(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replyTo]);

  const loadMessages = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const isSubs = siteSlug === "subs-store";
      const url =
        isSubs && viewerIsStaff
          ? `/api/admin/subs-store/chat/messages?thread_id=${encodeURIComponent(sessionId)}`
          : isSubs
            ? `/api/subs/chat/messages?thread_id=${encodeURIComponent(sessionId)}`
            : `/api/chat/messages?session_id=${encodeURIComponent(sessionId)}`;
      const res = await fetchChat(url);
      const raw = await res.text();
      let data: {
        messages?: ChatMessage[];
        error?: string;
        ok?: boolean;
        code?: string;
      };
      try {
        data = JSON.parse(raw) as typeof data;
      } catch {
        throw new Error("Ошибка загрузки");
      }
      if (!res.ok) {
        const hint =
          data.error ??
          (isSubs ?
            `Ошибка API Subs чата (${data.code ?? "?"}): проверьте NEXT_PUBLIC_SUBS_* env и таблицы в Subs-проекте.`
          : undefined);
        throw new Error(hint ?? "Ошибка загрузки");
      }
      const loadedMessages = data.messages ?? [];
      setMessages((current) => (silent ? mergeById(current, loadedMessages) : loadedMessages));
      if (viewerIsStaff) {
        refreshStaffNavBadges();
      }
    } catch (e: unknown) {
      if (!silent) {
        setError(e instanceof Error ? e.message : "Ошибка загрузки сообщений");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [sessionId, siteSlug, viewerIsStaff, mergeById]);

  useEffect(() => {
    setMessages([]);
    void loadMessages();
    setInitialScrollDone(false);
  }, [loadMessages]);

  useEffect(() => {
    const lastMessageId = messages.at(-1)?.id ?? null;
    const hasNewMessage = lastMessageId !== null && lastMessageId !== lastSeenMessageIdRef.current;

    if (!initialScrollDone && messages.length > 0) {
      const lastIsUnread = Boolean(firstUnreadId && firstUnreadId === lastMessageId);
      if (firstUnreadId && !lastIsUnread) {
        setHighlightMessageId(firstUnreadId);
        window.setTimeout(
          () => setHighlightMessageId((prev) => (prev === firstUnreadId ? null : prev)),
          2500,
        );
        const container = messagesContainerRef.current;
        const target = container?.querySelector(`[data-message-id="${firstUnreadId}"]`) as HTMLElement | null;
        if (container && target) {
          const top = Math.max(0, target.offsetTop - 16);
          container.scrollTo({ top, behavior: "auto" });
        } else {
          scrollToBottom(false);
        }
      } else {
        scrollToBottom(false);
      }
      setInitialScrollDone(true);
      lastSeenMessageIdRef.current = lastMessageId;
      updateScrollDownVisible();
      return;
    }

    if (
      messages.length > 0 &&
      (forceScrollRef.current || (hasNewMessage && (viewerIsStaff || isNearBottom())))
    ) {
      scrollToBottom(messages.length > 1);
    }

    forceScrollRef.current = false;
    lastSeenMessageIdRef.current = lastMessageId;
    updateScrollDownVisible();
  }, [
    messages,
    scrollToBottom,
    isNearBottom,
    firstUnreadId,
    initialScrollDone,
    updateScrollDownVisible,
    viewerIsStaff,
  ]);

  useEffect(() => {
    const realtimeClient = siteSlug === "subs-store" ? subsSupabase : supabase;
    if (!realtimeClient) return;
    const filterColumn = siteSlug === "subs-store" ? "thread_id" : "session_id";

    const channel = realtimeClient
      .channel(`chat-session:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `${filterColumn}=eq.${sessionId}`,
        },
        (payload) => {
          const row = payload.new as ChatMessage & { author_role?: string };
          const senderType = row.sender_type ?? row.author_role;
          if (
            !viewerIsStaff &&
            senderType &&
            ["operator", "admin", "super_admin"].includes(senderType) &&
            row.sender_id !== currentUser.id
          ) {
            setHeaderPulse(true);
            window.setTimeout(() => setHeaderPulse(false), 1600);
            if (typeof document !== "undefined" && document.hidden) {
              playChatMessagePing();
              if (typeof Notification !== "undefined" && Notification.permission === "granted") {
                try {
                  new Notification("GPT STORE — новое сообщение", {
                    body: (row.content ?? "").slice(0, 140) || "Ответ поддержки",
                    tag: `chat-${sessionId}`,
                  });
                } catch {
                  /* noop */
                }
              }
            }
          }
          void loadMessages({ silent: true });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_messages",
          filter: `${filterColumn}=eq.${sessionId}`,
        },
        () => {
          void loadMessages({ silent: true });
        },
      )
      .subscribe();

    return () => {
      void realtimeClient.removeChannel(channel);
    };
  }, [
    sessionId,
    supabase,
    subsSupabase,
    loadMessages,
    viewerIsStaff,
    currentUser.id,
    siteSlug,
  ]);

  useEffect(() => {
    if (viewerIsStaff || typeof Notification === "undefined") return;
    if (Notification.permission === "default") {
      void Notification.requestPermission().catch(() => {});
    }
  }, [viewerIsStaff]);

  /** Резерв, если Realtime не доставляет события (репликация / RLS). */
  useEffect(() => {
    const intervalMs = siteSlug === "subs-store" ? 20_000 : 5_000;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadMessages({ silent: true });
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [sessionId, loadMessages, siteSlug]);

  const postChatMessage = useCallback(
    async (
      text: string,
      attachment?: { url: string; type: string; name: string },
      replyToMessageId?: string | null,
    ) => {
      const isSubs = siteSlug === "subs-store";
      const subsStaff = isSubs && viewerIsStaff;
      const url = subsStaff
        ? "/api/admin/subs-store/chat/messages"
        : isSubs
          ? "/api/subs/chat/messages"
          : "/api/chat/messages";
      const listUrl = isSubs
        ? `${url}?thread_id=${encodeURIComponent(sessionId)}`
        : `/api/chat/messages?session_id=${encodeURIComponent(sessionId)}`;
      const payload = isSubs
        ? { thread_id: sessionId, content: text, reply_to_message_id: replyToMessageId ?? null }
        : {
            session_id: sessionId,
            content: text,
            attachment: attachment ?? null,
            reply_to_message_id: replyToMessageId ?? null,
          };

      const recover = async (): Promise<ChatMessage | null> => {
        try {
          const listed = await fetchChat(listUrl);
          const body = (await listed.json()) as { messages?: ChatMessage[] };
          const needle = text.trim();
          const mine = (body.messages ?? []).filter(
            (m) =>
              m.sender_id === currentUser.id &&
              (m.content ?? "").trim() === needle &&
              Date.now() - new Date(m.created_at).getTime() < 20_000,
          );
          return mine[mine.length - 1] ?? null;
        } catch {
          return null;
        }
      };

      try {
        const res = await fetchChat(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const raw = await res.text();
        let data: {
          error?: string;
          message?: ChatMessage;
          autoReply?: ChatMessage | null;
        } = {};
        try {
          data = JSON.parse(raw) as typeof data;
        } catch {
          if (!res.ok) throw chatNetworkError();
          throw new Error("Ошибка отправки");
        }
        if (!res.ok) throw new Error(data.error ?? "Ошибка отправки");
        return data;
      } catch (err) {
        const recovered = await recover();
        if (recovered) return { message: recovered, autoReply: null };
        if (err instanceof Error && !isChatNetworkError(err) && !(err instanceof TypeError)) {
          throw err;
        }
        throw chatNetworkError();
      }
    },
    [sessionId, siteSlug, viewerIsStaff, currentUser.id],
  );

  const handleSend = async (
    text: string,
    attachment?: { url: string; type: string; name: string },
    replyToMessageId?: string | null,
  ) => {
    const data = await postChatMessage(text, attachment, replyToMessageId);
    const toAdd: ChatMessage[] = [];
    if (data.message) toAdd.push(data.message);
    if (data.autoReply) toAdd.push(data.autoReply);
    if (toAdd.length) {
      forceScrollRef.current = true;
      setMessages((prev) => mergeById(prev, toAdd));
      scrollToBottom(true);
    }
    setReplyTo(null);
    void loadMessages({ silent: true });
  };

  const handleDelete = useCallback(
    async (msg: ChatMessage) => {
      if (!viewerIsStaff) return;
      if (!window.confirm("Удалить сообщение?")) return;
      const isSubs = siteSlug === "subs-store";
      const url = isSubs ? "/api/admin/subs-store/chat/messages" : "/api/chat/messages";
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: msg.id, action: "delete" }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Не удалось удалить сообщение");
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, is_deleted: true, content: "Сообщение удалено", attachments: null }
            : m,
        ),
      );
      void loadMessages({ silent: true });
    },
    [viewerIsStaff, siteSlug, loadMessages],
  );

  const handleJumpToMessage = useCallback((messageId: string) => {
    if (!messageId) return;
    const target = document.querySelector(`[data-message-id="${messageId}"]`) as HTMLElement | null;
    if (!target) {
      setError("Исходное сообщение не найдено");
      window.setTimeout(() => setError((prev) => (prev === "Исходное сообщение не найдено" ? null : prev)), 1600);
      return;
    }
    setHighlightMessageId(messageId);
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => setHighlightMessageId((prev) => (prev === messageId ? null : prev)), 2200);
  }, []);

  /** Кнопки FAQ: сразу вопрос клиента, через ~1 с — автоответ, параллельно сохранение в БД. */
  const handleQuickFaqClick = async (faqMessage: string) => {
    if (faqSending || closed || viewerIsStaff) return;

    const site = siteSlug === "subs-store" ? "subs-store" : "gpt-store";
    const instantAnswer = getInstantFaqAnswer(faqMessage, site);
    if (!instantAnswer) {
      await handleSend(faqMessage);
      return;
    }

    setFaqSending(true);
    const now = new Date().toISOString();
    const tempUserId = `temp-user-${Date.now()}`;
    const tempAutoId = `temp-auto-${Date.now() + 1}`;

    const optimisticUser: ChatMessage = {
      id: tempUserId,
      session_id: sessionId,
      sender_id: currentUser.id,
      sender_type: "client",
      content: faqMessage,
      attachments: null,
      is_read: false,
      is_auto_reply: false,
      created_at: now,
    };

    forceScrollRef.current = true;
    setMessages((prev) => mergeById(prev, [optimisticUser]));
    scrollToBottom(true);
    setFaqTyping(true);

    await new Promise((r) => window.setTimeout(r, FAQ_QUICK_REPLY_DELAY_MS));

    const optimisticAuto: ChatMessage = {
      id: tempAutoId,
      session_id: sessionId,
      sender_id: null,
      sender_type: "auto",
      content: instantAnswer,
      attachments: null,
      is_read: true,
      is_auto_reply: true,
      created_at: new Date().toISOString(),
    };

    setFaqTyping(false);
    setMessages((prev) => mergeById(prev, [optimisticAuto]));
    scrollToBottom(true);

    try {
      const data = await postChatMessage(faqMessage);
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempUserId && m.id !== tempAutoId);
        const adds: ChatMessage[] = [];
        if (data.message) adds.push(data.message);
        if (data.autoReply) adds.push(data.autoReply);
        else adds.push(optimisticAuto);
        return mergeById(withoutTemp, adds);
      });
      scrollToBottom(true);
      void loadMessages({ silent: true });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Не удалось отправить сообщение");
    } finally {
      setFaqSending(false);
      setFaqTyping(false);
    }
  };

  const grouped: { date: string; messages: ChatMessage[] }[] = [];
  for (const msg of messages) {
    const date = formatDate(msg.created_at);
    const last = grouped[grouped.length - 1];
    if (last && last.date === date) last.messages.push(msg);
    else grouped.push({ date, messages: [msg] });
  }

  const applyStaffQuickReply = useCallback(
    async (reply: StaffQuickReply) => {
      setStaffInsertText(reply.message);
      setQuickReplyStatusError(null);

      const nextStatus = staffQuickReplyTargetStatus(reply, staffSiteSlug);
      if (!nextStatus) return;

      if (!focusOrderId) {
        setQuickReplyStatusError(
          "Нет выбранного заказа справа — статус не изменён. Смените вручную в карточке.",
        );
        return;
      }

      setQuickReplyStatusBusy(true);
      try {
        const res = await fetch(
          `/api/admin/orders/${encodeURIComponent(focusOrderId)}?site=${encodeURIComponent(staffSiteSlug)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ status: nextStatus }),
          },
        );
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setQuickReplyStatusError(json.error ?? "Не удалось сменить статус заказа");
          return;
        }
        onFocusOrderStatusChange?.(nextStatus);
      } catch {
        setQuickReplyStatusError("Сеть: статус заказа не обновлён");
      } finally {
        setQuickReplyStatusBusy(false);
      }
    },
    [focusOrderId, onFocusOrderStatusChange, staffSiteSlug],
  );

  const closed = roomStatus === "closed";

  return (
    <div
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col overflow-x-hidden",
        isSubs && "bg-white",
      )}
    >
      {!hideHeader && (
      <div
        className={cn(
          "flex items-center gap-3 border-b px-3 py-3 transition-colors sm:px-4",
          isSubs
            ? headerPulse
              ? "border-[#1DB954]/40 bg-[#1DB954]/10"
              : "border-gray-100 bg-white"
            : headerPulse
              ? "border-[#10a37f]/40 bg-[#10a37f]/8"
              : "border-gray-100 bg-white",
        )}
      >
        <div
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold transition-transform",
            viewerIsStaff
              ? isSubs
                ? "bg-amber-100 text-amber-800"
                : "bg-amber-100 text-amber-800"
              : isSubs
                ? "bg-[#1DB954]/20 text-[#1DB954]"
                : "bg-[#10a37f]/15 text-[#10a37f]",
            headerPulse && !viewerIsStaff && "scale-110 motion-safe:animate-pulse",
          )}
        >
          {viewerIsStaff ? "К" : siteSlug === "subs-store" ? "S" : "G"}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-900">
            {otherPartyName ??
              (viewerIsStaff ? "Клиент" : siteSlug === "subs-store" ? "SPOTIFY STORE — поддержка" : "GPT STORE — поддержка")}
          </p>
          <div className="mt-0.5 flex items-center gap-1.5">
            <div
              className={cn(
                "h-2 w-2 rounded-full",
                roomStatus === "open"
                  ? isSubs
                    ? "bg-[#1DB954]"
                    : "bg-green-500"
                  : roomStatus === "waiting"
                    ? "bg-amber-400"
                    : isSubs
                      ? "bg-gray-600"
                      : "bg-gray-300",
              )}
            />
            <span className={cn("text-xs", isSubs ? "text-gray-500" : "text-gray-400")}>
              {roomStatus === "open"
                ? "Активен"
                : roomStatus === "waiting"
                  ? "Ожидает ответа"
                  : roomStatus === "closed"
                    ? "Закрыт"
                    : "Чат"}
            </span>
          </div>
        </div>
        <ChatExportMenu chatId={sessionId} siteSlug={siteSlug} isSubsDark={false} />
      </div>
      )}

      <div className="relative min-h-0 flex-1">
      <div
        ref={messagesContainerRef}
        onScroll={updateScrollDownVisible}
        className={cn(
          "h-full space-y-4 overflow-y-auto p-3 sm:p-4",
          "bg-gray-50",
        )}
      >
        {loading && (
          <div className="flex h-full items-center justify-center">
            <div className={cn("flex flex-col items-center gap-2", isSubs ? "text-gray-500" : "text-gray-400")}>
              <svg className="h-6 w-6 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8v8z"
                />
              </svg>
              <span className="text-sm">Загрузка...</span>
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <p className="text-sm text-red-400">{error}</p>
            <button
              type="button"
              onClick={() => void loadMessages()}
              className={cn(
                "text-sm underline",
                isSubs ? "text-[#1DB954] hover:text-[#1ed760]" : "text-[#10a37f] hover:text-[#0d8f68]",
              )}
            >
              Повторить
            </button>
          </div>
        )}

        {!loading && !error && messages.length === 0 && (
          <div
            className={cn(
              "flex h-full flex-col items-center justify-center gap-2",
              isSubs ? "text-gray-500" : "text-gray-400",
            )}
          >
            <p className="text-sm">Нет сообщений. Начните диалог.</p>
          </div>
        )}

        {!loading &&
          !error &&
          grouped.map(({ date, messages: dayMsgs }) => (
            <div key={date} className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="h-px flex-1 bg-gray-200" />
                <span
                  className={cn(
                    "px-2 text-xs",
                    "bg-gray-50 text-gray-400",
                  )}
                >
                  {date}
                </span>
                <div className="h-px flex-1 bg-gray-200" />
              </div>
              {dayMsgs.map((msg) => (
                <div key={msg.id} data-message-id={msg.id}>
                  {firstUnreadId && msg.id === firstUnreadId && (
                    <div className="mb-2 mt-1 flex items-center gap-2">
                      <div className={cn("h-px flex-1", isSubs ? "bg-[#1DB954]/35" : "bg-[#10a37f]/35")} />
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                          isSubs ? "bg-[#1DB954]/15 text-[#1DB954]" : "bg-[#10a37f]/10 text-[#0f7d62]",
                        )}
                      >
                        Непрочитанные сообщения
                      </span>
                      <div className={cn("h-px flex-1", isSubs ? "bg-[#1DB954]/35" : "bg-[#10a37f]/35")} />
                    </div>
                  )}
                  <MessageBubble
                    message={msg}
                    isOwn={messageIsOwn(msg, currentUser.id, viewerIsStaff, siteSlug)}
                    variant={chatVariant}
                    canModerate={viewerIsStaff}
                    onReply={(m) => setReplyTo(m)}
                    onDelete={handleDelete}
                    onJumpToMessage={handleJumpToMessage}
                    highlight={highlightMessageId === msg.id}
                  />
                </div>
              ))}
            </div>
          ))}

        {faqTyping && !viewerIsStaff && (
          <div
            className={cn(
              "flex items-center gap-2 px-1 text-xs",
              isSubs ? "text-gray-500" : "text-gray-500",
            )}
          >
            <span
              className="inline-flex h-2 w-2 animate-pulse rounded-full"
              style={{ backgroundColor: accent }}
            />
            Поддержка печатает…
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {showScrollDown && !loading && (
        <button
          type="button"
          onClick={() => {
            forceScrollRef.current = true;
            scrollToBottom(true);
            setShowScrollDown(false);
          }}
          className={cn(
            "absolute bottom-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full shadow-lg transition-opacity",
            isSubs ? "bg-[#1DB954] text-white hover:bg-[#1ed760]" : "bg-[#10a37f] text-white hover:bg-[#0d8f68]",
          )}
          title="К последним сообщениям"
          aria-label="К последним сообщениям"
        >
          <ChevronDown className="h-5 w-5" />
        </button>
      )}
      </div>

      <div className="sticky bottom-0 z-20 bg-white">
        {!error && viewerIsStaff && !closed && (
          <div
            className={cn(
              "border-t px-3 pt-2",
              "border-gray-100 bg-white",
            )}
          >
            <div className="flex flex-wrap gap-1.5 pb-2 md:flex-nowrap md:overflow-x-auto">
              {STAFF_CHAT_QUICK_REPLIES.map((reply) => (
                <button
                  key={reply.message}
                  type="button"
                  disabled={quickReplyStatusBusy}
                  onClick={() => void applyStaffQuickReply(reply)}
                  className={cn(
                    "max-w-full rounded-full border px-3 py-1.5 text-xs font-medium transition-colors md:shrink-0 disabled:opacity-50",
                    isSubs
                      ? "border-[#1DB954]/40 text-[#1DB954] hover:bg-[#1DB954]/10"
                      : "border-[#10a37f]/40 text-[#0f7d62] hover:bg-[#10a37f]/8",
                  )}
                  title={
                    staffQuickReplyTargetStatus(reply, staffSiteSlug)
                      ? "Вставит текст и сменит статус выбранного заказа"
                      : "Вставит текст в поле ввода"
                  }
                >
                  {reply.label}
                </button>
              ))}
            </div>
            {quickReplyStatusError ? (
              <p className="pb-2 text-[11px] text-red-600" role="alert">
                {quickReplyStatusError}
              </p>
            ) : null}
          </div>
        )}

        {!error && !viewerIsStaff && !closed && (
          <div
            className={cn(
              "border-t px-3 pt-2",
              "border-gray-100 bg-white",
            )}
          >
            <div className="flex flex-wrap gap-1.5 pb-2 md:flex-nowrap md:overflow-x-auto md:[-ms-overflow-style:none] md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden">
              {OPERATOR_CHAT_QUICK_REPLIES.map(({ label, message }) => (
                <button
                  key={message}
                  type="button"
                  disabled={faqSending}
                  onClick={() => void handleQuickFaqClick(message)}
                  className="max-w-full rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 md:shrink-0"
                  style={{
                    borderColor: `${accent}59`,
                    color: accent,
                    backgroundColor: isSubs ? "transparent" : "white",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = `${accent}1a`;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = isSubs ? "transparent" : "white";
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <ChatInput
          onSend={handleSend}
          disabled={closed}
          placeholder={closed ? "Чат закрыт" : "Напишите сообщение…"}
          variant={chatVariant}
          replyTo={
            replyTo
              ? {
                  id: replyTo.id,
                  author: messageIsOwn(replyTo, currentUser.id, viewerIsStaff, siteSlug)
                    ? "Вы"
                    : replyAuthorLabel(replyTo),
                  content: replyTo.content,
                }
              : null
          }
          onCancelReply={() => setReplyTo(null)}
          insertText={staffInsertText}
          onInsertConsumed={() => setStaffInsertText(null)}
        />
      </div>
    </div>
  );
}
