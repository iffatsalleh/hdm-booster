// Round profile photo, or the member's initials when there is none (or the image fails to load).
import { useEffect, useState } from 'preact/hooks';
import { config } from '../lib/config';
import { initials } from '../lib/home';

/** Public URL of a profile photo by its key (the key changes on every upload). */
export function avatarSrc(key: string): string {
  return `${String(config.apiUrl || '').replace(/\/+$/, '')}/api/avatar/${encodeURIComponent(key)}`;
}

export function Avatar({ name, avatarKey, size = 38, src }: {
  name: string | null | undefined;
  avatarKey?: string | null;
  size?: number;
  /** a local data: URL to show instead (e.g. right after upload) */
  src?: string | null;
}) {
  const url = src || (avatarKey ? avatarSrc(avatarKey) : null);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px;flex:none;overflow:hidden`;
  return (
    <span class="avatar" style={style} aria-hidden="true">
      {url && !broken ? (
        <img src={url} alt="" width={size} height={size} loading="lazy" decoding="async"
          style="width:100%;height:100%;object-fit:cover;display:block" onError={() => setBroken(true)} />
      ) : initials(name)}
    </span>
  );
}
