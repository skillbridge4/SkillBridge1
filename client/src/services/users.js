import { requireSupabase } from '../lib/supabase.js';

function assertUserId(uid) {
  if (typeof uid !== 'string' || !uid.trim()) throw new TypeError('A user ID is required.');
}

function uniqueItems(existing = [], incoming = []) {
  if (!Array.isArray(existing) || !Array.isArray(incoming)) {
    throw new TypeError('User collection fields must be arrays.');
  }
  const result = [...existing];
  const keys = new Set(result.map(itemKey));
  for (const item of incoming) {
    const key = itemKey(item);
    if (!keys.has(key)) {
      keys.add(key);
      result.push(item);
    }
  }
  return result;
}

function itemKey(item) {
  if (typeof item === 'string') return item;
  if (item && typeof item === 'object') return item.id || item.internshipId || JSON.stringify(item);
  throw new TypeError('User collection entries must be strings or objects.');
}

function profileFromRow(row) {
  return row?.profile && typeof row.profile === 'object' && !Array.isArray(row.profile)
    ? row.profile
    : {};
}

async function loadUserCollections(uid) {
  const client = requireSupabase();
  const [bookmarks, applications, watchedVideos, profile] = await Promise.all([
    client.from('bookmarks').select('item_id,item_type').eq('user_id', uid),
    client.from('applications').select('id,internship_id,status,notes,applied_at,data').eq('user_id', uid),
    client.from('watched_videos').select('video_id').eq('user_id', uid).eq('watched', true),
    client.from('profiles').select('id,email,display_name,profile,completed_courses,selected_skills').eq('id', uid).maybeSingle()
  ]);
  for (const result of [bookmarks, applications, watchedVideos, profile]) {
    if (result.error) throw result.error;
  }
  const row = profile.data;
  return {
    uid,
    profile: profileFromRow(row),
    bookmarks: (bookmarks.data || []).map(item => item.item_id),
    applications: (applications.data || []).map(item => ({
      ...item.data,
      id: item.id,
      internshipId: item.internship_id,
      status: item.status,
      notes: item.notes || '',
      appliedAt: item.applied_at
    })),
    watchedVideos: (watchedVideos.data || []).map(item => item.video_id),
    completedCourses: row?.completed_courses || [],
    selectedSkills: row?.selected_skills || []
  };
}

export async function getUserById(uid) {
  assertUserId(uid);
  return loadUserCollections(uid);
}

export async function saveUserProfile(uid, profile) {
  assertUserId(uid);
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    throw new TypeError('A profile object is required.');
  }
  const { error } = await requireSupabase().from('profiles').upsert({
    id: uid,
    email: typeof profile.email === 'string' ? profile.email : null,
    display_name: typeof profile.name === 'string' ? profile.name : null,
    profile,
    updated_at: new Date().toISOString()
  }, { onConflict: 'id' });
  if (error) throw error;
}

export async function ensureUserProfile(uid, profile) {
  assertUserId(uid);
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    throw new TypeError('A profile object is required.');
  }
  const client = requireSupabase();
  const { error } = await client.from('profiles').upsert({
    id: uid,
    email: typeof profile.email === 'string' ? profile.email : null,
    display_name: typeof profile.name === 'string' ? profile.name : null,
    profile,
    updated_at: new Date().toISOString()
  }, { onConflict: 'id', ignoreDuplicates: true });
  if (error) throw error;
  return loadUserCollections(uid);
}

