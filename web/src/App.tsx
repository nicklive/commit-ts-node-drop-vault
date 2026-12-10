import { useState } from 'react';
import { AppShell, Container } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { ApiStatus } from './components/ApiStatus';
import { Header, type View } from './components/Header';
import { LoginModal } from './components/LoginModal';
import { OffersPage } from './pages/OffersPage';
import { PurchasesPage } from './pages/PurchasesPage';

export function App() {
  const [view, setView] = useState<View>('offers');
  const [loginOpened, login] = useDisclosure(false);

  return (
    <AppShell header={{ height: 64 }} footer={{ height: 32 }} padding="md">
      <AppShell.Header>
        <Header view={view} onViewChange={setView} onLoginClick={login.open} />
      </AppShell.Header>

      <AppShell.Main>
        <Container size="xl" px={0}>
          {view === 'offers' ? <OffersPage onLoginClick={login.open} onShowPurchases={() => setView('purchases')} /> : <PurchasesPage onLoginClick={login.open} />}
        </Container>
      </AppShell.Main>

      <AppShell.Footer>
        <ApiStatus />
      </AppShell.Footer>

      <LoginModal opened={loginOpened} onClose={login.close} />
    </AppShell>
  );
}
