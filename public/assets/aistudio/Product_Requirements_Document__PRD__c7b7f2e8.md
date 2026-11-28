# Product Requirements Document (PRD)

**Product:** Design and Implementation of an Offline-Capable, AI-Powered Interactive Training Platform for IT Maintenance and Networking with an Integrated Student Management System

**Version:** 0.1 (Draft)  |  **Date:** November 13, 2026  |  **Status:** For review

**Owner:** \[Your name / institution\]  |  **Stakeholders:** Training center management, instructors, students, IT administrators, registrar/administration

## 1. Executive Summary

This document defines the requirements for a web-based training platform that teaches IT maintenance (hardware, operating systems, troubleshooting) and computer networking (LAN/WAN, IP addressing, routing, switching, security basics) through interactive simulations, virtual labs and an AI tutor. The platform includes an integrated Student Management System (SMS) covering enrolment, attendance, grading, certification and reporting, so that learning and administration live in one system.

The core idea: students learn by doing (virtual labs and guided troubleshooting scenarios), get instant personalised help from an AI assistant, and instructors and administrators get real-time visibility into progress without manual paperwork.

Beyond the learning core, the platform includes a public landing page that feeds online applications and certificate verification, video lessons with interactive quizzes, a placement test, career-readiness features (virtual internships, portfolio, employer access) and multi-channel notifications and payments.

The platform is offline-capable by design: a defined Offline Lab Pack, downloaded lessons and videos, and cached hints let students keep practising without internet, with progress synced automatically when the connection returns.

The platform is offline-capable by design: students can install it as an app, download courses, and run a core set of labs entirely without internet, with progress syncing automatically when a connection returns.

## 2. Background and Problem Statement

Traditional IT and networking training faces recurring problems:

- **Limited hands-on practice.** Physical labs are costly (routers, switches, PCs), limited in number and prone to damage, so students share equipment and get little practice time.
- **One-size-fits-all instruction.** Instructors cannot give each student individual feedback, so weaker students fall behind and stronger ones are not challenged.
- **Fragmented administration.** Enrolment, attendance, grades and certificates are often handled on paper or spreadsheets, causing errors, delays and poor reporting.
- **Limited access outside class hours.** Students cannot practise at home, and connectivity and device constraints make this harder.
- **No data-driven improvement.** Institutions lack analytics on where students struggle, which limits curriculum improvement.

## 3. Goals and Objectives

### 3.1 Product Goals

1. Provide hands-on, simulation-based practice in IT maintenance and networking, available 24/7.
2. Offer personalised, on-demand AI tutoring that explains concepts, hints at solutions and adapts to each learner.
3. Digitise the full student lifecycle (enrolment to certification) in one integrated system.
4. Give instructors and administrators real-time dashboards and reports.
5. Work reliably under constrained bandwidth and on low-to-mid range devices.

### 3.2 Success Metrics (targets to be validated)

| Metric | Target |
| --- | --- |
| Student course completion rate | ≥ 75% (vs. current baseline to be measured) |
| Average assessment score improvement vs. traditional cohort | +15% |
| Share of students completing ≥ 80% of assigned labs | ≥ 70% |
| AI tutor helpfulness rating (thumbs up) | ≥ 80% |
| Time to produce attendance/grade reports | Reduced from days to minutes |
| System availability during working hours | ≥ 99% |
| Page load time on a 3G-equivalent connection (core pages) | ≤ 5 seconds |
| Instructor admin time saved per week | ≥ 30% |
| Chatbot questions resolved without human handoff | ≥ 70% |
| Students with a linked guardian who logs in at least monthly | ≥ 50% |
| Labs fully usable offline / offline progress sync success | ≥ 5 labs at launch / ≥ 99% of offline attempts synced without loss |
| Offline Lab Pack labs completed without internet | 8 labs, with 100% of attempts synced after reconnection |

### 3.3 Non-Goals (Version 1)

- Full emulation of real vendor operating systems or proprietary IOS images.
- Online payment gateway integration beyond recording payments (can be a later phase).
- Native mobile apps (a responsive, installable web app is in scope).
- Live video classroom (integration with external tools may be considered later).

## 4. Target Users and Personas

| Persona | Description | Key needs |
| --- | --- | --- |
| **Student (Learner)** | Beginner to intermediate learner, often mobile-first, variable internet access | Clear learning path, hands-on labs, quick help, visible progress, certificate |
| **Instructor / Trainer** | Teaches classes, creates content, grades work | Easy content authoring, class progress view, automated grading, early-warning on struggling students |
| **Administrator / Registrar** | Manages enrolment, fees, classes, records | Fast registration, accurate records, reports, role control |
| **Institution Manager / Director** | Oversees programme quality | Dashboards, KPIs, exportable reports |
| **System Administrator** | Maintains the platform | Monitoring, backups, user and role management, security |
| **Guardian (Read-Only)** | Parent, guardian or sponsor of a student, with view-only access to that student's records | Attendance and grade visibility, fee balance, certificates, alerts when the student is absent or struggling, simple mobile access |

## 5. Scope Overview

The platform has seven main modules:

1. **Learning Management and Content** (courses, modules, lessons, quizzes, video lessons, placement test)
2. **Interactive Labs and Simulations** (network simulator, hardware troubleshooting simulator, virtual internship scenarios)
3. **AI Tutor and Intelligent Services** (chat assistant, adaptive recommendations, auto-feedback, mock oral exams)
4. **Student Management System (SMS)** (enrolment, attendance, grades, fees, certificates)
5. **Analytics, Reporting and Administration**
6. **Public Website and Admissions** (landing page, taster content, online application, certificate verification)
7. **Career, Community and Communication** (forum, portfolio, job board, notifications, payments, multi-centre support)

