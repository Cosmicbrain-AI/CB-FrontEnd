import { useMemo } from "react";
import { Link, useLocation } from "wouter";
import {
  BarChart3,
  Boxes,
  CreditCard,
  LayoutDashboard,
  ListOrdered,
  Package,
  Settings,
  Film,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { DevAuthSwitcher } from "@/components/dev-auth-switcher";
import { SellerPipelineProgress } from "@/components/seller-pipeline-progress";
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

  const nav: NavItem[] = useMemo(
    () => [
      { href: "/seller/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/seller/captures", label: "Captures", icon: Film },
      { href: "/seller/listings", label: "Listings", icon: Package },
      { href: "/seller/orders", label: "Orders", icon: ListOrdered },
      { href: "/seller/bundles", label: "Asset Library", icon: Boxes },
      { href: "/seller/analytics", label: "Analytics", icon: BarChart3, badge: "stub" },
      { href: "/seller/payouts", label: "Payouts", icon: CreditCard, badge: "stub" },
    ],
    [],
  );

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
