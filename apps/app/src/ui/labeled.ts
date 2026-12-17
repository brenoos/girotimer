import { Platform } from 'react-native';

/** For a View that is read by its label: on the web, an element without a role has none. */
export const labeled = Platform.OS === 'web' ? ({ role: 'group' } as const) : {};
