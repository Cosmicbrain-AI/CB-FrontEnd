import { useMemo } from "react";
import { Link, useLocation, Redirect } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Boxes,
  CreditCard,
  LayoutDashboard,
  ListOrdered,
  Package,
  Settings,
  Film,
  ShieldAlert,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { fetchAuthMe } from "@/lib/auth";
import { DevAuthSwitcher } from "@/components/dev-auth-switcher";
import { SellerPipelineProgress } from "@/components/seller-pipeline-progress";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
};

export function SellerPortalLayout({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const [location] = useLocation();

  // Role-based access control: only sellers and admins can access seller pages
  const { data: authMe, isLoading: authLoading } = useQuery({
    queryKey: ["/api/auth/me"],
    queryFn: fetchAuthMe,
    retry: false,
    staleTime: 30_000,
  });

  const isSeller = authMe?.role === "seller" || authMe?.role === "admin";

  const nav: NavItem[] = useMemo(
    () => [
      { href: "/seller/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/seller/captures", label: "Captures", icon: Film },
      { href: "/seller/listings", label: "Listings", icon: Package },
      { href: "/seller/orders", label: "Orders", icon: ListOrdered },
      { href: "/seller/bundles", label: "Asset Library", icon: Boxes },
      { href: "/seller/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/seller/payouts", label: "Payouts", icon: CreditCard },
    ],
    [],
  );

  // Show loading state while checking auth
  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    );
  }

  // Block access for non-sellers
  if (!isSeller) {
    return (
      <div className="min-h-screen bg-background relative overflow-hidden">
        <div className="absolute inset-0 gradient-mesh opacity-25" />
        <div className="relative z-10 flex items-center justify-center min-h-screen p-6">
          <Card className="glass border-red-500/30 max-w-md w-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-red-400">
                <ShieldAlert className="h-5 w-5" />
                Access Denied
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-muted-foreground">
                The Seller Portal is only accessible to approved sellers.
                {authMe?.role === "buyer" && " You are currently logged in as a buyer."}
              </p>
              <div className="flex flex-col gap-2">
                <Link href="/seller/apply">
                  <Button className="w-full">Apply to become a seller</Button>
                </Link>
                <Link href="/marketplace">
                  <Button variant="outline" className="w-full">Back to Marketplace</Button>
                </Link>
              </div>
              <div className="pt-4 border-t border-border/50">
                <p className="text-xs text-muted-foreground mb-2">
                  For testing purposes, use the Dev Auth Switcher:
                </p>
                <DevAuthSwitcher />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider defaultOpen={true}>
      <Sidebar variant="inset" className="glass border-r border-purple-500/20">
        <SidebarHeader className="p-3">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-purple-500 to-violet-600 shadow-lg glow-purple grid place-items-center">
                <span className="text-sm font-bold text-white">CB</span>
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">CosmicBrain</div>
                <div className="text-xs text-muted-foreground">Seller Portal</div>
              </div>
            </Link>
            <SidebarTrigger />
          </div>
        </SidebarHeader>

        <SidebarSeparator />

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {nav.map((item) => {
                  const active = location === item.href;
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active}>
                        <Link href={item.href} className={cn("flex items-center gap-2")}
                        >
                          <Icon className="h-4 w-4" />
                          <span>{item.label}</span>
                          {item.badge ? (
                            <span className="ml-auto">
                              <Badge variant="outline" className="text-[10px]">
                                {item.badge}
                              </Badge>
                            </span>
                          ) : null}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="p-3">
          <div className="text-xs text-muted-foreground">Cmd/Ctrl + B to toggle sidebar</div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="bg-transparent">
        <div className="relative min-h-screen overflow-hidden">
          {/* Background gradient mesh (matches homepage vibe) */}
          <div className="absolute inset-0 gradient-mesh opacity-25" />

          <div className="relative">
          <div className="sticky top-0 z-10 glass border-b border-purple-500/20">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">Seller Portal</div>
                <h1 className="truncate text-2xl font-bold">{title}</h1>
              </div>
              <div className="flex items-center gap-3">
                <DevAuthSwitcher />
                <SellerPipelineProgress />
                <Link href="/seller/settings" className="text-sm text-muted-foreground hover:underline">
                  <span className="inline-flex items-center gap-1">
                    <Settings className="h-4 w-4" /> Settings
                  </span>
                </Link>
              </div>
            </div>
          </div>

          <div className="mx-auto max-w-6xl px-6 py-6">{children}</div>
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
