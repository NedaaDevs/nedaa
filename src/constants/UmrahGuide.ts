import {
  SAI_DIRECTION,
  UMRAH_AUDIENCE,
  UMRAH_COUNTED_RITE,
  UMRAH_NOTE_DRAWING,
  UMRAH_STEP_CONTENT,
  UMRAH_TIMED_RITE,
  type SaiDirection,
  type TimedRite,
} from "@/enums/umrah";
import type { Stage } from "@/types/umrah";

/** The laps of Tawaf and of Sa'i. */
export const UMRAH_LAPS = 7;

/** Where a Sa'i lap heads, as the step screen and the resume card say it. */
export const SAI_WAY_HEADING: Record<SaiDirection, string> = {
  [SAI_DIRECTION.SAFA_TO_MARWA]: "umrah.home.toMarwa",
  [SAI_DIRECTION.MARWA_TO_SAFA]: "umrah.home.toSafa",
};

/** Ihram's step where the intention is made, where Ihram is entered. */
export const IHRAM_INTENTION_STEP = "ihram-niyyah";

export const UMRAH_STAGES: Stage[] = [
  {
    id: "ihram",
    titleKey: "umrah.stages.ihram.title",
    subtitleKey: "umrah.stages.ihram.subtitle",
    iconName: "shirt",
    steps: [
      {
        id: "ihram-miqat-ref",
        type: "reference",
        titleKey: "umrah.steps.ihram.miqat.title",
        descriptionKey: "umrah.steps.ihram.miqat.description",
        content: UMRAH_STEP_CONTENT.MIQAT,
      },
      {
        id: "ihram-ghusl",
        type: "instruction",
        titleKey: "umrah.steps.ihram.ghusl.title",
        descriptionKey: "umrah.steps.ihram.ghusl.description",
      },
      {
        id: "ihram-garments-ref",
        type: "reference",
        titleKey: "umrah.steps.ihram.garments.title",
        audienceDescription: {
          men: "umrah.steps.ihram.garments.man",
          women: "umrah.steps.ihram.garments.woman",
          both: "umrah.steps.ihram.garments.both",
        },
        content: UMRAH_STEP_CONTENT.GARMENTS,
      },
      {
        id: "ihram-prayer",
        type: "instruction",
        titleKey: "umrah.steps.ihram.prayer.title",
        descriptionKey: "umrah.steps.ihram.prayer.description",
      },
      {
        id: IHRAM_INTENTION_STEP,
        type: "dua",
        titleKey: "umrah.steps.ihram.niyyah.title",
        descriptionKey: "umrah.steps.ihram.niyyah.description",
        dua: {
          id: "niyyah",
          arabic: "اللَّهُمَّ إِنِّي أُرِيدُ الْعُمْرَةَ فَيَسِّرْهَا لِي وَتَقَبَّلْهَا مِنِّي",
          transliteration: {
            en: "Allāhumma innī urīdul-'umrata fa yassir-hā lī wa taqabbal-hā minnī",
            ms: "Allāhumma innī urīdul-'umrata fa yassir-hā lī wa taqabbal-hā minnī",
            ur: "اللہم انی ارید العمرۃ فیسرہا لی وتقبلہا منی",
          },
          translation: {
            en: "O Allah, I intend to perform Umrah, so make it easy for me and accept it from me.",
            ar: "دعاء نية العمرة عند الإحرام",
            ms: "Ya Allah, aku berniat untuk menunaikan Umrah, maka permudahkanlah untukku dan terimalah daripadaku.",
            ur: "اے اللہ! میں عمرہ کا ارادہ رکھتا ہوں، اسے میرے لیے آسان فرما اور مجھ سے قبول فرما۔",
          },
          source: "umrah.sources.commonSupplication",
        },
      },
      {
        id: "ihram-talbiyah",
        type: "dua",
        titleKey: "umrah.steps.ihram.talbiyah.title",
        descriptionKey: "umrah.steps.ihram.talbiyah.when",
        audienceNote: {
          men: "umrah.steps.ihram.talbiyah.men",
          women: "umrah.steps.ihram.talbiyah.women",
        },
        dua: {
          id: "talbiyah",
          arabic:
            "لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ، لَبَّيْكَ لَا شَرِيكَ لَكَ لَبَّيْكَ، إِنَّ الْحَمْدَ وَالنِّعْمَةَ لَكَ وَالْمُلْكَ، لَا شَرِيكَ لَكَ",
          transliteration: {
            en: "Labbayk Allāhumma labbayk, labbayk lā sharīka laka labbayk, inna al-ḥamda wan-ni'mata laka wal-mulk, lā sharīka lak",
            ms: "Labbayk Allāhumma labbayk, labbayk lā sharīka laka labbayk, inna al-ḥamda wan-ni'mata laka wal-mulk, lā sharīka lak",
            ur: "لبیک اللہم لبیک، لبیک لا شریک لک لبیک، ان الحمد والنعمۃ لک والملک، لا شریک لک",
          },
          translation: {
            en: "At Your service, Allah, at Your service. At Your service, You have no partner, at Your service. Truly all praise, favour and sovereignty is Yours. You have no partner.",
            ar: "لبيك اللهم لبيك، تلبية الإحرام بالعمرة",
            ms: "Aku memenuhi panggilan-Mu ya Allah, aku memenuhi panggilan-Mu. Aku memenuhi panggilan-Mu, tiada sekutu bagi-Mu, aku memenuhi panggilan-Mu. Sesungguhnya segala pujian, nikmat dan kerajaan adalah milik-Mu. Tiada sekutu bagi-Mu.",
            ur: "حاضر ہوں، اے اللہ میں حاضر ہوں، میں حاضر ہوں تیرا کوئی شریک نہیں، میں حاضر ہوں۔ بیشک تمام تعریفیں تیری ہیں، تمام نعمتیں تیری ہیں، اور بادشاہی تیری ہی ہے، تیرا کوئی شریک نہیں",
          },
          source: "umrah.sources.bukhariMuslim.talbiyah",
          repeatCount: 3,
        },
      },
      {
        id: "ihram-ishtiraat",
        type: "dua",
        titleKey: "umrah.steps.ihram.ishtiraat.title",
        descriptionKey: "umrah.steps.ihram.ishtiraat.description",
        optional: true,
        dua: {
          id: "ishtiraat",
          arabic: "اللَّهُمَّ مَحِلِّي حَيْثُ حَبَسْتَنِي",
          transliteration: {
            en: "Allāhumma maḥillī ḥaythu ḥabastanī",
            ms: "Allāhumma maḥillī ḥaythu ḥabastanī",
            ur: "اللہم محلی حیث حبستنی",
          },
          translation: {
            en: "If anything prevents me, then my place is where You prevented me.",
            ar: "الاشتراط في الإحرام — يقال عند خوف عدم إتمام النسك",
            ms: "Jika ada sesuatu yang menghalangiku maka tempat aku bertahallul adalah di mana Engkau menahanku.",
            ur: "اگر کوئی رکاوٹ مانع ہوا تو میری جگہ وہیں ہے جہاں پر رکاوٹ پیش آئے۔",
          },
          source: "umrah.sources.bukhariMuslim.ishtiraat",
        },
      },
    ],
  },
  {
    id: "tawaf",
    titleKey: "umrah.stages.tawaf.title",
    subtitleKey: "umrah.stages.tawaf.subtitle",
    iconName: "rotate-ccw",
    steps: [
      {
        id: "tawaf-entry",
        type: "dua",
        titleKey: "umrah.steps.tawaf.entry.title",
        descriptionKey: "umrah.steps.tawaf.entry.description",
        dua: {
          id: "masjid-entry-dua",
          arabic:
            "بِسْمِ اللَّهِ وَالصَّلَاةُ وَالسَّلَامُ عَلَى رَسُولِ اللَّهِ، اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ",
          transliteration: {
            en: "Bismillāhi waṣ-ṣalātu was-salāmu 'alā rasūlillāh, Allāhummaftaḥ lī abwāba raḥmatik",
            ms: "Bismillāhi waṣ-ṣalātu was-salāmu 'alā rasūlillāh, Allāhummaftaḥ lī abwāba raḥmatik",
            ur: "بسم اللہ والصلاۃ والسلام علی رسول اللہ، اللہم افتح لی ابواب رحمتک",
          },
          translation: {
            en: "In the name of Allah, and peace and blessings upon the Messenger of Allah. O Allah, open for me the doors of Your mercy.",
            ar: "دعاء دخول المسجد الحرام",
            ms: "Dengan nama Allah, selawat dan salam ke atas Rasulullah. Ya Allah, bukakanlah untukku pintu-pintu rahmat-Mu.",
            ur: "اللہ کے نام سے، اور درود و سلام ہو رسول اللہ پر، اے اللہ! میرے لیے اپنی رحمت کے دروازے کھول دے۔",
          },
          source: "umrah.sources.muslimAbuDawud.entry",
        },
      },
      {
        id: "tawaf-start",
        type: "dua",
        titleKey: "umrah.steps.tawaf.start.title",
        descriptionKey: "umrah.steps.tawaf.start.description",
        audienceNote: {
          men: "umrah.steps.tawaf.start.idtiba",
          afterDua: true,
          menDrawing: UMRAH_NOTE_DRAWING.IDTIBA,
        },
        content: UMRAH_STEP_CONTENT.KAABA_PLAN,
        dua: {
          id: "tawaf-start-dua",
          arabic: "بِسْمِ اللَّهِ وَاللَّهُ أَكْبَرُ",
          transliteration: {
            en: "Bismillāhi wallāhu akbar",
            ms: "Bismillāhi wallāhu akbar",
            ur: "بسم اللہ واللہ اکبر",
          },
          translation: {
            en: "In the name of Allah, and Allah is the Greatest.",
            ar: "بسم الله والله أكبر — يقال عند استلام الحجر الأسود",
            ms: "Dengan nama Allah, dan Allah Maha Besar.",
            ur: "اللہ کے نام سے، اور اللہ سب سے بڑا ہے۔",
          },
          source: "umrah.sources.hisnulMuslim.tawaf",
          narrationKey: "umrah.sources.ibnUmar.tawafStart",
        },
      },
      {
        id: "tawaf-rounds",
        type: "count",
        titleKey: "umrah.steps.tawaf.lap.title",
        descriptionKey: "umrah.steps.tawaf.lap.description",
        counts: UMRAH_COUNTED_RITE.TAWAF,
        // Raml is for the first three rounds.
        audienceNote: { men: "umrah.steps.tawaf.lap.raml" },
        noteThroughLap: 3,
        dua: {
          id: "tawaf-rukn-yamani-dua",
          arabic:
            "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ",
          verse: { surah: 2, from: 201, to: 201, firstWord: 4 },
          transliteration: {
            en: "Rabbanā ātinā fid-dunyā ḥasanatan wa fil-ākhirati ḥasanatan wa qinā 'adhāban-nār",
            ms: "Rabbanā ātinā fid-dunyā ḥasanatan wa fil-ākhirati ḥasanatan wa qinā 'adhāban-nār",
            ur: "ربنا آتنا فی الدنیا حسنۃ وفی الآخرۃ حسنۃ وقنا عذاب النار",
          },
          translation: {
            en: "Our Lord, give us in this world that which is good and in the Hereafter that which is good, and protect us from the punishment of the Fire.",
            ar: "ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار",
            ms: "Wahai Tuhan kami, berilah kami kebaikan di dunia dan kebaikan di akhirat, dan peliharalah kami dari azab neraka.",
            ur: "اے ہمارے رب! ہمیں دنیا میں بھلائی دے اور آخرت میں بھلائی دے اور ہمیں آگ کے عذاب سے بچا۔",
          },
          source: "umrah.sources.baqarahAbuDawud",
        },
      },
      {
        id: "tawaf-checklist",
        type: "checklist",
        titleKey: "umrah.steps.tawaf.complete.title",
        descriptionKey: "umrah.steps.tawaf.complete.description",
        checklistItems: ["umrah.checklist.tawaf.prayer", "umrah.checklist.tawaf.zamzam"],
        deferrable: true,
      },
    ],
  },
  {
    id: "sai",
    titleKey: "umrah.stages.sai.title",
    subtitleKey: "umrah.stages.sai.subtitle",
    iconName: "arrow-left-right",
    steps: [
      {
        id: "sai-safa-start",
        type: "dua",
        titleKey: "umrah.steps.sai.safaStart.title",
        descriptionKey: "umrah.steps.sai.safaStart.description",
        content: UMRAH_STEP_CONTENT.MASA,
        dua: {
          id: "sai-safa-dua",
          arabic:
            "اللهُ أَكْبَرُ، اللهُ أَكْبَرُ، اللهُ أَكْبَرُ، لَا إِلَهَ إِلَّا اللهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، لَا إِلَهَ إِلَّا اللهُ وَحْدَهُ، أَنْجَزَ وَعْدَهُ، وَنَصَرَ عَبْدَهُ، وَهَزَمَ الْأَحْزَابَ وَحْدَهُ",
          transliteration: {
            en: "Allaahu akbar, Allaahu akbar, Allaahu akbar, laa ilaaha il-Allaah, wahdahu, laa shareeka lahu, lahul mulku wa lahul-hamdu wa huwa 'aala kulli shay'in qadeer. Laa ilaaha il-Allaahu wahdahu. Anjaza wa'dahu, wa nasara 'abdahu, wa hazamal-ahzaaba wahdahu.",
            ms: "Allahu akbar, Allahu akbar, Allahu akbar, laa ilaha illallah wahdahu laa syarikalah, lahul mulku wa lahul hamdu wa huwa 'ala kulli syai'in qadir. Laa ilaaha illallahu wahdah, anjaza wa'dah, wa nashara 'abdah, wa hazamal ahzaba wahdah.",
            ur: "اللہ اکبر، اللہ اکبر، اللہ اکبر، لا الہ الا اللہ وحدہ لا شریک لہ، لہ الملک ولہ الحمد، وہو علی کل شیء قدیر، لا الہ الا اللہ وحدہ، انجز وعدہ، ونصر عبدہ، وہزم الاحزاب وحدہ",
          },
          translation: {
            en: "Allah is the greatest; Allah is the greatest; Allah is the greatest. There is no deity except Allah, alone, without any partners. To Him belongs the dominion and all praise, and He is over all things omnipotent. There is no deity except Allah alone; He fulfilled His promise, gave victory to His servant, and defeated the confederates alone.",
            ar: "الله أكبر، الله أكبر، الله أكبر، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد، وهو على كل شيء قدير، لا إله إلا الله وحده، أنجز وعده، ونصر عبده، وهزم الأحزاب وحده",
            ms: "Ketika Rasulullah s.a.w. mendaki Safa atau Marwah, baginda menghadap ke kiblat dan berkata: \"Allahu akbar, Allahu akbar, Allahu akbar, laa ilaha illallah wahdahu laa syarikalah, lahul mulku wa lahul hamdu wa huwa 'ala kulli syai'in qadir. Laa ilaaha illallahu wahdah, anjaza wa'dah, wa nashara 'abdah, wa hazamal ahzaba wahdah.\" Kemudian baginda berdoa apa yang dikehendaki, mengulanginya, berdoa, mengulanginya kemudian melaksanakan sai.",
            ur: 'جب آپ صفا یا مروہ پر چڑھتے تو قبلہ رو ہو کر فرماتے: "الله أكبر الله أكبر الله أكبر، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد، وهو على كلِّ شيء قدير، لا إله إلا الله وحده، أنجز وعده، ونصر عبده، وهزم الأحزاب وحده" پھر اپنے رب سے جو چاہتے دعا کرتے۔ اس کو پھر دہراتے اور جو چاہتے دعا کرتے، اس کو پھر دہراتے اور پھر سعی کے لیے چل پڑتے۔',
          },
          source: "umrah.sources.muslim.safa",
        },
      },
      {
        id: "sai-laps",
        type: "count",
        titleKey: "umrah.steps.sai.lap.title",
        counts: UMRAH_COUNTED_RITE.SAI,
        // Every lap passes the two green markers.
        audienceNote: { men: "umrah.steps.sai.lap.pace" },
        dua: {
          id: "sai-general-dua",
          arabic:
            "اللهُ أَكْبَرُ، اللهُ أَكْبَرُ، اللهُ أَكْبَرُ، لَا إِلَهَ إِلَّا اللهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، لَا إِلَهَ إِلَّا اللهُ وَحْدَهُ، أَنْجَزَ وَعْدَهُ، وَنَصَرَ عَبْدَهُ، وَهَزَمَ الْأَحْزَابَ وَحْدَهُ",
          transliteration: {
            en: "Allaahu akbar, Allaahu akbar, Allaahu akbar, laa ilaaha il-Allaah, wahdahu, laa shareeka lahu, lahul mulku wa lahul-hamdu wa huwa 'aala kulli shay'in qadeer. Laa ilaaha il-Allaahu wahdahu. Anjaza wa'dahu, wa nasara 'abdahu, wa hazamal-ahzaaba wahdahu.",
            ms: "Allahu akbar, Allahu akbar, Allahu akbar, laa ilaha illallah wahdahu laa syarikalah, lahul mulku wa lahul hamdu wa huwa 'ala kulli syai'in qadir. Laa ilaaha illallahu wahdah, anjaza wa'dah, wa nashara 'abdah, wa hazamal ahzaba wahdah.",
            ur: "اللہ اکبر، اللہ اکبر، اللہ اکبر، لا الہ الا اللہ وحدہ لا شریک لہ، لہ الملک ولہ الحمد، وہو علی کل شیء قدیر، لا الہ الا اللہ وحدہ، انجز وعدہ، ونصر عبدہ، وہزم الاحزاب وحدہ",
          },
          translation: {
            en: "Allah is the greatest; Allah is the greatest; Allah is the greatest. There is no deity except Allah, alone, without any partners. To Him belongs the dominion and all praise, and He is over all things omnipotent. There is no deity except Allah alone; He fulfilled His promise, gave victory to His servant, and defeated the confederates alone.",
            ar: "الله أكبر، الله أكبر، الله أكبر، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد، وهو على كل شيء قدير، لا إله إلا الله وحده، أنجز وعده، ونصر عبده، وهزم الأحزاب وحده",
            ms: "Ketika Rasulullah s.a.w. mendaki Safa atau Marwah, baginda menghadap ke kiblat dan berkata: \"Allahu akbar, Allahu akbar, Allahu akbar, laa ilaha illallah wahdahu laa syarikalah, lahul mulku wa lahul hamdu wa huwa 'ala kulli syai'in qadir. Laa ilaaha illallahu wahdah, anjaza wa'dah, wa nashara 'abdah, wa hazamal ahzaba wahdah.\" Kemudian baginda berdoa apa yang dikehendaki, mengulanginya, berdoa, mengulanginya kemudian melaksanakan sai.",
            ur: 'جب آپ صفا یا مروہ پر چڑھتے تو قبلہ رو ہو کر فرماتے: "الله أكبر الله أكبر الله أكبر، لا إله إلا الله وحده لا شريك له، له الملك وله الحمد، وهو على كلِّ شيء قدير، لا إله إلا الله وحده، أنجز وعده، ونصر عبده، وهزم الأحزاب وحده" پھر اپنے رب سے جو چاہتے دعا کرتے۔ اس کو پھر دہراتے اور جو چاہتے دعا کرتے، اس کو پھر دہراتے اور پھر سعی کے لیے چل پڑتے۔',
          },
          source: "umrah.sources.muslim.sai",
        },
      },
      {
        id: "sai-complete",
        type: "instruction",
        titleKey: "umrah.steps.sai.complete.title",
        descriptionKey: "umrah.steps.sai.complete.description",
        content: UMRAH_STEP_CONTENT.OPEN_DUA,
      },
    ],
  },
  {
    id: "tahallul",
    titleKey: "umrah.stages.tahallul.title",
    subtitleKey: "umrah.stages.tahallul.subtitle",
    iconName: "scissors",
    steps: [
      {
        id: "tahallul-barber",
        type: "instruction",
        titleKey: "umrah.steps.tahallul.barber.title",
        descriptionKey: "umrah.steps.tahallul.barber.description",
      },
      {
        id: "tahallul-haircut",
        type: "instruction",
        titleKey: "umrah.steps.tahallul.instruction.title",
        audienceDescription: {
          men: "umrah.steps.tahallul.instruction.men",
          women: "umrah.steps.tahallul.instruction.women",
        },
        content: UMRAH_STEP_CONTENT.HAIR,
      },
      {
        id: "tahallul-checklist",
        type: "checklist",
        titleKey: "umrah.steps.tahallul.complete.title",
        descriptionKey: "umrah.steps.tahallul.complete.description",
        checklistItems: ["umrah.checklist.tahallul.haircut"],
      },
    ],
  },
];

