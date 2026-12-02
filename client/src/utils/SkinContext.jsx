import React, { createContext, useContext, useState, useEffect } from 'react';
import { getActiveSkin } from './useSkin';

const SkinContext = createContext(null);

export function SkinProvider({ children }) {
  const [skin, setSkin] = useState(getActiveSkin);

  useEffect(() => {
    const updateSkin = () => {
      const current = getActiveSkin();
      setSkin((prev) => (prev === current ? prev : current));
    };

    window.addEventListener('a11y-skin-changed', updateSkin);
    window.addEventListener('storage', updateSkin);

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes' && m.attributeName === 'class') {
          updateSkin();
          break;
        }
      }
    });

    if (document.body) {
      observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    return () => {
      window.removeEventListener('a11y-skin-changed', updateSkin);
      window.removeEventListener('storage', updateSkin);
      observer.disconnect();
    };
  }, []);

  return <SkinContext.Provider value={skin}>{children}</SkinContext.Provider>;
}

export function useSkinFromContext() {
  return useContext(SkinContext);
}
