import { contrastText } from "@/lib/utils";

/** Injects a league's brand colours as CSS variables for everything below it. */
export function BrandStyle({ primary, secondary, children }: { primary: string; secondary: string; children: React.ReactNode }) {
  return (
    <div
      className="contents"
      style={{ ["--brand" as string]: primary, ["--brand-2" as string]: secondary, ["--brand-fg" as string]: contrastText(primary) } as React.CSSProperties}
    >
      {children}
    </div>
  );
}
