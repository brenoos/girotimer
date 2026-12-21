import { TERMS_SECTIONS, termsDate } from '@/core/legal/legal';
import { LegalDocument } from '@/ui/components/LegalDocument';

/** The terms of use; their public pages are the address Google Play asks for. */
export default function TermsScreen() {
  return <LegalDocument name="terms" sections={TERMS_SECTIONS} date={termsDate} />;
}
