"use client";

import {useEffect, useState} from 'react';
import {useLocale} from 'next-intl';
import {createAppSession} from '../lib/app-session';
import {hasSessionHint} from '../lib/auth-session';
import {collectionSharedHref} from '../lib/app-routes';
import {localePath} from '../lib/i18n/types';
import {useT} from '../lib/i18n/client';
import {decodeTeachingStatus} from '../lib/collection-teaching';

/** Public browsing stays anonymous; existing members verify their permission before seeing the request entry. */
export function PublicTeachingEntry({code}: {code: string}) {
  const t = useT('teacher'), locale = useLocale();
  const [allowed, setAllowed] = useState(false);
  const [canUse, setCanUse] = useState(false);
  useEffect(() => {
    let active = true;
    const session = createAppSession(() => {if (active) setAllowed(false);});
    const verify = async () => {
      let hinted = false;
      try {hinted = hasSessionHint(localStorage);} catch { /* Storage may be unavailable on a public page. */ }
      try {
        const result = await session.restore(hinted);
        if (result.status !== 'ready' || !result.permissions.includes('teacher:use')) {if (active) setAllowed(false); return;}
        const status = await session.request(`/api/v1/collection-teaching/shared/${code}`, decodeTeachingStatus);
        if (active) {setAllowed(!status.own); setCanUse(status.allowed);}
      } catch {if (active) setAllowed(false);}
    };
    void verify();
    return () => {active = false; session.close();};
  }, [code]);
  return allowed ? <a className="button secondary" data-testid="public-teaching-request" href={localePath(collectionSharedHref(code), locale)}>{t(canUse ? 'teachUse' : 'grantRequest')}</a> : null;
}
