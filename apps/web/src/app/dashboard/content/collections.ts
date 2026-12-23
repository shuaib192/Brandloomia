// What each content collection looks like in the editor. Field names and limits follow the
// API's schemas (packages/shared/src/content.ts).
export type FieldKind = "text" | "textarea" | "rich" | "category" | "rating" | "price" | "date" | "email" | "url" | "toggle" | "image";

export interface Field {
  /** API field name; "socials.x" is nested. */
  name: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  max?: number;
  hint?: string;
}

export interface Collection {
  key: string;
  label: string;
  singular: string;
  path: string;
  titleField: string;
  subtitleField?: string;
  categoryPath?: string;
  /** Blog posts publish one by one and aren't reordered. */
  isBlog?: boolean;
  empty: string;
  fields: Field[];
}

export const collections: Collection[] = [
  {
    key: "posts",
    label: "Blog",
    singular: "post",
    path: "/posts",
    titleField: "title",
    subtitleField: "excerpt",
    categoryPath: "/post-categories",
    isBlog: true,
    empty: "Write your first post. It stays a draft until you publish it.",
    fields: [
      { name: "title", label: "Title", kind: "text", required: true, max: 150 },
      { name: "excerpt", label: "Short summary", kind: "textarea", max: 300 },
      { name: "content", label: "Post", kind: "rich", required: true, hint: "Start a new line for a new paragraph." },
      { name: "categoryId", label: "Category", kind: "category" },
      { name: "coverImageId", label: "Cover picture", kind: "image" },
    ],
  },
  {
    key: "services",
    label: "Services",
    singular: "service",
    path: "/services",
    titleField: "name",
    subtitleField: "summary",
    empty: "List what you offer. Services sections on your site show these.",
    fields: [
      { name: "name", label: "Name", kind: "text", required: true, max: 80 },
      { name: "summary", label: "Short summary", kind: "textarea", max: 300 },
      { name: "description", label: "Full description", kind: "rich" },
      { name: "priceMinor", label: "Starting price (NGN)", kind: "price", hint: "Leave empty to show no price." },
      { name: "imageId", label: "Picture", kind: "image" },
      { name: "isPublished", label: "Show on my site", kind: "toggle" },
    ],
  },
  {
    key: "portfolio",
    label: "Portfolio",
    singular: "project",
    path: "/portfolio-items",
    titleField: "title",
    subtitleField: "summary",
    categoryPath: "/portfolio-categories",
    empty: "Add work you're proud of.",
    fields: [
      { name: "title", label: "Title", kind: "text", required: true, max: 150 },
      { name: "summary", label: "Short summary", kind: "textarea", max: 300 },
      { name: "content", label: "Story", kind: "rich" },
      { name: "categoryId", label: "Category", kind: "category" },
      { name: "coverImageId", label: "Cover picture", kind: "image" },
      { name: "clientName", label: "Client", kind: "text", max: 120 },
      { name: "projectUrl", label: "Project link", kind: "url", hint: "Must start with https://" },
      { name: "completedAt", label: "Completed on", kind: "date" },
      { name: "isFeatured", label: "Featured", kind: "toggle" },
      { name: "isPublished", label: "Show on my site", kind: "toggle" },
    ],
  },
  {
    key: "team",
    label: "Team",
    singular: "team member",
    path: "/team-members",
    titleField: "name",
    subtitleField: "role",
    empty: "Introduce the people behind your business.",
    fields: [
      { name: "name", label: "Name", kind: "text", required: true, max: 80 },
      { name: "role", label: "Role", kind: "text", max: 80 },
      { name: "photoId", label: "Photo", kind: "image" },
      { name: "bio", label: "Bio", kind: "textarea", max: 1000 },
      { name: "email", label: "Work email", kind: "email", hint: "Shown publicly." },
      { name: "socials.linkedin", label: "LinkedIn", kind: "url" },
      { name: "socials.instagram", label: "Instagram", kind: "url" },
      { name: "socials.x", label: "X", kind: "url" },
      { name: "isPublished", label: "Show on my site", kind: "toggle" },
    ],
  },
  {
    key: "testimonials",
    label: "Testimonials",
    singular: "testimonial",
    path: "/testimonials",
    titleField: "authorName",
    subtitleField: "quote",
    empty: "Add kind words from real customers.",
    fields: [
      { name: "authorName", label: "Customer name", kind: "text", required: true, max: 80 },
      { name: "authorTitle", label: "Their title", kind: "text", max: 80 },
      { name: "company", label: "Company", kind: "text", max: 80 },
      { name: "quote", label: "What they said", kind: "textarea", required: true, max: 1000 },
      { name: "rating", label: "Rating", kind: "rating" },
      { name: "avatarId", label: "Photo", kind: "image" },
      { name: "isPublished", label: "Show on my site", kind: "toggle" },
    ],
  },
  {
    key: "faqs",
    label: "FAQs",
    singular: "question",
    path: "/faqs",
    titleField: "question",
    subtitleField: "group",
    empty: "Answer the questions customers ask most.",
    fields: [
      { name: "question", label: "Question", kind: "text", required: true, max: 300 },
      { name: "answer", label: "Answer", kind: "rich", required: true },
      { name: "group", label: "Group heading", kind: "text", max: 80 },
      { name: "isPublished", label: "Show on my site", kind: "toggle" },
    ],
  },
];
