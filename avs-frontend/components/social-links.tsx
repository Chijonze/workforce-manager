import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { site, socialLinks } from "@/lib/site-content";

/**
 * Social media links rendered in two flavours:
 *  - "icons": a compact row of circular icon buttons (footer, header menu, CTAs).
 *  - "pills": Linktree-inspired branded buttons with icon, label and handle
 *    (contact page) — each uses the platform's own brand colour so it stands out.
 */
export function SocialLinks({
  variant = "icons",
  className,
  dark = false,
}: {
  variant?: "icons" | "pills";
  className?: string;
  /** Use for dark (navy) backgrounds so the icon buttons stay legible. */
  dark?: boolean;
}) {
  if (variant === "pills") {
    return (
      <div className={cn("grid gap-3 sm:grid-cols-2", className)}>
        {socialLinks.map((link) => {
          const Icon = link.icon;
          return (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              aria-label={`${site.name} on ${link.label}`}
              className={cn(
                "group flex items-center gap-3 rounded-2xl p-4 text-white shadow-soft transition duration-200 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue",
                link.pillClass
              )}
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/20 ring-1 ring-white/30">
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-bold leading-tight">{link.label}</span>
                <span className="block truncate text-xs font-medium text-white/80">{link.handle}</span>
              </span>
              <ArrowUpRight
                aria-hidden="true"
                className="h-4 w-4 shrink-0 opacity-70 transition duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100"
              />
            </a>
          );
        })}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2.5", className)}>
      {socialLinks.map((link) => {
        const Icon = link.icon;
        return (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noreferrer"
            aria-label={`${site.name} on ${link.label}`}
            title={link.label}
            className={cn(
              "grid h-11 w-11 place-items-center rounded-full border transition duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue",
              dark
                ? "border-white/20 bg-white/5 text-white hover:border-white/50 hover:bg-white/10"
                : "border-slate-200 bg-white text-slate-500",
              link.iconHoverClass
            )}
          >
            <Icon size={18} aria-hidden="true" />
          </a>
        );
      })}
    </div>
  );
}
