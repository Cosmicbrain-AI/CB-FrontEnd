import fs from "fs";
import multer from "multer";
import path from "path";

function toAbsPath(maybeAbs: string): string {
  return path.isAbsolute(maybeAbs) ? maybeAbs : path.join(process.cwd(), maybeAbs);
}

function inferVideoMimeFromFilename(filename: string): string | null {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".avi") return "video/x-msvideo";
  if (ext === ".m4v") return "video/mp4";
  return null;
}

/**
 * Disk upload middleware used by `/api/videos/upload`.
 *
 * Returns repo-relative paths so the rest of the pipeline can safely
 * do `path.join(process.cwd(), video.path)`.
 */
export function createVideoUploadMiddleware() {
  const uploadDir = path.join(process.cwd(), "uploads");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, uploadDir);
    },
    filename: (_req, file, cb) => {
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${file.fieldname}-${uniqueSuffix}${path.extname(file.originalname)}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: 500 * 1024 * 1024, // 500MB
    },
    fileFilter: (_req, file, cb) => {
      // NOTE: Some clients (curl, some reverse proxies) send application/octet-stream.
      // We accept by mimetype OR by file extension and later (non-test) validate via ffprobe.
      const allowedMimes = [
        "video/mp4",
        "video/avi",
        "video/quicktime",
        "video/x-msvideo",
        "application/octet-stream",
      ];
      const inferred = inferVideoMimeFromFilename(file.originalname);
      if (allowedMimes.includes(file.mimetype) && (file.mimetype !== "application/octet-stream" || inferred)) {
        cb(null, true);
      } else {
        cb(new Error("Invalid file type. Only MP4, AVI, and MOV files are allowed."));
      }
    },
  });

  return {
    upload,
    toAbsPath,
    inferVideoMimeFromFilename,
  };
}