export async function mergeUserData(uid, guestData) {
  assertUserId(uid);
  if (!guestData || typeof guestData !== 'object' || Array.isArray(guestData)) {
    throw new TypeError('Guest data is required.');
  }
  const client = requireSupabase();
  const existing = await loadUserCollections(uid);
  const profile = {
    ...existing.profile,
    ...Object.fromEntries(Object.entries(guestData.profile || {})
      .filter(([, value]) => value !== '' && value !== null && value !== undefined))
  };
  const completedCourses = uniqueItems(existing.completedCourses, guestData.completedCourses || []);
  const selectedSkills = uniqueItems(existing.selectedSkills, guestData.selectedSkills || []);

  await saveUserProfile(uid, profile);
  const { error: preferencesError } = await client.from('profiles').update({
    completed_courses: completedCourses,
    selected_skills: selectedSkills,
    updated_at: new Date().toISOString()
  }).eq('id', uid);
  if (preferencesError) throw preferencesError;

  const bookmarkRows = uniqueItems(existing.bookmarks, guestData.bookmarks || []).map(item => {
    const value = typeof item === 'string' ? { item_id: item, item_type: 'internship' } : item;
    const itemId = value.item_id || value.id || value.internshipId;
    if (typeof itemId !== 'string' || !itemId) throw new TypeError('Each bookmark must have an item ID.');
    return { user_id: uid, item_id: itemId, item_type: value.item_type || 'internship' };
  });
  if (bookmarkRows.length) {
    const { error } = await client.from('bookmarks').upsert(bookmarkRows, { onConflict: 'user_id,item_id,item_type' });
    if (error) throw error;
  }

  const applicationRows = uniqueItems(existing.applications, guestData.applications || []).map(item => {
    if (!item || typeof item !== 'object' || typeof item.internshipId !== 'string') {
      throw new TypeError('Each application must reference an internship ID.');
    }
    return {
      user_id: uid,
      id: String(item.id || item.internshipId),
      internship_id: item.internshipId,
      status: item.status || 'Saved',
      notes: item.notes || '',
      applied_at: item.appliedAt || null,
      data: item
    };
  });
  if (applicationRows.length) {
    const { error } = await client.from('applications').upsert(applicationRows, { onConflict: 'user_id,id' });
    if (error) throw error;
  }

  const watchedIds = uniqueItems(existing.watchedVideos, guestData.watchedVideos || []);
  if (watchedIds.length) {
    const { error } = await client.from('watched_videos').upsert(
      watchedIds.map(video_id => ({ user_id: uid, video_id, watched: true })),
      { onConflict: 'user_id,video_id' }
    );
    if (error) throw error;
  }
  return loadUserCollections(uid);
}

export async function syncWatchedVideos(uid, legacyVideoIds = []) {
  assertUserId(uid);
  if (!Array.isArray(legacyVideoIds) || !legacyVideoIds.every(id => typeof id === 'string')) {
    throw new TypeError('A watched video ID list is required.');
  }
  const client = requireSupabase();
  const { data, error } = await client.from('watched_videos')
    .select('video_id')
    .eq('user_id', uid)
    .eq('watched', true);
  if (error) throw error;
  const watchedVideoIds = uniqueItems((data || []).map(item => item.video_id), legacyVideoIds);
  if (watchedVideoIds.length) {
    const { error: upsertError } = await client.from('watched_videos').upsert(
      watchedVideoIds.map(video_id => ({ user_id: uid, video_id, watched: true })),
      { onConflict: 'user_id,video_id' }
    );
    if (upsertError) throw upsertError;
  }
  return watchedVideoIds;
}

export async function updateWatchedVideo(uid, videoId, watched, watchedVideoIds) {
  assertUserId(uid);
  if (typeof videoId !== 'string' || !videoId || typeof watched !== 'boolean'
    || !Array.isArray(watchedVideoIds) || !watchedVideoIds.every(id => typeof id === 'string')) {
    throw new TypeError('A video ID, watched state, and watched video ID list are required.');
  }
  const client = requireSupabase();
  const query = client.from('watched_videos');
  const result = watched
    ? await query.upsert({ user_id: uid, video_id: videoId, watched: true }, { onConflict: 'user_id,video_id' })
    : await query.delete().eq('user_id', uid).eq('video_id', videoId);
  if (result.error) throw result.error;
}
