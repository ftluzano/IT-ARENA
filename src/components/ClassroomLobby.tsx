"use client";

import { Fragment, useState } from "react";
import {
  Armchair, Check, ChevronLeft, ChevronRight, Copy, Crown, LoaderCircle, Monitor, Play, Users,
} from "lucide-react";

type LobbyRoom = {
  code: string;
  title: string;
  brief: string;
  mode: "prompt" | "manual" | "mixed";
  max_players: number;
  duration_sec: number;
  prompt_limit: number;
  loss_penalty: number;
};

type LobbyPlayer = {
  id: string;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  seat_number: number | null;
  role: "host" | "student";
  chosen_mode: "prompt" | "manual";
};

type ClassroomLobbyProps = {
  room: LobbyRoom;
  players: LobbyPlayer[];
  currentPlayer: LobbyPlayer;
  busySeat: number | null;
  leavingSeat: boolean;
  starting: boolean;
  copied: boolean;
  actionError: string;
  onCopyCode: () => void;
  onTakeSeat: (seatNumber: number) => void;
  onLeaveSeat: () => void;
  onSwitchMode: (mode: "prompt" | "manual") => void;
  onStart: () => void;
};

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "?";
}

function Avatar({ name, url, size = "size-11" }: { name: string; url: string | null; size?: string }) {
  return (
    <span
      role="img"
      aria-label={`${name}'s profile picture`}
      className={`relative grid ${size} shrink-0 place-items-center overflow-hidden rounded-full border border-white/15 bg-slate-700 font-semibold text-slate-100`}
    >
      {initials(name)}
      {url && <span aria-hidden="true" className="absolute inset-0 rounded-full bg-cover bg-center" style={{ backgroundImage: `url("${url}")` }} />}
    </span>
  );
}

