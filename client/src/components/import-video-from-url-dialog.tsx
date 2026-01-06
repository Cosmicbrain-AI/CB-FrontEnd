import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { importVideosFromPresignedGet } from "@/lib/sellerApi";

export function ImportVideoFromUrlDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();

  const [urlsRaw, setUrlsRaw] = useState("");
  const [originalName, setOriginalName] = useState("");
  const [contentType, setContentType] = useState("video/mp4");

  const urls = useMemo(() => {
    return urlsRaw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [urlsRaw]);

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!urls.length) throw new Error("Paste at least one URL.");
      const res = await importVideosFromPresignedGet({
        urls,
        ...(originalName.trim() ? { originalName: originalName.trim() } : {}),
        ...(contentType.trim() ? { contentType: contentType.trim() } : {}),
      });
      return res;
    },
    onSuccess: async (data) => {
      const ok = (data.results ?? []).filter((r) => r.ok).length;
      const failed = (data.results ?? []).filter((r) => !r.ok);
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/videos"] });

      if (failed.length) {
        toast({
          title: `Imported ${ok} video(s), ${failed.length} failed`,
          description: failed[0]?.message ?? "Some imports failed.",
          variant: "destructive",
        });
      } else {
        toast({
          title: `Imported ${ok} video(s)`,
          description: "Your imported videos are now in Raw Videos.",
        });
      }

      props.onOpenChange(false);
      setUrlsRaw("");
    },
    onError: (e: any) => {
      toast({
        title: "Import failed",
        description: e?.message ?? "Unknown error",
        variant: "destructive",
      });
    },
  });

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import video from URL (presigned GET)</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="text-sm text-muted-foreground">
            Paste one or more presigned download URLs (one per line). The server will stream the bytes into your asset
            library.
          </div>

          <Textarea
            value={urlsRaw}
            onChange={(e) => setUrlsRaw(e.target.value)}
            rows={6}
            placeholder="https://...\nhttps://..."
            className="font-mono text-xs"
          />

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground">Original name (optional)</div>
              <Input value={originalName} onChange={(e) => setOriginalName(e.target.value)} placeholder="my_take1.mp4" />
            </div>
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground">Content-Type (optional)</div>
              <Input value={contentType} onChange={(e) => setContentType(e.target.value)} placeholder="video/mp4" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => props.onOpenChange(false)} disabled={importMutation.isPending}>
            Cancel
          </Button>
          <Button onClick={() => importMutation.mutate()} disabled={importMutation.isPending}>
            {importMutation.isPending ? "Importing…" : `Import (${urls.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

