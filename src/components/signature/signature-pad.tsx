"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, PenLine, Type, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { SCRIPT_FONT_STACK as SCRIPT_FONT } from "./fonts";

export type SignatureValue = { method: "drawn"; data: string } | { method: "typed"; data: string } | null;

type Point = { x: number; y: number; p: number };
type Stroke = Point[];


/**
 * Signature capture: draw with mouse / touch / pen (pointer events on a canvas, exported as a
 * PNG data URL) with undo and clear, or type a full name rendered in a script face.
 */
export function SignaturePad({ onChange, defaultName = "", disabled }: { onChange: (v: SignatureValue) => void; defaultName?: string; disabled?: boolean }) {
  const [mode, setMode] = useState<"drawn" | "typed">("drawn");
  const [typed, setTyped] = useState(defaultName);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const current = useRef<Stroke | null>(null);
  const [count, setCount] = useState(0);

  const redraw = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const dpr = c.width / c.clientWidth || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0b1b3a";
    const all = current.current ? [...strokes.current, current.current] : strokes.current;
    for (const s of all) {
      if (s.length === 1) {
        ctx.beginPath();
        ctx.fillStyle = "#0b1b3a";
        ctx.arc(s[0].x, s[0].y, 1.4, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      for (let i = 1; i < s.length; i++) {
        const a = s[i - 1];
        const b = s[i];
        ctx.beginPath();
        ctx.lineWidth = 1.6 + 1.6 * ((a.p + b.p) / 2);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }, []);

  // keep the backing store in sync with the CSS size (crisp on high-DPI screens)
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || mode !== "drawn") return;
    const resize = () => {
      const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      c.width = Math.round(c.clientWidth * dpr);
      c.height = Math.round(c.clientHeight * dpr);
      redraw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);
    return () => ro.disconnect();
  }, [mode, redraw]);

  const exportPng = useCallback((): string | null => {
    const c = canvasRef.current;
    if (!c || strokes.current.length === 0) return null;
    const pts = strokes.current.reduce((n, s) => n + s.length, 0);
    if (pts < 2) return null;
    // export on white so it prints well
    const out = document.createElement("canvas");
    out.width = c.width;
    out.height = c.height;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(c, 0, 0);
    return out.toDataURL("image/png");
  }, []);

  const emitDrawn = useCallback(() => {
    const data = exportPng();
    onChange(data ? { method: "drawn", data } : null);
  }, [exportPng, onChange]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
    return { x: e.clientX - r.left, y: e.clientY - r.top, p };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    current.current = [pos(e)];
    redraw();
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!current.current) return;
    e.preventDefault();
    const events = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
    if (events.length) {
      const r = e.currentTarget.getBoundingClientRect();
      for (const ce of events) current.current.push({ x: ce.clientX - r.left, y: ce.clientY - r.top, p: ce.pointerType === "pen" ? ce.pressure || 0.5 : 0.5 });
    } else current.current.push(pos(e));
    redraw();
  };
  const onUp = () => {
    if (!current.current) return;
    strokes.current.push(current.current);
    current.current = null;
    setCount(strokes.current.length);
    redraw();
    emitDrawn();
  };

  const undo = () => {
    strokes.current.pop();
    setCount(strokes.current.length);
    redraw();
    emitDrawn();
  };
  const clear = () => {
    strokes.current = [];
    setCount(0);
    redraw();
    onChange(null);
  };

  const switchMode = (m: "drawn" | "typed") => {
    setMode(m);
    if (m === "typed") onChange(typed.trim().length >= 2 ? { method: "typed", data: typed.trim() } : null);
    else {
      strokes.current = [];
      setCount(0);
      onChange(null);
    }
  };

  return (
    <div className="grid gap-3">
      <div role="tablist" aria-label="Signature method" className="inline-flex w-fit rounded-lg bg-muted p-1 text-sm">
        {(["drawn", "typed"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            disabled={disabled}
            onClick={() => switchMode(m)}
            className={cn("inline-flex h-9 items-center gap-1.5 rounded-md px-3 font-medium transition-colors", mode === m ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {m === "drawn" ? <PenLine className="size-4" /> : <Type className="size-4" />} {m === "drawn" ? "Draw" : "Type"}
          </button>
        ))}
      </div>

      {mode === "drawn" ? (
        <div className="grid gap-2">
          <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-input bg-white">
            <canvas
              ref={canvasRef}
              data-testid="signature-canvas"
              aria-label="Signature drawing area. Draw your signature with your finger, pen or mouse."
              className={cn("block h-44 w-full touch-none select-none", disabled ? "cursor-not-allowed opacity-60" : "cursor-crosshair")}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={(e) => { if (current.current && e.buttons === 0) onUp(); }}
            />
            <div className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-slate-300" aria-hidden />
            <span className="pointer-events-none absolute bottom-3 left-6 text-xs text-slate-400" aria-hidden>Sign above the line</span>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={undo} disabled={disabled || count === 0}><Undo2 /> Undo</Button>
            <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={disabled || count === 0}><Eraser /> Clear</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <Input
            aria-label="Type your full name"
            placeholder="Type your full legal name"
            value={typed}
            disabled={disabled}
            onChange={(e) => {
              setTyped(e.target.value);
              const v = e.target.value.trim();
              onChange(v.length >= 2 ? { method: "typed", data: v } : null);
            }}
          />
          <div className="flex h-28 items-center justify-center overflow-hidden rounded-xl border bg-white px-4 text-[2.4rem] leading-none text-[#0b1b3a]" style={{ fontFamily: SCRIPT_FONT }} aria-hidden>
            {typed.trim() || <span className="text-base text-slate-400" style={{ fontFamily: "inherit" }}>Your signature preview</span>}
          </div>
        </div>
      )}
    </div>
  );
}
