import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SuperTokensWrapper } from "supertokens-auth-react";
import Home from "@/pages/home";
import NotFound from "@/pages/not-found";
import AuthPageRoute from "@/pages/auth";
import SellerApplyPage from "@/pages/seller-apply";
import AdminSellerApplicationsPage from "@/pages/admin-seller-applications";
import SellerDashboardPage from "@/pages/seller-dashboard";
import SellerListingsPage from "@/pages/seller-listings";
import SellerListingEditorPage from "@/pages/seller-listing-editor";
import SellerOrdersPage from "@/pages/seller-orders";
import SellerBundlesPage from "@/pages/seller-bundles";
import SellerCapturesPage from "@/pages/seller-captures";
import SellerCaptureDetailPage from "@/pages/seller-capture-detail";
import SellerRunPage from "@/pages/seller-run";
import SellerAnalyticsPage from "@/pages/seller-analytics";
import SellerPayoutsPage from "@/pages/seller-payouts";
import SellerSettingsPage from "@/pages/seller-settings";
import MarketplacePage from "@/pages/marketplace";
import ListingDetailPage from "@/pages/listing-detail";
import BuyerPurchasesPage from "@/pages/buyer-purchases";

function Router() {
  return (
    <Switch>
      <Route path="/auth" component={AuthPageRoute} />
      <Route path="/auth/:rest" component={AuthPageRoute} />
      <Route path="/" component={Home} />
      <Route path="/seller/apply" component={SellerApplyPage} />
      <Route path="/seller/status" component={SellerApplyPage} />
      <Route path="/seller/dashboard" component={SellerDashboardPage} />
      <Route path="/seller/listings" component={SellerListingsPage} />
      <Route path="/seller/listings/new" component={SellerListingEditorPage} />
      <Route path="/seller/listings/:id/edit" component={SellerListingEditorPage} />
      <Route path="/seller/runs/:runId" component={SellerRunPage} />
      <Route path="/seller/orders" component={SellerOrdersPage} />
      <Route path="/seller/bundles" component={SellerBundlesPage} />
      <Route path="/seller/captures" component={SellerCapturesPage} />
      <Route path="/seller/captures/:publicId" component={SellerCaptureDetailPage} />
      <Route path="/seller/analytics" component={SellerAnalyticsPage} />
      <Route path="/seller/payouts" component={SellerPayoutsPage} />
      <Route path="/seller/settings" component={SellerSettingsPage} />
      <Route path="/marketplace" component={MarketplacePage} />
      <Route path="/marketplace/listing/:listingId" component={ListingDetailPage} />
      <Route path="/my-purchases" component={BuyerPurchasesPage} />
      <Route path="/admin/seller-applications" component={AdminSellerApplicationsPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <SuperTokensWrapper>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </QueryClientProvider>
    </SuperTokensWrapper>
  );
}

export default App;
