import type { LanguageCode } from '../shared/types';

export interface AccountTranslations {
  myAccount: string;
  editProfile: string;
  signInTitle: string;
  signInDesc: string;
  signInBtn: string;
  bottomHome: string;
  bottomExplore: string;
  bottomNewIn: string;
  bottomBag: string;
  bottomMyAccount: string;
  menuMyOrders: string;
  menuMyOrdersSub: string;
  menuMyRewards: string;
  menuMyRewardsSub: string;
  menuMyCoupons: string;
  menuMyCouponsSub: string;
  menuSavedAddresses: string;
  menuSavedAddressesSub: string;
  menuChangeLanguage: string;
  menuChangeLanguageSub: string;
  menuCustomerCare: string;
  menuCustomerCareSub: string;
  menuAccountSettings: string;
  menuAccountSettingsSub: string;
  menuNotifications: string;
  menuNotificationsSub: string;
  menuPrivacyPolicy: string;
  menuPrivacyPolicySub: string;
  menuTermsConditions: string;
  menuTermsConditionsSub: string;
  menuLogout: string;
  menuLogoutSub: string;
  backToAccount: string;
}

export const LANGUAGE_OPTIONS: Array<{ code: LanguageCode; label: string; nativeLabel: string; note: string }> = [
  { code: 'en', label: 'English', nativeLabel: 'English', note: 'Default ZENZE interface' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', note: 'తెలుగు భాషలో ఖాతా మరియు నావిగేషన్' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', note: 'हिन्दी भाषा में खाता और नेविगेशन' },
];