## 6. Functional Requirements

Priority key: **P0** = must have for launch, **P1** = should have, **P2** = nice to have.

### 6.1 User Accounts and Access Control

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-1.1 | Users can register/log in with email, phone number (one-time code), password or GitHub sign-in; admin can bulk-import students | P0 |
| FR-1.2 | Role-based access control (Student, Instructor, Admin, Manager, System Admin, Guardian) | P0 |
| FR-1.3 | Password reset, session timeout and optional two-factor authentication for staff | P0 / P1 |
| FR-1.4 | User profile with photo, contact details and learning preferences | P1 |
| FR-1.5 | Multi-language interface (at least English and French) | P1 |

### 6.2 Course and Content Management

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-2.1 | Instructors can create courses structured as course → module → lesson → activity | P0 |
| FR-2.2 | Support text, images, video, PDF, slides and embedded simulations in lessons | P0 |
| FR-2.3 | Pre-built curriculum covering: PC hardware and assembly, OS installation and configuration, troubleshooting methodology, networking fundamentals (OSI/TCP-IP), IP addressing and subnetting, switching and routing basics, Wi-Fi, network security basics, cabling and tools | P0 |
| FR-2.4 | Learning paths with prerequisites and recommended sequences (e.g., IT Support Technician, Network Technician) | P1 |
| FR-2.5 | Quizzes: multiple choice, true/false, drag-and-drop, matching, fill-in-the-blank, with randomised question banks | P0 |
| FR-2.6 | Content versioning and draft/publish workflow | P1 |
| FR-2.7 | Downloadable content for offline use | P1 |
| FR-2.8 | Course player: one learner view with a lesson outline sidebar, progress bar, next/previous navigation and resume from the last position | P0 |
| FR-2.9 | The player plays video, text, PDF/slides, quizzes and embedded labs in one continuous flow, with completion rules (e.g., watch at least 90%, pass quiz) | P0 |
| FR-2.10 | Embedded "Ask AI tutor" panel inside the player that knows the current lesson (links to FR-4.1) | P0 |
| FR-2.11 | Personal notes, bookmarks and in-course search; playback speed and captions (links to FR-8.1) | P1 |
| FR-2.12 | Mobile-friendly player with low-data mode and offline resume that syncs progress when back online (links to FR-8.3) | P1 |

### 6.3 Interactive Labs and Simulations

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-3.1 | **Network simulator:** drag-and-drop topology builder with PCs, switches, routers, access points and cables | P0 |
| FR-3.2 | Simulated device command-line interface supporting a defined command subset (ping, ipconfig/ifconfig, traceroute, basic switch/router configuration, VLAN and static routing basics) | P0 |
| FR-3.3 | **Hardware troubleshooting simulator:** virtual PC with components (RAM, disk, PSU, CPU, motherboard) where students diagnose and repair faults (e.g., no POST, beep codes, failing drive) | P0 |
| FR-3.4 | Guided labs with step-by-step objectives and automatic checking of results | P0 |
| FR-3.5 | Scenario-based troubleshooting challenges with injected faults and randomised variants | P1 |
| FR-3.6 | Instructor lab builder to create custom labs and define auto-grading checks | P1 |
| FR-3.7 | Save and resume lab state; reset lab to initial state | P0 |
| FR-3.8 | Optional lab timer and exam mode (no hints, restricted AI) | P1 |
| FR-3.9 | Software virtualisation labs (VM-based OS install practice) via a cloud or on-premise sandbox | P2 |
| FR-3.10 | Lab workspace layout: objectives panel, topology canvas or virtual PC, terminal console and a live objectives checklist in one screen | P0 |
| FR-3.11 | Real-time objective checking with pass/fail feedback, score per lab and full attempt history | P0 |
| FR-3.12 | Labs launch from the course player, a video or a ticket, and report results back to course progress and the skills matrix (FR-6.9) | P0 |
| FR-3.13 | Workspace tools: device palette, cable types, command history, undo/redo, zoom and screenshot export | P1 |
| FR-3.14 | Lab modes: guided, challenge and exam, with different hint and AI access levels | P1 |
| FR-3.15 | Offline Lab Pack: a defined set of core labs (at least 5 network and 3 hardware labs) that run fully in the browser with no internet after a one-time download | P0 |
| FR-3.16 | Simulation engine, lab content and instructions cached locally (service worker plus local database); each lab shows an "available offline" badge, and a download manager shows storage size with a remove option | P0 |
| FR-3.17 | Offline attempts, scores and command history are saved locally and synced automatically when the connection returns, with a visible sync status and safe conflict handling (history preserved, no lost attempts) | P0 |
| FR-3.18 | Objective checking runs locally offline; results show "pending sync" until verified by the server, which holds the official grade | P0 |
| FR-3.19 | Each offline lab bundles a pre-written hint ladder and troubleshooting guide that replace the AI tutor when offline (see FR-4.17) | P0 |
| FR-3.20 | Supervised offline exam mode: signed exam package, tamper-resistant local timer, encrypted results uploaded later | P2 |
| FR-3.21 | Optional classroom server mode: a low-cost local server on the school network serves content, labs and sync to student devices without internet | P2 |

