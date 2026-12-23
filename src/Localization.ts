export type Language = "de" | "en";

let language: Language | undefined;

function readStorage(scope: "sessionStorage" | "localStorage", key: string): string | null {
    try {
        return window[scope].getItem(key);
    } catch (error) {
        console.error(`Cannot read ${scope}:`, error);
        return null;
    }
}

export function getLanguage(): Language {
    if (!language) {
        const locale = readStorage("sessionStorage", "portal-display-locale") ||
            readStorage("localStorage", "locale") ||
            readStorage("sessionStorage", "locale") ||
            navigator.language;
        language = locale.toLowerCase().startsWith("de") ? "de" : "en";
    }
    return language;
}
