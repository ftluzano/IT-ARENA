"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { html } from "@codemirror/lang-html";
import { useParams, useRouter } from "next/navigation";
import { UserButton, useUser } from "@clerk/nextjs";
import devArenaLogo from "../../images/dev1.png";
import ClassroomLobby from "@/components/ClassroomLobby";
import { ThemeToggle, useTheme } from "@/components/ThemeProvider";
import {
  ArrowLeft, Clock3, Code2, Crown, ExternalLink, Eye, LoaderCircle,
  Medal, MessageCircle, MessageSquareText, RefreshCw, Send, Sparkles, Trophy,
  WandSparkles, X,
} from "lucide-react";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), { ssr: false });

type Room = {
  id: string;
  code: string;
  host_user_id: string;
  title: string;
  brief: string;
  design_theme: string;
  mode: "prompt" | "manual" | "mixed";
  max_players: number;
  duration_sec: number;
  prompt_limit: number;
  loss_penalty: number;
  status: "lobby" | "active" | "judging" | "finished";
  started_at: number | null;
  ends_at: number | null;
};

type Player = {
  id: string;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  seat_number: number | null;
  role: "host" | "student";
  chosen_mode: "prompt" | "manual";
  prompts_used: number;
};

type Feedback = {
  functionality?: number;
  ui_ux?: number;
  brief_or_theme_fit?: number;
  feedback?: string;
};

type Submission = {
  user_id: string;
  build_mode: "prompt" | "manual";
  last_prompt: string;
  code_html: string;
  score: number | null;
  raw_score: number | null;
  deduction: number;
  feedback?: Feedback | null;
};

type ChatMessage = {
  id: string;
  user_id: string;
  display_name: string;
  role: "host" | "student";
  message: string;
  created_at: number;
};

type RoomResponse = {
  room: Room;
  players: Player[];
  submissions: Submission[];
  currentPlayer: Player | null;
};

const starterHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <script src="https://cdn.tailwindcss.com"><\/script>
  <title>My Arena Build</title>
</head>
<body class="min-h-screen bg-slate-950 text-white">
  <main class="mx-auto max-w-4xl px-6 py-20 text-center">
    <p class="mb-3 text-sm font-semibold uppercase tracking-[0.3em] text-violet-300">Built in DevArena</p>
    <h1 class="text-4xl font-bold">Your idea starts here.</h1>
    <p class="mx-auto mt-4 max-w-xl text-slate-400">Replace this starter with your own HTML, CSS, and JavaScript.</p>
    <button onclick="this.textContent='It works!'" class="mt-8 rounded-xl bg-violet-500 px-5 py-3 font-semibold">Try me</button>
  </main>
