import React, { createContext, useContext, useState } from 'react';

export type Language = 'en' | 'fr';

interface Translations {
  [key: string]: {
    en: string;
    fr: string;
  };
}

export const translations: Translations = {
  // Navigation
  'nav.home': { en: 'Home', fr: 'Accueil' },
  'nav.courses': { en: 'Courses', fr: 'Formations' },
  'nav.labs': { en: 'Sandbox Labs', fr: 'Laboratoires Virtuels' },
  'nav.hardware3d': { en: '3D Hardware Lab', fr: 'Labo Matériel 3D' },
  'nav.studio': { en: 'Studio', fr: 'Studio' },
  'nav.freePass': { en: 'Free Pass', fr: 'Accès Libre' },
  'nav.verify': { en: 'Verify Certificate', fr: 'Vérifier Certificat' },
  'nav.business': { en: 'For Enterprise', fr: 'Pour Entreprises' },
  'nav.login': { en: 'Log in', fr: 'Connexion' },
  'nav.signup': { en: 'Get Started', fr: 'Commencer' },
  'nav.logout': { en: 'Sign Out', fr: 'Déconnexion' },
  'nav.switchRole': { en: 'Switch Portal', fr: 'Changer de Portail' },
  'nav.quiz': { en: 'Quiz & Assessments', fr: 'Quiz & Évaluations' },
  'nav.progress': { en: 'Progress & Skills', fr: 'Progrès & Compétences' },
  'nav.profile': { en: 'Profile & Settings', fr: 'Profil & Paramètres' },
  'nav.telemetry': { en: 'LIVE TELEMETRY ACTIVE', fr: 'TÉLÉMÉTRIE EN DIRECT ACTIVE' },

  // Role labels (8 roles)
  'role.student': { en: 'Learner / Student', fr: 'Apprenant / Étudiant' },
  'role.instructor': { en: 'Instructor / SME', fr: 'Instructeur / Expert' },
  'role.lab_tech': { en: 'Lab Technician', fr: 'Technicien de Laboratoire' },
  'role.org_manager': { en: 'Org Manager (B2B)', fr: 'Gestionnaire d’Organisation' },
  'role.manager': { en: 'Institution Manager', fr: 'Directeur / Manager' },
  'role.guardian': { en: 'Guardian / Sponsor', fr: 'Parent / Tuteur' },
  'role.admin': { en: 'Admin / Registrar', fr: 'Admin / Registraire' },
  'role.system_admin': { en: 'System Admin', fr: 'Administrateur Système' },

  // Hero section
  'hero.badge': { en: 'Next-Gen IT & Network Engineering Academy', fr: 'Académie d’Ingénierie Réseau & Maintenance IT' },
  'hero.title1': { en: 'Master Physical Hardware &', fr: 'Maîtrisez le Matériel Réel &' },
  'hero.title2': { en: 'Enterprise Networks in Sandbox', fr: 'Réseaux d’Entreprise en Sandbox' },
  'hero.subtitle': {
    en: 'Zero-setup browser virtual machines, live Cisco IOS-XE command-line sandboxes, and hardware multimeter telemetry powered by Socratic AI.',
    fr: 'Machines virtuelles sans configuration, consoles Cisco IOS-XE en direct dans le navigateur, et télémétrie matérielle guidée par IA socratique.'
  },
  'hero.ctaMaintenance': { en: 'Explore IT Maintenance Track', fr: 'Parcours Maintenance IT' },
  'hero.ctaNetworking': { en: 'Explore Networking Track', fr: 'Parcours Réseaux & Cisco' },
  'hero.trySandbox': { en: 'Launch Live Sandbox Demo', fr: 'Lancer la Démo Interactive' },

  // Track Selector
  'track.selectorTitle': { en: 'Choose Your Career Specialization', fr: 'Choisissez Votre Spécialisation' },
  'track.itTitle': { en: 'IT Systems & Hardware Maintenance', fr: 'Maintenance Systèmes & Matériel IT' },
  'track.itDesc': {
    en: 'Component-level motherboard diagnostics, power supply testing, Linux/Windows recovery, BIOS flashing, and CompTIA A+ certification prep.',
    fr: 'Diagnostic de composants carte mère, test d’alimentations, restauration Linux/Windows, flash BIOS et préparation certification CompTIA A+.'
  },
  'track.netTitle': { en: 'Enterprise Networking & Routing', fr: 'Réseaux d’Entreprise & Routage' },
  'track.netDesc': {
    en: 'Cisco CCNA/CCNP topologies, VLAN segmentation, OSPF multi-area routing, BGP peering, and zero-trust firewall configurations.',
    fr: 'Topologies Cisco CCNA/CCNP, segmentation VLAN, routage OSPF multi-zones, peering BGP et configuration de pare-feu zero-trust.'
  },

  // Auth & Onboarding
  'auth.signInTitle': { en: 'Sign In to NetMentor.AI', fr: 'Connexion à NetMentor.AI' },
  'auth.signInDesc': {
    en: 'Access your assigned engineering sandboxes, hardware diagnostics, and role portals.',
    fr: 'Accédez à vos laboratoires virtuels, diagnostics matériels et portails dédiés.'
  },
  'auth.signUpTitle': { en: 'Create Your Account', fr: 'Créer Votre Compte' },
  'auth.signUpDesc': {
    en: 'New accounts start in pending review until an administrator assigns your portal role.',
    fr: 'Les nouveaux comptes restent en attente de validation jusqu’à l’attribution d’un rôle par un administrateur.'
  },
  'auth.continueGoogle': { en: 'Continue with Google', fr: 'Continuer avec Google' },
  'auth.continueGithub': { en: 'Continue with GitHub', fr: 'Continuer avec GitHub' },
  'auth.phoneOtp': { en: 'Phone One-Time Code', fr: 'Code SMS Unique' },
  'auth.sendOtp': { en: 'Send OTP Code', fr: 'Envoyer le Code' },
  'auth.verifyOtp': { en: 'Verify & Sign In', fr: 'Vérifier et Connecter' },
  'auth.orEmail': { en: 'Or continue with email', fr: 'Ou continuer par e-mail' },
  'auth.rbacNotice': {
    en: 'Access Restricted: You have been redirected to your assigned role dashboard.',
    fr: 'Accès Restreint : Vous avez été redirigé vers le tableau de bord de votre rôle assigné.'
  },
  'auth.authRequired': {
    en: 'Authentication required: Please sign in to access this workspace.',
    fr: 'Authentification requise : Veuillez vous connecter pour accéder à cet espace.'
  },
  'auth.testPersonas': { en: 'Demo Personas (Dev Preview Only)', fr: 'Profils Démo (Aperçu Dev Uniquement)' },

  // Pending Approval & Suspended Screens
  'pending.badge': { en: 'Account Verification Pending', fr: 'Validation du Compte en Attente' },
  'pending.title': { en: 'Awaiting Administrator Approval', fr: 'En Attente d’Approbation Administrateur' },
  'pending.subtitle': {
    en: 'Your identity has been verified, and your account is queued for role assignment by a Registrar or System Administrator.',
    fr: 'Votre identité est vérifiée. Votre compte est en file d’attente pour l’attribution de rôle par un registraire ou administrateur système.'
  },
  'pending.refresh': { en: 'Refresh Approval Status', fr: 'Actualiser le Statut' },
  'pending.checking': { en: 'Checking claims...', fr: 'Vérification des droits...' },
  'pending.stillPending': {
    en: 'Your account is still awaiting role assignment. Please check back shortly.',
    fr: 'Votre compte est toujours en attente d’attribution de rôle. Veuillez réessayer sous peu.'
  },
  'pending.step1': { en: 'Identity verified via Firebase Authentication', fr: 'Identité vérifiée via Firebase Authentication' },
  'pending.step2': { en: 'Profile registered with pending role status', fr: 'Profil enregistré avec statut en attente' },
  'pending.step3': { en: 'Admin assigns Student, Guardian, or Staff role', fr: 'L’admin attribue le rôle Étudiant, Tuteur ou Personnel' },
  'suspended.title': { en: 'Account Suspended', fr: 'Compte Suspendu' },
  'suspended.subtitle': {
    en: 'Access to this account has been suspended by an administrator. Please contact your institution registrar for assistance.',
    fr: 'L’accès à ce compte a été suspendu par un administrateur. Veuillez contacter votre établissement.'
  },

  // Portal Titles
  'portal.studentTitle': { en: 'Learner Command Center', fr: 'Centre de Commande Apprenant' },
  'portal.instructorTitle': { en: 'Instructor & Curriculum Studio', fr: 'Studio Instructeur & Auteur' },
  'portal.labTechTitle': { en: 'Physical Lab Operations & Bench Map', fr: 'Opérations Lab & Cartographie Bacs' },
  'portal.orgTitle': { en: 'Enterprise Workforce Intelligence', fr: 'Supervision des Équipes Entreprise' },
  'portal.managerTitle': { en: 'Institution Management Console', fr: 'Console de Direction Académique' },
  'portal.guardianTitle': { en: 'Sponsored Student Dossier & Grades', fr: 'Dossier Apprenti & Relevé de Notes' },
  'portal.adminTitle': { en: 'Platform Governance & RBAC', fr: 'Gouvernance Plateforme & RBAC' },

  // RBAC Admin Governance
  'rbac.tabUsers': { en: 'Users & Role Governance', fr: 'Utilisateurs & Rôles' },
  'rbac.tabTenants': { en: 'Tenants Directory', fr: 'Annuaire Organisations' },
  'rbac.tabMatrix': { en: 'RBAC Matrix & Probe', fr: 'Matrice RBAC & Test' },
  'rbac.tabAudit': { en: 'Audit Ledger', fr: 'Journal d’Audit' },
  'rbac.approveAssign': { en: 'Assign Role / Status', fr: 'Attribuer Rôle / Statut' },
  'rbac.linkGuardian': { en: 'Link Guardian to Student', fr: 'Lier Tuteur à Étudiant' },
  'rbac.reasonPlaceholder': { en: 'Audit reason (e.g. Verified enrolment batch 2026)', fr: 'Motif d’audit (ex. Inscription vérifiée 2026)' },
  'rbac.loadingUsers': { en: 'Loading directory...', fr: 'Chargement de l’annuaire...' },
  'rbac.emptyUsers': { en: 'No matching accounts found.', fr: 'Aucun compte correspondant trouvé.' },

  // Common UI
  'common.search': { en: 'Search resources, commands, or users...', fr: 'Rechercher ressources, commandes ou utilisateurs...' },
  'common.filter': { en: 'Filter', fr: 'Filtrer' },
  'common.all': { en: 'All', fr: 'Tous' },
  'common.status': { en: 'Status', fr: 'Statut' },
  'common.online': { en: 'Online', fr: 'En ligne' },
  'common.active': { en: 'Active', fr: 'Actif' },
  'common.loading': { en: 'Synchronizing...', fr: 'Synchronisation...' },

  // Phase 1: PWA & Offline Foundation
  'nav.downloads': { en: 'Offline Packs', fr: 'Packs Hors-Ligne' },
  'pwa.installApp': { en: 'Install App', fr: 'Installer l’App' },
  'pwa.installIos': { en: 'Install on iOS', fr: 'Installer sur iOS' },
  'pwa.iosTitle': { en: 'Install NetMentor.AI on iPhone / iPad', fr: 'Installer NetMentor.AI sur iPhone / iPad' },
  'pwa.iosStep1': { en: '1. Tap the Share icon in the Safari toolbar.', fr: '1. Touchez l’icône Partager dans la barre Safari.' },
  'pwa.iosStep2': { en: '2. Scroll down and select Add to Home Screen.', fr: '2. Faites défiler et sélectionnez Sur l’écran d’accueil.' },
  'pwa.close': { en: 'Close', fr: 'Fermer' },
  'pwa.updateAvailable': { en: 'New cached version available', fr: 'Nouvelle version disponible' },
  'pwa.reloadUpdate': { en: 'Update Now', fr: 'Mettre à jour' },

  'offline.bannerOffline': { en: 'Offline Mode — Using Encrypted Local Cache', fr: 'Mode Hors-Ligne — Cache Local Chiffré Actif' },
  'offline.bannerOnline': { en: 'Connected — Encrypted Sync Active', fr: 'Connecté — Synchronisation Chiffrée Active' },
  'offline.pendingSync': { en: 'Pending Sync', fr: 'En attente de sync' },
  'offline.synced': { en: 'Synced', fr: 'Synchronisé' },
  'offline.failed': { en: 'Failed', fr: 'Échec' },
  'offline.conflicts': { en: 'Conflicts', fr: 'Conflits' },
  'offline.visitedPages': { en: 'Cached Pages', fr: 'Pages en cache' },
  'offline.quotaWarning': { en: 'Storage >80% of 150 MB', fr: 'Stockage >80% des 150 Mo' },
  'offline.syncNow': { en: 'Sync Now', fr: 'Synchroniser' },
  'offline.syncing': { en: 'Syncing...', fr: 'Synchronisation...' },
  'offline.openManager': { en: 'Download Manager', fr: 'Gestionnaire Hors-Ligne' },

  'dl.title': { en: 'Offline Pack & Download Manager', fr: 'Gestionnaire de Packs & Synchronisation Hors-Ligne' },
  'dl.subtitle': {
    en: 'Download the self-contained 8-Lab Pack (5 Network + 3 Hardware) and inspect auto-cached visited pages inside AES-GCM encrypted IndexedDB with a 150 MB budget.',
    fr: 'Téléchargez le pack autonome de 8 laboratoires (5 Réseau + 3 Matériel) et gérez les pages mises en cache automatique dans IndexedDB chiffré AES-GCM (budget 150 Mo).',
  },
  'dl.downloadPack': { en: 'Download Full 8-Lab Pack', fr: 'Télécharger le Pack 8 Labs' },
  'dl.removePack': { en: 'Remove All Labs', fr: 'Supprimer les Labs' },
  'dl.checkVersions': { en: 'Check Content Versions', fr: 'Vérifier les Versions' },
  'dl.availableOffline': { en: 'Available Offline', fr: 'Disponible Hors-Ligne' },
  'dl.onlineOnly': { en: 'Not Downloaded', fr: 'Non Téléchargé' },
  'dl.storageUsed': { en: 'Encrypted Storage Used', fr: 'Stockage Chiffré Utilisé' },
  'dl.budgetTitle': { en: '150 MB Offline Storage Quota Budget', fr: 'Budget de Stockage Hors-Ligne (150 Mo)' },
  'dl.visitedPagesTitle': { en: 'Auto-Cached Visited Pages (Visit-Once)', fr: 'Pages Visitées Mises en Cache Auto' },
  'dl.conflictCompareTitle': { en: 'Version Conflict Side-by-Side Comparison', fr: 'Comparaison Côte-à-Côte du Conflit' },
  'dl.updateAndRetry': { en: 'Update Pack & Retry', fr: 'Mettre à Jour & Réessayer' },
  'dl.discardConflict': { en: 'Discard Local Item', fr: 'Supprimer Élément Local' },
  'dl.lessonNotesTitle': { en: 'Encrypted Personal Lesson Notes', fr: 'Notes de Leçon Chiffrées' },
  'dl.saveNote': { en: 'Save Note Offline', fr: 'Enregistrer la Note' },
  'dl.ttlPolicy': { en: '14-Day TTL • Cleared on Logout', fr: 'TTL 14 Jours • Purgé à la Déconnexion' },
  'dl.queueTitle': { en: 'Sync Queue & Attempt Ledger', fr: 'File de Synchronisation & Tentatives' },
  'dl.capabilityTitle': { en: 'Offline Capability Matrix', fr: 'Matrice de Capacités Hors-Ligne' },
  'dl.hintFallback': {
    en: 'Offline Mode — Using bundled 3-tier hint ladder. Reconnect to chat with the live AI tutor.',
    fr: 'Mode Hors-Ligne — Échelle de 3 indices intégrée active. Reconnectez-vous pour le tuteur IA en direct.',
  },

  // System Administrator PRD Pillars & Controls
  'sysadmin.consoleTitle': { en: 'System Administration Console', fr: 'Console d’Administration Système' },
  'sysadmin.consoleSubtitle': {
    en: 'Platform Monitoring, Disaster Recovery Backups, Identity & RBAC, Academic/Lab Governance, and Security Policies',
    fr: 'Supervision, Sauvegardes & Reprise, Identités & RBAC, Dossiers Académiques/Lab et Politiques de Sécurité',
  },
  'sysadmin.tabMonitoring': { en: 'Monitoring & Alerts', fr: 'Supervision & Alertes' },
  'sysadmin.tabBackups': { en: 'Backups & Recovery', fr: 'Sauvegardes & Reprise' },
  'sysadmin.tabUsers': { en: 'Users, Roles & Links', fr: 'Utilisateurs, Rôles & Liens' },
  'sysadmin.tabCentres': { en: 'Centres & Records', fr: 'Centres & Dossiers' },
  'sysadmin.tabSecurity': { en: 'Security & Privacy', fr: 'Sécurité & Confidentialité' },
  'sysadmin.tabAudit': { en: 'Audit & CMS', fr: 'Audit & Contenu Public' },
  'sysadmin.inspectPortal': { en: 'Inspect Portal', fr: 'Inspecter Portail' },
  'sysadmin.idleLogoutNotice': {
    en: 'Your session timed out due to inactivity per platform security policy. Please sign in again.',
    fr: 'Votre session a expiré par inactivité selon la politique de sécurité. Veuillez vous reconnecter.',
  },
  'sysadmin.maintenanceTitle': {
    en: 'Scheduled Platform Maintenance',
    fr: 'Maintenance Planifiée de la Plateforme',
  },
  'sysadmin.exportCsv': { en: 'Export CSV', fr: 'Exporter CSV' },
  'sysadmin.exportJson': { en: 'Export JSON', fr: 'Exporter JSON' },
  'sysadmin.refreshAll': { en: 'Refresh Live Data', fr: 'Actualiser les Données' },
  'sysadmin.seedStarter': { en: 'Seed Starter Data', fr: 'Initialiser Données Démo' },
  'sysadmin.seeding': { en: 'Seeding Firestore...', fr: 'Initialisation Firestore...' },
  'sysadmin.twoFaTitle': {
    en: 'Staff Two-Factor Verification Required',
    fr: 'Vérification 2FA Requise pour le Personnel',
  },
  'sysadmin.twoFaDesc': {
    en: 'Platform security policy requires a 6-digit staff verification code before opening this workspace.',
    fr: 'La politique de sécurité exige un code de vérification personnel à 6 chiffres pour accéder à cet espace.',
  },
  'sysadmin.twoFaVerifyBtn': {
    en: 'Verify & Unlock Workspace',
    fr: 'Vérifier et Déverrouiller',
  },
  'sysadmin.rpoLabel': { en: 'Recovery Point Objective (RPO)', fr: 'Objectif Point de Reprise (RPO)' },
  'sysadmin.rtoLabel': { en: 'Recovery Time Objective (RTO)', fr: 'Objectif Délai de Reprise (RTO)' },
  'sysadmin.immutableNote': {
    en: 'Append-Only Ledger — Update and Delete operations are permanently blocked by server policy and Firestore security rules.',
    fr: 'Registre Immuable — Les modifications et suppressions sont bloquées par les règles Firestore et le serveur.',
  },

  // Phase 2: Notifications Bell
  'notif.title': { en: 'Notifications', fr: 'Notifications' },
  'notif.all': { en: 'All', fr: 'Toutes' },
  'notif.unread': { en: 'Unread', fr: 'Non lues' },
  'notif.markAllRead': { en: 'Mark all read', fr: 'Tout marquer comme lu' },
  'notif.empty': {
    en: 'No notifications yet. Grades, certificates, and replies appear here live.',
    fr: 'Aucune notification. Notes, certificats et réponses apparaîtront ici en direct.',
  },
  'notif.emptyUnread': {
    en: 'You are caught up with all notifications.',
    fr: 'Vous êtes à jour sur toutes vos notifications.',
  },

  // Phase 2: Catalog & Course Details
  'catalog.title': { en: 'Certification Tracks & Engineering Courses', fr: 'Parcours de Certification & Formations' },
  'catalog.subtitle': {
    en: 'Browse structured hardware maintenance and Cisco networking tracks backed by interactive labs and server-verified credentials.',
    fr: 'Parcourez nos programmes structurés en maintenance matérielle et réseaux Cisco avec laboratoires interactifs et certificats vérifiés.',
  },
  'catalog.allTracks': { en: 'All Tracks', fr: 'Tous les Parcours' },
  'catalog.networkTrack': { en: 'Networking & Cisco', fr: 'Réseaux & Cisco' },
  'catalog.hardwareTrack': { en: 'IT Hardware & Systems', fr: 'Matériel & Systèmes IT' },
  'catalog.viewSyllabus': { en: 'View Syllabus', fr: 'Voir le Programme' },
  'catalog.launchLab': { en: 'Launch Lab', fr: 'Lancer le Labo' },
  'catalog.manageCatalog': { en: 'Manage Catalog', fr: 'Gérer le Catalogue' },
  'catalog.objectives': { en: 'Learning Objectives', fr: 'Objectifs Pédagogiques' },
  'catalog.syllabus': { en: 'Course Syllabus', fr: 'Programme Détaillé' },
  'catalog.linkedLabs': { en: 'Included Sandbox Labs', fr: 'Laboratoires Sandbox Inclus' },
  'catalog.backCatalog': { en: 'Back to Courses', fr: 'Retour aux Formations' },
  'catalog.empty': { en: 'No courses match your selected track or search filter.', fr: 'Aucune formation ne correspond à votre recherche.' },

  // Phase 2: Authored YAML Labs & Auto-Certificates
  'labs.authoredSection': { en: 'Instructor Published Labs', fr: 'Labos Publiés par Instructeurs' },
  'labs.authoredBadge': { en: 'Instructor Lab', fr: 'Labo Instructeur' },
  'cert.earnedBannerTitle': { en: 'Graduation Certificate Issued!', fr: 'Certificat de Réussite Délivré !' },
  'cert.verifyNow': { en: 'Verify Certificate', fr: 'Vérifier le Certificat' },
  'cert.checkClaim': { en: 'Check Track Graduation & Claim Certificate', fr: 'Vérifier Éligibilité & Réclamer Certificat' },
  'cert.checkingClaim': { en: 'Evaluating track readiness...', fr: 'Évaluation de votre parcours...' },
  'cert.noneEligibleYet': {
    en: 'Complete at least 3 track labs or 2 track labs + 1 track quiz (>=70%) to unlock your server-signed certificate.',
    fr: 'Validez au moins 3 labos du parcours (ou 2 labos + 1 quiz >=70%) pour débloquer votre certificat signé.',
  },

  // Phase 2: Role Portals & Sub-Views Bilingual Parity
  'portal.overview': { en: 'Overview', fr: 'Vue d’ensemble' },
  'portal.myPortal': { en: 'My Portal', fr: 'Mon Portail' },
  'portal.liveFeed': { en: 'Live Sync Active', fr: 'Synchronisation En Direct' },
  'portal.gradebook': { en: 'Gradebook & Interventions', fr: 'Carnet de Notes & Remédiation' },
  'portal.attendance': { en: 'Attendance & Sign-offs', fr: 'Présences & Émargements' },
  'portal.authoring': { en: 'YAML Lab Authoring', fr: 'Éditeur de Labos YAML' },
  'portal.coursesMgr': { en: 'Course Catalog Manager', fr: 'Gestion du Catalogue' },
  'portal.escalations': { en: 'AI Escalations Queue', fr: 'File d’Escalades IA' },
  'portal.benches': { en: 'Bench Map', fr: 'Plan des Bancs' },
  'portal.faults': { en: 'Faults & Maintenance', fr: 'Pannes & Maintenance' },
  'portal.spares': { en: 'Consumables & Spares', fr: 'Consommables & Pièces' },
  'portal.workforce': { en: 'Team & Seats', fr: 'Équipes & Licences' },
  'portal.billing': { en: 'Billing & Plan', fr: 'Facturation & Forfait' },
  'portal.sponsorGrades': { en: 'Grades & Certificates', fr: 'Notes & Certificats' },
  'portal.sponsorAlerts': { en: 'Alert Preferences', fr: 'Préférences d’Alertes' },

  // Phase 3: 3D Hardware Labs & Server Grading
  'hardware3d.title': { en: '3D Hardware Lab Workbench', fr: 'Atelier Matériel 3D Interactif' },
  'hardware3d.guidedMode': { en: 'Guided Diagnostic', fr: 'Diagnostic Guidé' },
  'hardware3d.sandboxMode': { en: 'Free Inspection', fr: 'Inspection Libre' },
  'hardware3d.submitGraded': { en: 'Submit Graded 3D Run', fr: 'Soumettre pour Notation 3D' },
  'hardware3d.saveSandbox': { en: 'Save Lab Snapshot', fr: 'Sauvegarder la Session' },
  'hardware3d.esdGrounded': { en: 'ESD Wrist Strap Grounded', fr: 'Bracelet ESD Mis à la Terre' },
  'hardware3d.esdUngrounded': { en: 'ESD Ungrounded — Safety Risk', fr: 'ESD Non Relié — Risque Critique' },
  'hardware3d.esdPenaltyCount': { en: 'ESD Violations', fr: 'Violations ESD' },
  'hardware3d.resetWorkbench': { en: 'Reset Bench', fr: 'Réinitialiser le Banc' },
  'hardware3d.certAwarded': { en: 'Maintenance Credential Issued', fr: 'Certificat Maintenance Délivré' },
  'hardware3d.queuedOffline': { en: 'Queued for Server Grading', fr: 'En attente de Notation Serveur' },

  // Phase 3: Diagram Animator Studio & Course Clips
  'studio.title': { en: 'Diagram Animator Studio', fr: 'Studio d’Animation de Schémas' },
  'studio.linkedTrack': { en: 'Target Track', fr: 'Parcours Cible' },
  'studio.linkedCourse': { en: 'Attach to Course Page', fr: 'Associer à une Formation' },
  'studio.publishToggle': { en: 'Publish to Course Visual Walkthroughs', fr: 'Publier sur la Fiche Formation' },
  'studio.staffOnlyPublish': { en: 'Course publishing requires Instructor or Admin role', fr: 'Publication réservée aux Instructeurs & Admins' },
  'studio.exportWebm': { en: 'Export WebM Video', fr: 'Exporter Vidéo WebM' },
  'studio.saveClip': { en: 'Save Clip Metadata', fr: 'Enregistrer le Clip' },
  'studio.clipsHeading': { en: 'Visual Walkthrough Clips', fr: 'Clips Visuels d’Architecture' },
  'studio.openInStudio': { en: 'Open Interactive Studio', fr: 'Ouvrir dans le Studio' },

  // Phase 3: Multimodal Diagnostic Dump & Screenshot Analyzer
  'diag.button': { en: 'Diagnostic Analyzer', fr: 'Analyseur Multimodale' },
  'diag.title': { en: 'Multimodal CLI Dump & Screenshot Analyzer', fr: 'Analyseur de Logs CLI & Captures d’Écran' },
  'diag.subtitle': { en: 'Paste Cisco IOS/Linux/POST dumps and optionally attach a fault screenshot for structured Gemini triage.', fr: 'Collez vos sorties CLI/journaux et joignez une capture d’écran pour un diagnostic structuré Gemini.' },
  'diag.envLabel': { en: 'Environment Preset', fr: 'Environnement Cible' },
  'diag.redactToggle': { en: 'Auto-redact passwords & SNMP strings', fr: 'Masquer mots de passe & clés SNMP' },
  'diag.loadSample': { en: 'Load Sample Fault', fr: 'Charger un Exemple de Panne' },
  'diag.cliLabel': { en: 'CLI / Syslog / POST Dump (max 8,000 chars)', fr: 'Sortie CLI / Syslog / POST (max 8 000 car.)' },
  'diag.imageLabel': { en: 'Fault Screenshot (PNG / JPEG / WebP, max 3 MB)', fr: 'Capture d’Écran (PNG / JPEG / WebP, max 3 Mo)' },
  'diag.imageHint': { en: 'Drop image here, paste from clipboard (Ctrl+V), or browse', fr: 'Déposez une image, collez (Ctrl+V) ou parcourez' },
  'diag.analyzeBtn': { en: 'Analyze Fault Telemetry', fr: 'Analyser la Télémétrie' },
  'diag.analyzing': { en: 'Running Multimodal Reasoning...', fr: 'Analyse Multimodale en cours...' },
  'diag.rootCause': { en: 'Root Cause Assessment', fr: 'Synthèse Cause Racine' },
  'diag.findings': { en: 'Layer & Component Findings', fr: 'Constats par Couche & Composant' },
  'diag.verifyCmds': { en: 'Verification Commands', fr: 'Commandes de Vérification' },
  'diag.discussChat': { en: 'Discuss in Socratic Chat', fr: 'Approfondir avec le Tuteur' },
  'diag.escalateInst': { en: 'Escalate to Instructor', fr: 'Escalader à un Instructeur' },
  'diag.escalatedOk': { en: 'Escalation ticket filed in Instructor Q&A queue.', fr: 'Demande d’escalade transmise à la file Instructeur.' },
  'diag.launchRecLab': { en: 'Launch Recommended Lab', fr: 'Ouvrir le Labo Recommandé' },
  'diag.adminPaused': { en: 'AI Diagnostics paused by System Administrator.', fr: 'Diagnostics IA suspendus par l’Administrateur.' },

  // Phase 3: Printable Bilingual Diploma & Cryptographic Seal
  'diploma.openBtn': { en: 'Printable Diploma / PDF', fr: 'Diplôme Imprimable / PDF' },
  'diploma.printBtn': { en: 'Print / Save PDF', fr: 'Imprimer / Enregistrer PDF' },
  'diploma.closeBtn': { en: 'Close Preview', fr: 'Fermer l’Aperçu' },
  'diploma.heading': { en: 'Certificate of Technical Achievement', fr: 'Diplôme de Compétence Technique Certifiée' },
  'diploma.subHeading': { en: 'Cryptographically Signed Engineering Credential', fr: 'Attestation d’Ingénierie Signée Cryptographiquement' },
  'diploma.presentedTo': { en: 'This credential is officially awarded to', fr: 'Ce diplôme est officiellement décerné à' },
  'diploma.forCompletion': { en: 'for verified mastery and practical assessment in', fr: 'pour la maîtrise pratique et la validation de' },
  'diploma.scoreLabel': { en: 'Verified Assessment', fr: 'Note Validée' },
  'diploma.issuedLabel': { en: 'Date Issued', fr: 'Date de Délivrance' },
  'diploma.authorityLabel': { en: 'Issuing Authority', fr: 'Autorité Émettrice' },
  'diploma.skillsLabel': { en: 'Validated Practical Competencies', fr: 'Compétences Pratiques Validées' },
  'diploma.scanQr': { en: 'Scan or enter hash at /verify', fr: 'Scannez ou vérifiez sur /verify' },
  'diploma.revokedWarnTitle': { en: 'Credential Revoked — Printing Disabled', fr: 'Certificat Révoqué — Impression Désactivée' },
  'diploma.revokedWarnBody': { en: 'This credential has been invalidated by the Academic Authority and cannot be issued as an official diploma.', fr: 'Ce certificat a été invalidé par l’autorité académique et ne peut pas être édité en diplôme officiel.' },

  // Phase 3: Cohorts & Organization Analytics
  'cohort.title': { en: 'Cohorts & Roster Management', fr: 'Gestion des Cohortes & Apprenants' },
  'cohort.createNew': { en: 'Create Cohort', fr: 'Créer une Cohorte' },
  'cohort.filterAll': { en: 'All Cohorts', fr: 'Toutes les Cohortes' },
  'cohort.assignStudent': { en: 'Assign Learner to Cohort', fr: 'Affecter un Apprenant' },
  'cohort.analyticsTitle': { en: 'Cohort Performance & Readiness Analytics', fr: 'Analytique des Cohortes & Préparation' },
  'cohort.activeStudents': { en: 'Active Learners', fr: 'Apprenants Actifs' },
  'cohort.avgReadiness': { en: 'Avg Track Readiness', fr: 'Préparation Moyenne' },
  'cohort.quizPassRate': { en: 'Quiz Pass Rate', fr: 'Réussite aux Quiz' },
  'cohort.labPassRate': { en: 'Lab Pass Rate', fr: 'Réussite aux Labos' },
  'cohort.avgGrade': { en: 'Mean Published Grade', fr: 'Note Moyenne Publiée' },
  'cohort.authenticCerts': { en: 'Verified Credentials', fr: 'Certificats Authentiques' },
  'cohort.atRiskCount': { en: 'At-Risk Learners', fr: 'Apprenants à Risque' },
  'cohort.exportCsv': { en: 'Export Cohort CSV', fr: 'Exporter CSV Cohorte' },
  'cohort.exportJson': { en: 'Export Report JSON', fr: 'Exporter Rapport JSON' },

  // Phase 3: Admin Governance Bilingual Parity
  'admin.consoleTitle': { en: 'Platform Governance Console', fr: 'Console de Gouvernance Plateforme' },
  'admin.tabMonitoring': { en: 'Monitoring & Alerts', fr: 'Supervision & Alertes' },
  'admin.tabUsers': { en: 'Users & RBAC', fr: 'Utilisateurs & RBAC' },
  'admin.tabTenants': { en: 'Centres & Records', fr: 'Centres & Dossiers' },
  'admin.tabAudit': { en: 'Audit & CMS', fr: 'Audit & Catalogue CMS' },
  'admin.tabBackups': { en: 'Backups & Recovery', fr: 'Sauvegardes & Reprise' },
  'admin.tabSecurity': { en: 'Security & Policies', fr: 'Sécurité & Politiques' },

  // Phase 4: Timed Certification Exams (Server-Authoritative)
  'exam.modePractice': { en: 'Practice (Instant)', fr: 'Pratique (Instantané)' },
  'exam.modeTimedDrill': { en: 'Timed Drill (10:00)', fr: 'Exercice Chrono (10:00)' },
  'exam.modeCertExam': { en: 'Certification Exam', fr: 'Examen Certifiant' },
  'exam.startOfficial': { en: 'Start Timed Certification Exam', fr: 'Lancer l’Examen Blanc Chronométré' },
  'exam.starting': { en: 'Preparing Official Exam Session...', fr: 'Préparation de la Session d’Examen...' },
  'exam.flagQuestion': { en: 'Flag for Review', fr: 'Marquer à Revoir' },
  'exam.flagged': { en: 'Flagged', fr: 'Marqué' },
  'exam.submitExam': { en: 'Submit Exam for Grading', fr: 'Soumettre l’Examen au Serveur' },
  'exam.submitting': { en: 'Scoring Exam on Server...', fr: 'Notation Serveur en cours...' },
  'exam.domainBreakdown': { en: 'Domain Mastery Breakdown', fr: 'Répartition par Domaine d’Examen' },
  'exam.serverVerified': { en: 'Server-Verified Score', fr: 'Score Vérifié par Serveur' },
  'exam.authRequired': { en: 'Sign in with a verified account to run server-proctored certification exams.', fr: 'Connectez-vous avec un compte vérifié pour passer un examen certifiant chronométré.' },

  // Phase 4: Push-to-Talk Voice Socratic Coach
  'voice.holdToAsk': { en: 'Push-to-Talk Coach', fr: 'Coach Vocal (Appuyer)' },
  'voice.recording': { en: 'Listening... Tap to Send', fr: 'Écoute... Appuyez pour Envoyer' },
  'voice.thinking': { en: 'Analyzing Audio...', fr: 'Analyse Vocale...' },
  'voice.speaking': { en: 'Speaking Hint', fr: 'Réponse Vocale Active' },
  'voice.muteAudio': { en: 'Mute Voice Output', fr: 'Couper le Son IA' },
  'voice.enableAudio': { en: 'Enable Voice Output', fr: 'Activer Voix IA' },
  'voice.micDenied': { en: 'Microphone permission denied or unavailable in this browser.', fr: 'Permission micro refusée ou indisponible dans ce navigateur.' },
  'voice.offlineDisabled': { en: 'Voice coach requires an active internet connection.', fr: 'Le coach vocal nécessite une connexion active.' },

  // Phase 4: Organization Seat Onboarding & Billing
  'orgInvites.title': { en: 'Pending Seat Invitations', fr: 'Invitations de Licences en Attente' },
  'orgInvites.sendBtn': { en: 'Issue Seat Invite', fr: 'Envoyer une Invitation' },
  'orgInvites.claimBannerTitle': { en: 'Organization Seat Invitation Ready', fr: 'Invitation d’Entreprise Disponible' },
  'orgInvites.claimBtn': { en: 'Activate Organization Seat', fr: 'Activer ma Licence Entreprise' },
  'orgInvites.claiming': { en: 'Activating Seat...', fr: 'Activation en cours...' },
  'orgInvites.quotaFull': { en: 'Allocated tenant seat limit reached.', fr: 'Quota de licences du tenant atteint.' },
  'billing.generateInvoice': { en: 'Generate Monthly Invoice', fr: 'Générer Facture Mensuelle' },
  'billing.printInvoice': { en: 'Print Invoice', fr: 'Imprimer Facture' },
  'billing.ledgerTitle': { en: 'Itemized Billing Ledger', fr: 'Registre des Factures Détaillées' },

  // Phase 4: Guardian Consent Governance & Printable Digest
  'consent.title': { en: 'Sponsor & Guardian Consent Controls', fr: 'Contrôle du Consentement Tuteur / Sponsor' },
  'consent.subtitle': { en: 'Approve or revoke read-only academic visibility for linked parents or workforce sponsors.', fr: 'Accordez ou révoquez la visibilité en lecture seule pour les parents ou sponsors liés.' },
  'consent.grantBtn': { en: 'Grant Access', fr: 'Autoriser' },
  'consent.revokeBtn': { en: 'Revoke Access', fr: 'Révoquer' },
  'consent.grantedBadge': { en: 'CONSENT GRANTED', fr: 'ACCÈS AUTORISÉ' },
  'consent.revokedBadge': { en: 'CONSENT REVOKED', fr: 'ACCÈS RÉVOQUÉ' },
  'consent.pendingBadge': { en: 'CONSENT PENDING', fr: 'EN ATTENTE' },
  'consent.lockedNotice': { en: 'Academic metrics are locked because the adult learner revoked consent.', fr: 'Les données académiques sont verrouillées suite à la révocation du consentement.' },
  'consent.printDigest': { en: 'Print Progress Digest', fr: 'Imprimer Relevé de Progression' },

  // Phase 4: Lab Ops Bay Reservations & Spares Linkage
  'portal.labSchedule': { en: 'Bay Schedule', fr: 'Planning des Bancs' },
  'labSchedule.title': { en: 'Conflict-Free Lab Bench Reservations', fr: 'Réservations des Bancs sans Conflit' },
  'labSchedule.bookBtn': { en: 'Reserve Bench Slot', fr: 'Réserver un Créneau' },
  'labSchedule.faultyBlocked': { en: 'Blocked: Bench Faulty / Maintenance', fr: 'Bloqué : Banc en Panne / Maintenance' },
  'labSchedule.sparesUsedLabel': { en: 'Consume Spare SKU on Resolution', fr: 'Pièce Consommée lors de la Résolution' },

  // Phase 5: Adaptive Study Planner & SM-2 Flashcards
  'portal.studyPlanner': { en: 'Study & Flashcards', fr: 'Plan & Cartes SM-2' },
  'portal.checkIn': { en: 'QR Check-In', fr: 'Pointage QR' },
  'study.title': { en: 'Adaptive AI Study Planner & SM-2 Deck', fr: 'Plan d’Étude IA & Jeu SM-2' },
  'study.subtitle': { en: 'Personalized remediation roadmap built from your lab telemetry and quiz domains, paired with SM-2 spaced repetition.', fr: 'Feuille de route personnalisée selon vos résultats, couplée à la répétition espacée SM-2.' },
  'study.generatePlan': { en: 'Generate Adaptive Plan', fr: 'Générer Plan Adaptatif' },
  'study.generatingPlan': { en: 'Building Roadmap...', fr: 'Génération en cours...' },
  'study.generateDeck': { en: 'Generate Flashcard Deck', fr: 'Générer Cartes SM-2' },
  'study.dueQueue': { en: 'Due Today', fr: 'À Réviser' },
  'study.masteredCards': { en: 'Mastered Cards', fr: 'Cartes Maîtrisées' },
  'study.flipCard': { en: 'Reveal Answer', fr: 'Voir la Réponse' },
  'study.showHint': { en: 'Show Hint', fr: 'Indice' },
  'study.again': { en: 'Again (1d)', fr: 'À revoir (1j)' },
  'study.hard': { en: 'Hard', fr: 'Difficile' },
  'study.good': { en: 'Good', fr: 'Bien' },
  'study.easy': { en: 'Easy', fr: 'Facile' },
  'study.launchAction': { en: 'Open Module', fr: 'Ouvrir' },
  'study.dailyGoal': { en: "Today's Daily Goal", fr: 'Objectif Quotidien' },
  'study.milestones': { en: 'Upcoming Milestones & Cohort Deadlines', fr: 'Jalons & Échéances Cohortes' },
  'study.addMilestone': { en: 'Add Target Date', fr: 'Ajouter Échéance' },
  'study.saveMilestone': { en: 'Save Milestone', fr: 'Enregistrer Jalon' },
  'study.ahead': { en: 'Ahead of Pace', fr: 'En Avance' },
  'study.onTrack': { en: 'On Track', fr: 'Dans les Temps' },
  'study.catchUp': { en: 'Catch-Up Pace', fr: 'Rattrapage' },
  'study.cohortDeadline': { en: 'Cohort Deadline', fr: 'Échéance Cohorte' },
  'study.rolloverDue': { en: 'Carried Over', fr: 'Reporté' },
  'study.milestoneTitle': { en: 'Milestone Title', fr: 'Nom du Jalon' },
  'study.targetDate': { en: 'Target Date', fr: 'Date Cible' },
  'study.targetCert': { en: 'Certification / Track', fr: 'Certification / Parcours' },
  'study.targetReadiness': { en: 'Target Readiness (%)', fr: 'Score Cible (%)' },
  'study.openPlanner': { en: 'Open Study Planner', fr: 'Ouvrir le Planificateur' },

  // Phase 5: Live QR Cohort & Bay Check-In + Early-Warning Alerts
  'qr.hostTitle': { en: 'Live QR Attendance Session', fr: 'Session de Pointage QR en Direct' },
  'qr.startSession': { en: 'Start Live QR Check-In', fr: 'Ouvrir Pointage QR' },
  'qr.closeSession': { en: 'Close Session', fr: 'Fermer Session' },
  'qr.copyLink': { en: 'Copy Check-In Link', fr: 'Copier le Lien' },
  'qr.checkInTitle': { en: 'Live Cohort & Lab Bay Check-In', fr: 'Pointage Cohorte & Banc Labo' },
  'qr.enterCode': { en: 'Enter 6-character session code', fr: 'Code de session à 6 caractères' },
  'qr.submitBtn': { en: 'Check In Now', fr: 'Valider le Pointage' },
  'qr.successPresent': { en: 'Checked in as PRESENT', fr: 'Présence enregistrée' },
  'qr.successLate': { en: 'Checked in as LATE', fr: 'Retard enregistré' },
  'alerts.evaluateBtn': { en: 'Evaluate & Dispatch Early-Warning Alerts', fr: 'Évaluer & Envoyer Alertes Précoces' },
  'alerts.historyTitle': { en: 'Automated Early-Warning Dispatch Log', fr: 'Journal des Alertes Précoces Envoyées' },

  // Phase 5: Opt-In Public Competency Portfolio
  'portfolio.settingsTitle': { en: 'Public Competency Portfolio (Zero PII)', fr: 'Portfolio Public de Compétences (Sans PII)' },
  'portfolio.toggleLabel': { en: 'Publish read-only skill & credential portfolio', fr: 'Publier mon portfolio public vérifiable' },
  'portfolio.copyUrl': { en: 'Copy Public URL', fr: 'Copier URL Publique' },
  'portfolio.previewBtn': { en: 'Open Public Portfolio', fr: 'Voir le Portfolio' },
  'portfolio.verifiedHeading': { en: 'Verified Technical Competency Portfolio', fr: 'Portfolio de Compétences Techniques Vérifiées' },
  'portfolio.privacyNote': { en: 'Private identifiers (email, phone, internal notes) are never exposed on public portfolio links.', fr: 'Aucune donnée privée (e-mail, téléphone, notes internes) n’est jamais exposée publiquement.' },

  // Phase 5: Instructor AI YAML & Exam Co-Author
  'aiAuthor.title': { en: 'AI Lab & Exam Co-Author', fr: 'Co-Auteur IA Labos & Quiz' },
  'aiAuthor.modeYaml': { en: 'YAML Lab Scenario', fr: 'Scénario Labo YAML' },
  'aiAuthor.modeQuiz': { en: 'Bilingual Quiz Items', fr: 'Questions d’Examen EN/FR' },
  'aiAuthor.generateBtn': { en: 'Generate with Gemini', fr: 'Générer avec Gemini' },
  'aiAuthor.insertYaml': { en: 'Load into YAML Editor', fr: 'Charger dans l’Éditeur YAML' },
};

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'en',
  setLanguage: () => {},
  t: (key: string) => key,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('netmentor_lang');
    return (saved === 'fr' || saved === 'en') ? saved : 'en';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('netmentor_lang', lang);
  };

  const t = (key: string): string => {
    const entry = translations[key];
    if (!entry) return key;
    return entry[language] || entry.en || key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
