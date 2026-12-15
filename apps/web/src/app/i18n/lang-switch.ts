import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HTML_LANG, LOCALE_NAME, LOCALES } from './catalog';
import { I18n } from './i18n';

/** EN · BM · 中文: each button names its language in that language and says so with `lang`. */
@Component({
  selector: 'app-lang-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lang" role="group" [attr.aria-label]="i18n.t('lang.label')">
      @for (l of locales; track l) {
        <button
          type="button"
          class="lang__btn"
          [attr.lang]="htmlLang[l]"
          [attr.aria-pressed]="i18n.locale() === l"
          [attr.data-testid]="'lang-' + l"
          (click)="i18n.set(l)"
        >
          {{ names[l] }}
        </button>
      }
    </div>
  `,
  styles: `
    .lang {
      display: flex;
      gap: 0.25rem;
    }
    .lang__btn {
      font: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      min-width: 44px;
      min-height: 44px;
      padding: 0 0.5rem;
      border-radius: 0.45rem;
      border: 1px solid #fed7aa;
      background: transparent;
      color: #fff7ed;
      cursor: pointer;
    }
    .lang__btn[aria-pressed='true'] {
      background: #fff7ed;
      color: #7c2d12;
    }
    .lang__btn:focus-visible {
      outline-color: #fff7ed;
    }
  `
})
export class LangSwitch {
  readonly i18n = inject(I18n);
  readonly locales = LOCALES;
  readonly names = LOCALE_NAME;
  readonly htmlLang = HTML_LANG;
}