</body>
</html>`;

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
  const secs = (seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}

function readableMode(mode: "prompt" | "manual") {
  return mode === "prompt" ? "Prompt mode" : "Manual code";
}

type LeaderboardEntry = { player: Player; submission?: Submission };

function playerInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "?";
}

function LeaderboardSection({
  mode,
  entries,
  currentUserId,
  onPreview,
}: {
  mode: "prompt" | "manual";
  entries: LeaderboardEntry[];
  currentUserId: string;
  onPreview: (submission: Submission) => void;
}) {
  const label = mode === "prompt" ? "Prompt mode" : "Manual code";
  const icon = mode === "prompt" ? <WandSparkles size={17} /> : <Code2 size={17} />;
  const rankLabels = ["1st place", "2nd place", "3rd place"];
  const modeName = mode === "prompt" ? "Prompt Mode" : "Manual Code";

  return (
    <section className="mt-5 overflow-hidden rounded-3xl border border-white/[0.08] bg-[#11131e]/95 shadow-[0_18px_55px_-35px_rgba(0,0,0,0.8)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-5 sm:px-7">
        <div className="flex items-center gap-3">
          <span className={`grid size-10 place-items-center rounded-xl ${mode === "prompt" ? "bg-violet-300/10 text-violet-200" : "bg-cyan-300/10 text-cyan-100"}`}>{icon}</span>
          <div>
            <h2 className="text-base font-semibold text-white sm:text-lg">{label} leaderboard</h2>
            <p className="mt-0.5 text-xs text-slate-500">Ranked separately from the other build mode</p>
          </div>
        </div>
        <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-300">{entries.length} {entries.length === 1 ? "player" : "players"}</span>
      </div>
      {entries.length === 0 ? (
        <div className="flex flex-col items-center px-5 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-slate-500">{icon}</span>
          <h3 className="mt-4 text-sm font-semibold text-slate-200">No {modeName} players</h3>
          <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">No one selected this build mode for the round.</p>
        </div>
      ) : (
        <>
          <div className="grid items-end gap-3 p-4 sm:grid-cols-3 sm:gap-4 sm:p-7">
            {entries.slice(0, 3).map(({ player, submission }, index) => (
              <article key={player.id} className={`relative rounded-2xl border px-4 py-5 text-center transition-colors ${index === 0 ? "border-amber-200/25 bg-gradient-to-b from-amber-200/[0.09] to-amber-200/[0.02] sm:col-start-2 sm:row-start-1 sm:-translate-y-2" : index === 1 ? "border-white/[0.1] bg-white/[0.025] sm:col-start-1 sm:row-start-1" : "border-orange-200/15 bg-orange-200/[0.025] sm:col-start-3 sm:row-start-1"}`}>
                <span className={`mx-auto grid size-11 place-items-center rounded-2xl ${index === 0 ? "bg-amber-200/10 text-amber-100" : index === 1 ? "bg-slate-300/10 text-slate-200" : "bg-orange-200/10 text-orange-100"}`}>{index === 0 ? <Crown size={20} /> : <Medal size={19} />}</span>
                <p className={`mt-3 text-[10px] font-semibold uppercase tracking-[0.18em] ${index === 0 ? "text-amber-200" : "text-slate-400"}`}>{rankLabels[index]}</p>
                <div className={`mx-auto mt-3 grid size-12 place-items-center rounded-full border text-sm font-semibold ${index === 0 ? "border-amber-100/20 bg-amber-100/10 text-amber-50" : "border-white/10 bg-white/[0.04] text-slate-200"}`}>{playerInitials(player.display_name)}</div>
                <p className="mt-3 truncate text-sm font-semibold text-white">{player.display_name}</p>
                {player.user_id === currentUserId && <span className="mt-1 inline-flex rounded-full bg-violet-300/10 px-2 py-0.5 text-[10px] font-medium text-violet-200">Your result</span>}
                <p className={`mt-3 font-mono text-3xl font-semibold tracking-tight ${index === 0 ? "text-amber-100" : "text-white"}`}>{submission?.score ?? 0}<span className="ml-1 text-xs font-medium text-slate-500">PTS</span></p>
                {submission?.code_html && <button onClick={() => onPreview(submission)} className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-violet-300/30 hover:bg-violet-300/[0.07]"><Eye size={14} /> Preview build</button>}
              </article>
            ))}
          </div>
          <div className="border-t border-white/[0.07]">
            <div className="hidden grid-cols-[minmax(0,1fr)_minmax(260px,1.3fr)_110px] gap-5 px-7 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500 sm:grid">
              <span>Player</span><span>Score breakdown</span><span className="text-right">Final score</span>
            </div>
            {entries.map(({ player, submission }, index) => {
              const feedback = submission?.feedback;
              return (
                <article key={player.id} className="border-t border-white/[0.06] px-5 py-5 first:border-t-0 sm:px-7">
                  <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(260px,1.3fr)_110px] sm:items-center">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`grid size-8 shrink-0 place-items-center rounded-lg font-mono text-xs font-semibold ${index === 0 ? "bg-amber-200/10 text-amber-100" : "bg-white/[0.04] text-slate-400"}`}>{String(index + 1).padStart(2, "0")}</span>
                      <span className="grid size-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-xs font-semibold text-slate-200">{playerInitials(player.display_name)}</span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{player.display_name}</p>
                        <p className="mt-1 text-xs text-slate-500">{player.user_id === currentUserId ? "Your result" : submission?.code_html ? "Build submitted" : "No build submitted"}</p>
                      </div>
                    </div>
                  {submission ? (
                    <div className="grid gap-2 sm:grid-cols-3">
                      {([
                        ["Functionality", feedback?.functionality],
                        ["UI / UX", feedback?.ui_ux],
                        ["Brief / theme", feedback?.brief_or_theme_fit],
                      ] as const).map(([name, score]) => (
                        <div key={name} className="min-w-0">
                          <div className="mb-1.5 flex justify-between gap-2 text-[11px] text-slate-400"><span className="truncate">{name}</span><span className="font-mono text-slate-300">{score ?? 0}</span></div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-300" style={{ width: `${Math.min(100, Math.max(0, score ?? 0))}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  ) : <div className="hidden sm:block" />}
                    <div className="flex items-center justify-between gap-4 border-t border-white/[0.06] pt-3 sm:flex-col sm:items-end sm:justify-center sm:border-0 sm:pt-0">
                      <div className="text-left sm:text-right">
                        <p className="font-mono text-xl font-semibold text-white">{submission?.score ?? 0}<span className="ml-1 text-[10px] font-medium text-slate-500">PTS</span></p>
                        {submission && submission.deduction > 0 ? <p className="mt-1 text-[10px] text-rose-300">AI {submission.raw_score ?? 0} · −{submission.deduction} deduction</p> : submission ? <p className="mt-1 text-[10px] text-slate-500">AI score {submission.raw_score ?? submission.score ?? 0}</p> : <p className="mt-1 text-[10px] text-slate-500">No submission</p>}
                      </div>
                      {submission?.code_html && <button onClick={() => onPreview(submission)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-violet-300/30 hover:text-white"><ExternalLink size={13} /> View build</button>}
                    </div>
                  </div>
                  {feedback?.feedback && <p className="mt-4 flex gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-xs leading-5 text-slate-300"><MessageSquareText size={14} className="mt-0.5 shrink-0 text-violet-300" />{feedback.feedback}</p>}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

export default function RoomPage() {
  const { user } = useUser();
  const { theme } = useTheme();
  const params = useParams<{ code: string }>();
  const code = String(params.code || "").toUpperCase();
  const router = useRouter();
  const [data, setData] = useState<RoomResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [prompt, setPrompt] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [codeHtml, setCodeHtml] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generationStatus, setGenerationStatus] = useState("");
  const [starting, setStarting] = useState(false);
  const [busySeat, setBusySeat] = useState<number | null>(null);
  const [leavingSeat, setLeavingSeat] = useState(false);
  const [leavingRoom, setLeavingRoom] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mobileTab, setMobileTab] = useState<"build" | "preview">("build");
  const [copied, setCopied] = useState(false);
  const [previewPlayer, setPreviewPlayer] = useState<Submission | null>(null);
  const [judgingError, setJudgingError] = useState("");
  const [judgingProgress, setJudgingProgress] = useState<{ completed: number; total: number } | null>(null);
  const [judgeRetry, setJudgeRetry] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const roomStatus = data?.room.status;
  const playerUserId = data?.currentPlayer?.user_id;
  const judgingRef = useRef(false);
  const expiryRef = useRef(false);
  const codeRef = useRef("");

  useEffect(() => {
    codeRef.current = codeHtml;
  }, [codeHtml]);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/rooms/${code}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) {
      const message = result.error || "Unable to load this room.";
      if (response.status === 404) {
        setData(null);
        setError(message);
      }
      throw new Error(message);
    }
    const snapshot = result as RoomResponse;
    setData(snapshot);
    if (snapshot.currentPlayer) {
      const submission = snapshot.submissions.find((item) => item.user_id === snapshot.currentPlayer?.user_id);
      if (submission?.code_html) {
        setCodeHtml(submission.code_html);
        setPreviewHtml(submission.code_html);
      } else if (snapshot.currentPlayer.chosen_mode === "manual") {
        setCodeHtml((value) => value || starterHtml);
        setPreviewHtml((value) => value || starterHtml);
      }
      setRemaining((value) => value === null
        ? Math.max(0, snapshot.room.prompt_limit - snapshot.currentPlayer!.prompts_used)
        : value);
    }
    setError("");
  }, [code]);

  const refreshChat = useCallback(async () => {
    const response = await fetch(`/api/rooms/${code}/chat`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to load room chat.");
    setChatMessages(result.messages as ChatMessage[]);
    setChatError("");
  }, [code]);

  useEffect(() => {
    let active = true;
    async function initialLoad() {
      try {
        await refresh();
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load this room.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialLoad();
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (roomStatus !== "lobby" && roomStatus !== "judging") return;
    const interval = window.setInterval(() => {
      void refresh().catch((reason: unknown) => setActionError(reason instanceof Error ? reason.message : "Room refresh failed."));
    }, 2000);
    return () => window.clearInterval(interval);
  }, [roomStatus, refresh]);

  useEffect(() => {
    if (!roomStatus || roomStatus === "lobby" || roomStatus === "judging") return;
    let active = true;
    const checkRoomPresence = async () => {
      try {
        const response = await fetch(`/api/rooms/${code}?presence=1`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) {
          const message = result.error || "This room is no longer available.";
          if (response.status === 404 && active) {
            setData(null);
            setError(message);
            return;
          }
          throw new Error(message);
        }
        if (result.room?.status !== roomStatus) await refresh();
      } catch (reason) {
        if (active) setActionError(reason instanceof Error ? reason.message : "Unable to check room status.");
      }
    };
    void checkRoomPresence();
    const interval = window.setInterval(() => void checkRoomPresence(), 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [code, roomStatus, refresh]);

  useEffect(() => {
    if (!playerUserId) return;
    const timeout = window.setTimeout(() => {
      void refreshChat().catch((reason: unknown) => setChatError(reason instanceof Error ? reason.message : "Unable to load room chat."));
    }, 0);
    const interval = window.setInterval(() => {
      void refreshChat().catch((reason: unknown) => setChatError(reason instanceof Error ? reason.message : "Unable to refresh room chat."));
    }, 2000);
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, [playerUserId, refreshChat]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chatMessages, chatOpen]);

  useEffect(() => {
    if (!data?.room.ends_at || data.room.status !== "active") return;
    const tick = () => {
      const next = Math.max(0, Math.ceil((data.room.ends_at! - Date.now()) / 1000));
      setSecondsLeft(next);
      if (next === 0 && !expiryRef.current) {
        expiryRef.current = true;
        void refresh().catch((reason: unknown) => setActionError(reason instanceof Error ? reason.message : "Could not update the room state."));
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [data?.room.ends_at, data?.room.status, refresh]);

  const isHost = Boolean(data && user?.id && data.room.host_user_id === user.id);

  async function sendRoomAction(action: string, extra: Record<string, string | number> = {}) {
    setActionError("");
    const response = await fetch(`/api/rooms/${code}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Room action failed.");
    await refresh();
  }

  async function startGame() {
    setStarting(true);
    try {
      await sendRoomAction("start");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not start the game.");
    } finally {
      setStarting(false);
    }
  }

  async function leaveRoom() {
    if (isHost) {
      setLeavingRoom(true);
      try {
        const response = await fetch(`/api/rooms/${code}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "leave" }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not close the room.");
      } catch (reason) {
        setActionError(reason instanceof Error ? reason.message : "Could not close the room.");
        setLeavingRoom(false);
        return;
      }
      setLeavingRoom(false);
    }
    router.push("/");
  }

  async function switchMode(mode: "prompt" | "manual") {
    try {
      await sendRoomAction("switch_mode", { mode });
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not switch build mode.");
    }
  }

  async function takeSeat(seatNumber: number) {
    setBusySeat(seatNumber);
    try {
      await sendRoomAction("take_seat", {
        seatNumber,
        displayName: data?.currentPlayer?.display_name ?? "",
        avatarUrl: user?.imageUrl || data?.currentPlayer?.avatar_url || "",
      });
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not take that seat.");
    } finally {
      setBusySeat(null);
    }
  }

  async function leaveSeat() {
    setLeavingSeat(true);
    try {
      await sendRoomAction("leave_seat");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not leave your seat.");
    } finally {
      setLeavingSeat(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setActionError("Clipboard access was unavailable. Select and copy the room code.");
    }
  }

  async function sendChatMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = chatDraft.trim();
    if (!message || chatSending) return;
    setChatSending(true);
    setChatError("");
    try {
      const response = await fetch(`/api/rooms/${code}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to send your message.");
      setChatMessages((current) => [...current.filter((item) => item.id !== result.message.id), result.message as ChatMessage].slice(-100));
      setChatDraft("");
    } catch (reason) {
      setChatError(reason instanceof Error ? reason.message : "Unable to send your message.");
    } finally {
      setChatSending(false);
    }
  }

  async function generateBuild(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGenerating(true);
    setGenerationStatus("Preparing your preview…");
    setActionError("");
    setMobileTab("preview");
    let generatedHtml = "";
    let streamFinished = false;
    let previewStarted = false;
    let remainingTokens: number | null = null;
    try {
      const response = await fetch(`/api/rooms/${code}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Generation failed.");
      }
      if (!response.body) throw new Error("The generated preview stream was unavailable.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const separator = /\r?\n\r?\n/;
      let buffer = "";
      const handleFrame = (frame: string) => {
        const data = frame.split(/\r?\n/).find((line) => line.startsWith("data:"))?.slice(5).trim();
        if (!data) return;
        const message = JSON.parse(data) as { type?: unknown; text?: unknown; status?: unknown; remaining?: unknown; error?: unknown };
        if (message.type === "chunk" && typeof message.text === "string") {
          generatedHtml += message.text;
          const bodyStart = generatedHtml.search(/<body\b[^>]*>/i);
          if (!previewStarted && bodyStart >= 0 && generatedHtml.slice(bodyStart).replace(/<[^>]*>/g, "").trim().length >= 24) {
            previewStarted = true;
            setPreviewHtml(generatedHtml);
          }
        } else if (message.type === "reset") {
          generatedHtml = "";
          previewStarted = false;
          setPreviewHtml("");
        } else if (message.type === "status" && typeof message.status === "string") {
          setGenerationStatus(message.status);
        } else if (message.type === "done" && typeof message.remaining === "number") {
          remainingTokens = message.remaining;
          streamFinished = true;
        } else if (message.type === "error" && typeof message.error === "string") {
          throw new Error(message.error);
        } else {
          throw new Error("The generation stream returned an unexpected event.");
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        buffer += value ? decoder.decode(value, { stream: !done }) : decoder.decode();
        let boundary = separator.exec(buffer);
        while (boundary) {
          const frame = buffer.slice(0, boundary.index);
          buffer = buffer.slice(boundary.index + boundary[0].length);
          handleFrame(frame);
          boundary = separator.exec(buffer);
        }
        if (done) break;
      }
      if (buffer.trim()) handleFrame(buffer);
      if (!streamFinished || !/^<!doctype html|^<html/i.test(generatedHtml.trim())) {
        throw new Error("The generated preview did not finish as a complete HTML document.");
      }
      setCodeHtml(generatedHtml);
      setPreviewHtml(generatedHtml);
      setRemaining(remainingTokens);
      setPrompt("");
      setMobileTab("preview");
      setGenerationStatus("");
      void refresh().catch(() => undefined);
    } catch (reason) {
      setPreviewHtml(codeHtml);
      setActionError(reason instanceof Error ? reason.message : "Generation failed.");
      setGenerationStatus("");
    } finally {
      setGenerating(false);
    }
  }

  useEffect(() => {
    if (!data?.currentPlayer || data.currentPlayer.chosen_mode !== "manual" || data.room.status !== "active") return;
    const timeout = window.setTimeout(() => setPreviewHtml(codeHtml), 300);
    return () => window.clearTimeout(timeout);
  }, [codeHtml, data]);

  useEffect(() => {
    if (!data?.currentPlayer || data.currentPlayer.chosen_mode !== "manual" || data.room.status !== "active") return;
    let stopped = false;
    const save = async () => {
      setSaving(true);
      try {
        const response = await fetch(`/api/rooms/${code}/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ codeHtml: codeRef.current }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Auto-save failed.");
        if (!stopped) setActionError("");
      } catch (reason) {
        if (!stopped) setActionError(reason instanceof Error ? reason.message : "Auto-save failed.");
      } finally {
        if (!stopped) setSaving(false);
      }
    };
    const interval = window.setInterval(() => { void save(); }, 10_000);
    return () => {
      stopped = true;
      window.clearInterval(interval);
    };
  }, [code, data]);

  useEffect(() => {
    if (data?.room.status !== "judging" || !isHost || judgingRef.current) return;
    judgingRef.current = true;
    setJudgingError("");
    let active = true;
    const judgeUntilFinished = async () => {
      try {
        while (active) {
          const response = await fetch(`/api/rooms/${code}/judge`, { method: "POST" });
          const result = await response.json() as { error?: unknown; done?: unknown; completed?: unknown; total?: unknown };
          if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Judging failed.");
          if (typeof result.done !== "boolean") throw new Error("The judging service returned an invalid progress update.");
          if (typeof result.completed === "number" && typeof result.total === "number") {
            setJudgingProgress({ completed: result.completed, total: result.total });
          }
          if (result.done) {
            await refresh();
            return;
          }
          await new Promise((resolve) => window.setTimeout(resolve, 250));
        }
      } catch (reason) {
        if (active) {
          judgingRef.current = false;
          setJudgingError(reason instanceof Error ? reason.message : "Judging failed.");
        }
      }
    };
    const startTimer = window.setTimeout(() => void judgeUntilFinished(), 0);
    return () => {
      active = false;
      judgingRef.current = false;
      window.clearTimeout(startTimer);
    };
  }, [code, data?.room.status, isHost, judgeRetry, refresh]);

  if (loading) {
    return <main className="grid min-h-screen place-items-center text-sm text-slate-400"><LoaderCircle className="mr-2 inline animate-spin" size={18} /> Loading arena…</main>;
  }
  if (error || !data) {
    return <main className="grid min-h-screen place-items-center px-5"><div className="max-w-md rounded-3xl border border-white/10 bg-[#11131e] p-8 text-center"><p className="text-lg font-semibold text-white">Can’t open this room</p><p className="mt-2 text-sm text-rose-200">{error || "Room data is unavailable."}</p><button onClick={() => router.push("/")} className="mt-5 rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold">Back home</button></div></main>;
  }

  const { room, players, submissions, currentPlayer } = data;
  if (!currentPlayer) {
    const message = room.status === "lobby"
      ? "Join from the home page to enter this room."
      : "The game started before you took a seat, so you were not added to this round.";
    return <main className="grid min-h-screen place-items-center px-5"><div className="max-w-md rounded-3xl border border-white/10 bg-[#11131e] p-8 text-center"><h1 className="text-xl font-semibold text-white">{room.status === "lobby" ? "You’re not in this room yet" : "This round has already started"}</h1><p className="mt-2 text-sm text-slate-400">{message}</p><button onClick={() => router.push("/")} className="mt-5 rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold">Back home</button></div></main>;
  }

  const chosenMode = currentPlayer.chosen_mode;
  const finishedLeaderboard: LeaderboardEntry[] = players
    .filter((player) => player.role === "student" && player.seat_number !== null)
    .map((player) => ({
      player,
      submission: submissions.find((item) => item.user_id === player.user_id),
    }))
    .sort((a, b) => (b.submission?.score ?? 0) - (a.submission?.score ?? 0));
  const promptLeaderboard = finishedLeaderboard.filter(({ player }) => player.chosen_mode === "prompt");
  const manualLeaderboard = finishedLeaderboard.filter(({ player }) => player.chosen_mode === "manual");
  const promptPreviewPlaceholder = `<!doctype html><html><body style="font-family:system-ui;display:grid;place-items:center;min-height:100vh;color:#64748b"><div style="text-align:center;padding:24px"><h2>${generationStatus || "Starting your preview…"}</h2><p>Your page will appear as soon as the first HTML arrives.</p></div></body></html>`;

  return (
    <main className="min-h-screen px-3 pb-8 pt-3 sm:px-6 sm:pt-5">
      <header className="mx-auto flex max-w-[1500px] items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => void leaveRoom()} disabled={leavingRoom} aria-label={isHost ? "Close room for everyone" : "Back home"} title={isHost ? "Close room for everyone" : "Back home"} className="grid size-9 place-items-center rounded-xl border border-white/10 text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-50"><ArrowLeft size={17} /></button>
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-white sm:text-sm">
            <Image src={devArenaLogo} alt="" width={32} height={32} className="size-8 shrink-0 rounded-full object-cover ring-1 ring-white/15" />
            <span>DevArena</span>
          </div>
          <span className="hidden h-5 w-px bg-white/10 sm:block" />
          <span className="hidden max-w-56 truncate text-sm text-slate-400 sm:inline">{room.title}</span>
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          {room.status === "active" && <span className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-sm font-semibold ${secondsLeft < 31 ? "border-rose-400/30 bg-rose-400/10 text-rose-200" : "border-white/10 bg-white/[0.04] text-white"}`}><Clock3 size={15} />{formatTime(secondsLeft)}</span>}
          {room.status !== "active" && <span className="rounded-full border border-white/10 px-3 py-1.5 text-[11px] uppercase tracking-wider text-slate-400">{room.status}</span>}
          <ThemeToggle />
          <button onClick={() => setChatOpen(true)} aria-label="Open room chat" className="relative grid size-9 place-items-center rounded-xl border border-white/10 text-slate-300 transition hover:border-violet-300/30 hover:bg-violet-300/[0.06] hover:text-white">
            <MessageCircle size={17} />
          </button>
          <UserButton />
        </div>
      </header>

      <div className="mx-auto max-w-[1500px]">
        {room.status === "lobby" && (
          <ClassroomLobby
            room={room}
            players={players}
            currentPlayer={currentPlayer}
            busySeat={busySeat}
            leavingSeat={leavingSeat}
            starting={starting}
            copied={copied}
            actionError={actionError}
            onCopyCode={() => void copyCode()}
            onTakeSeat={(seatNumber) => void takeSeat(seatNumber)}
            onLeaveSeat={() => void leaveSeat()}
            onSwitchMode={(mode) => void switchMode(mode)}
            onStart={() => void startGame()}
          />
        )}

        {room.status === "active" && (
          <section className="mt-4">
            <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#11131e]/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-violet-400/10 text-violet-200"><Sparkles size={16} /></span>
                <div><p className="text-[10px] font-medium uppercase tracking-[0.18em] text-violet-200/80">Your challenge</p><p className="mt-1 text-xs leading-5 text-slate-300 sm:text-sm">{room.brief}</p></div>
              </div>
              {room.design_theme && <span className="shrink-0 rounded-full border border-cyan-300/20 bg-cyan-300/[0.06] px-3 py-1.5 text-xs text-cyan-100">Theme: {room.design_theme}</span>}
            </div>

            <div className="mb-3 flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#11131e]/70 p-1 lg:hidden">
              <button onClick={() => setMobileTab("build")} className={`flex-1 rounded-lg py-2 text-sm ${mobileTab === "build" ? "bg-white/[0.08] text-white" : "text-slate-500"}`}><Code2 className="mr-1.5 inline" size={14} />Build</button>
              <button onClick={() => setMobileTab("preview")} className={`flex-1 rounded-lg py-2 text-sm ${mobileTab === "preview" ? "bg-white/[0.08] text-white" : "text-slate-500"}`}><Eye className="mr-1.5 inline" size={14} />Preview</button>
            </div>

            <div className="grid min-h-[68vh] gap-4 lg:grid-cols-2">
              <article className={`${mobileTab === "build" ? "flex" : "hidden"} min-h-[55vh] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#11131e] lg:flex`}>
                <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-white">{chosenMode === "prompt" ? <WandSparkles size={16} className="text-violet-300" /> : <Code2 size={16} className="text-cyan-200" />}{readableMode(chosenMode)}</div>
                  {chosenMode === "prompt" ? <span className="rounded-full border border-violet-300/20 bg-violet-300/[0.07] px-2.5 py-1 text-[11px] text-violet-100">{remaining ?? Math.max(0, room.prompt_limit - currentPlayer.prompts_used)} prompts left</span> : <span className="text-xs text-slate-500">{saving ? "Saving…" : "Auto-save · 10 sec"}</span>}
                </div>
                {chosenMode === "prompt" ? (
                  <div className="flex flex-1 flex-col p-4">
                    {codeHtml && <div className="mb-4 rounded-xl border border-emerald-300/10 bg-emerald-300/[0.04] px-3 py-2 text-xs text-emerald-100/80">Your latest build is ready. Refine it with your next prompt.</div>}
                    <form onSubmit={generateBuild} className="flex flex-1 flex-col">
                      <label htmlFor="prompt" className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">What should we build?</label>
                      <textarea id="prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={3000} placeholder="Add a sticky navigation bar, improve mobile spacing, and make the event cards filterable…" className="min-h-48 flex-1 resize-none rounded-xl border border-white/[0.08] bg-[#0b0d16] p-4 text-sm leading-6 text-white outline-none placeholder:text-slate-600 focus:border-violet-400/40" />
                      <p className="mt-2 text-right text-[11px] text-slate-600">{prompt.length}/3000</p>
                      <button disabled={generating || !(remaining ?? room.prompt_limit - currentPlayer.prompts_used)} className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-violet-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-45">
                        {generating ? <><LoaderCircle className="animate-spin" size={16} /> {generationStatus || "Building your idea…"}</> : <><Sparkles size={16} /> {codeHtml ? "Generate / refine" : "Generate build"}</>}
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="flex min-h-[400px] flex-1 flex-col overflow-hidden">
                    <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2 text-[11px] text-slate-500"><span>index.html</span><span>HTML · CSS · JS</span></div>
                    <div className="min-h-[400px] flex-1 overflow-auto text-sm">
                                  <CodeMirror value={codeHtml || starterHtml} height="100%" minHeight="400px" extensions={[html()]} theme={theme} onChange={(value) => setCodeHtml(value)} basicSetup={{ lineNumbers: true, foldGutter: true, autocompletion: true }} />
                    </div>
                  </div>
                )}
                {actionError && <p role="alert" className="border-t border-rose-300/10 px-4 py-2 text-xs text-rose-200">{actionError}</p>}
              </article>

              <article className={`${mobileTab === "preview" ? "flex" : "hidden"} min-h-[55vh] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#11131e] lg:flex`}>
                <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
                  <div className="flex items-center gap-2 text-sm font-medium text-white"><Eye size={16} className="text-emerald-200" /> Live preview</div>
                  {chosenMode === "manual" && <span className="text-[11px] text-slate-500">Updates as you type</span>}
                </div>
                <div className="flex flex-1 bg-white">
                  <iframe title="Your live web app preview" sandbox="allow-scripts" srcDoc={previewHtml || (chosenMode === "manual" ? starterHtml : generating ? promptPreviewPlaceholder : "<!doctype html><html><body style='font-family:system-ui;display:grid;place-items:center;min-height:100vh;color:#64748b'><div style='text-align:center'><h2>Your preview will appear here</h2><p>Write a prompt to generate your app.</p></div></body></html>")} className="h-full min-h-[55vh] w-full border-0" />
                </div>
              </article>
            </div>
          </section>
        )}

        {room.status === "judging" && (
          <section className="mx-auto grid min-h-[75vh] max-w-xl place-items-center text-center">
            <div className="rounded-3xl border border-white/[0.09] bg-[#11131e] p-8 sm:p-10">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-violet-400/10 text-violet-200"><Trophy size={26} /></span>
              <h1 className="mt-5 text-2xl font-semibold text-white">The clock is up!</h1>
              <p className="mt-2 text-sm leading-6 text-slate-400">{judgingError || "The AI is reviewing student builds in small batches and calculating the leaderboard."}</p>
              {isHost && judgingProgress && judgingProgress.total > 0 && <p className="mt-3 text-xs font-medium text-violet-200">{judgingProgress.completed} of {judgingProgress.total} submitted builds reviewed</p>}
              {isHost && judgingError && <button onClick={() => { judgingRef.current = false; setJudgingError(""); setJudgeRetry((attempt) => attempt + 1); }} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2.5 text-sm font-semibold"><RefreshCw size={15} /> Retry judging</button>}
              {!judgingError && <LoaderCircle className="mx-auto mt-6 animate-spin text-violet-300" size={22} />}
              {actionError && <p className="mt-4 text-xs text-rose-200">{actionError}</p>}
            </div>
          </section>
        )}

        {room.status === "finished" && (
          <section className="mx-auto max-w-6xl py-6 sm:py-10">
            <header className="relative mb-6 overflow-hidden rounded-3xl border border-white/[0.09] bg-[linear-gradient(125deg,rgba(124,58,237,0.12),rgba(17,19,30,0.96)_48%,rgba(8,145,178,0.08))] px-5 py-6 shadow-[0_24px_70px_-45px_rgba(0,0,0,0.9)] sm:mb-8 sm:px-8 sm:py-8">
              <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-violet-500/[0.08] blur-3xl" />
              <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <span className="inline-flex items-center gap-2 rounded-full border border-amber-200/15 bg-amber-200/[0.05] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100"><Trophy size={13} /> Round complete</span>
                  <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Final leaderboard</h1>
                  <p className="mt-2 text-sm text-slate-400">{room.title}<span className="mx-2 text-slate-600">/</span>{finishedLeaderboard.length} {finishedLeaderboard.length === 1 ? "competitor" : "competitors"}</p>
                </div>
                <div className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-black/10 px-4 py-3 sm:min-w-48">
                  <span className="grid size-9 place-items-center rounded-xl bg-rose-300/[0.08] text-rose-200"><Medal size={17} /></span>
                  <div><p className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">Non-winner deduction</p><p className="mt-0.5 text-sm font-semibold text-slate-100">{room.loss_penalty > 0 ? `${room.loss_penalty} points` : "None"}</p></div>
                </div>
              </div>
              <div className="relative mt-6 grid grid-cols-3 gap-2 border-t border-white/[0.08] pt-5 sm:max-w-2xl sm:gap-3">
                <div className="rounded-xl border border-white/[0.06] bg-black/10 px-3 py-3 sm:px-4">
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">Competitors</p>
                  <p className="mt-1 text-xl font-semibold text-white">{finishedLeaderboard.length}</p>
                </div>
                <div className="rounded-xl border border-violet-300/[0.12] bg-violet-300/[0.035] px-3 py-3 sm:px-4">
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-violet-200/70">Prompt mode</p>
                  <p className="mt-1 text-xl font-semibold text-white">{promptLeaderboard.length}</p>
                </div>
                <div className="rounded-xl border border-cyan-300/[0.12] bg-cyan-300/[0.035] px-3 py-3 sm:px-4">
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-100/70">Manual code</p>
                  <p className="mt-1 text-xl font-semibold text-white">{manualLeaderboard.length}</p>
                </div>
              </div>
              <p className="relative mt-4 text-xs leading-5 text-slate-400">Prompt and manual builds are ranked independently. Each result includes the AI score and any applied deduction.</p>
            </header>
            {(room.mode === "prompt" || room.mode === "mixed") && (
              <LeaderboardSection
                mode="prompt"
                entries={promptLeaderboard}
                currentUserId={currentPlayer.user_id}
                onPreview={setPreviewPlayer}
              />
            )}
            {(room.mode === "manual" || room.mode === "mixed") && (
              <LeaderboardSection
                mode="manual"
                entries={manualLeaderboard}
                currentUserId={currentPlayer.user_id}
                onPreview={setPreviewPlayer}
              />
            )}
            {isHost && <button onClick={() => router.push("/")} className="mx-auto mt-6 flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300 hover:bg-white/5"><ArrowLeft size={15} /> Back to home</button>}
          </section>
        )}
      </div>

      {chatOpen && (
        <aside role="dialog" aria-modal="false" aria-label="Room chat" className="fixed bottom-3 right-3 z-40 flex h-[min(74vh,620px)] w-[calc(100vw-1.5rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#11131e] shadow-2xl shadow-black/50 sm:bottom-5 sm:right-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-lg bg-violet-400/10 text-violet-200"><MessageCircle size={16} /></span>
              <div><h2 className="text-sm font-semibold text-white">Room chat</h2><p className="text-[10px] text-slate-500">Everyone can see these messages</p></div>
            </div>
            <button onClick={() => setChatOpen(false)} aria-label="Close room chat" className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white"><X size={16} /></button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {chatMessages.length === 0 && <p className="py-8 text-center text-xs leading-5 text-slate-500">No messages yet.<br />Say hello to your classmates!</p>}
            {chatMessages.map((message) => {
              const isOwnMessage = message.user_id === currentPlayer.user_id;
              return (
                <div key={message.id} className={`flex gap-2 ${isOwnMessage ? "flex-row-reverse" : ""}`}>
                  <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-semibold ${message.role === "host" ? "bg-amber-300/10 text-amber-200" : "bg-violet-400/10 text-violet-200"}`}>{message.display_name.slice(0, 1).toUpperCase()}</span>
                  <div className={`min-w-0 max-w-[82%] ${isOwnMessage ? "text-right" : ""}`}>
                    <div className={`mb-1 flex items-center gap-1.5 text-[10px] text-slate-500 ${isOwnMessage ? "justify-end" : ""}`}>
                      <span className="max-w-32 truncate">{isOwnMessage ? "You" : message.display_name}</span>
                      {message.role === "host" && <span className="inline-flex items-center gap-0.5 text-amber-200"><Crown size={9} /> Host</span>}
                      <time>{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                    </div>
                    <p className={`inline-block whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-left text-xs leading-5 ${isOwnMessage ? "rounded-tr-sm bg-violet-500/20 text-violet-50" : "rounded-tl-sm bg-white/[0.06] text-slate-200"}`}>{message.message}</p>
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>
          <form onSubmit={(event) => void sendChatMessage(event)} className="border-t border-white/[0.08] p-3">
            {chatError && <p role="alert" className="mb-2 text-xs text-rose-200">{chatError}</p>}
            <div className="flex items-end gap-2">
              <textarea value={chatDraft} onChange={(event) => setChatDraft(event.target.value)} maxLength={500} rows={1} placeholder="Message everyone…" className="max-h-24 min-h-10 flex-1 resize-y rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2.5 text-xs leading-5 text-white outline-none placeholder:text-slate-600 focus:border-violet-400/40" />
              <button type="submit" disabled={!chatDraft.trim() || chatSending} aria-label="Send message" className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-500 text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40">{chatSending ? <LoaderCircle className="animate-spin" size={15} /> : <Send size={15} />}</button>
            </div>
            <p className="mt-1 text-right text-[9px] text-slate-600">{chatDraft.length}/500</p>
          </form>
        </aside>
      )}

      {previewPlayer && (
        <div role="dialog" aria-modal="true" aria-label="Build preview" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3 backdrop-blur-sm sm:p-8" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewPlayer(null); }}>
          <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#11131e] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
              <div><p className="text-sm font-semibold text-white">Build preview</p><p className="mt-0.5 text-xs text-slate-500">{players.find((player) => player.user_id === previewPlayer.user_id)?.display_name} · score {previewPlayer.score ?? 0}</p></div>
              <button onClick={() => setPreviewPlayer(null)} aria-label="Close preview" className="grid size-9 place-items-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white"><X size={17} /></button>
            </div>
            <div className="flex-1 bg-white"><iframe title="Student build preview" sandbox="allow-scripts" srcDoc={previewPlayer.code_html} className="h-full w-full border-0" /></div>
          </div>
        </div>
      )}
    </main>
  );
}
