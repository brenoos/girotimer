/**
 * The store Giro points to for smart cubes and smart timers. The address carries Giro's
 * affiliate number and lands on the store's search for "smart", and the coupon gives a
 * discount at checkout.
 */
export const PARTNER_STORE = {
  name: 'Oncube',
  url: 'https://www.oncube.com.br/afiliado-102?to=https%3A%2F%2Fwww.oncube.com.br%2Fbuscar%3Fq%3Dsmart',
  coupon: 'GIRO',
} as const;

/** Brazil's time zones, by their IANA names and the older names some systems still report. */
const BRAZILIAN_TIME_ZONES: ReadonlySet<string> = new Set([
  'America/Araguaina',
  'America/Bahia',
  'America/Belem',
  'America/Boa_Vista',
  'America/Campo_Grande',
  'America/Cuiaba',
  'America/Eirunepe',
  'America/Fortaleza',
  'America/Maceio',
  'America/Manaus',
  'America/Noronha',
  'America/Porto_Acre',
  'America/Porto_Velho',
  'America/Recife',
  'America/Rio_Branco',
  'America/Santarem',
  'America/Sao_Paulo',
  'Brazil/Acre',
  'Brazil/DeNoronha',
  'Brazil/East',
  'Brazil/West',
]);

/**
 * Whether the store is shown: it sells in Brazil, so only to a device whose
 * region is Brazil or whose clock is in a Brazilian time zone. The language
 * says nothing here, and the position of the device is never asked for.
 */
export function partnerStoreShown(
  regionCode: string | null | undefined,
  timeZone: string | null | undefined,
): boolean {
  return regionCode?.toUpperCase() === 'BR' || (!!timeZone && BRAZILIAN_TIME_ZONES.has(timeZone));
}
