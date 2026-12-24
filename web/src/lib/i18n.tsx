'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { SupportedLanguage } from '@billix/shared';

const APP_LANG_KEY = 'billix_app_language';
const BILL_LANG_KEY = 'billix_bill_language';

type Dictionary = Record<string, string>;

const EN: Dictionary = {
  'nav.dashboard': 'Dashboard',
  'nav.billing': 'Billing',
  'nav.inventory': 'Inventory',
  'nav.transactions': 'Transactions',
  'nav.operations': 'Operations',
  'nav.settings': 'Settings',
  'nav.logout': 'Logout',
  'status.online': 'Online & Synced',
  'status.offline': 'Offline Mode',
  'status.standalone': 'Offline Standalone',
  'status.pending': 'Pending Sync',
  'dash.title': 'Overview',
  'dash.subtitle': 'Detailed month-wise performance & inventory intelligence',
  'dash.exportPdf': 'Export PDF',
  'dash.monthlySales': 'Monthly Sales',
  'dash.grossProfit': 'Gross Profit',
  'dash.totalOrders': 'Total Orders',
  'dash.lowStock': 'Low-Stock Alerts',
  'bill.searchPlaceholder': 'Scan barcode or search products (F2)...',
  'bill.allProducts': 'All Products',
  'bill.cartDetails': 'Cart Details',
  'bill.holdBill': 'Hold Bill',
  'bill.heldBills': 'Held Bills',
  'bill.cash': 'Cash',
  'bill.qrOnline': 'QR (Online)',
  'bill.confirmPrint': 'Confirm & Print Bill',
  'bill.subtotal': 'Subtotal',
  'bill.tax': 'GST Tax',
  'bill.discount': 'Discount',
  'bill.grandTotal': 'Grand Total',
  'bill.emptyCart': 'Tap a product or scan a barcode to start billing',
  'receipt.taxInvoice': 'TAX INVOICE',
  'receipt.billNo': 'Bill No',
  'receipt.date': 'Date',
  'receipt.item': 'Item',
  'receipt.qty': 'Qty',
  'receipt.rate': 'Rate',
  'receipt.amount': 'Amt',
  'receipt.subtotal': 'Subtotal',
  'receipt.gst': 'GST',
  'receipt.discount': 'Discount',
  'receipt.total': 'TOTAL',
  'receipt.paymentMode': 'Mode',
  'receipt.thankYou': 'Thank you for shopping with us!',
  'inv.title': 'Inventory & Stock',
  'inv.addProduct': 'Add Product',
  'tx.title': 'Transaction History',
  'ops.title': 'Shift Operations & Khata',
  'set.title': 'Store Settings',
};

const TA: Dictionary = {
  'nav.dashboard': 'டாஷ்போர்டு',
  'nav.billing': 'பில்லிங்',
  'nav.inventory': 'சரக்கு',
  'nav.transactions': 'பரிவர்த்தனைகள்',
  'nav.operations': 'செயல்பாடுகள்',
  'nav.settings': 'அமைப்புகள்',
  'nav.logout': 'வெளியேறு',
  'status.online': 'ஆன்லைன் & ஒத்திசைவு',
  'status.offline': 'ஆஃப்லைன் நிலை',
  'status.standalone': 'தனித்த ஆஃப்லைன்',
  'status.pending': 'ஒத்திசைவு நிலுவை',
  'dash.title': 'கண்ணோட்டம்',
  'dash.subtitle': 'மாதாந்திர விற்பனை மற்றும் சரக்கு விவரம்',
  'dash.exportPdf': 'PDF பதிவிறக்கம்',
  'dash.monthlySales': 'மாதாந்திர விற்பனை',
  'dash.grossProfit': 'மொத்த லாபம்',
  'dash.totalOrders': 'மொத்த பில்கள்',
  'dash.lowStock': 'குறைந்த சரக்கு',
  'bill.searchPlaceholder': 'பார்கோடு ஸ்கேன் அல்லது தேடல் (F2)...',
  'bill.allProducts': 'அனைத்து பொருட்கள்',
  'bill.cartDetails': 'பில் விவரம்',
  'bill.holdBill': 'நிறுத்தி வை',
  'bill.heldBills': 'நிறுத்திய பில்கள்',
  'bill.cash': 'ரொக்கம் (Cash)',
  'bill.qrOnline': 'QR (ஆன்லைன்)',
  'bill.confirmPrint': 'உறுதி செய்து அச்சிடு',
  'bill.subtotal': 'கூட்டுத்தொகை',
  'bill.tax': 'GST வரி',
  'bill.discount': 'தள்ளுபடி',
  'bill.grandTotal': 'மொத்த தொகை',
  'bill.emptyCart': 'பில் செய்ய பொருளை தேர்வு செய்யவும்',
  'receipt.taxInvoice': 'வரி ரசீது',
  'receipt.billNo': 'பில் எண்',
  'receipt.date': 'தேதி',
  'receipt.item': 'பொருள்',
  'receipt.qty': 'அளவு',
  'receipt.rate': 'விலை',
  'receipt.amount': 'தொகை',
  'receipt.subtotal': 'கூட்டுத்தொகை',
  'receipt.gst': 'GST வரி',
  'receipt.discount': 'தள்ளுபடி',
  'receipt.total': 'மொத்தம்',
  'receipt.paymentMode': 'முறை',
  'receipt.thankYou': 'வருகைக்கு நன்றி! மீண்டும் வருக!',
  'inv.title': 'சரக்கு மேலாண்மை',
  'inv.addProduct': 'பொருள் சேர்க்க',
  'tx.title': 'பில் வரலாறு',
  'ops.title': 'ஷிப்ட் & கடன் கணக்கு',
  'set.title': 'கடை அமைப்புகள்',
};

