import { Screen } from '../../components/Screen';
import { AccountFlow } from '../../components/AccountFlow';
import { Notice } from '../../components/ui';
import { useAccount } from '../../state/useAccount';

/** Settings, Account: sign in or out of the email account the admin approves. */
export default function AccountScreen() {
  const a = useAccount();
  return (
    <Screen title="Account" subtitle={a.email ?? 'Not signed in'}>
      {!a.available ? <Notice icon="info">Accounts are not set up in this build.</Notice> : <AccountFlow inSettings />}
    </Screen>
  );
}
