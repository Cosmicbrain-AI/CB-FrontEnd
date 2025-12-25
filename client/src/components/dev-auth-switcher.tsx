import { useEffect, useMemo, useState } from "react";

import { isDevAuthEnabled, getDevAuthState, setDevAuthState } from "@/lib/devAuth";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function DevAuthSwitcher() {
  const enabled = isDevAuthEnabled();
  const initial = useMemo(() => (enabled ? getDevAuthState() : null), [enabled]);
  const [userId, setUserId] = useState(initial?.userId ?? "");
  const [role, setRole] = useState<"seller" | "admin" | "buyer">(initial?.role ?? "seller");

  useEffect(() => {
    if (!enabled) return;
    const state = getDevAuthState();
    setUserId(state.userId);
    setRole(state.role);
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className="flex items-center gap-2 rounded-lg border bg-background/60 px-3 py-2 text-xs backdrop-blur">
      <Badge variant="outline">Dev Auth</Badge>

      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">Role</span>
        <Select value={role} onValueChange={(v) => setRole(v as any)}>
          <SelectTrigger className="h-8 w-[110px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="seller">seller</SelectItem>
            <SelectItem value="admin">admin</SelectItem>
            <SelectItem value="buyer">buyer</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">User</span>
        <Input
          className="h-8 w-[160px]"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="seller-user-1"
        />
      </div>

      <Button
        size="sm"
        className="h-8"
        onClick={() => {
          const nextUserId = userId.trim() || "seller-user-1";
          setDevAuthState({ userId: nextUserId, role });
          window.location.reload();
        }}
      >
        Apply
      </Button>
    </div>
  );
}

