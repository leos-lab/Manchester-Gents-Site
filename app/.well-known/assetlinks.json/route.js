import { assetLinks, linkFile } from '@/lib/appLinks';
import { requestHost, stageFromHost } from '@/lib/stage';

export const dynamic = 'force-dynamic';

export const GET = (request) => linkFile(assetLinks(stageFromHost(requestHost(request.headers))));
