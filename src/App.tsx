import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './lib/firebase.ts';
import { CustomerStorefront } from './components/CustomerStorefront.tsx';
import { AdminPortal } from './components/AdminPortal.tsx';

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigateTo(nextPath: string) {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  if (isAdminPath(pathname)) {
    return (
      <AdminPortal
        firebaseUser={firebaseUser}
        authReady={authReady}
        onNavigateStore={() => navigateTo('/')}
      />
    );
  }

  return (
    <CustomerStorefront
      firebaseUser={firebaseUser}
      authReady={authReady}
      onNavigateAdmin={() => navigateTo('/admin/')}
    />
  );
}
