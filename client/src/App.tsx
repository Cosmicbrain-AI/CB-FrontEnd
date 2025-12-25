import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Home from "@/pages/home";
import NotFound from "@/pages/not-found";
import SellerApplyPage from "@/pages/seller-apply";
import AdminSellerApplicationsPage from "@/pages/admin-seller-applications";
import SellerDashboardPage from "@/pages/seller-dashboard";
import MarketplacePage from "@/pages/marketplace";
import ListingDetailPage from "@/pages/listing-detail";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/seller/apply" component={SellerApplyPage} />
      <Route path="/seller/status" component={SellerApplyPage} />
      <Route path="/seller/dashboard" component={SellerDashboardPage} />
      <Route path="/marketplace" component={MarketplacePage} />
      <Route path="/marketplace/listing/:listingId" component={ListingDetailPage} />
      <Route path="/admin/seller-applications" component={AdminSellerApplicationsPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
