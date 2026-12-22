import { appleAppSiteAssociation, linkFile } from '@/lib/appLinks';
import { requestHost, stageFromHost } from '@/lib/stage';

export const dynamic = 'force-dynamic';

export const GET = (request) => linkFile(appleAppSiteAssociation(stageFromHost(requestHost(request.headers))));
