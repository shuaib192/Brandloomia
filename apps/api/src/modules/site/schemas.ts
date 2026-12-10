import { MenuKey, PageSummary, SectionResponse } from '@brandloomia/shared';
import { z } from 'zod';

export {
  CreatePageInput,
  CreateSectionInput,
  ListQuery,
  MenuList,
  MenuResponse,
  OnboardingInput,
  PageDetail,
  PageList,
  PageSummary,
  ReorderInput,
  SectionResponse,
  SectionTypeList,
  SiteResponse,
  UpdateMenuInput,
  UpdatePageInput,
  UpdateSectionInput,
  UpdateSiteInput,
} from '@brandloomia/shared';

export const PageIdParams = z.object({ pageId: z.uuid() });
export const SectionIdParams = z.object({ sectionId: z.uuid() });
export const MenuKeyParams = z.object({ key: MenuKey });
/** Reorder responses: the whole list in its new order. */
export const PageSummaryList = z.object({ items: z.array(PageSummary) }).meta({ id: 'PageSummaryList' });
export const SectionList = z.object({ items: z.array(SectionResponse) }).meta({ id: 'SectionList' });
