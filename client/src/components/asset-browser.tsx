import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  Grid3X3,
  List,
  Search,
  X,
  Filter,
  SortAsc,
  SortDesc,
  Calendar,
  Tag,
  Eye,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { listSellerVideos, getSellerVideoFileUrl } from "@/lib/sellerApi";
import { withDevAuthQuery } from "@/lib/devAuth";
import { CAPTURE_VIEWS } from "@shared/taxonomy";

// Types
export interface AssetItem {
  id: number;
  filename: string;
  type: "video" | "modality";
  viewTag?: string;
  uploadedAt: string;
  sizeBytes?: number;
  thumbnailUrl?: string;
  previewUrl?: string;
  isUsed?: boolean;
  tags?: string[];
}

type SortField = "filename" | "uploadedAt" | "size";
type SortDirection = "asc" | "desc";
type ViewMode = "grid" | "list";

interface AssetBrowserProps {
  /** Mode: 'browse' for viewing, 'select' for picking assets */
  mode?: "browse" | "select";
  /** Allow multiple selection */
  multiSelect?: boolean;
  /** Initial selected IDs */
  selectedIds?: number[];
  /** Callback when selection changes */
  onSelectionChange?: (ids: number[]) => void;
  /** Filter to specific asset types */
  assetType?: "video" | "modality" | "all";
  /** IDs to exclude from display (already attached) */
  excludeIds?: Set<number>;
  /** Custom height for the browser */
  height?: string;
  /** Show action buttons (delete, preview, etc.) */
  showActions?: boolean;
  /** Callback when assets are confirmed in select mode */
  onConfirm?: (ids: number[]) => void;
  /** Callback to cancel selection */
  onCancel?: () => void;
}

const PAGE_SIZES = [12, 24, 48, 96];

