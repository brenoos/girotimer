import { PRIVACY_SECTIONS, privacyDate } from '@/core/legal/legal';
import { LegalDocument } from '@/ui/components/LegalDocument';

/** The privacy policy; its public pages are the address the stores ask for. */
export default function PrivacyScreen() {
  return <LegalDocument name="privacy" sections={PRIVACY_SECTIONS} date={privacyDate} />;
}