### 6.4 AI Tutor and Intelligent Services

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-4.1 | Conversational AI tutor available in every lesson and lab, answering questions on IT and networking in context of the current activity | P0 |
| FR-4.2 | **Hint ladder:** the tutor gives progressive hints (concept reminder → direction → near-solution) rather than the full answer immediately, with instructor-configurable limits | P0 |
| FR-4.3 | Tutor can read lab state (topology, configs, command history) to diagnose student mistakes and explain errors | P0 |
| FR-4.4 | Answers grounded in the platform's approved course content (retrieval-augmented generation) to reduce incorrect information; cite the lesson used | P0 |
| FR-4.5 | Adaptive recommendations: suggest next lessons, remedial material and practice based on quiz and lab performance | P1 |
| FR-4.6 | Automatic generation of practice questions and quizzes from course content, subject to instructor review before publishing | P1 |
| FR-4.7 | AI-assisted feedback on written answers and lab reports, with instructor override | P1 |
| FR-4.8 | Early-warning model flagging students at risk (low engagement, missed attendance, falling scores) | P1 |
| FR-4.9 | Instructor assistant: draft lesson outlines, rubrics and quiz items | P2 |
| FR-4.10 | Voice input/output and multilingual tutor responses (English/French) | P2 |
| FR-4.11 | Safety guardrails: refuse requests for malicious hacking of real systems, flag academic dishonesty, and keep conversations within educational scope | P0 |
| FR-4.12 | All AI interactions logged (with privacy controls) and rate-limited per user | P0 |
| FR-4.13 | Live chatbot widget on every page, public and logged-in, giving instant AI answers | P0 |
| FR-4.14 | Two modes: visitors and applicants (admissions, fees, courses, from approved FAQ content) and logged-in students (course and lab help, schedule, own grades and attendance after identity check) | P0 |
| FR-4.15 | Handoff to a human staff member in office hours with the chat transcript; offline message capture outside hours | P1 |
| FR-4.16 | Chat history saved per logged-in user; visitor lead capture (name, contact) feeds admissions in the SMS; English and French; rate limits and no exposure of other users' data | P0 |
| FR-4.17 | Graceful AI fallback: when offline or the AI service is unreachable, the tutor and chatbot switch to cached FAQ, lesson search and bundled hints, and tell the user that full AI help returns online | P0 |
| FR-4.18 | Questions asked offline are queued and answered by the AI when the connection returns | P1 |
| FR-4.19 | Optional small on-device language model for basic Q&A on supported devices | P2 |

### 6.5 Student Management System (SMS)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-5.1 | **Enrolment and admissions:** online application, document upload, approval workflow, student ID generation | P0 |
| FR-5.2 | Student records: personal data, guardian/emergency contact, academic history, status (active, suspended, graduated, withdrawn) | P0 |
| FR-5.3 | Class and cohort management: create classes, assign instructors, set schedules and capacity | P0 |
| FR-5.4 | **Attendance:** instructors mark attendance per session (manual, QR code or check-in); automatic absence alerts to students/guardians | P0 |
| FR-5.5 | **Gradebook:** configurable weighting (quizzes, labs, exams, projects); automatic grade calculation; grade publishing | P0 |
| FR-5.6 | Timetable and calendar with notifications for sessions, deadlines and exams | P1 |
| FR-5.7 | **Fees and payments:** fee structures, record payments and balances, receipts, outstanding-balance reports | P1 |
| FR-5.8 | **Certification:** auto-issue digital certificates on completion with unique ID and QR verification page | P0 |
| FR-5.9 | Transcripts and report cards (PDF export) | P0 |
| FR-5.10 | Announcements, messaging between instructors and students, and email/SMS notifications | P1 |
| FR-5.11 | Parent/guardian read-only portal (optional per institution) | P2 |
| FR-5.12 | Data import/export (CSV/Excel) for migration from existing spreadsheets | P0 |
| FR-5.13 | Offline-capable SMS actions: attendance marking, grade entry and application forms work without internet, are queued locally and sync automatically with visible status and conflict warnings | P0 |

### 6.6 Analytics, Reporting and Administration

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-6.1 | Student dashboard: progress, upcoming deadlines, badges, grades, recommended next steps | P0 |
| FR-6.2 | Instructor dashboard: class progress, lab completion, common errors, at-risk students | P0 |
| FR-6.3 | Admin/manager dashboard: enrolment numbers, attendance rates, pass rates, revenue and outstanding fees | P0 |
| FR-6.4 | Exportable reports (PDF, Excel/CSV), scheduled reports by email | P1 |
| FR-6.5 | Curriculum analytics: identify questions and labs with highest failure rates | P1 |
| FR-6.6 | Audit log of sensitive actions (grade changes, record edits, role changes) | P0 |
| FR-6.7 | Gamification: badges, points, streaks and leaderboards (opt-in) | P2 |
| FR-6.8 | Progress & Skills page: completion by course, lesson, quiz and lab, time spent, streak and upcoming deadlines | P0 |
| FR-6.9 | Skills matrix: competencies (hardware diagnosis, OS setup, IP addressing, subnetting, switching, routing, troubleshooting, security basics) scored from quiz and lab evidence on levels Beginner, Intermediate and Advanced | P0 |
| FR-6.10 | Skill-gap view recommending the lessons and labs that raise the weakest skills (feeds FR-4.5) | P1 |
| FR-6.11 | Verified skill badges that appear on certificates and the portfolio (links to FR-5.8 and FR-10.2) | P1 |
| FR-6.12 | Instructor and manager skills heatmap per class and cohort | P1 |

### 6.7 Landing Page and Public Website

