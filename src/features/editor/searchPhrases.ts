import type { ResolvedLanguage } from "../../i18n";

/**
 * Localized phrases consumed by @codemirror/search (find/replace panel and
 * announcements). Q-40 requires every app-owned CM panel string in RU and EN.
 */
export function editorPhrases(language: ResolvedLanguage): Record<string, string> {
  if (language === "ru") {
    return {
      Find: "Найти",
      Replace: "Заменить",
      next: "Далее",
      previous: "Назад",
      all: "Все",
      "match case": "С учётом регистра",
      regexp: "Регулярное выражение",
      "by word": "Слово целиком",
      replace: "Заменить",
      "replace all": "Заменить все",
      close: "Закрыть",
      "current match": "Текущее совпадение",
      "on line": "в строке",
      "Go to line": "Перейти к строке",
      go: "Перейти",
      "replaced match on line $": "Заменено совпадение в строке $",
      "replaced $ matches": "Заменено совпадений: $",
    };
  }
  return {
    Find: "Find",
    Replace: "Replace",
    next: "next",
    previous: "previous",
    all: "all",
    "match case": "match case",
    regexp: "regexp",
    "by word": "by word",
    replace: "replace",
    "replace all": "replace all",
    close: "close",
    "current match": "current match",
    "on line": "on line",
    "Go to line": "Go to line",
    go: "go",
    "replaced match on line $": "replaced match on line $",
    "replaced $ matches": "replaced $ matches",
  };
}
