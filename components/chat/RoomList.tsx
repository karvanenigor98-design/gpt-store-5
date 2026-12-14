"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { tryCreateSubsBrowserClient } from "@/lib/supabase/subs-browser-client";
import type { ChatRoomListItem } from "@/types/chat-ui";
import { formatTime } from "@/lib/chat/constants";
import { cn } from "@/lib/utils";
import { getSiteBySlug } from "@/lib/sites";
import { Search } from "lucide-react";

interface RoomListProps {
  selectedClientId: string | null;
  onSelect: (room: ChatRoomListItem) => void;
  siteSlug?: string;
  /** Открыть диалог из URL (?thread_id= / ?session_id=) после загрузки списка */
  pendingSelectRoomId?: string | null;
  /** Открыть по client_id (?client_id=) — сессия может создаться в родителе */
  pendingSelectClientId?: string | null;
  onPendingRoomConsumed?: () => void;
}

export function RoomList({
  selectedClientId,
  onSelect,
  siteSlug,
  pendingSelectRoomId,
  pendingSelectClientId,
  onPendingRoomConsumed,
}: RoomListProps) {
  const [rooms, setRooms] = useState<ChatRoomListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const roomsRef = useRef<ChatRoomListItem[]>([]);
  const supabase = useMemo(() => createClient(), []);
  const subsSupabase = useMemo(() => tryCreateSubsBrowserClient(), []);
  const accent = getSiteBySlug(siteSlug === "subs-store" ? "subs-store" : "gpt-store").primaryColor;

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 320);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadRooms = useCallback(async (opts?: { fresh?: boolean }) => {
    const q = debounced ? `&q=${encodeURIComponent(debounced)}` : "";
    const freshQ = opts?.fresh ? "&fresh=1" : "";
    const isSubs = siteSlug === "subs-store";
    const url = isSubs
      ? `/api/admin/subs-store/chat/rooms?list=1${q}${freshQ}`
      : `/api/chat/rooms?list=1${q}${siteSlug ? `&site=${encodeURIComponent(siteSlug)}` : ""}${freshQ}`;
    try {
      const fetchRooms = () =>
        fetch(url, {
          credentials: "include",
          cache: "no-store",
          signal:
            typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
              ? AbortSignal.timeout(20_000)
              : undefined,
        });
      const res = await fetchRooms();
      if (res.ok) {
        const data = (await res.json()) as ChatRoomListItem[];
        const next = Array.isArray(data) ? data : [];
        roomsRef.current = next;
        setRooms(next);
        setLoadError(null);
      } else if (roomsRef.current.length === 0) {
        try {
          const j = (await res.json()) as { error?: string };
          setLoadError(j.error ?? `Ошибка ${res.status}`);
        } catch {
          setLoadError(`Ошибка ${res.status}`);
        }
      }
    } catch {
      if (roomsRef.current.length === 0) setLoadError("Нет связи с сервером");
    }
    setLoading(false);
  }, [debounced, siteSlug]);

  useEffect(() => {
    setLoading((prev) => (rooms.length > 0 ? false : true));
    void loadRooms();
    // rooms.length намеренно не в deps — иначе цикл
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadRooms]);

  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadRooms({ fresh: true });
    }, 5_000);
    return () => window.clearInterval(t);
  }, [loadRooms]);

  useEffect(() => {
    if (siteSlug === "subs-store") return;

    let timer: number | null = null;
    const scheduleReload = () => {
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void loadRooms({ fresh: true });
      }, 2_000);
    };

    const channel = supabase
      .channel("rooms-list-refresh")
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_sessions" }, scheduleReload)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, scheduleReload)
      .subscribe();
    return () => {
      if (timer != null) window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [supabase, loadRooms, siteSlug]);

  useEffect(() => {
    if (siteSlug !== "subs-store") return;
    if (!subsSupabase) return;

    let timer: number | null = null;
    const scheduleReload = () => {
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void loadRooms({ fresh: true });
      }, 2_000);
    };

    const channel = subsSupabase
      .channel("subs-rooms-list-refresh")
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_threads" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, scheduleReload)
      .subscribe();

    return () => {
      if (timer != null) window.clearTimeout(timer);
      void subsSupabase.removeChannel(channel);
    };
  }, [siteSlug, loadRooms, subsSupabase]);

  useEffect(() => {
    if (loading || !rooms.length) return;

    if (pendingSelectRoomId) {
      const room = rooms.find((r) => r.id === pendingSelectRoomId);
      if (room) {
        onSelect(room);
        onPendingRoomConsumed?.();
      }
      return;
    }

    if (pendingSelectClientId) {
      const room = rooms.find((r) => r.client_id === pendingSelectClientId);
      if (room) {
        onSelect(room);
        onPendingRoomConsumed?.();
      }
    }
  }, [pendingSelectRoomId, pendingSelectClientId, loading, rooms, onSelect, onPendingRoomConsumed]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {loadError && (
        <p className="mx-3 mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">
          {loadError}
        </p>
      )}
      <div className="relative border-b border-gray-50 px-3 py-2">
        <Search className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Email, имя, Telegram, ID заказа…"
          className="w-full rounded-lg border border-gray-100 bg-gray-50 py-2 pl-9 pr-3 text-sm outline-none focus:ring-2"
          style={{ ["--tw-ring-color" as string]: `${accent}33` }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = `${accent}66`;
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = "";
          }}
        />
      </div>
      {loading && rooms.length === 0 ? (
        <div className="flex h-32 items-center justify-center">
          <svg className="h-5 w-5 animate-spin text-gray-400" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
          </svg>
        </div>
      ) : !rooms.length ? (
        <div className="flex h-32 flex-col items-center justify-center gap-2 text-gray-400">
          <p className="text-sm">Никого не найдено</p>
          <p className="px-2 text-center text-xs">Измените поиск или выберите клиента из списка</p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 divide-y divide-gray-50 overflow-y-auto">
      {rooms.map((room) => {
        const clientName = room.client?.full_name ?? room.client?.email ?? "Клиент";
        const initials = clientName.slice(0, 2).toUpperCase();
        const hasUnread = (room.unread_operator ?? 0) > 0;
        const isSelected = room.client_id === selectedClientId;

        return (
          <button
            key={room.id ?? room.client_id}
            type="button"
            onClick={() => onSelect(room)}
            className={cn(
              "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50",
              isSelected && "hover:opacity-100"
            )}
            style={
              isSelected
                ? { backgroundColor: `${accent}12` }
                : undefined
            }
          >
            <div className="relative flex-shrink-0">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold text-white"
                style={{
                  background: `linear-gradient(135deg, ${accent}, ${accent}cc)`,
                }}
              >
                {initials}
              </div>
              <div
                className={cn(
                  "absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white",
                  room.status === "open" ? "bg-green-500" : room.status === "waiting" ? "bg-amber-400" : "bg-gray-300"
                )}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={cn(
                    "truncate text-sm",
                    hasUnread ? "font-semibold text-gray-900" : "font-medium text-gray-800"
                  )}
                >
                  {clientName}
                </span>
                {room.last_message_at && (
                  <span className="flex-shrink-0 text-xs text-gray-400">
                    {formatTime(room.last_message_at)}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <span
                  className={cn("truncate text-xs", hasUnread ? "text-gray-700" : "text-gray-400")}
                >
                  {room.last_message_preview
                    ? room.last_message_preview
                    : room.status === "waiting"
                      ? "⏳ Ожидает ответа"
                      : room.status === "closed"
                        ? "Закрыт"
                        : room.id
                          ? "Активный чат"
                          : "Можно написать первым"}
                </span>
                {hasUnread && (
                  <span
                    className="flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full px-1 text-xs font-medium tabular-nums text-white"
                    style={{ backgroundColor: accent }}
                    title={`${room.unread_operator} непрочитанных`}
                  >
                    {(room.unread_operator ?? 0) > 999 ? "999+" : room.unread_operator}
                  </span>
                )}
              </div>
            </div>
          </button>
        );
      })}
        </div>
      )}
    </div>
  );
}