The public site converts visitors into applicants and gives employers a way to verify certificates. It feeds the SMS admissions workflow directly.

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-7.1 | Responsive landing page with programme overview, course catalogue, fees, instructor profiles, testimonials, FAQ and a prominent "Apply / Enrol now" call to action | P0 |
| FR-7.2 | "Apply now" form that creates an application record in the SMS (links to FR-5.1) and sends a confirmation | P0 |
| FR-7.3 | Free taster: one sample lesson, a mini network lab and a short AI tutor demo, available without registration (rate-limited) | P1 |
| FR-7.4 | Public certificate verification page: lookup by certificate ID or QR code shows holder name, course, date and validity (links to FR-5.8) | P0 |
| FR-7.5 | Contact options: contact form, WhatsApp click-to-chat and phone/email details | P1 |
| FR-7.6 | Lightweight, SEO-friendly pages (target page weight under 1 MB) with English and French versions | P1 |
| FR-7.7 | Admin-editable content (banners, testimonials, FAQ, course cards) without developer help | P1 |
| FR-7.8 | Live chatbot on the landing page answering admissions, fee and course questions and capturing leads (links to FR-4.13 to FR-4.16) | P0 |

### 6.8 Video Learning

Video lessons are a core content format alongside text and labs. They must stay usable on weak connections.

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-8.1 | Short video lessons (target 5 to 10 minutes) with chapter markers, playback speed control and closed captions | P0 |
| FR-8.2 | **Interactive video:** quiz questions appear at set timestamps, and a "Try it now" button opens the matching lab (links to FR-3.4) | P0 |
| FR-8.3 | Adaptive streaming with a selectable low-data mode (audio plus slides, or low resolution) | P0 |
| FR-8.4 | Downloadable videos for offline viewing in the PWA (extends FR-2.7) | P1 |
| FR-8.5 | Auto-generated, searchable transcripts; the AI tutor uses them as grounding content and links answers to the exact video timestamp (extends FR-4.4) | P1 |
| FR-8.6 | Instructor tools: upload, trim, add chapters and timestamped quizzes, and attach recorded live sessions | P1 |
| FR-8.7 | Video analytics: watch time, drop-off points and quiz results per video, shown to instructors (feeds FR-6.5) | P1 |

### 6.9 Learning Experience Enhancements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-9.1 | **Placement test:** short adaptive assessment on first login that assigns a level and a recommended learning path (links to FR-2.4) | P0 |
| FR-9.2 | Certification-prep tracks (A+, Network+ and CCNA-fundamentals style) with timed mock exams, using original content | P1 |
| FR-9.3 | Capstone projects (e.g., design and troubleshoot a small office network) graded with an instructor rubric plus AI-assisted feedback (extends FR-4.7) | P1 |
| FR-9.4 | Discussion forum / Q&A board per course, with instructor moderation and the option for the AI tutor to suggest related threads | P1 |
| FR-9.5 | Study groups and peer review of lab reports and capstones | P2 |
| FR-9.6 | Gamification: badges, streaks and opt-in leaderboards (extends FR-6.7) | P2 |
| FR-9.7 | **Mock oral exam:** AI interviews the student on a chosen topic, scores the answers against a rubric and gives feedback; instructor can review transcripts | P2 |
| FR-9.8 | **Instructor copilot:** weekly AI summary of class weaknesses, common lab errors and suggested remedial activities (extends FR-4.9) | P2 |

### 6.10 Career and Practical Experience

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-10.1 | **Virtual internship scenarios:** simulated help-desk tickets in a ticketing-style interface, each linked to a hardware or network lab and graded | P1 |
| FR-10.2 | Digital portfolio: students showcase completed labs, capstones, badges and certificates, with an optional public shareable link | P1 |
| FR-10.3 | CV builder and interview preparation with the AI assistant | P2 |
| FR-10.4 | Job board and employer partnerships: employers post openings and can verify certificates; students opt in to share their portfolio | P2 |
| FR-10.5 | Alumni module: graduate directory, newsletters and continuing-education offers | P2 |

### 6.11 Communication, Payments and Multi-Centre Support

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-11.1 | Notification service over email, SMS and WhatsApp (where available) for absences, deadlines, results and announcements, with per-user channel preferences (extends FR-5.10) | P0 |
| FR-11.2 | Mobile-money payment integration with automatic receipts and reconciliation against student balances (extends FR-5.7) | P1 |
| FR-11.3 | Instalment plans for fees, with due-date reminders and automatic status updates | P1 |
| FR-11.4 | Guardian portal with read-only access to attendance, grades and fee balance (extends FR-5.11) | P2 |
| FR-11.5 | Multi-centre support: separate branches with their own classes, staff and reports, plus consolidated reporting for management | P2 |

### 6.12 Guardian Portal (Read-Only)

