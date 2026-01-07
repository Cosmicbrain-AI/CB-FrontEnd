import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { fetchAuthMe } from "@/lib/auth";
import { DevAuthSwitcher } from "@/components/dev-auth-switcher";

/**
 * Global site header with navigation.
 * Provides consistent navigation across all pages, with role-based visibility.
 */
export function SiteHeader() {
  const { data: authMe } = useQuery({
    queryKey: ["/api/auth/me"],
    queryFn: fetchAuthMe,
    retry: false,
    staleTime: 30_000,
  });

  const isSeller = authMe?.role === "seller" || authMe?.role === "admin";
  const isAdmin = authMe?.role === "admin";

  return (
    <header className="glass border-b border-purple-500/20 sticky top-0 z-50 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center space-x-4">
            <Link href="/">
              <div className="flex items-center space-x-3 cursor-pointer">
                <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-violet-600 rounded-xl flex items-center justify-center shadow-lg glow-purple">
                  <span className="font-bold text-lg text-white">CB</span>
                </div>
                <h1 className="text-2xl font-bold bg-gradient-to-r from-purple-400 via-violet-400 to-purple-500 bg-clip-text text-transparent">
                  CosmicBrain AI
                </h1>
              </div>
            </Link>
            <span className="bg-gradient-to-r from-purple-500/20 to-violet-500/20 text-purple-300 text-xs px-3 py-1 rounded-full font-medium border border-purple-500/30 glow-purple">
              Beta
            </span>
          </div>
          <nav className="flex items-center space-x-6">
            <Link href="/" className="text-foreground hover:text-purple-300 transition-all duration-300 hover:bg-purple-500/10 px-3 py-2 rounded-lg font-medium text-sm">
              Home
            </Link>
            <Link href="/marketplace" className="text-foreground hover:text-purple-300 transition-all duration-300 hover:bg-purple-500/10 px-3 py-2 rounded-lg font-medium text-sm">
              Marketplace
            </Link>
            <Link href="/my-purchases" className="text-foreground hover:text-purple-300 transition-all duration-300 hover:bg-purple-500/10 px-3 py-2 rounded-lg font-medium text-sm">
              My Purchases
            </Link>
            <Link href="/seller/apply" className="text-foreground hover:text-purple-300 transition-all duration-300 hover:bg-purple-500/10 px-3 py-2 rounded-lg font-medium text-sm">
              Sell
            </Link>
            {isSeller && (
              <Link href="/seller/dashboard" className="text-foreground hover:text-purple-300 transition-all duration-300 hover:bg-purple-500/10 px-3 py-2 rounded-lg font-medium text-sm">
                Seller Portal
              </Link>
            )}
            {isAdmin && (
              <Link href="/admin/seller-applications" className="text-foreground hover:text-purple-300 transition-all duration-300 hover:bg-purple-500/10 px-3 py-2 rounded-lg font-medium text-sm">
                Admin
              </Link>
            )}
            <DevAuthSwitcher />
          </nav>
        </div>
      </div>
    </header>
  );
}

/**
 * Layout wrapper for buyer/public pages.
 * Includes the site header and standard page structure.
 */
export function BuyerLayout({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <div className="min-h-screen bg-background relative overflow-hidden">
      <div className="absolute inset-0 gradient-mesh opacity-25" />
      <div className="relative z-10">
        <SiteHeader />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {title && (
            <div className="mb-6">
              <h1 className="text-3xl font-bold">{title}</h1>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
