export const PROFILE_AVATAR_BUCKET = 'profile-avatars';
export const PROFILE_AVATAR_PREFIX = `${PROFILE_AVATAR_BUCKET}/`;

export function getProfileAvatarPath(profile) {
  if (profile?.avatar_path) return profile.avatar_path;
  const value = profile?.avatar_url || '';
  if (value.startsWith(PROFILE_AVATAR_PREFIX)) return value.slice(PROFILE_AVATAR_PREFIX.length);

  const publicMarker = `/storage/v1/object/public/${PROFILE_AVATAR_BUCKET}/`;
  const signedMarker = `/storage/v1/object/sign/${PROFILE_AVATAR_BUCKET}/`;
  const marker = value.includes(publicMarker) ? publicMarker : value.includes(signedMarker) ? signedMarker : '';
  if (!marker) return '';
  try { return decodeURIComponent(value.split(marker)[1].split('?')[0]); } catch { return value.split(marker)[1].split('?')[0]; }
}

export async function resolveProfileAvatar(client, profile) {
  if (!profile) return profile;
  const path = getProfileAvatarPath(profile);
  if (!path || !client) return { ...profile, avatar_path: path || '' };
  let signedUrl = '';
  try {
    const { data, error } = await client.storage.from(PROFILE_AVATAR_BUCKET).createSignedUrl(path, 86400);
    if (!error) signedUrl = data?.signedUrl || '';
  } catch {
    // A missing connection should not prevent opening the rest of the app.
  }
  return {
    ...profile,
    avatar_path: path,
    avatar_url: signedUrl,
  };
}

export async function resolveProfileAvatars(client, profiles = []) {
  return Promise.all((profiles || []).map((profile) => resolveProfileAvatar(client, profile)));
}
