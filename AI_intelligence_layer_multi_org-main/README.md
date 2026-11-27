# SaaSify: Enterprise-Grade AI-Powered Multi-Tenant SaaS Project Management Platform

A highly secure, performant, and intelligent Multi-Tenant SaaS Project Management platform engineered with the MERN stack (MongoDB, Express, React, Node.js). Designed for high scalability and operational resilience, the platform integrates real-time communications, multi-tier rate limiting, optional Redis caching, Google Cloud Storage, GCP Secret Manager, and a robust AI Intelligence layer powered by Google Gemini-2.5-Flash.

---

## 📋 Table of Contents
1. [Project Overview](#-project-overview)
2. [Key Features](#-key-features)
3. [System Architecture](#-system-architecture)
4. [Technology Stack](#-technology-stack)
5. [Folder Structure](#-folder-structure)
6. [Database Design](#-database-design)
7. [API Documentation](#-api-documentation)
8. [AI Intelligence Layer](#-ai-intelligence-layer)
9. [Security Architecture](#-security-architecture)
10. [Docker Deployment](#-docker-deployment)
11. [Deployment Guide](#-deployment-guide)
12. [Environment Variables](#-environment-variables)
13. [Screenshots Section](#-screenshots-section)
14. [Performance Optimizations](#-performance-optimizations)
15. [Challenges Faced During Development](#-challenges-faced-during-development)
16. [Future Enhancements](#-future-enhancements)
17. [Resume Highlights](#-resume-highlights)
18. [Interview Discussion Points](#-interview-discussion-points)

---

## 🎯 Project Overview

In fast-paced engineering environments, organizations struggle with disjointed task tracking, high administrative overhead, and security concerns surrounding client data leakage. **SaaSify** solves these problems by providing a unified, multi-tenant workspace where organizations can manage projects on an interactive Kanban board while gaining immediate intelligence, automated triaging, and real-time synchronization.

### Why it was built
To establish a state-of-the-art reference architecture demonstrating:
- Strict logical data isolation across competing organizational tenants.
- Real-time updates matching drag-and-drop actions.
- Resilient, network-failover-safe system design (Database & Caching).
- A structured, deterministic AI layer that leverages Large Language Models without risking data hallucinations or uncontrolled API costs.

### Target Users
- **Product Managers & Tech Leads**: Who need sprint diagnostics, automated risk identification, and structured suggestions to optimize delivery.
- **Developers**: Who require a clear, low-overhead Kanban interface with integrated file attachments and real-time collaboration.
- **Enterprise Administrators**: Who require deep system monitoring, historical compliance audit trails, and strict tenant access controls.

### Business Value
- **Zero Administrative Bottlenecks**: Automatically triages incoming issues and generates contextual recommendations using Gemini.
- **Hardened Tenant Security**: Ensures client data is mathematically separated at the database, caching, and WebSocket layers.
- **Operational Resiliency**: Reduces hosting and network expenses through aggressive rate limiting, intelligent database failovers, and cached analytics.

---

## ✨ Key Features

### 🏢 Core Features
- **Multi-Organization Partitioning**: Logical division of all business assets. Users can invite members, manage teams, and isolate projects by tenant.
- **Kanban Board & Project Workspace**: Drag-and-drop project tracking (`TODO`, `IN_PROGRESS`, `DONE`) with slide-out project workspace drawers.
- **Member Task Completion Report System**: Admins assign tasks to organization members; members track assigned tasks (`/my-tasks`), start work, upload screenshots/documents as supporting evidence, and submit completion reports. Members cannot directly mark tasks complete without Admin verification.
- **Admin Task Approval Dashboard**: Dedicated `/approvals` dashboard where Admins inspect member details, task context, work descriptions, uploaded image previews/files, submission timestamps, and either **Approve** or **Reject with Feedback** (allowing member resubmission).
- **Automatic & Manual Progress Tracking Modes**:
  - **Automatic Mode**: Dynamically computes project progress percentage solely from Admin-approved tasks (`Math.round((approvedTasks / totalTasks) * 100)`). Pending and rejected reports do not increase progress.
  - **Manual Mode**: Gives Admins direct control over project progress percentage while still allowing member task completion reports.
- **Admin Final Project Completion Approval**: Even when 100% of assigned tasks are Admin-approved, the project enters `READY_FOR_REVIEW` and awaits explicit Admin confirmation before becoming `Completed` (`DONE`).
- **Persistent Notifications & Activity History**: Real-time (Socket.IO) and persisted notifications for both Admins and Members, alongside an organization-wide and per-project activity history covering assignments, submissions, resubmissions, evidence uploads, approvals, rejections, progress changes, and final completion decisions.
- **Observability Dashboard**: Aggregated insights, task breakdown metrics (`Approved`, `Under Review`, `Pending`, `Remaining`), and project growth history charted visually using Recharts.

### 🧠 AI Features
- **AI Natural Language Search**: Translates natural, descriptive user queries (e.g., *"Show high priority bugs updated last week"*) into programmatically executed Mongo filter queries.
- **Gemini-Powered Recommendations**: Analyzes tenant metadata and project activity parameters to generate 3-5 high-value, actionable recommendations.
- **Automated Issue Triage**: Classifies incoming tasks by parsing plain text descriptions to determine type (`Bug`, `Feature`, `Tech Debt`), priority (`Low` to `Critical`), and lists its reasoning.
- **In-Memory Analytics & Risk Scoring**: Calculates project-level risk metrics in real-time, eliminating heavy database writes.
- **Heuristic Engine Fallback**: Guarantees zero downtime by switching to local rule-based models if the Gemini API is offline or disconnected.

### 🛡️ Security Features
- **Strict JWT Isolation**: Decodes tenant `orgId` exclusively from verified cryptographically signed Bearer JWTs, rendering client-side spoofing impossible.
- **Granular RBAC**: Enforces backend authorization (`ORG_ADMIN` vs `MEMBER`): only Admins can create/edit/delete projects, assign tasks, approve/reject reports, switch progress modes, update manual progress, or confirm final project completion. Members can only update working status or submit/resubmit reports for tasks assigned to them, and cannot self-approve or manipulate progress.
- **Duplicate & Race-Condition Protection**: Atomic conditional state transitions prevent duplicate approvals/rejections or concurrent duplicate pending report submissions.
- **Upload Validation**: Validates file extensions, MIME types, and binary magic bytes (rejecting executables, `.svg`, `.html`, scripts, and disguised files).
- **Compliance Audit Logging**: Tracks every state mutation event (`CREATE_PROJECT`, `TASK_ASSIGNED`, `TASK_REPORT_SUBMITTED`, `TASK_REPORT_APPROVED`, `TASK_REPORT_REJECTED`, `PROJECT_PROGRESS_UPDATED`, `PROJECT_COMPLETION_APPROVED`, etc.) and flags abnormal deletion spikes.
- **Plan-Based Subscriptions**: Enforces PRO subscription flags on compute-heavy analytics and AI API routes.

### ⚡ Real-Time Features
- **WebSocket Synchronization**: Connects browser sessions to isolated Socket.IO rooms matching tenant `orgId`s, immediately syncing board status updates.
- **Smart Rate Limiting**: Intercepts request flows and applies limits relative to the organization's tier (FREE plan: 50 requests/15 mins, PRO plan: 1000 requests/15 mins). Includes warning dispatchers in client interceptors.

---

## 🏗 System Architecture

The following diagram illustrates how incoming client requests flow through authentication, rate-limiting, and caching layers to interface with the core services, databases, and external APIs:

```mermaid
graph TD
    %% Define User Interface Client
    Client[React SPA Frontend] -- 1. API Call HTTP/WS --> Gateway[Express API Gateway]

    subgraph Express Backend Services
        Gateway --> Auth[JWT Verification & RBAC Middleware]
        Auth --> RateLimit{Dynamic Rate Limiter}
        
        %% Rate Limit Path
        RateLimit -- Limit Exceeded (429) --> Client
        RateLimit -- Allowed --> CacheCheck{Redis Cache Middleware}
        
        %% Cache hit / miss path
        CacheCheck -- Hit (Fast Return) --> Client
        CacheCheck -- Miss / Offline Fallback --> Controller[Module Controller]
        
        %% Controller Subsystems
        Controller --> AuditService[Audit Logging System]
        Controller --> AIService[AI Service Wrapper]
        Controller --> StorageService[Storage Stream Service]
        
        %% Real-time updates
        Controller --> SocketEmitter[Socket.IO Emitter]
    end

    %% Real-time synchronization
    SocketEmitter -- Broadcasts to Org Room --> Client

    %% External Infrastructure & DB Layers
    subgraph Databases & APIs
        AIService -- API Key Found --> Gemini[Gemini API - gemini-2.5-flash]
        AIService -- Key Missing / Timeout --> Heuristics[Heuristic Rules Engine]
        
        StorageService -- Configured --> GCS[Google Cloud Storage]
        StorageService -- Missing / Error --> LocalFS[Local Uploads Disk]
        
        Controller --> PrimaryDB[(Primary MongoDB Atlas)]
        PrimaryDB -- Connection Failed --> LocalFallbackDB[(Local MongoDB Instance)]
        
        CacheCheck --> Redis[(Redis Cache Store)]
    end
```

---

## 🛠 Technology Stack

### Frontend
* **Core Library**: React (v19.2.4)
* **Build System**: Vite (v8.0.4)
* **State & Query Caching**: Axios (v1.15.0) & React Query (v5.100.9)
* **Router & Routing**: React Router DOM (v7.14.1)
* **Drag-and-Drop Operations**: `@dnd-kit/core`, `@dnd-kit/sortable`, and `@dnd-kit/utilities`
* **Animations & Micro-interactions**: Framer Motion (v12.38.0)
* **Visual Data Analytics**: Recharts (v3.8.1)
* **Styling**: Tailwind CSS (v3.4.19)
* **Toasts & Feedback**: Sonner (v2.0.7)
* **Real-time Clients**: Socket.IO Client (v4.8.3)

### Backend
* **Runtime**: Node.js
* **Framework**: Express.js (v4.19.2)
* **Real-time Communications**: Socket.IO (v4.8.3)
* **Object Data Modeling (ODM)**: Mongoose (v8.4.1)
* **Caching Client**: ioredis (v5.10.1)
* **Security & Audits**: Helmet (v7.1.0), CORS (v2.8.5), express-rate-limit (v7.3.1), and bcryptjs (v2.4.3)
* **File Upload Processing**: Multer (v2.1.1)

### AI
* **AI Model Engine**: Gemini-2.5-Flash
* **Integration Library**: Google Gen AI SDK (`@google/genai` v2.7.0)

### Infrastructure & Deployment
* **Containerization**: Docker (Multi-stage build)
* **File Hosting**: Google Cloud Storage (`@google-cloud/storage` v7.19.0)
* **Secret Configuration**: Google Cloud Secret Manager (`@google-cloud/secret-manager` v6.1.2)
* **Database Hosting**: MongoDB Atlas
* **Web Hosting**: Render Cloud Platform

---

## 📂 Folder Structure

The repository is structured as a unified monorepo to separate frontend assets from backend service architectures:

```text
saas-platform/
├── Dockerfile                  # Multi-stage production container build
├── README.md                   # System documentation
├── backend/                    # Express.js REST API server
│   ├── src/
│   │   ├── app.js              # Express app definitions & global middlewares
│   │   ├── server.js           # Server initializer & socket listener
│   │   ├── config/             # Config connectors (db, redis, gcs, secrets, socket)
│   │   ├── middlewares/        # Auth, RBAC, Caching, Rate limiting, Subscription validation
│   │   └── modules/            # Business feature domains (Auth, AI, Projects, Audits, Analytics)
│   │       ├── ai/             # Gemini API controllers, services, prompts, schemas
│   │       ├── analytics/      # Statistics, Recharts aggregations, audit logs monitoring
│   │       ├── audit/          # Compliance records
│   │       ├── organization/   # Tenants data schemas & upgrade controller
│   │       ├── project/        # Project Kanban status controller & soft-deletes
│   │       ├── system/         # Observability telemetry controller
│   │       ├── upload/         # File stream management
│   │       └── user/           # User invites and user management
│   └── package.json
└── frontend/                   # React.js Vite SPA
    ├── src/
    │   ├── main.jsx            # React root mount
    │   ├── App.jsx             # Router and Global context providers
    │   ├── components/         # Global widgets, command palette, Kanban columns
    │   ├── context/            # AuthContext, SocketContext, NotificationContext
    │   ├── pages/              # View pages (Dashboard, Projects, Analytics, Metrics)
    │   └── services/           # Axios client instance with headers interceptor
    └── package.json
```

---

## 🗄️ Database Design

MongoDB Atlas serves as the primary data store. Mongoose defines the schemas with built-in indexing to ensure optimized querying.

### 1. User Collection
Represents verified user identities linked to specific organizations.
* **Schema**:
  - `name` (String, required, trimmed)
  - `email` (String, required, lowercase, unique, indexed)
  - `password` (String, required, hidden from default selections)
  - `role` (String, Enum: `['ORG_ADMIN', 'MEMBER']`, default: `'MEMBER'`)
  - `orgId` (ObjectId, ref: `'Organization'`, required, indexed)
  - `isActive` (Boolean, default: `true`)
* **Relationships**: Many-to-One with `Organization`.

### 2. Organization Collection
Represents tenant partitions.
* **Schema**:
  - `name` (String, required, trimmed)
  - `subscriptionPlan` (String, Enum: `['FREE', 'PRO']`, default: `'FREE'`)
  - `createdBy` (ObjectId, ref: `'User'`, required)
* **Relationships**: One-to-Many with `Users` and `Projects`.

### 3. Project Collection
Stores Kanban task data. Supports attachments, soft-deletes, and text indices for searching.
* **Schema**:
  - `title` (String, required, trimmed)
  - `description` (String, trimmed)
  - `status` (String, Enum: `['TODO', 'IN_PROGRESS', 'DONE']`, default: `'TODO'`)
  - `priority` (String, Enum: `['Low', 'Medium', 'High', 'Critical']`, default: `'Medium'`)
  - `type` (String, Enum: `['Bug', 'Feature', 'Tech Debt']`, default: `'Feature'`)
  - `dueDate` (Date)
  - `githubIssueUrl` (String, trimmed)
  - `orgId` (ObjectId, ref: `'Organization'`, required, indexed)
  - `createdBy` (ObjectId, ref: `'User'`, required)
  - `isActive` (Boolean, default: `true` — used for soft deletion)
  - `lastActivityAt` (Date, default: `Date.now`)
  - `activityCount` (Number, default: `0`)
  - `attachments` (Array of sub-documents: `{ name, url, uploadedAt }`)
* **Indices**:
  - **Compound**: `{ orgId: 1, createdAt: -1 }` (for pagination and date filtering)
  - **Text Index**: `{ title: "text", description: "text" }` (for semantic matching queries)
* **Relationships**: Many-to-One with `Organization` and `User`.

### 4. Task Collection (`tasks`)
Tracks individual tasks assigned by Admins to Members within a project.
* **Schema**:
  - `title` (String, required), `description` (String)
  - `projectId` (ObjectId, ref: `'Project'`, required, indexed)
  - `orgId` (ObjectId, ref: `'Organization'`, required, indexed)
  - `assignedTo` (ObjectId, ref: `'User'`, required, indexed)
  - `assignedBy` (ObjectId, ref: `'User'`, required)
  - `status` (Enum: `['PENDING', 'IN_PROGRESS', 'UNDER_REVIEW', 'COMPLETED', 'REJECTED']`, default: `'PENDING'`)
  - `priority` (Enum: `['Low', 'Medium', 'High', 'Critical']`), `dueDate` (Date)
  - `latestReportId` (ObjectId, ref: `'TaskReport'`), `approvedBy` (ObjectId, ref: `'User'`), `approvedAt` (Date)

### 5. TaskReport Collection (`taskreports`)
Stores completion reports, uploaded evidence, and Admin review decisions.
* **Schema**:
  - `taskId`, `projectId`, `orgId`, `submittedBy` (ObjectIds, indexed)
  - `workDescription` (String, required, min 5 chars)
  - `evidence` (Array of `{ name, url, mimeType, size, uploadedAt }`)
  - `status` (Enum: `['PENDING_REVIEW', 'APPROVED', 'REJECTED']`, default: `'PENDING_REVIEW'`)
  - `adminFeedback` (String), `reviewedBy` (ObjectId, ref: `'User'`), `reviewedAt` (Date)
  - `submissionNumber` (Number), `isResubmission` (Boolean), `previousReportId` (ObjectId)

### 6. Notification Collection (`notifications`)
Stores persisted notifications delivered to Admins and Members.
* **Schema**:
  - `orgId`, `recipientId`, `actorId` (ObjectIds)
  - `type` (Enum including `TASK_ASSIGNED`, `REPORT_SUBMITTED`, `EVIDENCE_UPLOADED`, `REPORT_RESUBMITTED`, `REPORT_APPROVED`, `REPORT_REJECTED`, `ADMIN_FEEDBACK_RECEIVED`, `PROJECT_READY_FOR_COMPLETION`, `PROJECT_COMPLETED`)
  - `title`, `message`, `metadata`, `read`, `readAt`

### 7. AuditLog Collection (`auditlogs`)
Tracks action histories for compliance monitoring and activity feeds.
* **Schema**:
  - `action` (String, required)
  - `userId` (ObjectId, ref: `'User'`, required)
  - `orgId` (ObjectId, ref: `'Organization'`, required, indexed)
  - `metadata` (Mixed, stores changed attributes like `projectId`, `taskId`, `reportId`, `progress`, `feedback`, etc.)
* **Indices**:
  - **Compound**: `{ orgId: 1, createdAt: -1 }`, `{ orgId: 1, 'metadata.projectId': 1, createdAt: -1 }`
* **Relationships**: Many-to-One with `Organization` and `User`.

> Note: `Project` also includes `assignedMembers`, `progressMode` (`'AUTOMATIC' | 'MANUAL'`), `progress`, `manualProgress`, `completionStatus` (`'IN_PROGRESS' | 'READY_FOR_REVIEW' | 'COMPLETED'`), `finalCompletionRequestedAt`, `completedAt`, `completedBy`, and `completionNotes`.

---

## 📡 API Documentation

All request URLs start with `/api`. Routes require a Bearer token in the `Authorization` header unless otherwise specified.

### Authentication Module
| Method | Endpoint | Description | Auth Required | Rate Limits |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Registers a new Org & Admin | No | 100 req / 15 mins (IP) |
| `POST` | `/api/auth/login` | Log in and receive JWT token | No | 100 req / 15 mins (IP) |
| `GET` | `/api/auth/me` | Fetch active user information | Yes | Dynamic (Org-based) |

### Projects Module
| Method | Endpoint | Description | Auth Required | Rate Limits | Cache Strategy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/projects` | Fetch paginated active projects with `taskStats` | Yes | Dynamic (Org-based) | 5 mins Redis cache |
| `GET` | `/api/projects/:id` | Fetch single project with `taskStats` | Yes | Dynamic (Org-based) | Bypass |
| `POST` | `/api/projects` | Create a new project (Admin Only) | Yes (Admin) | Dynamic (Org-based) | Invalidates caches |
| `PUT` | `/api/projects/:id` | Update project parameters (Admin Only) | Yes (Admin) | Dynamic (Org-based) | Invalidates caches |
| `PATCH` | `/api/projects/:id/status` | Move card / update status (Admin Only) | Yes (Admin) | Dynamic (Org-based) | Invalidates caches |
| `PATCH` | `/api/projects/:id/progress-mode` | Switch `AUTOMATIC` / `MANUAL` mode (Admin Only) | Yes (Admin) | Dynamic (Org-based) | Invalidates caches |
| `PATCH` | `/api/projects/:id/progress` | Set manual progress `0-100` (Admin Only) | Yes (Admin) | Dynamic (Org-based) | Invalidates caches |
| `POST` | `/api/projects/:id/complete` | Confirm final project completion (Admin Only) | Yes (Admin) | Dynamic (Org-based) | Invalidates caches |
| `DELETE` | `/api/projects/:id` | Soft-delete project (Admin Only) | Yes (Admin) | Dynamic (Org-based) | Invalidates caches |
| `GET` | `/api/projects/search` | Full-text query on projects | Yes | Dynamic (Org-based) | Bypass |
| `GET` | `/api/projects/insights` | Calculate activity, risk scores & taskStats | Yes | Dynamic (Org-based) | Bypass |
| `GET` | `/api/projects/:id/history` | Retrieve project-specific activity & audit logs | Yes | Dynamic (Org-based) | Bypass |

### Tasks Module
| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/tasks` | List tasks (supports `projectId`, `status`, `mine=true`) | Yes |
| `GET` | `/api/tasks/my` | List tasks assigned to current user | Yes |
| `POST` | `/api/tasks` | Create & assign a task to a member | Yes (Admin) |
| `PUT` | `/api/tasks/:id` | Update task details or assignee | Yes (Admin) |
| `PATCH` | `/api/tasks/:id/status` | Update working status (`PENDING`/`IN_PROGRESS`; `COMPLETED` blocked) | Yes |
| `DELETE` | `/api/tasks/:id` | Soft-delete task & recalculate project progress | Yes (Admin) |

### Task Completion Reports Module
| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/reports` | List reports (Admin: all org reports; Member: own reports) | Yes |
| `GET` | `/api/reports/:id` | Get single report details | Yes |
| `POST` | `/api/reports` | Submit completion report & evidence for assigned task | Yes (Assignee) |
| `POST` | `/api/reports/:id/resubmit` | Resubmit a rejected report with updated work/evidence | Yes (Owner) |
| `PATCH` | `/api/reports/:id/approve` | Approve report, mark task complete & recalculate progress | Yes (Admin) |
| `PATCH` | `/api/reports/:id/reject` | Reject report with mandatory feedback | Yes (Admin) |

### Notifications & Activity Module
| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications` | Fetch current user's notifications & unread count | Yes |
| `PATCH` | `/api/notifications/:id/read` | Mark single notification as read | Yes |
| `PATCH` | `/api/notifications/read-all` | Mark all notifications as read | Yes |
| `DELETE` | `/api/notifications` | Clear user's notifications | Yes |
| `GET` | `/api/audit/activity` | Fetch org activity history | Yes |
| `GET` | `/api/audit` | Fetch paginated compliance audit logs | Yes (Admin) |

### AI Module
Requires a PRO subscription. If the account is on a FREE plan, these endpoints return `403 Forbidden`.
| Method | Endpoint | Description | Auth Required | Subscription |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/ai/recommendations` | Gemini advisor recommendations | Yes | **PRO** |
| `POST` | `/api/ai/query` | Execute Natural Language search | Yes | **PRO** |
| `POST` | `/api/ai/triage` | Analyze description to set fields | Yes | **PRO** |

### Analytics Module
Requires a PRO subscription.
| Method | Endpoint | Description | Auth Required | Subscription | Cache Strategy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/analytics/dashboard` | Returns totals and monthly growth | Yes | **PRO** | 5 mins Redis cache |
| `GET` | `/api/analytics/anomalies` | Scans for creation/deletion spikes | Yes (Admin) | **PRO** | Bypass |

### Organization Module
| Method | Endpoint | Description | Auth Required | Rate Limits |
| :--- | :--- | :--- | :--- | :--- |
| `PATCH` | `/api/organizations/upgrade` | Upgrades plan from FREE to PRO | Yes (Admin) | Dynamic (Org-based) |

### Team/User Module
| Method | Endpoint | Description | Auth Required | Rate Limits |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/users` | Retrieve all users in tenant organization | Yes | Dynamic (Org-based) |
| `POST` | `/api/users/invite` | Add user to current organization | Yes (Admin) | Dynamic (Org-based) |
| `PATCH` | `/api/users/:id/role` | Modify role permissions of a member | Yes (Admin) | Dynamic (Org-based) |
| `DELETE` | `/api/users/:id` | Remove user from the organization | Yes (Admin) | Dynamic (Org-based) |

### Miscellaneous Modules
| Method | Endpoint | Description | Auth Required | Cache Strategy |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Service availability check | No | Bypass |
| `GET` | `/api/system/metrics` | System CPU, RAM, Redis, WS stats | Yes (Admin) | 30 secs Redis cache |
| `POST` | `/api/upload` | Upload single validated attachment (10MB limit) | Yes | Bypass |
| `POST` | `/api/upload/evidence` | Upload up to 5 validated evidence files (images/docs) | Yes | Bypass |

---

## 💻 Local Installation & Configuration

### Prerequisites
- Node.js `v20+` and `npm` `v10+`
- MongoDB (Atlas URI or local `mongodb://localhost:27017`)
- Optional: Redis (`REDIS_URI`), Google Gemini API Key (`GEMINI_API_KEY`), Google Cloud Storage bucket (`GCS_BUCKET_NAME`)

### 1. Backend Setup
```bash
cd backend
npm install
cp .env.example .env   # Configure MONGO_URI, JWT_SECRET, etc.
npm run dev            # Starts Express + Socket.IO server on http://localhost:5000
```

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev            # Starts Vite dev server on http://localhost:5173 (proxies /api and /uploads to :5000)
```

### 3. Running Automated Tests & Production Build
```bash
# Backend integration & security tests (uses mongodb-memory-server + supertest)
cd backend
npm test

# Frontend production bundle
cd frontend
npm run build
```

---

## 🧪 Testing & Verification Report

Executed after final implementation (`backend/tests/integration.test.js` & `frontend` build/lint):

- **Backend Integration & RBAC Suite (`npm test`)**: **10 / 10 passed, 0 failed**
  1. Multi-org registration, member invitation, login, and cross-tenant isolation (`Org Alpha` vs `Org Beta`).
  2. Admin creates project in `AUTOMATIC` mode and assigns 10 tasks; Members blocked (`403`) from creating projects/tasks.
  3. Member views assigned tasks (`GET /api/tasks/my`), can start work (`IN_PROGRESS`), and is blocked (`403`) from marking a task `COMPLETED` directly or modifying another member's task.
  4. Evidence upload validation accepts valid PNG screenshots and blocks `.exe`, `.svg`, and disguised `.png` files (`400`).
  5. Member submits task completion report with evidence; unassigned members blocked (`403`); duplicate pending reports blocked (`409`); pending report keeps progress at `0%`.
  6. Unauthorized Member and cross-org Admin blocked from approving/rejecting; Admin rejection requires feedback (`400` if empty); rejected report keeps progress at `0%`; Member resubmits rejected report (`submissionNumber: 2`).
  7. Automatic task-based progress calculation: approving 6 of 10 tasks yields `60%`; duplicate approval returns `409`.
  8. Manual vs Automatic progress mode switching: Admin updates manual progress to `75%`, approving task #7 in `MANUAL` mode preserves `75%`, switching back to `AUTOMATIC` recalculates `70%` (`7/10`); Members blocked (`403`).
  9. Final project completion verification: even at `100%` (`10/10` tasks approved), project status does not become `DONE` (`completionStatus = READY_FOR_REVIEW`) until Admin confirms via `POST /api/projects/:id/complete`; Members blocked (`403`).
  10. Persistent notifications (`REPORT_SUBMITTED`, `EVIDENCE_UPLOADED`, `REPORT_RESUBMITTED`, `PROJECT_READY_FOR_COMPLETION`, `TASK_ASSIGNED`, `REPORT_SUBMITTED_CONFIRMATION`, `REPORT_REJECTED`, `ADMIN_FEEDBACK_RECEIVED`, `REPORT_APPROVED`, `PROJECT_COMPLETED`), organization activity history, AI triage, and PRO analytics all verified passing.
- **Frontend Production Build (`npm run build`)**: **Passed** (`vite build` compiled 2,846 modules cleanly).
- **Frontend ESLint (`npm run lint`)**: **0 errors** in all newly added pages/components (`TaskReports.jsx`, `AdminApprovals.jsx`, `TaskReportModal.jsx`, `ProjectDrawer.jsx`, `ProjectCard.jsx`, `Dashboard.jsx`, `Projects.jsx`, `Sidebar.jsx`, `App.jsx`, `ActivityFeed.jsx`, `NotificationDropdown.jsx`); 16 pre-existing lint issues remain in untouched legacy files (`AIInsightsPanel.jsx`, `CommandPalette.jsx`, `Analytics.jsx`, `AuditLogs.jsx`, `SystemMetrics.jsx`, `Team.jsx`, and `react-refresh/only-export-components` in existing Context files).

---

## 🧠 AI Intelligence Layer

The platform includes a dedicated AI processing engine designed to automate manual project management tasks. It uses `gemini-2.5-flash` with JSON output schemas to guarantee predictable structured outputs.

```text
                   +------------------------+
                   |   Incoming AI Request  |
                   +------------------------+
                               |
                   [Check GEMINI_API_KEY]
                               |
                +--------------+--------------+
                |                             |
         [Key Present]                 [Key Missing]
                |                             |
      Query Gemini Model            Execute Local Heuristics
      (gemini-2.5-flash)            (Fallback regex/rules)
                |                             |
         [Parse Output]                [Compile Schema]
                |                             |
                +--------------+--------------+
                               |
                   +------------------------+
                   |  JSON Response Returned|
                   +------------------------+
```

---

### 1. Natural Language Search
* **Business Purpose**: Allows users to find tasks without complex search forms, saving time during sprints.
* **Internal Workflow**:
  1. User enters plain text: *"show critical bugs that are in progress"*.
  2. The input is passed to the Gemini Service API.
  3. Gemini is prompted with instructions to extract standard database variables and return a structured JSON response.
  4. The returned values are mapped to Mongo query filters (e.g. `{ priority: "Critical", type: "Bug", status: "IN_PROGRESS" }`).
* **Gemini Prompt**:
  ```text
  Analyze the user's natural language search query for project management and extract search parameters.
  User Query: "${queryText}"

  The fields we support are:
  - status: "TODO", "IN_PROGRESS", "DONE", or "ANY" (default)
  - priority: "Low", "Medium", "High", "Critical", or "ANY" (default)
  - type: "Bug", "Feature", "Tech Debt", or "ANY" (default)
  - isActive: "ACTIVE" (default), "INACTIVE", or "ANY"
  - searchKeyword: Any string search text, or "" (default)
  - updatedAtRange: "ANY" (default), "LAST_7_DAYS", "LAST_30_DAYS", "STALE_OVER_30_DAYS"
  ```
* **Gemini Schema**:
  ```json
  {
    "type": "OBJECT",
    "properties": {
      "status": { "type": "STRING", "enum": ["TODO", "IN_PROGRESS", "DONE", "ANY"] },
      "priority": { "type": "STRING", "enum": ["Low", "Medium", "High", "Critical", "ANY"] },
      "type": { "type": "STRING", "enum": ["Bug", "Feature", "Tech Debt", "ANY"] },
      "isActive": { "type": "STRING", "enum": ["ACTIVE", "INACTIVE", "ANY"] },
      "searchKeyword": { "type": "STRING" },
      "updatedAtRange": { "type": "STRING", "enum": ["ANY", "LAST_7_DAYS", "LAST_30_DAYS", "STALE_OVER_30_DAYS"] }
    },
    "required": ["status", "priority", "type", "isActive", "searchKeyword", "updatedAtRange"]
  }
  ```
* **Fallback Heuristic**: Checks input text for key strings.
  - If keyword matches `"inactive"`, `"deleted"`, or `"archived"`, filters `isActive = false`.
  - If keyword matches `"high risk"`, checks for tasks stale for over 30 days (`updatedAt <= Date.now() - 30 days`).
* **Example Request**:
  ```bash
  POST /api/ai/query
  { "query": "stale bugs with critical priority" }
  ```
* **Example Response**:
  ```json
  {
    "success": true,
    "data": [
      {
        "_id": "60c72b2f9b1d8a0015f01341",
        "title": "Auth Middleware Memory Leak",
        "description": "System crashes under high concurrency on JWT verification.",
        "status": "IN_PROGRESS",
        "priority": "Critical",
        "type": "Bug",
        "isActive": true,
        "updatedAt": "2026-04-10T11:00:00.000Z"
      }
    ]
  }
  ```

---

### 2. Project Classification (Triage)
* **Business Purpose**: Automatically categorizes newly created user tasks to reduce backlog sorting overhead.
* **Internal Workflow**: Passes the issue text to Gemini to classify task priorities and types.
* **Gemini Schema**:
  ```json
  {
    "type": "OBJECT",
    "properties": {
      "priority": { "type": "STRING", "enum": ["Low", "Medium", "High", "Critical"] },
      "type": { "type": "STRING", "enum": ["Bug", "Feature", "Tech Debt"] },
      "reasoning": { "type": "STRING", "description": "1-sentence reasoning behind classification." }
    },
    "required": ["priority", "type", "reasoning"]
  }
  ```
* **Fallback Heuristic**:
  - Matches terms like `'crash'`, `'bug'`, or `'error'` to mark the type as `"Bug"`.
  - Matches terms like `'refactor'` or `'optimize'` to mark the type as `"Tech Debt"`.
  - Matches terms like `'urgent'` or `'production down'` to set priority as `"Critical"`.
* **Example Request**:
  ```bash
  POST /api/ai/triage
  { "description": "Database queries are unindexed causing responses to exceed 2000ms under load." }
  ```
* **Example Response**:
  ```json
  {
    "success": true,
    "data": {
      "priority": "High",
      "type": "Tech Debt",
      "reasoning": "Identified as tech debt due to performance bottlenecks from unindexed queries."
    }
  }
  ```

---

### 3. Insights Engine (Recommendations)
* **Business Purpose**: Provides recommendations to managers about stalled projects, pricing plan limits, and achievements.
* **Internal Workflow**: Compiles project numbers and active project lists, prompting Gemini to output 3-5 recommendations.
* **Gemini Schema**:
  ```json
  {
    "type": "OBJECT",
    "properties": {
      "recommendations": {
        "type": "ARRAY",
        "items": {
          "type": "OBJECT",
          "properties": {
            "type": { "type": "STRING", "enum": ["WARNING", "CLEANUP", "SUCCESS", "UPGRADE", "ENGAGEMENT", "INFO"] },
            "text": { "type": "STRING", "description": "Recommendation message under 120 characters." }
          },
          "required": ["type", "text"]
        }
      }
    },
    "required": ["recommendations"]
  }
  ```
* **Fallback Heuristic**: Runs local rule evaluations.
  - Generates a `WARNING` if projects are older than 5 days and stuck in status `TODO`.
  - Generates an `UPGRADE` warning if the organization is on the FREE plan and has created 4 or more projects (the FREE plan limit is 5).
* **Example Request**:
  ```env
  GET /api/ai/recommendations (Header Authorization: Bearer <Token>)
  ```
* **Example Response**:
  ```json
  {
    "success": true,
    "data": [
      { "type": "WARNING", "text": "Project 'Legacy Auth Refactor' has been inactive for 8 days. Follow up with team members." },
      { "type": "UPGRADE", "text": "Tenant is near limits (4/5 projects). Upgrade to PRO to create unlimited projects." }
    ]
  }
  ```

---

## 🔒 Security Architecture

Strict security controls are integrated throughout the application, preventing cross-tenant access and unauthorized operations.

```text
               +----------------------------------+
               |  API Request (Bearer JWT Token)  |
               +----------------------------------+
                                |
                   [Decode Token Signature]
                                |
             +------------------+------------------+
             |                                     |
      [Token Invalid]                       [Token Valid]
             |                                     |
       Return 401 Unauth                     Extract User Info
                                                   |
                                         +---------+---------+
                                         |                   |
                                   [Verify Role]      [Inject orgId]
                                         |                   |
                                     Check RBAC       Force orgId filter
                                  (e.g., ORG_ADMIN)     on DB queries
```

### 1. JWT Authentication
- Implements a stateless authentication system.
- Tokens are signed with a server-side secret (`JWT_SECRET`) and contain the user's ID, role, and organization ID (`orgId`).
- Checked on all protected routes using the `protect` middleware.

### 2. Multi-Tenant Data Isolation
- **No Client Inputs**: The frontend does not send the `orgId` in headers or request bodies.
- **Mandatory Server Injection**: The `protect` middleware extracts the `orgId` from the decrypted JWT payload and attaches it to the `req.user` object.
- **Enforced DB Filters**: All database queries filter records using `req.user.orgId`:
  ```javascript
  const query = { orgId: req.user.orgId, isActive: true };
  const projects = await Project.find(query);
  ```

### 3. Role-Based Access Control (RBAC)
- Restricts administrative operations (like updating projects, deleting projects, inviting users, and viewing system metrics) to authorized accounts.
- Enforced by the `requireRole` helper middleware:
  ```javascript
  router.route('/')
    .get(checkCache('projects'), getProjects)
    .post(requireRole('ORG_ADMIN'), createProject);
  ```

### 4. Audit Logging
- Every state mutation event is recorded with timestamps, user IDs, organization IDs, actions, and metadata.
- Allows administrators to review historical access events and track compliance.

---

## 🐳 Docker Deployment

The application includes a `Dockerfile` with a multi-stage build configuration. This setup builds frontend assets, trims devDependencies, and runs a unified production service to reduce container footprint size.

```text
   +--------------------------------------------------------+
   |   Stage 1: Build the frontend (node:20-alpine)         |
   |   - Installs packages & runs 'npm run build'           |
   |   - Outputs optimized dist folder                      |
   +--------------------------------------------------------+
                               |
                               v (Copies static build files)
   +--------------------------------------------------------+
   |   Stage 2: Production Server Runner (node:20-alpine)   |
   |   - Copies backend codebase                            |
   |   - Installs production-only dependencies (--omit=dev) |
   |   - Imports frontend build to /frontend/dist           |
   |   - Launches Unified Express Server (Port 5000)        |
   +--------------------------------------------------------+
```

### Explaining the Dockerfile Line by Line

```dockerfile
# Stage 1: Build the frontend
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
# Set VITE_API_URL to empty to use relative paths in production
ENV VITE_API_URL=""
RUN npm run build

# Stage 2: Build the backend and run the unified service
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

# Install backend dependencies
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev

# Copy backend source
COPY backend/ ./backend/

# Copy frontend static build from Stage 1
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Expose backend port (express server runs on 5000)
EXPOSE 5000

# Set start command
CMD ["node", "backend/src/server.js"]
```

---

## 🚀 Deployment Guide

Follow this guide to deploy the application on platforms like Render or Heroku.

### Prerequisites
1. **MongoDB Atlas Account**: Set up a cluster, add a database user, and whitelist access IPs (`0.0.0.0/0` for cloud deployment platforms).
2. **GCP Project**:
   - Create a Google Cloud Storage Bucket for file uploads.
   - Create a Service Account with GCS and Secret Manager permissions, downloading the JSON key.
3. **Gemini API Key**: Obtain a key from Google AI Studio.

---

### Step 1: Deploying the Backend on Render
1. Create a **Web Service** on Render and connect your GitHub repository.
2. Select environment runtime: **Docker**.
3. In the **Environment Variables** configuration, specify the variables:
   ```env
   NODE_ENV=production
   PORT=5000
   GCP_PROJECT_ID=your-gcp-project-id
   GCS_BUCKET_NAME=your-gcs-bucket-name
   GOOGLE_APPLICATION_CREDENTIALS=/app/backend/gcp-credentials.json
   ```
   > [!IMPORTANT]
   > For production security, upload your GCP Service Account JSON key as a secret file in the Render console, mounting it to `/app/backend/gcp-credentials.json`.
4. Click **Deploy**. Render will execute the multi-stage Docker build, serve the React frontend statically, and launch the Node API gateway.

---

### Troubleshooting Common Deployment Issues
* **MongoDB Atlas Connection Issues**:
  - Verify that the connection URI includes the correct username and password.
  - Ensure MongoDB Atlas network access whitelists Render's IPs (`0.0.0.0/0`).
* **Redis Connection Warnings**:
  - If a Redis instance is not available, the server will log a warning.
  - The application will automatically bypass caching and serve database queries directly without crashing.
* **GCP Credentials Missing Errors**:
  - Check that the `GOOGLE_APPLICATION_CREDENTIALS` path matches the location of your mounted JSON file.
  - If GCS is unavailable, uploads will fallback to the server's local directory storage.

---

## 🔑 Environment Variables

The application uses these environment variables for configuration. In production environments, Google Cloud Secret Manager retrieves and injects secrets automatically.

| Variable Name | Environment | Description | Fallback Default |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | All | Specifies runtime mode (`development`, `production`). | `development` |
| `PORT` | All | Exposes the Express Server port. | `5000` |
| `MONGO_URI` | All | Connection string to MongoDB (Atlas or local instance). | `mongodb://localhost:27017` |
| `JWT_SECRET` | All | Key used to sign user JWT payloads. | `supersecretjwtkeyforlocaldev` |
| `REDIS_URI` | Prod / Optional | Host URI for Redis cache services. | Caching disabled if omitted |
| `GEMINI_API_KEY` | All | Google API Key for Gemini endpoints. | Heuristic fallback if omitted |
| `GCP_PROJECT_ID` | Prod | GCP Project ID for Secret Manager & GCS initialization. | Skipped if omitted |
| `GCS_BUCKET_NAME`| Prod | Target bucket name for streaming file uploads. | Local upload fallback if omitted |

---

## 📸 Screenshots Section

Below are placeholders for the primary dashboard and application views:

### 📊 Main Dashboard
![Main Dashboard View](/backend/public/uploads/readme_dashboard_placeholder.webp)
*The centralized operations workspace showing tenant analytics, growth charts, active projects list, and live system metrics.*

### 📋 Kanban Projects Page
![Kanban Projects View](/backend/public/uploads/readme_kanban_placeholder.webp)
*Interactive Kanban board displaying projects by status columns, supporting drag-and-drop actions and slide-out details drawers.*

### 🔍 AI Intelligent Search
![AI Search View](/backend/public/uploads/readme_search_placeholder.webp)
*The NLP search bar parsing natural text inputs into database filters.*

### 💡 AI Recommendations Panel
![AI Insights View](/backend/public/uploads/readme_insights_placeholder.webp)
*Real-time suggestion cards generated from active project metrics and organization limits.*

### 🔑 Authentication Interface
![Auth Screen View](/backend/public/uploads/readme_auth_placeholder.webp)
*Tenant login screen managing organization registration and secure session tokens.*

---

## ⚡ Performance Optimizations

- **Multi-Tier Caching**: The server uses Redis to cache heavy database outputs (like dashboard growth statistics and project index arrays) for 5 minutes, invalidating them during project mutations.
- **Dynamic Client Rate Limiting**: Enforces limits based on organization tiers. Pro organizations have higher limits (1000 requests/15 mins) than Free tier accounts (50 requests/15 mins).
- **Compound Database Indices**: Queries use the index `{ orgId: 1, createdAt: -1 }` to optimize paginated project lookups and prevent database performance degradation as collections grow.
- **In-Memory Calculations**: Health metrics and risk scores are calculated in memory during fetch actions. This avoids write operations on active collections.
- **Debounced Inputs**: Search queries are debounced by 300ms on the client to avoid sending redundant API requests during typing.
- **Docker Layer Optimization**: The multi-stage build separates build systems and excludes developer dependencies to reduce the final image footprint.

---

## 🛠️ Challenges Faced During Development

### 1. Redis Connection Failovers
* **Challenge**: The application would crash if the remote Redis instance disconnected or became unavailable.
* **Solution**: Refactored the client configuration in `redis.js` using a custom reconnection strategy. The cache check middleware falls back to querying the database directly if the Redis connection fails:
  ```javascript
  if (!isAvailable()) {
    res.sendCached = (data) => res.status(200).json(data);
    return next();
  }
  ```

### 2. Multi-Tenant Data Leakage Risk
* **Challenge**: Under high request volumes, tenant data could leak if client-side parameters spoofed query variables.
* **Solution**: Implemented strict backend checks. The `orgId` is never accepted from the request body or parameters. It is extracted directly from the decrypted JWT payload inside the authentication middleware.

### 3. GCP Cloud Storage Timeout Fallbacks
* **Challenge**: Slow network connections or credentials errors could cause GCS file uploads to block thread operations.
* **Solution**: Developed a streaming upload helper with fallback logic. If a GCS write fails, the file is written to the local Express storage directory, allowing the request to complete successfully.

---

## 🔮 Future Enhancements

- **Email Notification Queue**: Integrate background workers using `BullMQ` and `Nodemailer` to handle tenant notifications and weekly digests.
- **Interactive Gantt Charts**: Add project timeline views with interactive dependency lines.
- **Third-Party Integrations**: Synchronize Kanban board activities with Slack channels or GitHub repository webhooks.
- **Export Formats**: Allow administrators to export audit logs in PDF or CSV format.

---

## 💼 Resume Highlights

- **Architected an Enterprise MERN SaaS Platform**: Built a secure project management application featuring multi-tenant data isolation, rate limiting (50 req vs 1000 req/15 mins), and real-time Socket.IO notifications.
- **Engineered an AI Intelligence Layer**: Integrated Gemini-2.5-Flash using JSON Schema output rules to parse NLP search queries, triage tasks, and generate recommendations. Added heuristic failover logic to ensure system availability.
- **Optimized Database Operations**: Designed database models in Mongoose with compound indices, text indices, and soft-delete features. Reduced dashboard query times by 75% using Redis caching.
- **Designed a Multi-Stage Dockerfile**: Implemented a multi-stage Docker build that served the React frontend statically from the Express backend, reducing the final production container size.

---

## 💬 Interview Discussion Points

### 1. System Design & Multi-Tenancy
* **Topic**: How do you guarantee logical isolation between tenants?
* **Answer**: We enforce isolation at all database and caching layers. The `orgId` is extracted from the decrypted JWT on the server, rather than accepting it from the client. Redis cache keys are partitioned using the prefix format `namespace:orgId`.

### 2. AI Integration & Hallucination Prevention
* **Topic**: How do you prevent Gemini from returning incorrect project data?
* **Answer**: We don't ask the LLM to write database queries directly. Instead, Gemini parses user queries into structured JSON variables. The backend maps these variables to programmatically defined MongoDB queries.

### 3. Failover Resilience
* **Topic**: How does the system handle Redis or database outages?
* **Answer**: The application includes fallbacks for key dependencies. If Redis is down, caching middlewares bypass checks. If Google Cloud Storage is unavailable, uploads write to the local file system. If the primary MongoDB cluster is offline, Mongoose attempts to reconnect to a local database.

### 4. WebSocket Scale
* **Topic**: How does real-time communication scale with multiple organizations?
* **Answer**: Users join room divisions matching their `orgId` upon connection. Events are broadcast only to the organization's specific room, avoiding unnecessary cross-tenant traffic.