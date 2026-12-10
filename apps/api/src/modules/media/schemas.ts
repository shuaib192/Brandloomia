import { z } from 'zod';

export {
  CreateUploadInput,
  MediaAssetResponse,
  MediaList,
  MediaListQuery,
  UpdateMediaInput,
  UploadTicket,
} from '@brandloomia/shared';

export const MediaIdParams = z.object({ mediaId: z.uuid() });