The Guardian persona gets a dedicated, view-only dashboard at `/guardian`. It expands and replaces the earlier placeholders FR-5.11 and FR-11.4, and guardians can never edit student data.

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-12.1 | Guardian role with read-only access, limited to the linked student(s); access to the `/guardian` dashboard only | P1 |
| FR-12.2 | Linking a guardian to a student through an admin-approved invitation code or verification step; one guardian can link several children, with a child switcher | P1 |
| FR-12.3 | **Child attendance record:** per-session and monthly attendance, absence reasons, attendance rate and trend | P1 |
| FR-12.4 | **Lab and quiz grades:** scores per lab, quiz and exam, course averages and instructor comments on published results | P1 |
| FR-12.5 | **Download child certificates**, report cards and transcripts as PDF (links to FR-5.8 and FR-5.9) | P1 |
| FR-12.6 | Progress and skills summary: course completion, skills matrix level and recent badges (links to FR-6.8 and FR-6.9) | P1 |
| FR-12.7 | Fees view: balance, instalment schedule, payment history, receipts download and a link to pay by mobile money (links to FR-11.2 and FR-11.3) | P1 |
| FR-12.8 | Timetable and calendar of classes, exams and deadlines, with upcoming-event reminders | P1 |
| FR-12.9 | Alerts to the guardian by email, SMS or WhatsApp for absences, low grades, at-risk status, new results and unpaid fees, with channel preferences (links to FR-11.1 and FR-4.8) | P1 |
| FR-12.10 | Announcements from the institution and one-way or moderated messaging to instructors and admin; request a meeting | P2 |
| FR-12.11 | Privacy controls: for adult students (18 or older) the guardian sees data only with the student's consent; the institution can restrict which sections guardians see | P0 |
| FR-12.12 | Student AI tutor and chatbot conversations are never shown to guardians; only aggregate progress is shared | P0 |
| FR-12.13 | English and French interface, low-bandwidth mobile layout, and the live chatbot in visitor mode for fee and school questions (links to FR-4.14) | P1 |
| FR-12.14 | Audit log of guardian logins and downloads; guardian account recovery handled by admin | P1 |

### 6.13 Role Management (RBAC)

Roles and permissions are defined by the development team in code and Firestore Security Rules and change only through a reviewed deployment. Assigning roles to people is done in the app by authorised staff, always through trusted Cloud Functions and never by writing directly from the browser. This section extends FR-1.2 and FR-6.6.

**Who can assign or change roles**

| Action | Who can do it | How it is done |
| --- | --- | --- |
| Create or change Student and Guardian accounts and roles | Admin / Registrar | Cloud Function checks the caller is an Admin, then sets the role |
| Create or change Instructor, Admin, Manager and System Admin roles | System Admin only | Cloud Function checks the caller is a System Admin, then sets the role |
| Link a guardian to a student | Admin / Registrar | Cloud Function creates the link and grants the guardian read access to that student |
| Suspend or restore an account | Admin for students and guardians; System Admin for staff | Cloud Function disables or enables the account |
| Permanently delete an account | System Admin only | Cloud Function with the Admin SDK, written to the audit log |

**Requirements**

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-13.1 | The roles Student, Instructor, Admin, Manager, Guardian and System Admin and their permissions are defined in code and Security Rules, not editable from the app | P0 |
| FR-13.2 | **Role change flow:** the admin screen calls a Cloud Function; the function verifies the caller's role from the sign-in token, checks the change is allowed for that role, sets the role as a custom claim with the Admin SDK, updates the user record, and writes an audit entry | P0 |
| FR-13.3 | Clients can never write role claims, role fields or guardian links directly; Security Rules reject such writes | P0 |
| FR-13.4 | No one can change their own role, and an Admin cannot create or promote another Admin or a System Admin | P0 |
| FR-13.5 | The platform must always keep at least two active System Admins; removing or suspending the last two is blocked | P0 |
| FR-13.6 | A role change takes effect after the user's next token refresh; the user is signed out of other sessions when their role is reduced or their account is suspended | P0 |
| FR-13.7 | **Audit log:** every role assignment, change, suspension, guardian link and permanent deletion is recorded with the actor, target user, old and new role, time, and reason | P0 |
| FR-13.8 | The audit log is append-only: written only by Cloud Functions, readable by System Admin (and by Managers in read-only mode), and cannot be edited or deleted from the app | P0 |
| FR-13.9 | The System Admin can search and filter the audit log by user, action and date, and export it | P1 |
| FR-13.10 | Alerts to System Admins on sensitive events, such as a new Admin role, repeated failed role changes or a mass deletion | P1 |
| FR-13.11 | Temporary role grants that expire automatically (for example, a substitute instructor for one term) | P2 |
| FR-13.12 | Role changes made while the admin is offline are not queued; they require a live connection so they can be verified | P0 |

### 6.13 Offline-First Mode and Lab Fallback

Learning must continue when the internet drops. A defined set of labs and lessons works with no connection at all, and everything else degrades gracefully. This extends FR-2.7, FR-8.4 and the connectivity requirements in section 7.2.

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-13.1 | Installable offline-capable PWA that caches the interface, enrolled courses, quizzes and the student's progress for use without internet | P0 |
| FR-13.2 | **Offline lab pack:** at least 5 labs run fully offline, for example IP addressing and subnetting, cabling and ping basics, basic switch configuration, hardware component identification and a PC "no POST" troubleshooting scenario | P0 |
| FR-13.3 | The simulation engine runs entirely on the device; lab definitions, objective checks and hints are bundled with the lab pack and need no server calls | P0 |
| FR-13.4 | Offline hint ladder: pre-written, rule-based hints per lab replace the AI tutor when offline; the tutor panel shows "reconnect to chat with the AI tutor" | P0 |
| FR-13.5 | Offline status indicator, plus a marker on every lesson, video and lab showing whether it is available offline | P0 |
| FR-13.6 | Attempts, quiz answers, notes and progress are stored locally and queued; they sync automatically when online, with conflict handling so no submission is lost | P0 |
| FR-13.7 | Download manager: choose courses, low-resolution videos, quizzes and lab packs; shows storage used, updates on Wi-Fi and lets the student delete packs | P1 |
| FR-13.8 | Offline quizzes and practice labs are graded locally; official exams and graded labs require a connection, or sync as "pending verification" if the instructor allows | P1 |
| FR-13.9 | Offline security: encrypted local storage, offline access valid for a limited window (default 14 days), data cleared on logout, signed lab results with timestamp and device ID | P1 |
| FR-13.10 | Instructor view of offline activity after sync, and the ability to mark which labs are included in the offline pack | P1 |
| FR-13.11 | Optional classroom LAN mode: a local server or PC in the training centre serves content and collects results, syncing to the cloud when internet returns | P2 |

