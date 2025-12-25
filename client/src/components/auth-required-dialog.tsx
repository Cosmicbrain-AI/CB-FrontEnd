import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";

import { fetchAuthMe, type AuthMe } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  intent: "upload" | "synthetic" | "vla";
};

export function AuthRequiredDialog({ open, onOpenChange, intent }: Props) {
  const [me, setMe] = useState<AuthMe | null>(null);
  const [loading, setLoading] = useState(false);
  const title = useMemo(() => {
    if (intent === "upload") return "Sign in to upload";
    if (intent === "synthetic") return "Sign in to generate synthetic data";
    return "Sign in to convert to VLA";
  }, [intent]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetchAuthMe()
      .then((v) => setMe(v))
      .finally(() => setLoading(false));
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass border-purple-500/20">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {loading
              ? "Checking your session…"
              : me
                ? "You’re signed in, but your seller permissions may not be approved yet."
                : "You need an account to use the seller pipeline. Sign in, or apply to sell."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <a href="/auth" className="inline-flex">
              <Button>Sign in / Sign up</Button>
            </a>
            <Link href="/seller/apply" className="inline-flex">
              <Button variant="outline">Apply to sell</Button>
            </Link>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Not now
            </Button>
          </div>
          <div className="text-xs text-muted-foreground">
            For demos: dev auth can be toggled via the Dev Auth switcher.
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