/** From this many days since the last step, the guide asks how to go on. */
export const LONG_ABSENCE_DAYS = 3;

/** From this many hours since the last step, the resume card says how long ago it was. */
export const UMRAH_AWAY_HOURS = 1;

/** Dates and hours of an Umrah are kept and shown in Makkah time. */
export const UMRAH_TIME_ZONE = "Asia/Riyadh";

/** Hours a rite's open visit may run before the guide asks if it ended earlier. */
export const UMRAH_TOO_LONG_HOURS = {
  [UMRAH_TIMED_RITE.TAWAF]: 3,
  [UMRAH_TIMED_RITE.SAI]: 2,
  [UMRAH_TIMED_RITE.TAHALLUL]: 4,
} as const satisfies Record<TimedRite, number>;

/** Minutes one screen-reader swipe moves a time stepper; the buttons move 1. */
export const READER_STEP_MINUTES = 5;

/** The timed rites, in order. */
export const UMRAH_TIMED_RITES: readonly TimedRite[] = Object.values(UMRAH_TIMED_RITE);

/** The rites counted lap by lap, typed as timed rites for lookups. */
export const UMRAH_COUNTED_RITES: readonly TimedRite[] = Object.values(UMRAH_COUNTED_RITE);

/** The audiences in the order every picker lists them. */
export const UMRAH_AUDIENCE_ORDER = Object.values(UMRAH_AUDIENCE);

/** Each audience's name and what the guide shows for it. */
export const UMRAH_AUDIENCE_TEXT = {
  [UMRAH_AUDIENCE.MAN]: { title: "umrah.audience.man", detail: "umrah.audience.manDetail" },
  [UMRAH_AUDIENCE.WOMAN]: { title: "umrah.audience.woman", detail: "umrah.audience.womanDetail" },
  [UMRAH_AUDIENCE.BOTH]: { title: "umrah.audience.both", detail: "umrah.audience.bothDetail" },
} as const;