const HI: Dictionary = {
  'nav.dashboard': 'डैशबोर्ड',
  'nav.billing': 'बिलिंग',
  'nav.inventory': 'इन्वेंटरी',
  'nav.transactions': 'लेन-देन',
  'nav.operations': 'संचालन',
  'nav.settings': 'सेटिंग्स',
  'nav.logout': 'लॉगआउट',
  'status.online': 'ऑनलाइन व सिंक',
  'status.offline': 'ऑफ़लाइन मोड',
  'status.standalone': 'स्टैंडअलोन ऑफ़लाइन',
  'status.pending': 'सिंक बाकी',
  'dash.title': 'अवलोकन',
  'dash.subtitle': 'मासिक बिक्री और स्टॉक विश्लेषण',
  'dash.exportPdf': 'PDF डाउनलोड',
  'dash.monthlySales': 'मासिक बिक्री',
  'dash.grossProfit': 'सकल लाभ',
  'dash.totalOrders': 'कुल ऑर्डर',
  'dash.lowStock': 'कम स्टॉक अलर्ट',
  'bill.searchPlaceholder': 'बारकोड स्कैन करें या खोजें (F2)...',
  'bill.allProducts': 'सभी उत्पाद',
  'bill.cartDetails': 'बिल विवरण',
  'bill.holdBill': 'बिल होल्ड करें',
  'bill.heldBills': 'होल्ड किए गए बिल',
  'bill.cash': 'नकद (Cash)',
  'bill.qrOnline': 'QR (ऑनलाइन)',
  'bill.confirmPrint': 'पुष्टि करें और प्रिंट करें',
  'bill.subtotal': 'उप-योग',
  'bill.tax': 'GST कर',
  'bill.discount': 'छूट',
  'bill.grandTotal': 'कुल योग',
  'bill.emptyCart': 'बिलिंग शुरू करने के लिए उत्पाद चुनें या स्कैन करें',
  'receipt.taxInvoice': 'कर चालान',
  'receipt.billNo': 'बिल संख्या',
  'receipt.date': 'दिनांक',
  'receipt.item': 'वस्तु',
  'receipt.qty': 'मात्रा',
  'receipt.rate': 'दर',
  'receipt.amount': 'राशि',
  'receipt.subtotal': 'उप-योग',
  'receipt.gst': 'GST',
  'receipt.discount': 'छूट',
  'receipt.total': 'कुल',
  'receipt.paymentMode': 'भुगतान',
  'receipt.thankYou': 'खरीदारी के लिए धन्यवाद!',
  'inv.title': 'स्टॉक व इन्वेंटरी',
  'inv.addProduct': 'उत्पाद जोड़ें',
  'tx.title': 'बिल इतिहास',
  'ops.title': 'शिफ्ट व खाता बही',
  'set.title': 'स्टोर सेटिंग्स',
};

const DICTIONARIES: Record<SupportedLanguage, Dictionary> = {
  en: EN,
  ta: TA,
  hi: HI,
};

interface I18nContextValue {
  appLanguage: SupportedLanguage;
  billLanguage: SupportedLanguage;
  setAppLanguage: (lang: SupportedLanguage) => void;
  setBillLanguage: (lang: SupportedLanguage) => void;
  t: (key: string) => string;
  tBill: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [appLanguage, setAppLanguageState] = useState<SupportedLanguage>('en');
  const [billLanguage, setBillLanguageState] = useState<SupportedLanguage>('en');

  useEffect(() => {
    const savedApp = window.localStorage.getItem(APP_LANG_KEY) as SupportedLanguage | null;
    const savedBill = window.localStorage.getItem(BILL_LANG_KEY) as SupportedLanguage | null;
    if (savedApp && (savedApp === 'en' || savedApp === 'ta' || savedApp === 'hi')) {
      setAppLanguageState(savedApp);
    }
    if (savedBill && (savedBill === 'en' || savedBill === 'ta' || savedBill === 'hi')) {
      setBillLanguageState(savedBill);
    }
  }, []);

  const setAppLanguage = useCallback((lang: SupportedLanguage) => {
    setAppLanguageState(lang);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(APP_LANG_KEY, lang);
    }
  }, []);

  const setBillLanguage = useCallback((lang: SupportedLanguage) => {
    setBillLanguageState(lang);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BILL_LANG_KEY, lang);
    }
  }, []);

  const t = useCallback(
    (key: string) => DICTIONARIES[appLanguage][key] ?? EN[key] ?? key,
    [appLanguage],
  );

  const tBill = useCallback(
    (key: string) => DICTIONARIES[billLanguage][key] ?? EN[key] ?? key,
    [billLanguage],
  );

  return (
    <I18nContext.Provider
      value={{
        appLanguage,
        billLanguage,
        setAppLanguage,
        setBillLanguage,
        t,
        tBill,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
