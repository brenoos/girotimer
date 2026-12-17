import { Redirect, useLocalSearchParams } from 'expo-router';

import { caseNamed } from '@/core/cube/cases';
import { CaseView } from '@/ui/train/CaseView';

export default function CaseRoute() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const item = caseNamed(name);
  return item ? <CaseView item={item} /> : <Redirect href="/practice" />;
}
