import type { MutashabihatGroup, MutashabihatMember } from "@/types/mutashabihat";

// One of a group's similar verses, at its place in the group.
const member = (ord: number): MutashabihatMember => ({
  surahNumber: 2,
  ayahNumber: 255,
  ord,
  text: "",
  page: 42,
  surahNameArabic: "",
  surahNameTransliterated: "",
  highlightSpans: null,
});

// A group of similar verses; the sheets read only how many there are.
export const similarGroup = (size: number): MutashabihatGroup => ({
  id: "g",
  keyword: null,
  rule: null,
  showContext: false,
  curated: true,
  members: Array.from({ length: size }, (_, i) => member(i + 1)),
});