function Workstation({
  seatNumber,
  occupant,
  currentPlayer,
  busySeat,
  leavingSeat,
  mixed,
  onTakeSeat,
  onLeaveSeat,
  onSwitchMode,
}: {
  seatNumber: number;
  occupant?: LobbyPlayer;
  currentPlayer: LobbyPlayer;
  busySeat: number | null;
  leavingSeat: boolean;
  mixed: boolean;
  onTakeSeat: (seatNumber: number) => void;
  onLeaveSeat: () => void;
  onSwitchMode: (mode: "prompt" | "manual") => void;
}) {
  const isMine = occupant?.user_id === currentPlayer.user_id;
  const isEmpty = !occupant;
  const canTakeSeat = currentPlayer.role === "student";
  const seatLabel = `PC-${String(seatNumber).padStart(2, "0")}`;

  return (
    <article className={`relative rounded-2xl border p-2.5 transition duration-300 sm:p-3 ${
      isMine
        ? "border-violet-300/50 bg-violet-300/[0.08] shadow-[0_0_26px_rgba(139,92,246,0.12)]"
        : isEmpty
          ? "border-dashed border-white/15 bg-white/[0.015]"
          : "border-emerald-300/20 bg-emerald-300/[0.035]"
    }`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold tracking-widest text-slate-400">{seatLabel}</span>
        <span className={`size-2 rounded-full ${isEmpty ? "bg-slate-700" : isMine ? "bg-violet-300 shadow-[0_0_9px_rgba(196,181,253,0.8)]" : "bg-emerald-300 shadow-[0_0_9px_rgba(110,231,183,0.7)]"}`} />
      </div>

      <div className={`relative mx-auto flex h-12 w-20 items-center justify-center rounded-lg border p-1.5 shadow-lg transition-colors ${
        isEmpty ? "border-white/10 bg-slate-900" : isMine ? "border-violet-200/50 bg-violet-300/15" : "border-emerald-200/40 bg-emerald-300/10"
      }`}>
        <div className={`grid size-full place-items-center rounded-[5px] ${
          isEmpty ? "bg-slate-800/80 text-slate-600" : isMine ? "bg-violet-300/20 text-violet-100" : "bg-emerald-300/20 text-emerald-100"
        }`}>
          <Monitor size={18} />
        </div>
        {!isEmpty && <span className="absolute -bottom-2 h-2 w-6 rounded-b bg-slate-500/80" />}
      </div>

      <div className={`mt-3 min-h-[112px] rounded-xl border px-2.5 py-3 text-center ${
        isMine
          ? "border-violet-200/20 bg-gradient-to-b from-violet-300/10 to-[#171427]"
          : isEmpty
            ? "border-white/[0.07] bg-gradient-to-b from-white/[0.035] to-[#10121c]"
            : "border-emerald-200/15 bg-gradient-to-b from-emerald-300/[0.06] to-[#101a1b]"
      }`}>
        {isEmpty ? (
          <button
            type="button"
            disabled={busySeat !== null || !canTakeSeat}
            onClick={() => onTakeSeat(seatNumber)}
            aria-label={canTakeSeat ? `Take workstation ${seatLabel}` : `${seatLabel} is available for a student`}
            className="group flex min-h-[86px] w-full flex-col items-center justify-center gap-2 rounded-lg text-slate-500 transition hover:bg-violet-300/[0.06] hover:text-violet-100 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-500"
          >
            {busySeat === seatNumber ? <LoaderCircle size={19} className="animate-spin" /> : <Armchair size={20} className={canTakeSeat ? "transition group-hover:-translate-y-0.5" : ""} />}
            <span className="text-xs font-medium">{busySeat === seatNumber ? "Taking seat…" : canTakeSeat ? "Click to Sit" : "Student seat"}</span>
          </button>
        ) : (
          <div className="flex min-h-[86px] flex-col items-center justify-center">
            <div className="flex max-w-full items-center gap-2">
              <Avatar name={occupant.display_name} url={occupant.avatar_url} size="size-8" />
              <span className="min-w-0 truncate text-xs font-medium text-slate-100">{occupant.display_name}</span>
              {isMine && <span className="shrink-0 rounded-full bg-violet-300/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-violet-100">YOU</span>}
            </div>
            <p className="mt-1.5 text-[9px] uppercase tracking-[0.16em] text-slate-500">
              {isMine ? "Your workstation" : occupant.chosen_mode === "prompt" ? "Prompt mode" : "Manual mode"}
            </p>
            {isMine && (
              <div className="mt-2 flex w-full flex-wrap items-center justify-center gap-1.5">
                {mixed && (["prompt", "manual"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSwitchMode(mode)}
                    className={`rounded-md border px-2 py-1 text-[10px] transition ${
                      occupant.chosen_mode === mode
                        ? "border-violet-300/40 bg-violet-300/15 text-violet-100"
                        : "border-white/10 text-slate-500 hover:text-white"
                    }`}
                  >
                    {mode === "prompt" ? "Prompt" : "Manual"}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={leavingSeat}
                  onClick={onLeaveSeat}
                  className="rounded-md border border-white/10 px-2 py-1 text-[10px] text-slate-400 transition hover:border-rose-300/30 hover:text-rose-200 disabled:opacity-50"
                >
                  {leavingSeat ? "Standing…" : "Stand Up"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={`mx-auto mt-2 h-2.5 w-14 rounded-full border ${isMine ? "border-violet-300/20 bg-violet-200/10" : "border-white/[0.07] bg-black/20"}`} />
    </article>
  );
}

export default function ClassroomLobby({
  room,
  players,
  currentPlayer,
  busySeat,
  leavingSeat,
  starting,
  copied,
  actionError,
  onCopyCode,
  onTakeSeat,
  onLeaveSeat,
  onSwitchMode,
  onStart,
}: ClassroomLobbyProps) {
  const studentSeatCount = Math.max(0, room.max_players - 1);
  const seatsPerPage = 40;
  const [seatPage, setSeatPage] = useState(0);
  const seatPageCount = Math.max(1, Math.ceil(studentSeatCount / seatsPerPage));
  const firstSeatNumber = seatPage * seatsPerPage + 1;
  const visibleSeatCount = Math.max(0, Math.min(seatsPerPage, studentSeatCount - seatPage * seatsPerPage));
  const seatedPlayers = players.filter((player) => player.role === "student" && player.seat_number !== null);
  const studentsBySeat = new Map(seatedPlayers.map((player) => [Number(player.seat_number), player]));
  const host = players.find((player) => player.role === "host");
  const isUnseatedStudent = currentPlayer.role === "student" && currentPlayer.seat_number === null;
  const seatRows = Array.from({ length: Math.ceil(visibleSeatCount / 4) }, (_, row) =>
    Array.from({ length: Math.min(4, visibleSeatCount - row * 4) }, (_, index) => firstSeatNumber + row * 4 + index),
  );

  return (
    <section className="mx-auto max-w-[1500px] space-y-5 py-4 sm:py-6">
      <header className="rounded-2xl border border-white/[0.09] bg-[#11131e]/90 p-4 shadow-xl shadow-black/10 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-200"><span className="size-1.5 animate-pulse rounded-full bg-emerald-300" /> Waiting room</p>
            <h1 className="mt-1 truncate text-xl font-semibold tracking-tight text-white sm:text-2xl">{room.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-violet-300/20 bg-violet-300/[0.07] px-3 py-2 font-mono text-lg font-bold tracking-[0.24em] text-white">{room.code}</span>
              <button type="button" onClick={onCopyCode} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-300 transition hover:border-violet-300/30 hover:bg-white/[0.04] hover:text-white">
                {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy code"}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 lg:max-w-[58%] lg:justify-end">
            <div className="min-w-[220px] flex-1 rounded-xl border border-white/[0.07] bg-black/10 px-3 py-2.5 lg:max-w-md">
              <p className="text-[9px] font-semibold uppercase tracking-[0.17em] text-slate-500">Project brief</p>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-200">{room.brief}</p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-black/10 px-3 py-2.5">
              <p className="text-[9px] font-semibold uppercase tracking-[0.17em] text-slate-500">Lab setup</p>
              <p className="mt-1 text-xs text-slate-200">{room.mode === "mixed" ? "Mixed mode" : room.mode === "prompt" ? "Prompt mode" : "Manual code"} · {Math.round(room.duration_sec / 60)} min</p>
              <p className="mt-1 text-[11px] text-slate-500">{room.mode === "prompt" ? `${room.prompt_limit} prompts per player` : room.mode === "manual" ? "HTML, CSS, and JavaScript editor" : "Students choose a build mode"}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[145px] items-center gap-2 rounded-xl border border-emerald-300/15 bg-emerald-300/[0.04] px-3 py-2.5">
                <Users size={17} className="text-emerald-200" />
                <div>
                  <p className="font-mono text-sm font-semibold text-white">{seatedPlayers.length} / {studentSeatCount}</p>
                  <p className="text-[10px] text-slate-500">student seats filled</p>
                </div>
              </div>
              {currentPlayer.role === "host" && (
                <button
                  type="button"
                  disabled={starting || seatedPlayers.length === 0}
                  onClick={onStart}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-950/30 transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                >
                  {starting ? <LoaderCircle className="animate-spin" size={15} /> : <Play size={15} fill="currentColor" />}
                  {starting ? "Starting…" : seatedPlayers.length === 0 ? "Waiting for student" : `Start game · ${seatedPlayers.length} ready`}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden rounded-3xl border border-violet-300/10 bg-gradient-to-b from-[#15152a] via-[#11131e] to-[#0d0f18] px-4 py-6 sm:px-7 sm:py-8">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,0.12),transparent_70%)]" />
        <div className="relative text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-violet-300/15 bg-violet-300/[0.06] px-3 py-1.5 text-[10px] font-semibold tracking-[0.2em] text-violet-100">
            <Crown size={13} className="text-amber-200" />             INSTRUCTOR DESK
          </p>
          <div className="mx-auto mt-5 max-w-lg">
            <div className="mx-auto flex h-12 w-28 items-center justify-center rounded-t-xl border border-cyan-200/20 bg-slate-950 p-1.5 shadow-[0_0_28px_rgba(34,211,238,0.08)]">
              <div className="grid size-full place-items-center rounded bg-gradient-to-br from-cyan-300/15 to-violet-300/10 text-cyan-100/80"><Monitor size={20} /></div>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-gradient-to-r from-[#303247] via-[#26283b] to-[#303247] px-4 py-3 shadow-xl shadow-black/25 sm:px-6">
              <div className="flex min-w-0 items-center gap-3 text-left">
                <Avatar name={host?.display_name ?? "Host"} url={host?.avatar_url ?? null} size="size-12" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{host?.display_name ?? "Instructor"}</p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-[0.15em] text-slate-400">Room host</p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-200/15 bg-amber-200/[0.08] px-2.5 py-1.5 text-[10px] font-bold tracking-wider text-amber-100"><Crown size={12} /> HOST</span>
            </div>
            <div className="mx-auto h-3 w-[86%] rounded-b-lg border-x border-b border-white/10 bg-gradient-to-b from-[#202235] to-[#151725]" />
            {currentPlayer.role === "host" && room.mode === "mixed" && (
              <div className="mt-3 flex items-center justify-center gap-2 text-[11px] text-slate-400">
                Your play mode:
                {(["prompt", "manual"] as const).map((mode) => (
                  <button key={mode} type="button" onClick={() => onSwitchMode(mode)} className={`rounded-md border px-2.5 py-1.5 ${currentPlayer.chosen_mode === mode ? "border-violet-300/40 bg-violet-300/10 text-violet-100" : "border-white/10 text-slate-500 hover:text-white"}`}>{mode === "prompt" ? "Prompt" : "Manual"}</button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {isUnseatedStudent && (
        <div className="flex items-center gap-3 rounded-2xl border border-violet-300/25 bg-violet-300/[0.07] px-4 py-3.5 text-sm text-violet-100 sm:px-5">
          <Armchair size={19} className="shrink-0" />
          <p><span className="font-semibold">Pick an empty desk &amp; chair below to join the match!</span><span className="mt-0.5 block text-xs text-violet-100/60">You’re in the room as a visitor until you choose a workstation.</span></p>
        </div>
      )}

      <section className="rounded-3xl border border-white/[0.09] bg-[#11131e]/75 p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-200/70">Student workstations</p>
            <h2 className="mt-1 text-lg font-semibold text-white">Choose your PC</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {studentSeatCount > seatsPerPage && (
              <div className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-black/10 p-1">
                <button type="button" aria-label="Previous workstation page" disabled={seatPage === 0} onClick={() => setSeatPage((page) => Math.max(0, page - 1))} className="grid size-8 place-items-center rounded-lg text-slate-300 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-30"><ChevronLeft size={16} /></button>
                <span className="px-1 text-[11px] text-slate-400">Desks {firstSeatNumber}–{Math.min(studentSeatCount, firstSeatNumber + visibleSeatCount - 1)} of {studentSeatCount}</span>
                <button type="button" aria-label="Next workstation page" disabled={seatPage >= seatPageCount - 1} onClick={() => setSeatPage((page) => Math.min(seatPageCount - 1, page + 1))} className="grid size-8 place-items-center rounded-lg text-slate-300 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-30"><ChevronRight size={16} /></button>
              </div>
            )}
            <p className="text-xs text-slate-500">Tap an open chair to take your seat</p>
          </div>
        </div>
        <div className="space-y-4">
          {seatRows.map((row, rowIndex) => (
            <div key={rowIndex} className="grid grid-cols-2 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.25rem_minmax(0,1fr)_minmax(0,1fr)] lg:gap-4">
              {row.map((seatNumber, index) => (
                <Fragment key={seatNumber}>
                  {index === 2 && <div aria-hidden="true" className="hidden md:block" />}
                  <Workstation
                    seatNumber={seatNumber}
                    occupant={studentsBySeat.get(seatNumber)}
                    currentPlayer={currentPlayer}
                    busySeat={busySeat}
                    leavingSeat={leavingSeat}
                    mixed={room.mode === "mixed"}
                    onTakeSeat={onTakeSeat}
                    onLeaveSeat={onLeaveSeat}
                    onSwitchMode={onSwitchMode}
                  />
                </Fragment>
              ))}
            </div>
          ))}
        </div>
      </section>

      <footer className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#11131e]/85 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <p className="text-sm font-semibold text-white">{seatedPlayers.length} student{seatedPlayers.length === 1 ? "" : "s"} seated and ready</p>
          <p className="mt-1 text-xs text-slate-500">{isUnseatedStudent ? "Choose an open workstation to be included when the host starts." : "Only seated students will be included in this round."}</p>
        </div>
        {currentPlayer.role === "host"
          ? <p className="rounded-xl border border-white/[0.06] px-4 py-3 text-center text-xs text-slate-400">Only seated students will be included in this round.</p>
          : <p className="rounded-xl border border-white/[0.06] px-4 py-3 text-center text-xs text-slate-400">The host will start the game when the lab is ready.</p>}
        {actionError && <p role="alert" className="text-xs text-rose-200 sm:basis-full">{actionError}</p>}
      </footer>
    </section>
  );
}
