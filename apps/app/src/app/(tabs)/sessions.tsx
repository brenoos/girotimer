import { Redirect } from 'expo-router';

/**
 * The address of the desk's Sessions panel, which `Desk` draws by the path. The
 * phone has no such page: the sessions open from the session's name.
 */
export default function SessionsScreen() {
  return <Redirect href="/" />;
}
