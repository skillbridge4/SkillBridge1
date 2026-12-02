import { createHash, randomUUID } from 'node:crypto';
import {
  createCertificateId,
  createCertificateSignature,
  gradeQuiz,
  isPathComplete,
  isValidCertificateId,
  validatePaths,
  verifyCertificateSignature
} from './certificate-utils.js';

const CERTIFICATE_ISSUER = 'SkillBridge';
const VERIFY_MINIMUM_RESPONSE_MS = 120;

export function createSupabaseApiRouter(express, dependencies) {
  const router = express.Router();
  const { authenticate, optionalAuthenticate, rateLimit, requireSupabase } = dependencies;
  const paths = dependencies.paths;
  const videos = dependencies.videos;
  const courses = dependencies.courses;
  const certificateSecret = dependencies.certificateSecret;
  const pathErrors = validatePaths(paths, videos, courses);
  if (pathErrors.length) throw new Error(`Invalid learning path data:\n${pathErrors.join('\n')}`);

  router.get('/paths', (_request, response) => {
    response.json(paths.map(({ quiz, ...path }) => ({ ...path, questionCount: quiz.questions.length })));
  });

  router.get('/health', (_request, response) => {
    response.json({
      status: 'ok',
      supabaseConfigured: dependencies.supabaseConfigured,
      firebaseAuthConfigured: dependencies.firebaseAuthConfigured
    });
  });

  router.get('/paths/progress', authenticate, async (request, response) => {
    const client = requireSupabase();
    const [declarations, results] = await Promise.all([
      client.from('path_course_declarations').select('path_id,course_id,note').eq('user_id', request.user.uid),
      client.from('path_quiz_results').select('path_id,passed,score,submitted_at')
        .eq('user_id', request.user.uid).is('guest_session_hash', null)
    ]);
    throwResultError(declarations);
    throwResultError(results);
    response.json({
      courseDeclarations: (declarations.data || []).map(item => ({
        pathId: item.path_id,
        courseId: item.course_id,
        note: item.note || ''
      })),
      quizResults: (results.data || []).map(item => ({
        pathId: item.path_id,
        passed: item.passed === true,
        score: item.score || 0,
        submittedAt: item.submitted_at
      }))
    });
  });

  router.post('/paths/migrate-guest-progress', authenticate,
    rateLimit('guest-progress-migration', 10, 60_000), async (request, response) => {
      const guestHash = hashGuestSession(request.body?.guestSessionId);
      const { error } = await requireSupabase().rpc('claim_guest_path_quiz_results', {
        p_user_id: request.user.uid,
        p_guest_hash: guestHash
      });
      if (error) throw databaseError(error);
      response.json({ migrated: true });
    });

  router.post('/paths/:pathId/course-declaration', optionalAuthenticate,
    rateLimit('course-declaration', 30, 60_000), async (request, response) => {
      const path = getPath(paths, request.params.pathId);
      const courseId = request.body?.courseId;
      const note = request.body?.note ?? '';
      if (typeof courseId !== 'string' || typeof note !== 'string' || note.length > 240) {
        throw httpError(400, 'A valid course ID and a note of at most 240 characters are required.');
      }
      if (!path.items.some(item => item.type === 'course' && item.required && item.id === courseId)) {
        throw httpError(400, 'That course is not a required step in this learning path.');
      }
      const client = requireSupabase();
      const values = request.user
        ? { user_id: request.user.uid, path_id: path.id, course_id: courseId, note: note.trim() }
        : {
            guest_session_hash: hashGuestSession(request.body?.guestSessionId),
            path_id: path.id,
            course_id: courseId,
            note: note.trim()
          };
      const table = request.user ? 'path_course_declarations' : 'guest_path_course_declarations';
      const conflict = request.user ? 'user_id,path_id,course_id' : 'guest_session_hash,path_id,course_id';
      const { error } = await client.from(table).upsert(values, { onConflict: conflict });
      if (error) throw databaseError(error);
      response.json({ pathId: path.id, courseId, declared: true });
    });

  router.post('/paths/:pathId/quiz/start', optionalAuthenticate,
    rateLimit('quiz-start', 12, 60_000), async (request, response) => {
      const path = getPath(paths, request.params.pathId);
      const client = requireSupabase();
      const guestHash = request.user ? null : hashGuestSession(request.body?.guestSessionId);
      const complete = request.user
        ? await areUserStepsComplete(client, request.user.uid, path)
        : isGuestPathComplete(path, request.body?.watchedVideoIds, request.body?.declaredCourseIds, videos);
      if (!complete) {
        throw httpError(409, 'Complete every required watched-video and course-declaration step before starting the quiz.');
      }

      const attemptId = randomUUID();
      const now = Date.now();
      const expiresAt = new Date(now + 30 * 60_000).toISOString();
      const ownerKey = request.user?.uid || `guest:${guestHash}`;
      const prepared = buildQuizAttempt(path);
      const { error } = await client.rpc('record_path_quiz_attempt', {
        p_owner_key: ownerKey,
        p_attempt_id: attemptId,
        p_path_id: path.id,
        p_questions: prepared.privateQuestions,
        p_now_ms: now,
        p_expires_at: expiresAt,
        p_user_id: request.user?.uid || null,
        p_guest_session_hash: guestHash
      });
      if (error) {
        if (error.message?.includes('quiz_attempt_limit')) {
          throw httpError(429, 'You have used all 3 quiz attempts for this path in the last 24 hours.');
        }
        throw databaseError(error);
      }
      response.json({
        attemptId,
        expiresAt: Date.parse(expiresAt),
        questions: prepared.publicQuestions,
        passMark: path.passMark
      });
    });

  router.post('/paths/:pathId/quiz/submit', optionalAuthenticate,
    rateLimit('quiz-submit', 12, 60_000), async (request, response) => {
      const path = getPath(paths, request.params.pathId);
      const attemptId = request.body?.attemptId;
      const answers = request.body?.answers;
      if (typeof attemptId !== 'string' || !/^[0-9a-f-]{36}$/i.test(attemptId)) {
        throw httpError(400, 'A valid quiz attempt is required.');
      }
      const guestHash = request.user ? null : hashGuestSession(request.body?.guestSessionId);
      const ownerKey = request.user?.uid || `guest:${guestHash}`;
      const client = requireSupabase();
      const attempt = await selectOne(client.from('path_quiz_attempts').select('*')
        .eq('attempt_id', attemptId).eq('owner_key', ownerKey));
      if (!attempt || attempt.path_id !== path.id || attempt.used || Date.parse(attempt.expires_at) < Date.now()) {
        throw httpError(400, 'This quiz attempt is invalid, expired, or already submitted.');
      }

      let graded;
      try {
        graded = gradeQuiz(attempt.questions, answers);
      } catch (error) {
        throw httpError(400, error.message);
      }
      const passed = graded.score >= path.passMark;
      const submittedAt = new Date().toISOString();
      const { error } = await client.rpc('complete_path_quiz_attempt', {
        p_attempt_id: attemptId,
        p_owner_key: ownerKey,
        p_passed: passed,
        p_score: graded.score,
        p_submitted_at: submittedAt
      });
      if (error) {
        if (error.message?.includes('quiz_attempt_invalid')) {
          throw httpError(409, 'This quiz attempt has already been submitted.');
        }
        throw databaseError(error);
      }
      response.json({ ...graded, passed, passMark: path.passMark });
    });

  router.post('/certificates/recipient-name', authenticate,
    rateLimit('recipient-name', 10, 60_000), async (request, response) => {
      const name = normalizeRecipientName(request.body?.name);
      const client = requireSupabase();
      const profile = await selectOne(client.from('profiles').select('profile,display_name')
        .eq('id', request.user.uid));
      if (!profile) throw httpError(400, 'Save your profile before setting a certificate name.');
      const savedName = profile.profile?.name || profile.display_name;
      if (typeof savedName === 'string' && savedName.trim() && name !== savedName.trim()) {
        throw httpError(400, 'The certificate name must match the name saved in your profile.');
      }
      const { error } = await client.rpc('set_certificate_recipient_name', {
        p_user_id: request.user.uid,
        p_name: name
      });
      if (error) {
        if (error.message?.includes('certificate_name_locked')) {
          throw httpError(409, 'Certificate name cannot be changed after a certificate is issued.');
        }
        if (error.message?.includes('certificate_name_edit_used')) {
          throw httpError(409, 'The one allowed certificate-name edit has already been used.');
        }
        throw databaseError(error);
      }
      response.json({ recipientName: name });
    });

  router.post('/certificates/issue', authenticate,
    rateLimit('certificate-issue', 5, 60_000), async (request, response) => {
      if (request.body?.consent !== true) {
        throw httpError(400, 'Consent to public display of your name and learning path is required.');
      }
      requireCertificateSecret(certificateSecret);
      const path = getPath(paths, request.body?.pathId);
      const client = requireSupabase();
      const [settings, completed, quizResult] = await Promise.all([
        selectOne(client.from('certificate_settings').select('recipient_name').eq('user_id', request.user.uid)),
        areUserStepsComplete(client, request.user.uid, path),
        selectOne(client.from('path_quiz_results').select('passed,score')
          .eq('user_id', request.user.uid).eq('path_id', path.id).is('guest_session_hash', null))
      ]);
      if (!completed) throw httpError(409, 'Complete every required learning-path step before requesting a certificate.');
      if (!quizResult?.passed) throw httpError(409, 'Pass the final quiz before requesting a certificate.');
      if (!settings) throw httpError(409, 'Set your certificate recipient name before issuing.');
      const record = await getOrCreateCertificate(client, request.user.uid, path, settings.recipient_name, quizResult.score, certificateSecret);
      response.status(201).json(publicOwnerCertificate(record));
    });

  router.get('/certificates/mine', authenticate, async (request, response) => {
    requireCertificateSecret(certificateSecret);
    const { data, error } = await requireSupabase().from('certificates').select('*')
      .eq('user_id', request.user.uid).limit(100);
    if (error) throw databaseError(error);
    response.json((data || []).map(fromDatabaseCertificate)
      .filter(record => verifyCertificateSignature(record, certificateSecret))
      .map(publicOwnerCertificate));
  });

  router.get('/certificates/verify/:certId', rateLimit('certificate-verify', 60, 60_000),
    async (request, response) => {
      const startedAt = Date.now();
      requireCertificateSecret(certificateSecret);
      let result = { status: 'not_found' };
      if (isValidCertificateId(request.params.certId)) {
        const row = await selectOne(requireSupabase().from('certificates').select('*')
          .eq('cert_id', request.params.certId));
        if (row) {
          const record = fromDatabaseCertificate(row);
          if (verifyCertificateSignature(record, certificateSecret)) {
            result = {
              status: record.status === 'valid' ? 'valid' : 'revoked',
              recipientName: record.status === 'valid' ? record.recipientName || null : null,
              pathTitle: record.pathTitle,
              issuedAt: record.issuedAt,
              issuer: CERTIFICATE_ISSUER,
              ...(record.status === 'valid' && record.showScorePublicly === true
                ? { score: record.score }
                : {})
            };
          }
        }
      }
      await delay(Math.max(0, VERIFY_MINIMUM_RESPONSE_MS - (Date.now() - startedAt)));
      response.json(result);
    });

  router.patch('/certificates/:certId/score-visibility', authenticate,
    rateLimit('certificate-visibility', 20, 60_000), async (request, response) => {
      if (!isValidCertificateId(request.params.certId)) throw httpError(404, 'Certificate not found.');
      if (typeof request.body?.showScorePublicly !== 'boolean') {
        throw httpError(400, 'A boolean score visibility choice is required.');
      }
      const updated = await updateOwnedCertificate(
        requireSupabase(), request.params.certId, request.user.uid,
        record => ({ ...record, showScorePublicly: request.body.showScorePublicly }),
        certificateSecret
      );
      response.json(publicOwnerCertificate(updated));
    });

  router.delete('/certificates/:certId', authenticate,
    rateLimit('certificate-delete', 5, 60_000), async (request, response) => {
      if (!isValidCertificateId(request.params.certId)) throw httpError(404, 'Certificate not found.');
      const client = requireSupabase();
      const updated = await updateOwnedCertificate(client, request.params.certId, request.user.uid, record => ({
        ...record,
        uid: null,
        recipientName: null,
        score: null,
        hours: null,
        showScorePublicly: false,
        publicDisplayConsent: false,
        status: 'revoked',
        revocationReason: 'Deleted by certificate owner'
      }), certificateSecret);
      const active = await selectOne(client.from('certificates').select('cert_id')
        .eq('user_id', request.user.uid).eq('status', 'valid'));
      if (!active) {
        const { error } = await client.from('certificate_settings').delete().eq('user_id', request.user.uid);
        if (error) throw databaseError(error);
      }
      response.json({ certId: updated.certId, status: updated.status });
    });

  router.get('/admin/certificates', authenticate, async (request, response) => {
    const client = requireSupabase();
    if (!await isAdmin(client, request.user.uid)) throw httpError(403, 'Administrator access is required.');
    requireCertificateSecret(certificateSecret);
    const { data, error } = await client.from('certificates').select('*')
      .order('issued_at', { ascending: false }).limit(100);
    if (error) throw databaseError(error);
    response.json((data || []).map(fromDatabaseCertificate)
      .filter(record => verifyCertificateSignature(record, certificateSecret))
      .map(record => ({
        certId: record.certId,
        recipientName: record.recipientName,
        pathTitle: record.pathTitle,
        issuedAt: record.issuedAt,
        status: record.status
      })));
  });

  router.post('/admin/certificates/:certId/revoke', authenticate,
    rateLimit('certificate-revoke', 20, 60_000), async (request, response) => {
      const client = requireSupabase();
      if (!await isAdmin(client, request.user.uid)) throw httpError(403, 'Administrator access is required.');
      if (!isValidCertificateId(request.params.certId)) throw httpError(404, 'Certificate not found.');
      const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim() : '';
      if (!reason || reason.length > 240) {
        throw httpError(400, 'A revocation reason of 1-240 characters is required.');
      }
      const updated = await updateOwnedCertificate(client, request.params.certId, null, record => ({
        ...record,
        status: 'revoked',
        revocationReason: reason
      }), certificateSecret);
      response.json({ certId: updated.certId, status: updated.status });
    });

  return router;
}