**Targets:** an offline pack for one course stays under 200 MB with low-resolution video excluded by default; the first offline lab opens in under 3 seconds on a mid-range Android phone; and a student can complete an offline lab with airplane mode on, then see the result on the dashboard after reconnecting.

## 7. Non-Functional Requirements

### 7.1 Performance and Scalability

- Support at least 500 concurrent users at launch, scalable to 5,000 through horizontal scaling.
- Simulator interactions respond in under 300 ms locally; AI tutor first response within 5 seconds under normal load.
- Simulations run client-side in the browser wherever possible to reduce server load and bandwidth.

### 7.2 Connectivity and Device Constraints

- Installable Progressive Web App (PWA) with offline access to downloaded lessons, quizzes and core simulators; sync when connection returns.
- Lightweight pages and compressed media; adaptive video quality; text-first fallbacks.
- Works on mid-range Android phones, low-spec laptops and current versions of Chrome, Firefox, Edge and Safari.

**Offline-first lab fallback:**

- The Offline Lab Pack must be fully usable with no internet after one download, including lab content, the simulation engine and hints.
- Assessment data stored locally is encrypted; storage use is shown to the user, with a target under 150 MB for the whole pack.
- Background sync retries automatically, a clear online/offline indicator is shown, and no work is lost if the browser closes mid-lab.
- Offline mode is tested on mobile phones and low-spec laptops with 2 GB of RAM.
- Cached content is version-checked when online so students never complete graded work on outdated labs.

**Offline capability by feature.** Offline support is a design priority for most features. Levels: **Full** works with no connection; **Cached** shows the last synced data; **Queued** saves actions and sends them on reconnect; **Online only** needs a connection.

| Feature | Offline level | Priority | What works offline |
| --- | --- | --- | --- |
| Course player (text, slides, quizzes) | Full | P0 | Downloaded courses; quiz answers saved locally and synced |
| Video lessons | Full for downloaded videos | P0 | Low-data version; progress and timestamped quiz answers queued |
| Interactive network labs (Offline Lab Pack) | Full | P0 | Simulator, objectives, local checking, bundled hints |
| Hardware troubleshooting labs | Full | P0 | Complete fault scenarios and local scoring |
| Progress and Skills page | Cached and Queued | P0 | Last synced view, with local updates after each activity |
| Student dashboard and grades | Cached | P0 | Last synced grades; official grades confirmed on sync |
| Instructor attendance marking | Queued | P0 | Mark attendance in class without internet; synced later |
| Instructor gradebook entry | Queued | P1 | Edits saved locally; conflicts flagged for review |
| Applications and enrolment forms | Queued | P1 | Form saved and submitted when connected |
| Notes, bookmarks and forum drafts | Full and Queued | P1 | Saved locally; posts sent on reconnect |
| AI tutor and chatbot | Cached and Queued | P0 | Cached FAQ, lesson search, bundled hints; questions queued |
| Certificates | Cached | P1 | Downloaded certificates viewable; issuing needs a connection |
| Guardian dashboard | Cached | P1 | Last synced attendance, grades and certificates |
| Landing page | Cached | P1 | Cached pages and taster content |
| Payments, certificate verification, admin reports | Online only | P1 | Last report and receipts remain viewable from cache |

### 7.3 Security and Privacy

- HTTPS everywhere, encrypted data at rest, hashed passwords, protection against OWASP Top 10 risks.
- Role-based permissions and least privilege; full audit trail for record changes.
- Student data protection compliant with applicable local data-protection law and institutional policy; minimal collection of personal data; consent for AI data processing.
- AI prompts must not include unnecessary personal data; AI provider data-retention terms reviewed; ability to disable AI features per institution.
- Simulations must be fully sandboxed: no access to real networks or systems from labs.

### 7.4 Reliability and Backup

- Target availability ≥ 99% during working hours; automated daily backups with tested restore (RPO ≤ 24h, RTO ≤ 4h).
- Graceful degradation: if the AI service is unavailable, core learning, labs and SMS continue to work.

### 7.5 Usability and Accessibility

- Clean, mobile-responsive UI; onboarding walkthrough for first-time users.
- Follow WCAG 2.1 AA where practical (contrast, keyboard navigation, alt text, captions).
- Plain, simple language and multilingual support.

### 7.6 Maintainability

- Modular architecture with documented APIs, automated tests and CI/CD pipeline.
- Configuration-driven curriculum so new courses do not require code changes.

### 7.7 Data Retention and Minors' Data

- Define retention periods for student records, chat logs, lab attempts and video watch data, with automatic deletion or anonymisation afterwards.
- Obtain guardian consent for students under 18 before collecting optional data or enabling public portfolio sharing.
- Provide a student/guardian data export and deletion request process handled within a defined time (e.g., 30 days).
- Keep AI chat logs separate from the SMS, with access limited to authorised staff and used only for safety review and quality improvement.

## 8. Proposed System Architecture

**Style:** Modular web application with a REST/GraphQL API backend, a responsive PWA frontend and a separate AI service layer.

