import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation, useRoute } from "wouter";
import { FileText, Play, Archive, CheckCircle, AlertTriangle, ArrowLeft } from "lucide-react";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { createListingFromRun, type SellerRun } from "@/lib/sellerApi";
import { queryClient } from "@/lib/queryClient";
import { withDevAuthQuery } from "@/lib/devAuth";

type RunDetailsResponse = {
  run: SellerRun;
  qcSummary: any;
  bundle: {
    id: number;
    version: string;
    manifest: any;
    bundlePath: string;
    totalBytes: number;
  } | null;
};

export default function SellerRunPage() {
  const [match, params] = useRoute("/seller/runs/:runId");
  const runId = match ? params.runId : null;
  const [, setLocation] = useLocation();

  const { data, isLoading } = useQuery<RunDetailsResponse>({
    enabled: !!runId,
    queryKey: [`/api/seller/runs/${runId}`],
    retry: false,
  });

  const run = data?.run ?? null;
  const qcSummary = data?.qcSummary ?? null;
  const bundle = data?.bundle ?? null;

  const rawVideoUrl = run ? withDevAuthQuery(`/api/seller/videos/${run.sourceVideoId}/file`) : null;
  const stagedVideoUrl = run ? withDevAuthQuery(`/api/seller/runs/${run.runId}/inputs/original.mp4`) : null;

  const createListingMutation = useMutation({
    mutationFn: async () => {
      if (!runId) return;
      return await createListingFromRun({ runId });
    },
    onSuccess: (data) => {
      if (data) {
        queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
        setLocation(`/seller/listings/${data.listing.publicId}/edit`);
      }
    },
  });

  if (isLoading || !run) {
    return (
      <SellerPortalLayout title="Run Details">
        <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground">
          <p>Run not found or loading...</p>
          <Link href="/seller/dashboard">
            <Button variant="link">Back to Dashboard</Button>
          </Link>
        </div>
      </SellerPortalLayout>
    );
  }

  return (
    <SellerPortalLayout title={`Processing Run: ${run.runId}`}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/seller/dashboard" className="flex items-center text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Dashboard
          </Link>
          <div className="flex items-center gap-2">
            <Badge variant={run.status === "completed" ? "secondary" : "outline"}>
              {run.status}
            </Badge>
            <Badge variant={run.qcTier === "Validated" ? "secondary" : "outline"}>
              {run.qcTier}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: Preview & Actions */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="glass border-purple-500/20 overflow-hidden">
              <CardHeader className="border-b border-white/10 bg-black/20">
                <CardTitle className="text-base">Source Video (Uploaded)</CardTitle>
              </CardHeader>
              <div className="aspect-video bg-black/50">
                {rawVideoUrl ? (
                  <video className="h-full w-full" controls preload="metadata">
                    <source src={rawVideoUrl} type="video/mp4" />
                  </video>
                ) : null}
              </div>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground break-all">
                  {rawVideoUrl}
                </div>
              </CardContent>
            </Card>

            <Card className="glass border-purple-500/20 overflow-hidden">
              <CardHeader className="border-b border-white/10 bg-black/20">
                <CardTitle className="text-base">Run Input Video (Bundle Staged)</CardTitle>
              </CardHeader>
              <div className="aspect-video bg-black/50">
                {stagedVideoUrl ? (
                  <video className="h-full w-full" controls preload="metadata">
                    <source src={stagedVideoUrl} type="video/mp4" />
                  </video>
                ) : null}
              </div>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground break-all">
                  {stagedVideoUrl}
                </div>
              </CardContent>
            </Card>

            <Card className="glass border-purple-500/20 overflow-hidden">
              <CardHeader className="border-b border-white/10 bg-black/20">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Play className="h-4 w-4 text-purple-400" />
                  Replay Preview
                </CardTitle>
              </CardHeader>
              <div className="aspect-video bg-black/50">
                <video className="h-full w-full" controls preload="metadata">
                  <source
                    src={withDevAuthQuery(`/api/seller/runs/${run.runId}/preview/replay.mp4`)}
                    type="video/mp4"
                  />
                </video>
              </div>
              <CardContent className="p-4">
                <div className="flex justify-between items-center">
                  <div className="text-sm text-muted-foreground">
                    Generated from source video ID: {run.sourceVideoId}
                  </div>
                  <Button 
                    onClick={() => createListingMutation.mutate()} 
                    disabled={createListingMutation.isPending}
                    className="bg-gradient-to-r from-purple-500 to-violet-600 hover:from-purple-600 hover:to-violet-700"
                  >
                    {createListingMutation.isPending ? "Creating Draft..." : "Create Listing"}
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="glass border-purple-500/20">
              <CardHeader>
                <CardTitle className="text-base">QC Report</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 rounded border border-white/10 bg-white/5">
                    <div className="text-xs text-muted-foreground">IK Success Rate</div>
                    <div className="text-xl font-mono font-bold text-green-400">
                      {qcSummary?.metrics?.ik_success !== undefined
                        ? `${Math.round(qcSummary.metrics.ik_success * 1000) / 10}%`
                        : "—"}
                    </div>
                  </div>
                  <div className="p-3 rounded border border-white/10 bg-white/5">
                    <div className="text-xs text-muted-foreground">Hard Violations</div>
                    <div className="text-xl font-mono font-bold text-white">{qcSummary?.metrics?.hard_violations ?? 0}</div>
                  </div>
                  <div className="p-3 rounded border border-white/10 bg-white/5">
                    <div className="text-xs text-muted-foreground">Frame Coverage</div>
                    <div className="text-xl font-mono font-bold text-white">
                      {qcSummary?.metrics?.frame_coverage !== undefined
                        ? `${Math.round(qcSummary.metrics.frame_coverage * 100)}%`
                        : "100%"}
                    </div>
                  </div>
                  <div className="p-3 rounded border border-white/10 bg-white/5">
                    <div className="text-xs text-muted-foreground">Continuity Score</div>
                    <div className="text-xl font-mono font-bold text-yellow-400">
                      {qcSummary?.metrics?.continuity_score ?? "—"}
                    </div>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground border-t border-white/10 pt-4 mt-2">
                  <div className="flex items-start gap-2">
                    <CheckCircle className="h-4 w-4 text-green-500 mt-0.5" />
                    <p>{qcSummary?.notes ?? "Automated processing completed."}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Artifacts & Metadata */}
          <div className="space-y-6">
            <Card className="glass border-purple-500/20 h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Archive className="h-4 w-4 text-purple-400" />
                  Bundle Content
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Tabs defaultValue="tree" className="w-full">
                  <div className="px-4 pb-2">
                    <TabsList className="w-full">
                      <TabsTrigger value="tree" className="flex-1">File Tree</TabsTrigger>
                      <TabsTrigger value="manifest" className="flex-1">Manifest</TabsTrigger>
                      <TabsTrigger value="metadata" className="flex-1">Metadata</TabsTrigger>
                    </TabsList>
                  </div>
                  <TabsContent value="tree" className="mt-0">
                    <ScrollArea className="h-[400px] w-full px-4">
                      <div className="space-y-1 py-2 font-mono text-xs">
                        {bundle?.manifest?.files?.length ? (
                          bundle.manifest.files.map((f: any) => (
                            <FileItem
                              key={f.path}
                              name={f.path}
                              size={`${((f.bytes ?? 0) / 1_000_000).toFixed(2)} MB`}
                              indent={1}
                            />
                          ))
                        ) : (
                          <div className="py-6 text-muted-foreground">Bundle manifest not available yet.</div>
                        )}
                      </div>
                    </ScrollArea>
                  </TabsContent>
                  <TabsContent value="manifest" className="mt-0 px-4">
                    <pre className="text-xs bg-black/40 p-3 rounded border border-white/10 overflow-auto h-[400px]">
{bundle?.manifest ? JSON.stringify(bundle.manifest, null, 2) : "(no manifest yet)"}
                    </pre>
                  </TabsContent>

                  <TabsContent value="metadata" className="mt-0 px-4">
                    <div className="flex items-center justify-between py-2">
                      <div className="text-xs text-muted-foreground">
                        inputs/metadata.json (if present)
                      </div>
                      <a
                        href={`/api/seller/runs/${run.runId}/inputs/metadata.json`}
                        className="text-xs underline"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open
                      </a>
                    </div>
                    <pre className="text-xs bg-black/40 p-3 rounded border border-white/10 overflow-auto h-[400px]">
{`GET /api/seller/runs/${run.runId}/inputs/metadata.json`}
                    </pre>
                  </TabsContent>
                </Tabs>
              </CardContent>
              <div className="border-t border-white/10 p-4">
                <a
                  href={`/api/seller/runs/${run.runId}/bundle.zip`}
                  className="inline-flex items-center gap-2 text-sm underline"
                >
                  Download run bundle.zip
                </a>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </SellerPortalLayout>
  );
}

function FileItem({ name, size, isDir, indent = 0 }: { name: string; size?: string; isDir?: boolean; indent?: number }) {
  return (
    <div className="flex items-center justify-between py-1 hover:bg-white/5 rounded px-2" style={{ paddingLeft: `${indent * 12 + 8}px` }}>
      <div className="flex items-center gap-2">
        {isDir ? (
          <div className="h-4 w-4 bg-purple-500/20 rounded flex items-center justify-center text-[10px] text-purple-400">D</div>
        ) : (
          <FileText className="h-3 w-3 text-muted-foreground" />
        )}
        <span className={isDir ? "text-purple-200 font-bold" : "text-muted-foreground"}>{name}</span>
      </div>
      {size && <span className="text-[10px] text-muted-foreground/60">{size}</span>}
    </div>
  );
}