function throwResultError(result) {
  if (result.error) throw databaseError(result.error);
}

async function selectOne(query) {
  const { data, error } = await query.maybeSingle();
  if (error) throw databaseError(error);
  return data;
}

async function areUserStepsComplete(client, uid, path) {
  const requiredVideos = path.items.filter(item => item.required && item.type === 'video').map(item => item.id);
  const requiredCourses = path.items.filter(item => item.required && item.type === 'course').map(item => item.id);
  const [watched, declared] = await Promise.all([
    requiredVideos.length
      ? client.from('watched_videos').select('video_id').eq('user_id', uid).eq('watched', true).in('video_id', requiredVideos)
      : Promise.resolve({ data: [], error: null }),
    requiredCourses.length
      ? client.from('path_course_declarations').select('course_id').eq('user_id', uid).eq('path_id', path.id).in('course_id', requiredCourses)
      : Promise.resolve({ data: [], error: null })
  ]);
  throwResultError(watched);
  throwResultError(declared);
  return new Set((watched.data || []).map(item => item.video_id)).size === requiredVideos.length
    && new Set((declared.data || []).map(item => item.course_id)).size === requiredCourses.length;
}

function isGuestPathComplete(path, watchedVideoIds, declaredCourseIds, videos) {
  if (!Array.isArray(watchedVideoIds) || watchedVideoIds.length > 200
    || !watchedVideoIds.every(id => typeof id === 'string')
    || !Array.isArray(declaredCourseIds) || declaredCourseIds.length > 200
    || !declaredCourseIds.every(id => typeof id === 'string')) return false;
  const knownVideos = new Set(videos.map(item => item.id));
  if (watchedVideoIds.some(id => !knownVideos.has(id))) return false;
  return isPathComplete(path, watchedVideoIds, declaredCourseIds);
}

