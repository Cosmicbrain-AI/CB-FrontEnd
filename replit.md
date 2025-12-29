# CosmicBrain Marketplace (Phase I)

## Overview

This is a full-stack web application for a robotics dataset marketplace:

**seller uploads video → processing run produces artifacts/bundle → seller publishes listing → buyer purchases → buyer downloads**

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React 18 with TypeScript
- **Styling**: Tailwind CSS with custom design system
- **UI Components**: Radix UI primitives with shadcn/ui component library
- **State Management**: TanStack Query (React Query) for server state
- **Routing**: Wouter for lightweight client-side routing
- **Build Tool**: Vite with hot module replacement

### Backend Architecture
- **Runtime**: Node.js with Express.js framework
- **Language**: TypeScript with ES modules
- **File Uploads**: Multer for handling video file uploads (up to 500MB)
- **Development**: tsx for TypeScript execution in development
- **Production**: esbuild for server bundling

## Data storage

- **Metadata**: Postgres via Drizzle (optional locally via `STORAGE_BACKEND=db`)
- **Blobs**: local filesystem today (`uploads/`, `runs/`)
- **Near-term**: object storage (S3/MinIO) for persistent multi-tenant storage

Note: We currently keep sessions either in SuperTokens (when enabled) or use DEV auth bypass in local dev.

## Key domain entities

### Database Schema
- videos
- processing_jobs / processing_runs
- bundles
- listings
- orders / entitlements

### API Structure
- **POST /api/videos/upload**: Handle video file uploads with validation
- **Processing Jobs**: CRUD operations for tracking processing status
- **Variations**: Endpoints for synthetic data generation results
- **VLA Outputs**: Endpoints for final conversion results

### UI Components
- **VideoUploadSection**: Drag-and-drop interface with file validation
- **SyntheticDataSection**: Configuration for synthetic data generation
- **VlaConversionSection**: Settings for VLA format conversion
- **ProcessingQueue**: Real-time job status monitoring
- **WorkflowProgress**: Visual pipeline progress indicator

## Data flow (Phase I)

1) Upload video
2) Start processing job → creates a run + artifacts
3) Create listing from run → publish
4) Buyer purchases → entitlement minted
5) Buyer downloads bundle.zip

## External Dependencies

### Core Dependencies
- **@neondatabase/serverless**: optional Postgres connectivity (Neon-compatible driver)
- **drizzle-orm**: Type-safe database operations
- **@tanstack/react-query**: Server state management
- **multer**: File upload handling
- **wouter**: Lightweight routing

### UI Dependencies
- **@radix-ui/***: Accessible UI primitives (20+ components)
- **tailwindcss**: Utility-first CSS framework
- **class-variance-authority**: Component variant management
- **cmdk**: Command palette functionality

### Development Dependencies
- **tsx**: TypeScript execution for development
- **esbuild**: Fast bundling for production
- **@replit/vite-plugin-***: Replit-specific development tools

## Deployment strategy

### Development
- **Hot Reloading**: Vite dev server with React Fast Refresh
- **Database**: optional local Postgres via docker-compose
- **File Storage**: Local uploads directory
- **Environment**: NODE_ENV=development

### Production Build
1. **Frontend**: Vite builds React app to `dist/public`
2. **Backend**: esbuild bundles server to `dist/index.js`
3. **Database**: Drizzle migrations applied via `db:push`
4. **Assets**: Static files served from build output

### Environment Configuration
- **DATABASE_URL**: Required for Drizzle connection
- **File Uploads**: Configurable upload directory
- **CORS**: Express CORS configuration for API access
- **Session Management**: Ready for Redis/database session store

### Scalability considerations
- **Database**: Serverless PostgreSQL auto-scales
- **File Storage**: will move to object storage (S3-compatible) with signed URLs
- **Processing**: Job queue system ready for background workers
- **Caching**: TanStack Query provides client-side caching
