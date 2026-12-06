import { MIQAT_ID, type MiqatId } from "@/enums/umrah";
import type { MiqatPoint } from "@/types/umrah";

/** Each miqat by its id, so a miqat without its details fails the build. */
const MIQAT_DETAILS: Record<MiqatId, Omit<MiqatPoint, "id">> = {
  [MIQAT_ID.DHUL_HULAYFAH]: {
    nameAr: "ذو الحليفة",
    nameEn: "Dhul Hulayfah",
    alternateNameAr: "أبيار علي",
    alternateNameEn: "Abyar Ali",
    distanceFromMakkahKm: 450,
    originKey: "umrah.prepare.miqat.fromMadinah",
    isInsideMakkah: false,
  },
  [MIQAT_ID.JUHFAH]: {
    nameAr: "الجحفة",
    nameEn: "Al-Juhfah",
    alternateNameAr: "رابغ",
    alternateNameEn: "Rabigh",
    distanceFromMakkahKm: 183,
    originKey: "umrah.prepare.miqat.fromSyria",
    isInsideMakkah: false,
  },
  [MIQAT_ID.YALAMLAM]: {
    nameAr: "يلملم",
    nameEn: "Yalamlam",
    distanceFromMakkahKm: 120,
    originKey: "umrah.prepare.miqat.fromYemen",
    isInsideMakkah: false,
  },
  [MIQAT_ID.QARN_AL_MANAZIL]: {
    nameAr: "قرن المنازل",
    nameEn: "Qarn al-Manazil",
    alternateNameAr: "السيل الكبير",
    alternateNameEn: "Al-Sayl al-Kabir",
    distanceFromMakkahKm: 75,
    originKey: "umrah.prepare.miqat.fromNajd",
    isInsideMakkah: false,
  },
  [MIQAT_ID.DHAT_IRQ]: {
    nameAr: "ذات عرق",
    nameEn: "Dhat Irq",
    distanceFromMakkahKm: 100,
    originKey: "umrah.prepare.miqat.fromIraq",
    isInsideMakkah: false,
  },
  [MIQAT_ID.TANIM]: {
    nameAr: "مسجد عائشة",
    nameEn: "Masjid Aisha",
    alternateNameAr: "التنعيم",
    alternateNameEn: "Tan'im",
    distanceFromMakkahKm: 8,
    originKey: "umrah.prepare.miqat.fromInside",
    isInsideMakkah: true,
  },
};

/** The miqats, in the order the finder lists them. */
export const MIQAT_POINTS: readonly MiqatPoint[] = Object.values(MIQAT_ID).map((id) => ({
  id,
  ...MIQAT_DETAILS[id],
}));
