export type SellerMarketplaceOverview = {
  sellerUserId: string;
  listings: {
    id: string;
    title: string;
    subtitle: string;
    description: string;
    sellerUserId: string;
    sellerName: string;
    priceCents: number;
    currency: "USD";
    rating: number;
    totalDownloads: number;
    totalPurchases: number;
    totalViews: number;
    updatedAt: string;
    qcTier: string;
    robotsSupported: string[];
    tags: string[];
    skills: string[];
    thumbnailKey: string;
    datasetVersion: string;
  }[];
  robots: {
    id: string;
    name: string;
    thumbnailKey: string;
    dof: number;
  }[];
  totals: {
    views: number;
    previewOpens: number;
    checkoutStarts: number;
    purchases: number;
    revenueCents: number;
    previewRate: number;
    checkoutRate: number;
    purchaseRate: number;
  };
  last30Days: {
    date: string;
    views: number;
    previewOpens: number;
    checkoutStarts: number;
    purchases: number;
    revenueCents: number;
  }[];
  topListings: {
    listingId: string;
    title: string;
    qcTier: string;
    views: number;
    purchases: number;
    revenueCents: number;
  }[];
  payouts: {
    availableCents: number;
    pendingCents: number;
    paidCents: number;
    nextPayoutDate: string;
  };
};

