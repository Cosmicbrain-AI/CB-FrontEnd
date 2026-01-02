import { useMemo, useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { CloudUpload, FileVideo } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { IndeterminateProgress } from "@/components/ui/indeterminate-progress";
import { AuthRequiredDialog } from "@/components/auth-required-dialog";
import { isDevAuthEnabled } from "@/lib/devAuth";
import type { Video } from "@shared/schema";

async function directPutFileToPresignedUrl(input: { putUrl: string; file: File }) {
  const res = await fetch(input.putUrl, {
    method: "PUT",
    headers: {
      // Must match what the URL was signed with.
      "Content-Type": input.file.type || "application/octet-stream",
    },
    body: input.file,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Direct upload failed: ${res.status} ${text || res.statusText}`);
  }
}

export default function VideoUploadSection() {
  const [dragActive, setDragActive] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const authEnabled = useMemo(() => {
    // If dev auth is enabled we allow the demo flow without real sessions.
    return !isDevAuthEnabled();
  }, []);

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      // Preferred path (MinIO/S3): presign + direct PUT + complete.
      // Fallback path (local dev): multipart/form-data upload.
      try {
        const presignRes = await apiRequest("POST", "/api/seller/uploads/presign", {
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          sizeBytes: file.size,
        });
        const presign = (await presignRes.json()) as {
          videoId: number;
          key: string;
          putUrl: string;
          expiresAt: string;
        };

        await directPutFileToPresignedUrl({ putUrl: presign.putUrl, file });

        const completeRes = await apiRequest("POST", "/api/seller/uploads/complete", {
          videoId: presign.videoId,
        });
        const complete = (await completeRes.json()) as { video: Video };
        return complete.video;
      } catch (e) {
        // Only fall back when the server explicitly tells us presign is unavailable.
        // Do NOT mask real object-storage errors (misconfig, CORS, credentials) because
        // that breaks expectations about persistence.
        const msg = e instanceof Error ? e.message : String(e);
        const isPresignUnavailable = msg.startsWith("409:");
        if (!isPresignUnavailable) throw e;

        // Fallback path (local dev): multipart/form-data upload.
        const formData = new FormData();
        formData.append("video", file);
        const response = await apiRequest("POST", "/api/videos/upload", formData);
        return (await response.json()) as Video;
      }
    },
    onSuccess: async (video) => {
      queryClient.invalidateQueries({ queryKey: ["/api/seller/videos"] });
      toast({
        title: "Upload successful",
        description: "Your video has been uploaded and queued for processing.",
      });

      // Redirect to Asset Library (videos tab) so seller immediately sees the uploaded asset.
      // We also pass the videoId for highlighting.
      setTimeout(() => setLocation(`/seller/bundles?tab=videos&v=${video.id}`), 700);
    },
    onError: (error: Error) => {
      toast({
        title: "Upload failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    handleFiles(files);
  };

  const handleFiles = (files: File[]) => {
    // If auth is strictly required (no dev bypass), show dialog.
    // In dev mode (authEnabled=false), we proceed, and the client auth logic
    // will attach the X-Test-User-Id header automatically via apiRequest -> getDevAuthHeaders.
    if (authEnabled) {
      setAuthDialogOpen(true);
      return;
    }
    files.forEach(file => {
      if (file.type.startsWith("video/")) {
        if (file.size <= 500 * 1024 * 1024) { // 500MB limit
          uploadMutation.mutate(file);
        } else {
          toast({
            title: "File too large",
            description: "Please select a video file smaller than 500MB.",
            variant: "destructive",
          });
        }
      } else {
        toast({
          title: "Invalid file type",
          description: "Please select a video file (MP4, AVI, MOV).",
          variant: "destructive",
        });
      }
    });
  };

  return (
    <Card className="overflow-hidden card-enhanced glass border-purple-500/30 glow-purple" id="upload">
      <CardHeader className="border-b border-purple-500/20">
        <CardTitle className="flex items-center space-x-3">
          <div className="p-2 bg-gradient-to-br from-purple-500/20 to-violet-500/20 rounded-lg">
            <CloudUpload className="h-5 w-5 text-purple-400" />
          </div>
          <span className="bg-gradient-to-r from-purple-400 to-violet-400 bg-clip-text text-transparent">Upload Video</span>
        </CardTitle>
        <p className="text-sm text-white/70">Upload your source video to add it to your asset library</p>
      </CardHeader>
      
      <CardContent className="p-4">
        {uploadMutation.isPending ? (
          <div className="mb-4">
            <IndeterminateProgress className="h-2" />
            <div className="mt-2 text-xs text-muted-foreground">Uploading…</div>
          </div>
        ) : null}

        {/* Drag and Drop Area */}
        <div
          className={`border-2 border-dashed rounded-xl p-4 text-center transition-all duration-300 cursor-pointer glass ${
            dragActive ? "border-purple-400 bg-purple-500/10 glow-purple" : "border-purple-500/30 hover:border-purple-400"
          }`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => {
            if (authEnabled) {
              setAuthDialogOpen(true);
              return;
            }
            fileInputRef.current?.click();
          }}
        >
          <FileVideo className="text-purple-400 mb-3 mx-auto" size={44} />
          <p className="text-base font-medium text-white mb-1">Drop video files here</p>
          <p className="text-xs text-white/70 mb-3">or click to browse</p>
          <Button 
            className="neon-button bg-gradient-to-r from-purple-500 to-violet-600 hover:from-purple-600 hover:to-violet-700"
            onClick={(e) => {
              e.stopPropagation(); // Prevent double trigger since parent div also has onClick
              if (authEnabled) {
                setAuthDialogOpen(true);
                return;
              }
              fileInputRef.current?.click();
            }}
            disabled={uploadMutation.isPending}
          >
            Select Files
          </Button>
          <p className="text-[11px] text-white/60 mt-2">Supports MP4, AVI, MOV up to 500MB</p>
        </div>

        <AuthRequiredDialog
          open={authDialogOpen}
          onOpenChange={setAuthDialogOpen}
          intent="upload"
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          multiple
          onChange={handleFileSelect}
          className="hidden"
        />

        {/* uploadMutation progress is shown at the top */}
      </CardContent>
    </Card>
  );
}
