import { ArrowUpRight, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { site, socialLinks } from "@/lib/site-content";

function StarRating({ count, size }: { count: number; size: number }) {
  return (
    <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <Star key={index} size={size} strokeWidth={1.5} className="fill-amber-400 text-amber-400" />
      ))}
    </span>
  );
}

/**
 * Social media links rendered in two flavours:
 *  - "icons": large circular (or rating-pill) buttons used in the footer,
 *    header menu and homepage CTA.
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
      <div className={cn("grid gap-3 lg:grid-cols-2", className)}>
        {socialLinks.map((link) => {
          const Icon = link.icon;
          const stars = link.stars ?? 0;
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
              <span className="flex shrink-0 items-center gap-2">
                {stars > 0 && <StarRating count={stars} size={12} />}
                <span
                  className={cn(
                    "grid h-12 w-12 place-items-center rounded-xl",
                    stars > 0 ? "bg-white" : "bg-white/20 ring-1 ring-white/30"
                  )}
                >
                  <Icon size={stars > 0 ? 28 : 26} />
                </span>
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
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      {socialLinks.map((link) => {
        const Icon = link.icon;
        const stars = link.stars ?? 0;
        const hasStars = stars > 0;
        return (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noreferrer"
            aria-label={`${site.name} on ${link.label}`}
            title={link.label}
            className={cn(
              "inline-flex h-14 items-center justify-center rounded-full border transition duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue",
              hasStars ? "gap-2 px-4" : "w-14",
              dark
                ? "border-white/20 bg-white/5 text-white hover:border-white/50 hover:bg-white/10"
                : "border-slate-200 bg-white text-slate-500",
              link.iconButtonClass
            )}
          >
            {hasStars && <StarRating count={stars} size={15} />}
            <Icon size={hasStars ? 26 : 32} />
          </a>
        );
      })}
    </div>
  );
}