function buildQuizAttempt(path) {
  const privateQuestions = shuffle(path.quiz.questions).map(question => {
    const optionOrder = shuffle(question.options.map((text, originalIndex) => ({ text, originalIndex })));
    const orderedOptions = optionOrder.map(option => ({ id: randomUUID(), text: option.text }));
    return {
      id: question.id,
      prompt: question.prompt,
      options: orderedOptions,
      correctOptionId: orderedOptions[optionOrder.findIndex(option => option.originalIndex === question.correctIndex)].id,
      explanation: question.explanation,
      topicTags: question.topicTags
    };
  });
  return {
    privateQuestions,
    publicQuestions: privateQuestions.map(({ correctOptionId, explanation, ...question }) => question)
  };
}

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function getPath(paths, pathId) {
  const path = paths.find(item => item.id === pathId);
  if (!path) throw httpError(404, 'Learning path not found.');
  return path;
}

function hashGuestSession(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw httpError(400, 'A valid guest learning session is required.');
  }
  return createHash('sha256').update(value).digest('hex');
}

async function isAdmin(client, uid) {
  const row = await selectOne(client.from('admins').select('user_id').eq('user_id', uid));
  return Boolean(row);
}

function normalizeRecipientName(value) {
  if (typeof value !== 'string') throw httpError(400, 'Enter your certificate recipient name.');
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw httpError(400, 'Certificate name must be 2-100 characters without control characters.');
  }
  return name;
}

function requireCertificateSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw httpError(503, 'Certificate signing is not configured on the server.');
  }
}

async function getOrCreateCertificate(client, uid, path, recipientName, score, secret) {
  const active = await selectOne(client.from('certificates').select('*')
    .eq('user_id', uid).eq('path_id', path.id).eq('status', 'valid'));
  if (active) {
    const record = fromDatabaseCertificate(active);
    if (!verifyCertificateSignature(record, secret)) {
      throw httpError(409, 'The existing certificate failed its integrity check.');
    }
    return record;
  }

  const record = {
    certId: createCertificateId(),
    uid,
    recipientName,
    pathId: path.id,
    pathTitle: path.title,
    issuedAt: new Date().toISOString(),
    score,
    hours: path.estimatedHours,
    issuer: CERTIFICATE_ISSUER,
    status: 'valid',
    showScorePublicly: false,
    revocationReason: null,
    publicDisplayConsent: true
  };
  record.signature = createCertificateSignature(record, secret);
  const { error } = await client.from('certificates').insert(toDatabaseCertificate(record));
  if (!error) return record;
  if (error.code !== '23505') throw databaseError(error);
  const concurrent = await selectOne(client.from('certificates').select('*')
    .eq('user_id', uid).eq('path_id', path.id).eq('status', 'valid'));
  if (!concurrent) throw databaseError(error);
  const existing = fromDatabaseCertificate(concurrent);
  if (!verifyCertificateSignature(existing, secret)) {
    throw httpError(409, 'The existing certificate failed its integrity check.');
  }
  return existing;
}