| Layer | Proposed components |
| --- | --- |
| Frontend | React-based PWA (Next.js or Vite) with Tailwind CSS; React Flow for the network topology editor; xterm.js for the lab terminal; Workbox service worker for offline caching |
| Authentication | Firebase Authentication: email and password, phone number with one-time code, and **GitHub sign-in** (OAuth); roles (Student, Instructor, Admin, Manager, System Admin, Guardian) set as custom claims; email verification; Firebase App Check against abuse |
| Database | Cloud Firestore with offline persistence enabled (local cache that syncs automatically); collections for users, courses, enrolments, attendance, grades, lab attempts and guardian links; Firestore Security Rules enforce role and ownership access |
| Backend logic | Cloud Functions for Firebase (TypeScript): official grade calculation, certificate issuing, sync validation, notification triggers, scheduled alerts and reports, payment webhooks, and the secure proxy to the AI service |
| Simulation engine | TypeScript engine running in Web Workers entirely in the browser (ARP, ICMP, IP routing, VLANs, basic DHCP/DNS) plus rules-based hardware fault simulation; lab packs cached for offline use, attempts saved to the local Firestore cache and synced later |
| AI service | LLM API called only from Cloud Functions (keys in Secret Manager), retrieval over course content using Firestore vector search, prompt guardrails, rate limits and usage logging; cached FAQ and bundled hints as the offline fallback; at-risk prediction added later through scheduled jobs or BigQuery ML |
| Storage and media | Cloud Storage for Firebase for videos, PDFs, certificates and offline packs; adaptive HLS video via a transcoding job or a managed video service; Firebase Hosting CDN for the app and public pages |
| Notifications | Firebase Cloud Messaging for push; email through a Firebase email extension or provider; SMS and WhatsApp through a gateway called from Cloud Functions |
| Reporting and analytics | Firebase Analytics plus Firestore-to-BigQuery export for dashboards, cohort and skills reports, optionally shown in Looker Studio |
| Infrastructure and operations | Firebase Hosting, Firebase Emulator Suite for local testing, GitHub Actions for CI/CD, Crashlytics and Performance Monitoring, scheduled Firestore exports as backups |
| Integrations | Mobile-money or payment provider through Cloud Functions webhooks, email/SMS/WhatsApp gateway, optional LTI/SSO |

**Key design decisions to confirm:** cloud vs. on-premise hosting; choice of LLM provider or self-hosted model (cost, privacy, connectivity); build custom simulator vs. embed or extend an open-source one.

**Additional components for the new features:** video hosting and adaptive streaming (with CDN or edge caching) and a transcription service; a notification gateway for email, SMS and WhatsApp; a separately cached public website for the landing page and certificate verification; an employer/portfolio sharing layer with privacy controls.

**Offline components:** a service worker and local database (IndexedDB) for cached content and attempts; the simulation engine compiled to run entirely in the browser; a sync queue with retry and conflict handling; an offline download manager; and, as an option, a classroom server on the school network.

**Firebase design notes:**

- Firestore is a NoSQL document database, so the data model is built around the screens (for example, one attendance document per class session, and grade summaries stored on the student) rather than relational joins.
- Official grades, certificates and sync validation are written only by Cloud Functions, never directly by the client, and Security Rules block clients from editing grades or attendance records they do not own.
- Guardian access uses custom claims plus a guardian-to-student link document, so a guardian can read only linked students.
- Offline cache size is raised above the default so downloaded lab packs and course data are not evicted; heavy files (video, packs) are cached by the service worker instead.
- Costs are controlled by reading fewer, larger documents, paginating lists and using BigQuery for reports instead of scanning collections.
- Trade-offs to accept: dependence on Google's platform, limited relational queries, and a need to test Security Rules carefully.

## 9. Key Data Entities

User, Role, Student, Guardian, Instructor, Programme, Course, Module, Lesson, Activity, Quiz, Question, Lab, LabAttempt, Simulation State, Class/Cohort, Enrolment, Attendance Record, Assessment, Grade, Fee, Payment, Certificate, Notification, AI Conversation, Audit Log, Application, Video, Transcript, Placement Result, Forum Thread, Portfolio, Capstone Submission, Support Ticket (virtual internship), Skill, Skill Score, Note/Bookmark, Chat Session, Chat Handoff, Employer, Job Posting, Branch/Centre.

## 10. Key User Flows

1. **Student onboarding:** apply → admin approves → account created → welcome and placement quiz → personalised learning path.
2. **Learning loop:** open lesson → read/watch → try lab → get stuck → ask AI tutor (hint ladder) → complete lab → auto-graded → progress updated.
3. **Instructor workflow:** create course → build lab and auto-check rules → assign to class → monitor dashboard → intervene with flagged students → publish grades.
4. **Administration:** register class → mark attendance → compute final grades → issue certificates → generate reports.

## 11. Assumptions and Constraints

- Initial users are students of one training institution, with potential expansion to multiple centres.
- Internet quality is variable; offline-capable design is therefore important.
- Budget and team size are limited; the MVP must prioritise P0 items.
- AI usage costs must be controlled through rate limits, caching and grounded retrieval.
- Curriculum content may need to be aligned to recognised certifications (e.g., CompTIA A+/Network+, Cisco CCNA fundamentals) but will use original material to avoid licensing issues.

**Content production:** the platform is only as strong as its content. The plan assumes a named content owner, a review step by an instructor before any AI-generated quiz, transcript or lesson goes live, and a target of at least 20 video lessons, 15 network labs and 8 hardware labs for launch.

