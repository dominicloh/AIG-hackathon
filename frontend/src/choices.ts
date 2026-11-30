// Answer options used when a patient confirms or corrects a medicine.
export type Key = "dose_amount" | "timing" | "route" | "frequency";
export const NOT_SURE = "__not_sure__";
export const CHOICES: Record<Key, { title: string; label: string; options: string[] }> = {
  dose_amount: { title: "How much each time?", label: "How much", options: ["Half a tablet", "1 tablet", "2 tablets", "1 capsule", "2 capsules"] },
  timing: { title: "When in the day?", label: "When", options: ["In the morning", "At noon", "In the evening", "Before bedtime", "Morning and night", "After meals"] },
  route: { title: "How is it taken?", label: "How", options: ["By mouth", "On the skin", "In the eye", "Under the tongue"] },
  frequency: { title: "How often?", label: "How often", options: ["Once a day", "Twice a day", "3 times a day", "Only when needed"] },
};