async function updateOwnedCertificate(client, certId, ownerUid, update, secret) {
  requireCertificateSecret(secret);
  const row = await selectOne(client.from('certificates').select('*').eq('cert_id', certId));
  if (!row) throw httpError(404, 'Certificate not found.');
  const current = fromDatabaseCertificate(row);
  if (ownerUid && current.uid !== ownerUid) throw httpError(404, 'Certificate not found.');
  if (!verifyCertificateSignature(current, secret)) throw httpError(409, 'Certificate integrity check failed.');
  const updated = update(current);
  updated.signature = createCertificateSignature(updated, secret);
  const { error } = await client.from('certificates').update(toDatabaseCertificate(updated)).eq('cert_id', certId);
  if (error) throw databaseError(error);
  return updated;
}

function fromDatabaseCertificate(row) {
  return {
    certId: row.cert_id,
    uid: row.user_id,
    recipientName: row.recipient_name,
    pathId: row.path_id,
    pathTitle: row.path_title,
    issuedAt: row.issued_at,
    score: row.score,
    hours: row.hours,
    issuer: row.issuer,
    status: row.status,
    showScorePublicly: row.show_score_publicly,
    revocationReason: row.revocation_reason,
    publicDisplayConsent: row.public_display_consent,
    signature: row.signature
  };
}

function toDatabaseCertificate(record) {
  return {
    cert_id: record.certId,
    user_id: record.uid,
    recipient_name: record.recipientName,
    path_id: record.pathId,
    path_title: record.pathTitle,
    issued_at: record.issuedAt,
    score: record.score,
    hours: record.hours,
    issuer: record.issuer,
    status: record.status,
    show_score_publicly: record.showScorePublicly,
    revocation_reason: record.revocationReason,
    public_display_consent: record.publicDisplayConsent,
    signature: record.signature
  };
}

function publicOwnerCertificate(record) {
  const { uid, signature, revocationReason, ...publicRecord } = record;
  return publicRecord;
}

function databaseError(error) {
  const result = new Error(error?.message || 'Supabase request failed.');
  result.code = error?.code;
  result.status = error?.code === 'PGRST116' ? 404 : undefined;
  return result;
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function delay(milliseconds) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds));
}