## 12. Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| AI gives incorrect technical answers | Students learn wrong information | Ground answers in approved content, cite sources, instructor review, feedback button |
| Over-reliance on AI reduces learning | Weak skills | Hint ladder, exam mode, limits on hints, reflective prompts |
| Simulator is too limited or inaccurate | Poor skill transfer | Define clear command scope; validate with instructors; pair with real-lab sessions |
| Poor connectivity | Low adoption | PWA, offline mode, client-side simulation, lightweight assets |
| Data privacy breach | Legal and trust damage | Encryption, access control, audit logs, minimal data, security testing |
| High AI running costs | Unsustainable | Rate limits, caching, smaller models for simple tasks, usage monitoring |
| Scope creep | Delays | Strict MVP, change-control process |
| Staff resistance to change | Low usage | Training, phased rollout, involve instructors in design |
| Video and notification costs and bandwidth (streaming, SMS/WhatsApp fees) | High running costs and poor playback on weak connections | Short videos, low-data mode, CDN caching, offline downloads, notification budgets and preference controls |
| Public pages and employer sharing expose student data | Privacy breach and loss of trust | Opt-in sharing, minimal data on verification pages, abuse and bot protection, regular privacy review |
| Offline sync conflicts, lost attempts or outdated cached labs | Wrong grades and student frustration | Server-held official grades, "pending sync" status, preserved attempt history, version checks and thorough offline testing |

## 13. Release Plan

| Phase | Duration (est.) | Deliverables |
| --- | --- | --- |
| **Phase 0: Discovery** | 3–4 weeks | Requirements validation, interviews, curriculum mapping, tech decisions, UI wireframes |
| **Phase 1: MVP** | 16–24 weeks (consider splitting into MVP 1 and MVP 2) | Accounts and roles, SMS core (enrolment, attendance, grades, certificates), course and quiz engine, basic network simulator and 2–3 hardware labs, AI tutor (grounded Q&A + hints), student/instructor dashboards, course player, lab workspace with live objective checking, Progress & Skills page, live chatbot, landing page with online application, video lessons with interactive quizzes, placement test, email/SMS/WhatsApp notifications, public certificate verification, offline-capable PWA with a pack of 5 offline labs |
| **Phase 2: Pilot** | 6–8 weeks | Pilot with one or two classes, feedback collection, bug fixing, performance tuning |
| **Phase 3: Expansion** | 12 weeks | Fees module, adaptive recommendations, at-risk prediction, lab builder, full offline sync and downloadable course packs, reports, certification-prep tracks, capstone projects, discussion forum, virtual internships, digital portfolio, mobile-money payments and instalment plans, guardian dashboard |
| **Phase 4: Scale** | Ongoing | More courses, multi-institution support, gamification, voice and additional languages, job board and employer partnerships, alumni module, mock oral exams, instructor copilot |

## 14. Acceptance Criteria for MVP

- All P0 functional requirements implemented and passing test cases.
- A student can complete a full course (lessons, quizzes, at least 5 network labs and 3 hardware labs) and receive a verifiable certificate.
- An instructor can create a class, mark attendance, view progress and publish grades without admin help.
- AI tutor answers a test set of at least 100 course questions with ≥ 90% accuracy as judged by instructors.
- Security review passed with no critical or high-severity open issues.
- Pilot users rate usability ≥ 4/5 on average.
- The landing page is live, and an applicant can apply online and see the application appear in the SMS.
- A student can watch a video lesson with timestamped quizzes, open its linked lab, and complete the placement test that assigns a learning path.
- A certificate can be verified publicly by ID or QR code.
- Email/SMS/WhatsApp notifications are delivered for absences, deadlines and results, respecting user preferences.
- With the network disconnected, a student can complete every lab in the Offline Lab Pack, and the attempts sync correctly when connectivity returns with no lost results.
- The chatbot resolves at least 70% of a 100-question test set without human handoff, and a guardian can see only the data of linked students (verified by a security test).

## 15. Testing and Evaluation Plan

- Unit, integration and end-to-end automated tests; load testing for 500+ concurrent users.
- Usability testing with real students and instructors.
- AI evaluation: accuracy test set, hint-quality review, guardrail and prompt-injection testing.
- Learning-impact study: compare pilot cohort against previous cohort on scores and completion.
- User acceptance testing (UAT) with administrators on SMS workflows.

## 16. Open Questions

1. Which certifications or national curricula must the content align to?
2. Hosting: cloud, local server, or hybrid? What is the available budget?
3. Which LLM provider or model will be used, and are there data-residency rules?
4. How many students, instructors and centres are expected in year one?
5. Which payment and messaging providers must be integrated (e.g., mobile money, SMS)?
6. Is French-language content and interface required from day one?
7. Are there existing student records to migrate, and in what format?
8. Who will produce the video lessons, and how many hours of video are planned for the first courses?
9. Is WhatsApp Business API access available, and what is the monthly notification budget?
10. Should employer access and the job board be public or invitation-only?
11. Who reviews AI-generated quizzes and video scripts, and how much instructor time is available for it?
12. What is the fee model for students (per course, per term or subscription), and should the platform be sold to other training centres?

## 17. Glossary

**PRD:** Product Requirements Document. **SMS:** Student Management System. **LMS:** Learning Management System. **PWA:** Progressive Web App. **RAG:** Retrieval-Augmented Generation. **RBAC:** Role-Based Access Control. **RPO/RTO:** Recovery Point/Time Objective. **LTI:** Learning Tools Interoperability.
