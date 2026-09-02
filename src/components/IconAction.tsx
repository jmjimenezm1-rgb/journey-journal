import type { ReactElement } from "react";
import type { LucideIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type Props = {
  icon: LucideIcon | ((props: { className?: string }) => ReactElement);
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  /** Breakpoint from which the text label is shown next to the icon. */
  labelFrom?: "never" | "lg" | "xl";
  variant?: "default" | "ghost" | "primary" | "danger";
  className?: string;
};

const labelClass: Record<NonNullable<Props["labelFrom"]>, string> = {
  never: "hidden",
  lg: "hidden lg:inline",
  xl: "hidden xl:inline",
};

export function IconAction({
  icon: Icon, label, onClick, active, disabled, labelFrom = "xl", variant = "default", className,
}: Props) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition disabled:opacity-50",
              variant === "primary" && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
              variant === "danger" && "border-destructive/40 text-destructive hover:bg-destructive/10",
              variant === "ghost" && "border-transparent text-muted-foreground hover:bg-muted",
              variant === "default" && (active
                ? "border-primary bg-primary/10 text-primary"
                : "border-input text-foreground hover:bg-muted"),
              className,
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className={labelClass[labelFrom]}>{label}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
