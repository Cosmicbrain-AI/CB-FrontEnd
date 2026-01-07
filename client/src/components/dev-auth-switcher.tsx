import { useEffect, useMemo, useState } from "react";

import { isDevAuthEnabled, getDevAuthState, setDevAuthState } from "@/lib/devAuth";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/**
 * Predefined test users for quick switching during development.
 * Role is determined by the user selection - no need for separate role dropdown.
 */
const TEST_USERS = [
  { userId: "seller-user-1", role: "seller" as const, label: "Seller 1 (Alice)" },
  { userId: "seller-user-2", role: "seller" as const, label: "Seller 2 (Bob)" },
  { userId: "buyer-user-1", role: "buyer" as const, label: "Buyer 1 (Carol)" },
  { userId: "buyer-user-2", role: "buyer" as const, label: "Buyer 2 (Dave)" },
  { userId: "admin-user-1", role: "admin" as const, label: "Admin (Eve)" },
] as const;

export function DevAuthSwitcher() {
  const enabled = isDevAuthEnabled();
  const initial = useMemo(() => (enabled ? getDevAuthState() : null), [enabled]);
  const [userId, setUserId] = useState(initial?.userId ?? "seller-user-1");

  useEffect(() => {
    if (!enabled) return;
    const state = getDevAuthState();
    setUserId(state.userId);
  }, [enabled]);

  if (!enabled) return null;

  const currentUser = TEST_USERS.find((u) => u.userId === userId) ?? TEST_USERS[0];

  // Get role badge color based on role
  const roleBadgeClass =
    currentUser.role === "admin"
      ? "border-red-500/50 text-red-400"
      : currentUser.role === "seller"
        ? "border-purple-500/50 text-purple-400"
        : "border-blue-500/50 text-blue-400";

  return (
    <div className="flex items-center gap-2 rounded-lg border bg-background/60 px-3 py-2 text-xs backdrop-blur">
      <Badge variant="outline">Dev Auth</Badge>

      <Select value={userId} onValueChange={setUserId}>
        <SelectTrigger className="h-8 w-[170px]">
          <SelectValue placeholder="Select user" />
        </SelectTrigger>
        <SelectContent>
          {TEST_USERS.map((user) => (
            <SelectItem key={user.userId} value={user.userId}>
              {user.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Badge variant="outline" className={roleBadgeClass}>
        {currentUser.role}
      </Badge>

      <Button
        size="sm"
        className="h-8"
        onClick={() => {
          setDevAuthState({ userId: currentUser.userId, role: currentUser.role });
          window.location.reload();
        }}
      >
        Apply
      </Button>
    </div>
  );
}
