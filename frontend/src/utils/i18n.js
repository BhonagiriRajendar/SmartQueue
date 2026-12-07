import { useState, useEffect, useCallback } from 'react';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
];

export const translations = {
  en: {
    // Common
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    search: 'Search',
    loading: 'Loading...',
    error: 'Error',
    success: 'Success',
    confirm: 'Confirm',
    close: 'Close',

    // Queue statuses
    waiting: 'Waiting',
    approaching: 'Approaching',
    called: 'Called',
    in_consultation: 'In Consultation',
    completed: 'Completed',
    skipped: 'Skipped',
    cancelled: 'Cancelled',

    // Patient page
    your_token: 'Your Token',
    patients_ahead: 'Patients Ahead',
    estimated_wait: 'Estimated Wait',
    current_serving: 'Currently Serving',
    queue_paused: 'Queue Paused',

    // Misc
    token_called: 'Token Called',
    your_turn: 'Your turn now',
    scan_qr: 'Scan QR Code',
    enter_token: 'Enter Token Number',
  },
  te: {
    // Common
    save: 'భద్రపరచు',
    cancel: 'రద్దు చేయి',
    delete: 'తొలగించు',
    edit: 'సవరించు',
    search: 'వెతకండి',
    loading: 'లోడ్ అవుతోంది...',
    error: 'లోపం',
    success: 'విజయవంతమైంది',
    confirm: 'నిర్ధారించండి',
    close: 'మూసివేయి',

    // Queue statuses
    waiting: 'వేచి ఉన్నారు',
    approaching: 'త్వరలో మీ వంతు',
    called: 'పిలిచారు',
    in_consultation: 'వైద్యుల వద్ద',
    completed: 'పూర్తయింది',
    skipped: 'దాటవేయబడింది',
    cancelled: 'రద్దు చేయబడింది',

    // Patient page
    your_token: 'మీ టోకెన్',
    patients_ahead: 'మీ ముందు ఉన్న రోగులు',
    estimated_wait: 'అంచనా వేసిన సమయం',
    current_serving: 'ప్రస్తుతం సేవలందిస్తున్నది',
    queue_paused: 'వరుస తాత్కాలికంగా నిలిపివేయబడింది',

    // Misc
    token_called: 'టోకెన్ పిలవబడింది',
    your_turn: 'ఇప్పుడు మీ వంతు!',
    scan_qr: 'QR కోడ్ స్కాన్ చేయండి',
    enter_token: 'టోకెన్ నంబర్ నమోదు చేయండి',
  },
  hi: {
    // Common
    save: 'सुरक्षित करें',
    cancel: 'रद्द करें',
    delete: 'हटाएं',
    edit: 'संपादित करें',
    search: 'खोजें',
    loading: 'लोड हो रहा है...',
    error: 'त्रुटि',
    success: 'सफल',
    confirm: 'पुष्टि करें',
    close: 'बंद करें',

    // Queue statuses
    waiting: 'प्रतीక్షారత',
    approaching: 'शीघ्र ही आपकी बारी',
    called: 'बुलाया गया',
    in_consultation: 'परामर्श जारी',
    completed: 'पूर्ण',
    skipped: 'छोड़ा गया',
    cancelled: 'रद्द किया गया',

    // Patient page
    your_token: 'आपका टोकन',
    patients_ahead: 'आपसे पहले मरीज',
    estimated_wait: 'अनुमानित प्रतीक्षा समय',
    current_serving: 'वर्तमान में सेवा जारी',
    queue_paused: 'कतार अस्थायी रूप से रुकी हुई है',

    // Misc
    token_called: 'टोकन बुलाया गया',
    your_turn: 'अब आपकी बारी है!',
    scan_qr: 'QR कोड स्कैन करें',
    enter_token: 'टोकन नंबर दर्ज करें',
  },
};

const STORAGE_LANG_KEY = 'sq_preferred_lang';

/**
 * Translate a key into the target language with fallback to English
 * @param {string} key
 * @param {string} [lang='en']
 * @returns {string}
 */
export function translate(key, lang = 'en') {
  if (!key) return '';
  const langSet = translations[lang] || translations.en;
  if (langSet && langSet[key] !== undefined) {
    return langSet[key];
  }
  return translations.en[key] !== undefined ? translations.en[key] : key;
}

/**
 * React hook for internationalization
 * @returns {{
 *   t: (key: string) => string,
 *   language: string,
 *   setLanguage: (lang: string) => void,
 *   languages: Array<{ code: string, name: string, nativeName: string }>
 * }}
 */
export function useTranslation() {
  const [language, setLanguageState] = useState(() => {
    return localStorage.getItem(STORAGE_LANG_KEY) || 'en';
  });

  const setLanguage = useCallback((newLang) => {
    if (translations[newLang]) {
      localStorage.setItem(STORAGE_LANG_KEY, newLang);
      setLanguageState(newLang);
      window.dispatchEvent(new CustomEvent('sq:language_change', { detail: newLang }));
    }
  }, []);

  useEffect(() => {
    const handleLanguageChange = (e) => {
      if (e.detail && translations[e.detail]) {
        setLanguageState(e.detail);
      }
    };

    window.addEventListener('sq:language_change', handleLanguageChange);
    return () => window.removeEventListener('sq:language_change', handleLanguageChange);
  }, []);

  const t = useCallback(
    (key) => {
      return translate(key, language);
    },
    [language]
  );

  return {
    t,
    language,
    setLanguage,
    languages: SUPPORTED_LANGUAGES,
  };
}

export default translate;
