"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CornerDownRight, Hash, MessageCircle, Sparkles, Trash2, X } from "lucide-react";
import { getSupabase } from "@/lib/supabase/client";
import { CHANNELS, isChannel, type ChannelId } from "@/lib/channels";
import type { Message } from "@/lib/types";
import { nameForEmail } from "@/lib/team";
import { clockTime, dayHeading } from "@/lib/dates";
import { useMe } from "@/components/providers";
import { useAI } from "@/components/ai/AIProvider";
import { Avatar, ErrorNote, PageTitle, Spinner } from "@/components/ui";
import { Composer } from "./Composer";
import { ShareButton } from "@/components/ShareButton";
import { LinkifiedText } from "@/components/LinkifiedText";
import { attachmentsOf, removeAttachments, uploadAttachments } from "@/lib/attachments";
import { AttachmentList } from "./AttachmentList";
import { notifyChat } from "@/lib/push";

export function ChatRoom() {
  const me = useMe();
  const ai = useAI();
  const sb = getSupabase();

  const [channel, setChannel] = useState<ChannelId>("general");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [dots, setDots] = useState<Partial<Record<ChannelId, number>>>({});
  const channelRef = useRef<ChannelId>(channel);
  const listRef = useRef<HTMLDivElement>(null);

  const markRead = useCallback(() => {
    void sb.from("profiles").update({ last_read_at: new Date().toISOString() }).eq("id", me.id);
  }, [sb, me.id]);

  // Remember the last topic you were in.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("sm-channel");
      if (isChannel(saved)) setChannel(saved);
    } catch {
      // ignore
    }
  }, []);

  // Load a topic's messages.
  useEffect(() => {
    channelRef.current = channel;
    setThreadId(null);
    setDots((d) => ({ ...d, [channel]: 0 }));
    try {
      localStorage.setItem("sm-channel", channel);
    } catch {
      // ignore
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    sb.from("messages")
      .select("*")
      .eq("channel", channel)
      .order("created_at", { ascending: false })
      .limit(300)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError("Could not load messages. Check your connection and try again.");
        else setMessages(((data ?? []) as Message[]).reverse());
        setLoading(false);
      });
    markRead();
    return () => {
      cancelled = true;
    };
  }, [channel, sb, markRead]);

  // Live updates for every topic.
  useEffect(() => {
    const sub = sb
      .channel("chat-messages")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, (payload) => {
        if (payload.eventType === "INSERT") {
          const m = payload.new as Message;
          if (m.channel === channelRef.current) {
            setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
            markRead();
          } else if (m.user_id !== me.id) {
            setDots((d) => ({ ...d, [m.channel]: (d[m.channel] ?? 0) + 1 }));
          }
        } else if (payload.eventType === "UPDATE") {
          const m = payload.new as Message;
          setMessages((prev) => prev.map((x) => (x.id === m.id ? m : x)));
        } else if (payload.eventType === "DELETE") {
          const id = (payload.old as { id?: string }).id;
          if (id) setMessages((prev) => prev.filter((x) => x.id !== id && x.parent_id !== id));
        }
      })
      .subscribe();
    return () => {
      void sb.removeChannel(sub);
    };
  }, [sb, me.id, markRead]);

  const topLevel = useMemo(() => messages.filter((m) => !m.parent_id), [messages]);
  const replies = useMemo(() => {
    const map = new Map<string, Message[]>();
    for (const m of messages) {
      if (!m.parent_id) continue;
      const list = map.get(m.parent_id) ?? [];
      list.push(m);
      map.set(m.parent_id, list);
    }
    return map;
  }, [messages]);
  const thread = threadId ? (messages.find((m) => m.id === threadId) ?? null) : null;
  const current = CHANNELS.find((c) => c.id === channel)!;

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [topLevel.length, channel, loading]);

  const send = async (body: string, files: File[], parentId: string | null) => {
    // Files go into private storage first; the message then records where they are.
    const attachments = files.length ? await uploadAttachments(sb, me.id, files) : [];
    const { data, error } = await sb
      .from("messages")
      .insert({ channel, body, attachments, parent_id: parentId, user_id: me.id })
      .select()
      .single();
    if (error || !data) {
      await removeAttachments(sb, attachments);
      throw new Error("Message did not send. Please try again.");
    }
    const m = data as Message;
    notifyChat(m.id);
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  };

  const remove = async (m: Message) => {
    if (!window.confirm("Delete this message? This can't be undone.")) return;
    const { error } = await sb.from("messages").delete().eq("id", m.id);
    if (error) {
      window.alert("Could not delete the message. Please try again.");
      return;
    }
    // Remove its files from storage too, so they can't be opened any more. Deleting a
    // message also deletes its thread replies, so clear your own replies' files as well.
    const gone = [m, ...(replies.get(m.id) ?? []).filter((r) => r.user_id === me.id)];
    await removeAttachments(sb, gone.flatMap((x) => attachmentsOf(x.attachments)));
    setMessages((prev) => prev.filter((x) => x.id !== m.id && x.parent_id !== m.id));
    if (threadId === m.id) setThreadId(null);
  };

  return (
    <>
      <PageTitle icon={MessageCircle} tone="chat" title="Team Chat" line="Pick a topic. Reply in a thread to keep things tidy.">
        <button
          onClick={() => ai.open({ tab: "summarize", channel })}
          className="flex min-h-11 items-center gap-2 rounded-xl bg-ai-soft px-4 font-bold text-ai hover:bg-ai hover:text-white"
        >
          <Sparkles size={18} aria-hidden /> Sum up #{current.label}
        </button>
        <ShareButton
          label="Share channel"
          title={`#${current.label} · Sage Team Chat`}
          text={`Join the #${current.label} topic in Sage Team Chat: ${current.hint}`}
          url="/chat"
          className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-line bg-card px-4 font-bold text-chat hover:border-chat"
        />
      </PageTitle>

      <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Chat topics" className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {CHANNELS.map((c) => {
            const active = c.id === channel;
            return (
              <button
                key={c.id}
                onClick={() => setChannel(c.id)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl border-2 px-3 text-left font-bold ${
                  active ? "border-chat bg-chat-soft text-chat" : "border-line bg-card hover:border-chat"
                }`}
              >
                <Hash size={18} aria-hidden />
                {c.label}
                {!!dots[c.id] && (
                  <span className="ml-auto rounded-full bg-chat px-2 text-sm text-white">
                    {dots[c.id]}
                    <span className="sr-only"> new</span>
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className={`grid min-w-0 gap-4 ${thread ? "xl:grid-cols-[1fr_380px]" : ""}`}>
          <section
            aria-label={`#${current.label} messages`}
            className="calm-flat flex min-w-0 flex-col rounded-2xl border border-line bg-card shadow-sm"
          >
            <div className="border-b border-line px-4 py-3">
              <h2 className="text-xl font-bold">#{current.label}</h2>
              <p className="calm-hide text-sm text-ink-soft">{current.hint}</p>
            </div>

            <div ref={listRef} className="h-[55vh] overflow-y-auto px-2 py-3 sm:px-4" aria-live="polite">
              {loading ? (
                <div className="p-3">
                  <Spinner label="Loading messages…" />
                </div>
              ) : error ? (
                <div className="p-3">
                  <ErrorNote>{error}</ErrorNote>
                </div>
              ) : topLevel.length === 0 ? (
                <p className="p-3 text-ink-soft">No messages here yet. Say hello!</p>
              ) : (
                topLevel.map((m, i) => {
                  const day = dayHeading(m.created_at);
                  const showDay = i === 0 || dayHeading(topLevel[i - 1].created_at) !== day;
                  return (
                    <Fragment key={m.id}>
                      {showDay && (
                        <div className="my-3 flex items-center gap-3 text-sm font-bold text-ink-soft">
                          <span className="h-px flex-1 bg-line" />
                          {day}
                          <span className="h-px flex-1 bg-line" />
                        </div>
                      )}
                      <MessageRow
                        m={m}
                        mine={m.user_id === me.id}
                        replyCount={replies.get(m.id)?.length ?? 0}
                        active={threadId === m.id}
                        onReply={() => setThreadId(m.id)}
                        onDelete={() => remove(m)}
                      />
                    </Fragment>
                  );
                })
              )}
            </div>

            <div className="border-t border-line p-3">
              <Composer placeholder={`Write to #${current.label}…`} onSend={(b, f) => send(b, f, null)} />
            </div>
          </section>

          {thread && (
            <ThreadPanel
              parent={thread}
              replies={replies.get(thread.id) ?? []}
              meId={me.id}
              onClose={() => setThreadId(null)}
              onSend={(b, f) => send(b, f, thread.id)}
              onDelete={remove}
            />
          )}
        </div>
      </div>
    </>
  );
}

function MessageRow({
  m,
  mine,
  replyCount,
  active = false,
  onReply,
  onDelete,
}: {
  m: Message;
  mine: boolean;
  replyCount?: number;
  active?: boolean;
  onReply?: () => void;
  onDelete: () => void;
}) {
  const name = nameForEmail(m.author_email);
  const files = attachmentsOf(m.attachments);
  const shareText = [m.body, ...files.map((f) => `📎 ${f.name}`)].filter(Boolean).join("\n");
  return (
    <article className={`flex gap-3 rounded-xl px-2 py-2 ${active ? "bg-chat-soft" : "hover:bg-paper"}`}>
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-bold">{name}</span>
          <time className="text-sm text-ink-soft" dateTime={m.created_at}>
            {clockTime(m.created_at)}
          </time>
        </div>
        {m.body && <LinkifiedText text={m.body} className="readable whitespace-pre-wrap break-words" />}
        <AttachmentList items={files} />
        <div className="mt-1 flex flex-wrap gap-2 text-sm">
          {onReply && (
            <button
              onClick={onReply}
              className="flex min-h-9 items-center gap-1 rounded-lg px-2 font-bold text-chat hover:bg-chat-soft"
            >
              <CornerDownRight size={14} aria-hidden />
              {replyCount && replyCount > 0 ? `${replyCount} ${replyCount === 1 ? "reply" : "replies"}` : "Reply"}
            </button>
          )}
          <ShareButton
            compact
            title={`${name} in Sage Team Chat`}
            text={`${name} (#${m.channel}): ${shareText}`}
            url="/chat"
          />
          {mine && (
            <button
              onClick={onDelete}
              className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-ink-soft hover:bg-video-soft hover:text-video"
            >
              <Trash2 size={14} aria-hidden /> Delete
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function ThreadPanel({
  parent,
  replies,
  meId,
  onClose,
  onSend,
  onDelete,
}: {
  parent: Message;
  replies: Message[];
  meId: string;
  onClose: () => void;
  onSend: (body: string, files: File[]) => Promise<void>;
  onDelete: (m: Message) => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [replies.length]);

  return (
    <aside
      aria-label="Thread"
      className="fixed inset-0 z-40 flex flex-col bg-card xl:static xl:z-auto xl:rounded-2xl xl:border xl:border-line xl:shadow-sm"
    >
      <div className="flex items-center border-b border-line px-4 py-3">
        <h2 className="text-xl font-bold">Thread</h2>
        <button
          onClick={onClose}
          className="ml-auto flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-paper"
          aria-label="Close thread"
        >
          <X />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-3 xl:max-h-[55vh]">
        <MessageRow m={parent} mine={parent.user_id === meId} onDelete={() => onDelete(parent)} />
        <div className="my-2 ml-6 border-l-2 border-chat-soft pl-2">
          {replies.length === 0 ? (
            <p className="px-2 py-2 text-ink-soft">No replies yet.</p>
          ) : (
            replies.map((r) => (
              <MessageRow key={r.id} m={r} mine={r.user_id === meId} onDelete={() => onDelete(r)} />
            ))
          )}
          <div ref={endRef} />
        </div>
      </div>
      <div className="border-t border-line p-3">
        <Composer placeholder="Reply in this thread…" onSend={onSend} autoFocus />
      </div>
    </aside>
  );
}