export const ACCOUNT_I18N: Record<LanguageCode, AccountTranslations> = {
  en: {
    myAccount: 'My Account',
    editProfile: 'Edit',
    signInTitle: 'My Account',
    signInDesc: 'Sign in or create your ZENZE account to view orders, earned benefits, coupons, and saved addresses.',
    signInBtn: 'Sign In / Create Account',
    bottomHome: 'Home',
    bottomExplore: 'Explore',
    bottomNewIn: 'New In',
    bottomBag: 'Bag',
    bottomMyAccount: 'My Account',
    menuMyOrders: 'My Orders',
    menuMyOrdersSub: 'View, track, cancel and return orders',
    menuMyRewards: 'My Rewards',
    menuMyRewardsSub: 'Earned savings, atelier tier & referral code',
    menuMyCoupons: 'My Coupons',
    menuMyCouponsSub: 'Available valid coupons & used order codes',
    menuSavedAddresses: 'Saved Addresses',
    menuSavedAddressesSub: 'Add, edit and delete delivery addresses',
    menuChangeLanguage: 'Change Language',
    menuChangeLanguageSub: 'English · తెలుగు · हिन्दी',
    menuCustomerCare: 'Customer Care',
    menuCustomerCareSub: 'Concierge support & fitting assistance',
    menuAccountSettings: 'Account Settings',
    menuAccountSettingsSub: 'Payment preferences & account security',
    menuNotifications: 'Notifications',
    menuNotificationsSub: 'Order updates & promotional alert preferences',
    menuPrivacyPolicy: 'Privacy Policy',
    menuPrivacyPolicySub: 'How ZENZE protects your data & measurements',
    menuTermsConditions: 'Terms & Conditions',
    menuTermsConditionsSub: 'Custom stitching, shipping & return guidelines',
    menuLogout: 'Logout',
    menuLogoutSub: 'Sign out safely from this device',
    backToAccount: 'Back to My Account',
  },
  te: {
    myAccount: 'నా ఖాతా',
    editProfile: 'సవరించు',
    signInTitle: 'నా ఖాతా',
    signInDesc: 'మీ ఆర్డర్లు, రివార్డులు, కూపన్లు మరియు సేవ్ చేసిన చిరునామాలను చూడటానికి సైన్ ఇన్ చేయండి.',
    signInBtn: 'సైన్ ఇన్ / కొత్త ఖాతా',
    bottomHome: 'హోమ్',
    bottomExplore: 'ఎక్స్‌ప్లోర్',
    bottomNewIn: 'న్యూ ఇన్',
    bottomBag: 'బ్యాగ్',
    bottomMyAccount: 'నా ఖాతా',
    menuMyOrders: 'నా ఆర్డర్లు',
    menuMyOrdersSub: 'ఆర్డర్లను చూడండి, ట్రాక్ చేయండి మరియు రద్దు చేయండి',
    menuMyRewards: 'నా రివార్డులు',
    menuMyRewardsSub: 'అసలు పొదుపు, సభ్యత్వ స్థితి & రిఫరల్ కోడ్',
    menuMyCoupons: 'నా కూపన్లు',
    menuMyCouponsSub: 'లభ్యమైన కూపన్లు & ఉపయోగించిన కూపన్లు',
    menuSavedAddresses: 'సేవ్ చేసిన చిరునామాలు',
    menuSavedAddressesSub: 'డెలివరీ చిరునామాలను జోడించండి, సవరించండి & తొలగించండి',
    menuChangeLanguage: 'భాష మార్చండి',
    menuChangeLanguageSub: 'English · తెలుగు · हिन्दी',
    menuCustomerCare: 'కస్టమర్ కేర్',
    menuCustomerCareSub: 'సహాయ కేంద్రం & టైలరింగ్ సహాయం',
    menuAccountSettings: 'ఖాతా సెట్టింగ్‌లు',
    menuAccountSettingsSub: 'చెల్లింపు ప్రాధాన్యతలు & పాస్‌వర్డ్ భద్రత',
    menuNotifications: 'నోటిఫికేషన్లు',
    menuNotificationsSub: 'ఆర్డర్ అప్‌డేట్‌లు & ఆఫర్ అలర్ట్‌లు',
    menuPrivacyPolicy: 'గోప్యతా విధానం',
    menuPrivacyPolicySub: 'మీ డేటా మరియు కొలతల భద్రత వివరాలు',
    menuTermsConditions: 'నిబంధనలు & షరతులు',
    menuTermsConditionsSub: 'కస్టమ్ స్టిచింగ్, డెలివరీ & రిటర్న్ నియమాలు',
    menuLogout: 'లాగ్ అవుట్',
    menuLogoutSub: 'ఈ పరికరం నుండి సురక్షితంగా సైన్ అవుట్ చేయండి',
    backToAccount: 'నా ఖాతాకు తిరిగి వెళ్ళండి',
  },
  hi: {
    myAccount: 'मेरा खाता',
    editProfile: 'संपादित करें',
    signInTitle: 'मेरा खाता',
    signInDesc: 'अपने ऑर्डर, रिवॉर्ड्स, कूपन और सहेजे गए पते देखने के लिए साइन इन करें।',
    signInBtn: 'साइन इन / खाता बनाएँ',
    bottomHome: 'होम',
    bottomExplore: 'एक्सप्लोर',
    bottomNewIn: 'न्यू इन',
    bottomBag: 'बैग',
    bottomMyAccount: 'मेरा खाता',
    menuMyOrders: 'मेरे ऑर्डर',
    menuMyOrdersSub: 'ऑर्डर देखें, ट्रैक करें, रद्द करें और रिटर्न करें',
    menuMyRewards: 'मेरे रिवॉर्ड्स',
    menuMyRewardsSub: 'वास्तविक बचत, मेंबर टियर और रेफ़रल कोड',
    menuMyCoupons: 'मेरे कूपन',
    menuMyCouponsSub: 'उपलब्ध कूपन और उपयोग किए गए कोड',
    menuSavedAddresses: 'सहेजे गए पते',
    menuSavedAddressesSub: 'डिलीवरी पते जोड़ें, बदलें और हटाएँ',
    menuChangeLanguage: 'भाषा बदलें',
    menuChangeLanguageSub: 'English · తెలుగు · हिन्दी',
    menuCustomerCare: 'ग्राहक सेवा',
    menuCustomerCareSub: 'सपोर्ट टीम और फ़िटिंग सहायता',
    menuAccountSettings: 'खाता सेटिंग्स',
    menuAccountSettingsSub: 'भुगतान प्राथमिकताएँ और पासवर्ड सुरक्षा',
    menuNotifications: 'सूचनाएँ',
    menuNotificationsSub: 'ऑर्डर अपडेट और ऑफ़र सूचना सेटिंग्स',
    menuPrivacyPolicy: 'गोपनीयता नीति',
    menuPrivacyPolicySub: 'आपका डेटा और नाप कैसे सुरक्षित रहता है',
    menuTermsConditions: 'नियम एवं शर्तें',
    menuTermsConditionsSub: 'कस्टम स्टिचिंग, शिपिंग और रिटर्न नीति',
    menuLogout: 'लॉग आउट',
    menuLogoutSub: 'इस डिवाइस से सुरक्षित रूप से साइन आउट करें',
    backToAccount: 'मेरे खाते पर वापस जाएँ',
  },
};
