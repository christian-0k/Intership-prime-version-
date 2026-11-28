import { Router } from 'express';
import { optionalAuth } from '../middleware/auth';
import { getAiRateLimiter } from '../middleware/rateLimit';
import { requireNonEmptyString, validateJsonBody } from '../middleware/validate';
import { getAdminDb } from '../services/firebaseAdmin';
import { generateChatbotReply } from '../services/geminiService';
import {
  checkDynamicAiRateLimit,
  getPlatformSettings,
  recordAiUsage,
} from '../services/platformPolicyService';

export function createChatbotRouter(): Router {
  const router = Router();
  const aiLimiter = getAiRateLimiter();

  function safeDb() {
    try {
      return getAdminDb();
    } catch {
      return null;
    }
  }

  router.post('/message', optionalAuth, aiLimiter, validateJsonBody, async (req, res) => {
    const startedAt = Date.now();
    const db = safeDb();
    const identity = req.authContext?.uid || req.ip || 'guest';

    try {
      const message = requireNonEmptyString(req.body.message, 2000);
      if (!message) {
        return res.status(400).json({ error: 'Message is required (max 2000 chars)' });
      }

      const verifiedRole =
        req.authContext && req.authContext.status === 'active' && req.authContext.role
          ? req.authContext.role
          : 'guest';

      const settings = await getPlatformSettings(db);
      if (!settings.liveChatbotEnabled) {
        await recordAiUsage(
          {
            surface: 'live_chatbot',
            actorUid: identity,
            actorRole: verifiedRole,
            status: 'disabled_by_policy',
            latencyMs: Date.now() - startedAt,
            promptChars: message.length,
            responseChars: 0,
          },
          db
        );
        return res.status(503).json({
          error: 'Live Copilot Chatbot is currently disabled by institution policy.',
          code: 'AI_DISABLED_BY_ADMIN',
        });
      }

      const rate = checkDynamicAiRateLimit(`chatbot:${identity}`, settings);
      if (!rate.allowed) {
        await recordAiUsage(
          {
            surface: 'live_chatbot',
            actorUid: identity,
            actorRole: verifiedRole,
            status: 'rate_limited',
            latencyMs: Date.now() - startedAt,
            promptChars: message.length,
            responseChars: 0,
          },
          db
        );
        return res.status(429).json({
          error: `Chatbot rate limit exceeded (${rate.limit} req/${settings.aiRateWindowMinutes}m). Retry in ${rate.retryAfterSeconds}s.`,
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: rate.retryAfterSeconds,
        });
      }

      const history = Array.isArray(req.body.history)
        ? req.body.history
            .filter((item: unknown) => item && typeof item === 'object')
            .slice(-10)
            .map((item: { sender?: unknown; text?: unknown }) => ({
              sender: item.sender === 'user' || item.sender === 'student' ? 'user' : 'assistant',
              text: String(item.text || '').slice(0, 1500),
            }))
        : [];

      const modelPreference = requireNonEmptyString(req.body.modelPreference, 24) || 'auto';

      const generated = await generateChatbotReply({
        message,
        history,
        verifiedRole,
        modelPreference,
        currentView: requireNonEmptyString(req.body.currentView, 80) || undefined,
        userName:
          verifiedRole !== 'guest'
            ? req.authContext?.email || req.authContext?.uid
            : 'Visitor',
      });

      await recordAiUsage(
        {
          surface: 'live_chatbot',
          actorUid: identity,
          actorRole: verifiedRole,
          status: 'ok',
          latencyMs: Date.now() - startedAt,
          promptChars: message.length,
          responseChars: generated.reply.length,
        },
        db
      );

      return res.json({
        reply: generated.reply,
        mode: verifiedRole === 'guest' ? 'visitor' : 'authenticated',
        modelUsed: generated.modelUsed,
        routingMode: generated.routingMode,
        reasoningDepth: generated.reasoningDepth,
        offlineFallback: generated.offlineFallback,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      console.error('Chatbot error:', msg);
      return res.status(500).json({ error: msg });
    }
  });

  return router;
}
