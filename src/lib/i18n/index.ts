// Browser-safe. Each area keeps its strings in src/lib/i18n/<area>.ts as a Dict.
export type Lang = 'en' | 'ta';
export type Dict = Record<string, { en: string; ta?: string }>;

export const LANG_COOKIE = 'lang';

/** Tamil when available, English otherwise; an unknown key shows the key (easy to spot). */
export function t<D extends Dict>(dict: D, key: keyof D & string, lang: Lang): string {
	const entry = dict[key];
	if (!entry) return key;
	return (lang === 'ta' && entry.ta) || entry.en;
}

/** Reads the `lang` cookie; anything other than `ta` is English. */
export function getLang(event: { cookies: { get(name: string): string | undefined } }): Lang {
	return event.cookies.get(LANG_COOKIE) === 'ta' ? 'ta' : 'en';
}
