import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal } from '@angular/core';
import {
  localName,
  type DomainError,
  type OtherNames,
  type PickedOption,
  type Table
} from '@meja/domain';
import {
  domainMs,
  domainZh,
  en,
  HTML_LANG,
  LOCALES,
  ms,
  zh,
  type Locale,
  type UiKey
} from './catalog';

/** Where the chosen language is kept (separate from the order data in `meja.state`). */
export const LOCALE_KEY = 'meja.locale';

export type Params = Readonly<Record<string, string | number>>;

const UI: Record<Locale, Record<UiKey, string>> = { en, ms, zh };

/** Fills `{name}` placeholders; an unknown placeholder is left as it is (visible in tests). */
export function fill(template: string, params: Params = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole
  );
}

/** A domain error's params with its name params in `locale` (missing translation: as given). */
export function localParams(e: Pick<DomainError, 'params' | 'paramNames'>, locale: Locale): Params {
  const out: Record<string, string | number> = { ...e.params };
  for (const [param, names] of Object.entries(e.paramNames)) {
    const value = out[param];
    if (typeof value === 'string') out[param] = localName({ name: value, names }, locale);
  }
  return out;
}

/**
 * First visit: the browser's language (ms / zh, else English). Later: the saved choice. A saved
 * value that is not one of the app's languages is ignored.
 */
export function pickLocale(saved: string | null, languages: readonly string[]): Locale {
  if (saved !== null && (LOCALES as readonly string[]).includes(saved)) return saved as Locale;
  for (const lang of languages) {
    const base = lang.toLowerCase().split('-')[0];
    if (base === 'ms' || base === 'zh' || base === 'en') return base;
  }
  return 'en';
}

/** The chosen language, the text lookup, and `<html lang>` + the page title kept in step. */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly doc = inject(DOCUMENT);
  private readonly storage: Storage | null =
    typeof localStorage === 'undefined' ? null : localStorage;

  readonly locale = signal<Locale>(
    pickLocale(
      this.read(),
      globalThis.navigator?.languages ?? [globalThis.navigator?.language ?? 'en']
    )
  );

  constructor() {
    effect(() => {
      const locale = this.locale();
      this.doc.documentElement.lang = HTML_LANG[locale];
      this.doc.title = this.t('app.title');
    });
  }

  set(locale: Locale): void {
    this.locale.set(locale);
    try {
      this.storage?.setItem(LOCALE_KEY, locale);
    } catch {
      // Private mode / full storage: the choice still holds for this visit.
    }
  }

  t(key: UiKey, params?: Params): string {
    return fill(UI[this.locale()][key], params);
  }

  /** A stall, item, choice or order line name in the chosen language (the shop's translation). */
  name(thing: { readonly name: string; readonly names?: OtherNames | undefined }): string {
    return localName(thing, this.locale());
  }

  /** A table's label in the chosen language ("Meja 3", "3 号桌"); `fallback` if there is no table. */
  tableLabel(table: Table | null | undefined, fallback = ''): string {
    return table ? localName({ name: table.label, names: table.names }, this.locale()) : fallback;
  }

  /** Picked options of an order line, e.g. "Iced (ais), Condensed milk" / "冰 (ais)、炼奶". */
  optionList(options: readonly PickedOption[]): string {
    return options
      .map((o) => localName({ name: o.optionName, names: o.optionNames }, this.locale()))
      .join(this.locale() === 'zh' ? '、' : ', ');
  }

  /**
   * A domain error in the chosen language (English: the domain's own message). Shop names inside
   * it (item, choice) use the shop's translation when there is one: "美禄 (Milo) 已售完。".
   */
  error(e: DomainError): string {
    const locale = this.locale();
    if (locale === 'en') return e.message;
    return fill((locale === 'ms' ? domainMs : domainZh)[e.key], localParams(e, locale));
  }

  private read(): string | null {
    try {
      return this.storage?.getItem(LOCALE_KEY) ?? null;
    } catch {
      return null;
    }
  }
}
