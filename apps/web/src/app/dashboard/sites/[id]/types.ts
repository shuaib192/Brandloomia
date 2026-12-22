import type { SectionResponse, SectionType, sectionRegistry } from "@brandloomia/shared";

export type SectionData<T extends SectionType> = (typeof sectionRegistry)[T]["schema"]["_output"];

// The API types `data` as unknown; this pairs each section type with its schema's shape.
export type EditorSection = {
  [T in SectionType]: Omit<SectionResponse, "type" | "data"> & { type: T; data: SectionData<T> };
}[SectionType];