export function AssetBrowser({
  mode = "browse",
  multiSelect = true,
  selectedIds: initialSelectedIds = [],
  onSelectionChange,
  assetType = "all",
  excludeIds = new Set(),
  height = "500px",
  showActions = true,
  onConfirm,
  onCancel,
}: AssetBrowserProps) {
  // State
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [sortField, setSortField] = useState<SortField>("uploadedAt");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set(initialSelectedIds));
  const [previewAsset, setPreviewAsset] = useState<AssetItem | null>(null);

  // Filters
  const [viewTagFilter, setViewTagFilter] = useState<string>("all");
  const [usedFilter, setUsedFilter] = useState<string>("all"); // "all" | "used" | "unused"
  const [dateFilter, setDateFilter] = useState<string>("all"); // "all" | "today" | "week" | "month"

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, viewTagFilter, usedFilter, dateFilter, sortField, sortDirection]);

  // Fetch videos
  const { data: videosResp, isLoading } = useQuery<{ videos: any[] }>({
    queryKey: ["/api/seller/videos"],
    queryFn: async () => listSellerVideos(),
    retry: false,
  });

  // Transform to AssetItem and apply filters
  const { filteredAssets, totalCount } = useMemo(() => {
    const videos = videosResp?.videos ?? [];
    
    // Transform to AssetItem
    let assets: AssetItem[] = videos
      .filter((v) => !excludeIds.has(v.id))
      .map((v) => ({
        id: v.id,
        filename: v.filename,
        type: "video" as const,
        viewTag: v.viewTag,
        uploadedAt: v.createdAt,
        sizeBytes: v.sizeBytes,
        previewUrl: getSellerVideoFileUrl(v.id),
        isUsed: false, // TODO: track this
        tags: [],
      }));

    // Apply search filter
    if (debouncedSearch) {
      const query = debouncedSearch.toLowerCase();
      assets = assets.filter((a) =>
        a.filename.toLowerCase().includes(query) ||
        a.viewTag?.toLowerCase().includes(query)
      );
    }

    // Apply view tag filter
    if (viewTagFilter !== "all") {
      assets = assets.filter((a) => a.viewTag === viewTagFilter);
    }

    // Apply used filter
    if (usedFilter === "used") {
      assets = assets.filter((a) => a.isUsed);
    } else if (usedFilter === "unused") {
      assets = assets.filter((a) => !a.isUsed);
    }

    // Apply date filter
    if (dateFilter !== "all") {
      const now = new Date();
      const cutoff = new Date();
      if (dateFilter === "today") cutoff.setHours(0, 0, 0, 0);
      else if (dateFilter === "week") cutoff.setDate(now.getDate() - 7);
      else if (dateFilter === "month") cutoff.setMonth(now.getMonth() - 1);
      
      assets = assets.filter((a) => new Date(a.uploadedAt) >= cutoff);
    }

    const totalCount = assets.length;

    // Sort
    assets.sort((a, b) => {
      let cmp = 0;
      if (sortField === "filename") {
        cmp = a.filename.localeCompare(b.filename);
      } else if (sortField === "uploadedAt") {
        cmp = new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime();
      } else if (sortField === "size") {
        cmp = (a.sizeBytes ?? 0) - (b.sizeBytes ?? 0);
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });

    return { filteredAssets: assets, totalCount };
  }, [videosResp, debouncedSearch, viewTagFilter, usedFilter, dateFilter, sortField, sortDirection, excludeIds]);

  // Pagination
  const totalPages = Math.ceil(totalCount / pageSize);
  const paginatedAssets = filteredAssets.slice((page - 1) * pageSize, page * pageSize);

  // Selection handlers
  const toggleSelect = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (!multiSelect) next.clear();
        next.add(id);
      }
      onSelectionChange?.(Array.from(next));
      return next;
    });
  }, [multiSelect, onSelectionChange]);

  const selectAll = useCallback(() => {
    const allIds = new Set(paginatedAssets.map((a) => a.id));
    setSelectedIds(allIds);
    onSelectionChange?.(Array.from(allIds));
  }, [paginatedAssets, onSelectionChange]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    onSelectionChange?.([]);
  }, [onSelectionChange]);

  const activeFilterCount = [
    viewTagFilter !== "all",
    usedFilter !== "all",
    dateFilter !== "all",
  ].filter(Boolean).length;

  return (
    <div className="flex flex-col gap-3" style={{ height }}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by filename..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-8"
          />
          {searchQuery && (
            <Button
              variant="ghost"
              size="sm"
              className="absolute right-1 top-1/2 -translate-y-1/2 h-6 w-6 p-0"
              onClick={() => setSearchQuery("")}
            >
              <X className="h-3 w-3" />
            </Button>
          )}
        </div>

        {/* Filters Popover */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2">
              <Filter className="h-4 w-4" />
              Filters
              {activeFilterCount > 0 && (
                <Badge variant="secondary" className="ml-1 h-5 px-1.5">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72" align="start">
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <Eye className="h-4 w-4" /> View Tag
                </label>
                <Select value={viewTagFilter} onValueChange={setViewTagFilter}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All views</SelectItem>
                    {CAPTURE_VIEWS.map((v) => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <Tag className="h-4 w-4" /> Usage Status
                </label>
                <Select value={usedFilter} onValueChange={setUsedFilter}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="unused">Unused only</SelectItem>
                    <SelectItem value="used">Used only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <Calendar className="h-4 w-4" /> Upload Date
                </label>
                <Select value={dateFilter} onValueChange={setDateFilter}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any time</SelectItem>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="week">Past week</SelectItem>
                    <SelectItem value="month">Past month</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {activeFilterCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    setViewTagFilter("all");
                    setUsedFilter("all");
                    setDateFilter("all");
                  }}
                >
                  Clear all filters
                </Button>
              )}
            </div>
          </PopoverContent>
        </Popover>

        {/* Sort */}
        <Select
          value={`${sortField}-${sortDirection}`}
          onValueChange={(v) => {
            const [field, dir] = v.split("-") as [SortField, SortDirection];
            setSortField(field);
            setSortDirection(dir);
          }}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="uploadedAt-desc">Newest first</SelectItem>
            <SelectItem value="uploadedAt-asc">Oldest first</SelectItem>
            <SelectItem value="filename-asc">Name A-Z</SelectItem>
            <SelectItem value="filename-desc">Name Z-A</SelectItem>
            <SelectItem value="size-desc">Largest first</SelectItem>
            <SelectItem value="size-asc">Smallest first</SelectItem>
          </SelectContent>
        </Select>

        {/* View Mode Toggle */}
        <div className="flex border rounded-md">
          <Button
            variant={viewMode === "grid" ? "secondary" : "ghost"}
            size="sm"
            className="rounded-r-none"
            onClick={() => setViewMode("grid")}
          >
            <Grid3X3 className="h-4 w-4" />
          </Button>
          <Button
            variant={viewMode === "list" ? "secondary" : "ghost"}
            size="sm"
            className="rounded-l-none"
            onClick={() => setViewMode("list")}
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Selection Bar (when items selected) */}
      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2">
          <span className="text-sm">
            <strong>{selectedIds.size}</strong> selected
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={selectAll}>
              Select all on page
            </Button>
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              Clear selection
            </Button>
          </div>
        </div>
      )}

      {/* Asset Grid/List */}
      <ScrollArea className="flex-1 rounded-md border">
        {isLoading ? (
          <div className={cn(
            "p-4",
            viewMode === "grid"
              ? "grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3"
              : "space-y-2"
          )}>
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className={viewMode === "grid" ? "aspect-video" : "h-16"} />
            ))}
          </div>
        ) : paginatedAssets.length === 0 ? (
          <div className="flex h-full items-center justify-center p-8">
            <div className="text-center text-muted-foreground">
              <Film className="mx-auto h-12 w-12 mb-4 opacity-50" />
              <p className="font-medium">No assets found</p>
              <p className="text-sm">Try adjusting your search or filters</p>
            </div>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 p-4">
            {paginatedAssets.map((asset) => (
              <AssetGridItem
                key={asset.id}
                asset={asset}
                selected={selectedIds.has(asset.id)}
                onSelect={() => toggleSelect(asset.id)}
                onPreview={() => setPreviewAsset(asset)}
                mode={mode}
              />
            ))}
          </div>
        ) : (
          <div className="divide-y">
            {paginatedAssets.map((asset) => (
              <AssetListItem
                key={asset.id}
                asset={asset}
                selected={selectedIds.has(asset.id)}
                onSelect={() => toggleSelect(asset.id)}
                onPreview={() => setPreviewAsset(asset)}
                mode={mode}
              />
            ))}
          </div>
        )}
      </ScrollArea>

      {/* Pagination */}
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          Showing {Math.min((page - 1) * pageSize + 1, totalCount)}-{Math.min(page * pageSize, totalCount)} of {totalCount}
        </div>
        
        <div className="flex items-center gap-2">
          <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
            <SelectTrigger className="w-[80px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>{size}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="flex items-center px-3 text-sm">
              {page} / {totalPages || 1}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Footer Actions (select mode) */}
      {mode === "select" && (
        <div className="flex justify-end gap-2 pt-2 border-t">
          {onCancel && (
            <Button variant="outline" onClick={onCancel}>Cancel</Button>
          )}
          {onConfirm && (
            <Button
              onClick={() => onConfirm(Array.from(selectedIds))}
              disabled={selectedIds.size === 0}
            >
              Add {selectedIds.size} video{selectedIds.size !== 1 ? "s" : ""}
            </Button>
          )}
        </div>
      )}

      {/* Preview Dialog */}
      <Dialog open={!!previewAsset} onOpenChange={(open) => !open && setPreviewAsset(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewAsset?.filename}</DialogTitle>
          </DialogHeader>
          {previewAsset?.previewUrl && (
            <video
              src={withDevAuthQuery(previewAsset.previewUrl)}
              controls
              className="w-full rounded-md"
              autoPlay
            />
          )}
          <div className="flex gap-2 text-sm text-muted-foreground">
            {previewAsset?.viewTag && <Badge variant="outline">{previewAsset.viewTag}</Badge>}
            {previewAsset?.sizeBytes && (
              <span>{(previewAsset.sizeBytes / 1_000_000).toFixed(1)} MB</span>
            )}
            {previewAsset?.uploadedAt && (
              <span>Uploaded {new Date(previewAsset.uploadedAt).toLocaleDateString()}</span>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Grid Item Component
function AssetGridItem({
  asset,
  selected,
  onSelect,
  onPreview,
  mode,
}: {
  asset: AssetItem;
  selected: boolean;
  onSelect: () => void;
  onPreview: () => void;
  mode: "browse" | "select";
}) {
  return (
    <Card
      className={cn(
        "group relative cursor-pointer overflow-hidden transition-all hover:ring-2 hover:ring-purple-500/50",
        selected && "ring-2 ring-purple-500"
      )}
      onClick={mode === "select" ? onSelect : onPreview}
    >
      <div className="aspect-video bg-muted relative">
        {asset.previewUrl ? (
          <video
            src={withDevAuthQuery(asset.previewUrl)}
            className="h-full w-full object-cover"
            muted
            preload="metadata"
            onMouseEnter={(e) => e.currentTarget.play()}
            onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Film className="h-8 w-8 text-muted-foreground" />
          </div>
        )}
        
        {/* Selection Checkbox Overlay */}
        {mode === "select" && (
          <div
            className={cn(
              "absolute top-2 left-2 flex h-5 w-5 items-center justify-center rounded border bg-background transition-opacity",
              selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            )}
            onClick={(e) => { e.stopPropagation(); onSelect(); }}
          >
            {selected && <Check className="h-3 w-3" />}
          </div>
        )}

        {/* View Tag Badge */}
        {asset.viewTag && (
          <Badge
            variant="secondary"
            className="absolute bottom-2 right-2 text-[10px] opacity-80"
          >
            {asset.viewTag}
          </Badge>
        )}
      </div>
      <CardContent className="p-2">
        <p className="truncate text-xs font-medium">{asset.filename}</p>
      </CardContent>
    </Card>
  );
}

// List Item Component
function AssetListItem({
  asset,
  selected,
  onSelect,
  onPreview,
  mode,
}: {
  asset: AssetItem;
  selected: boolean;
  onSelect: () => void;
  onPreview: () => void;
  mode: "browse" | "select";
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 p-3 hover:bg-muted/50 cursor-pointer",
        selected && "bg-purple-500/10"
      )}
      onClick={mode === "select" ? onSelect : onPreview}
    >
      {mode === "select" && (
        <Checkbox
          checked={selected}
          onCheckedChange={() => onSelect()}
          onClick={(e) => e.stopPropagation()}
        />
      )}
      
      <div className="h-12 w-20 flex-shrink-0 overflow-hidden rounded bg-muted">
        {asset.previewUrl ? (
          <video
            src={withDevAuthQuery(asset.previewUrl)}
            className="h-full w-full object-cover"
            muted
            preload="metadata"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Film className="h-5 w-5 text-muted-foreground" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <p className="truncate font-medium text-sm">{asset.filename}</p>
        <p className="text-xs text-muted-foreground">
          {new Date(asset.uploadedAt).toLocaleDateString()}
          {asset.sizeBytes && ` • ${(asset.sizeBytes / 1_000_000).toFixed(1)} MB`}
        </p>
      </div>

      {asset.viewTag && (
        <Badge variant="outline" className="flex-shrink-0">
          {asset.viewTag}
        </Badge>
      )}

      <Button
        variant="ghost"
        size="sm"
        onClick={(e) => { e.stopPropagation(); onPreview(); }}
      >
        <Eye className="h-4 w-4" />
      </Button>
    </div>
  );
}

// Dialog wrapper for use as a picker
export function AssetBrowserDialog({
  open,
  onOpenChange,
  title = "Select Videos",
  multiSelect = true,
  excludeIds,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  multiSelect?: boolean;
  excludeIds?: Set<number>;
  onConfirm: (ids: number[]) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <AssetBrowser
          mode="select"
          multiSelect={multiSelect}
          excludeIds={excludeIds}
          height="60vh"
          onConfirm={(ids) => {
            onConfirm(ids);
            onOpenChange(false);
          }}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
