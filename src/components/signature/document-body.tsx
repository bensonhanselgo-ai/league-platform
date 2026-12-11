import { cn } from "@/lib/utils";

/**
 * Renders document text faithfully (what is shown is exactly what is hashed and signed):
 * paragraphs and line breaks are preserved; lines starting with "#" are styled as headings.
 */
export function DocumentBody({ body, className }: { body: string; className?: string }) {
  const blocks = body.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className={cn("grid gap-3 text-[0.95rem] leading-relaxed", className)}>
      {blocks.map((b, i) => {
        const h = /^(#{1,3})\s+(.*)$/.exec(b.trim());
        if (h && !b.trim().includes("\n")) {
          return <h3 key={i} className={cn("font-display font-semibold", h[1].length === 1 ? "text-xl" : "text-lg")}>{h[2]}</h3>;
        }
        return <p key={i} className="whitespace-pre-wrap">{b}</p>;
      })}
    </div>
  );
}
