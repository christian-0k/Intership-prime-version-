import express from 'express';
import { createAuthRouter } from './routes/auth';
import { createAdminRouter } from './routes/admin';
import { createTutorRouter } from './routes/tutor';
import { createChatbotRouter } from './routes/chatbot';
import { createVerifyRouter } from './routes/verify';
import { createSyncRouter } from './routes/sync';
import { createPublicRouter } from './routes/public';
import { createCertificatesRouter } from './routes/certificates';
import { createExamsRouter } from './routes/exams';
import { createOrgRouter } from './routes/org';
import { createGuardianRouter } from './routes/guardian';
import { createInstructorRouter } from './routes/instructor';
import { createAttendanceRouter } from './routes/attendance';

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/public', createPublicRouter());
  app.use('/api/auth', createAuthRouter());
  app.use('/api/admin', createAdminRouter());
  app.use('/api/tutor', createTutorRouter());
  app.use('/api/live-chatbot', createChatbotRouter());
  app.use('/api/verify', createVerifyRouter());
  app.use('/api/sync', createSyncRouter());
  app.use('/api/certificates', createCertificatesRouter());
  app.use('/api/exams', createExamsRouter());
  app.use('/api/org', createOrgRouter());
  app.use('/api/guardian', createGuardianRouter());
  app.use('/api/instructor', createInstructorRouter());
  app.use('/api/attendance', createAttendanceRouter());

  return app;
}
