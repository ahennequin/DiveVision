import { Clock, RefreshCw, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import type { TileStatus } from '@/lib/photos';

import { Badge, type BadgeTone } from './Badge';

const LOOK: Record<Exclude<TileStatus, 'enhanced'>, { icon: LucideIcon; tone: BadgeTone; key: string }> = {
  queued: { icon: Clock, tone: 'neutral', key: 'status.pending' },
  enhancing: { icon: Sparkles, tone: 'neutral', key: 'status.processing' },
  retrying: { icon: RefreshCw, tone: 'retrying', key: 'status.retrying' },
  failed: { icon: TriangleAlert, tone: 'failed', key: 'status.failed' },
};

/** The one badge of a gallery tile (layout G-A): none once enhanced. */
export function TileBadge({ status }: { status: TileStatus }) {
  const { t } = useTranslation();
  if (status === 'enhanced') return null;
  const { icon, tone, key } = LOOK[status];
  return (
    <Badge icon={icon} tone={tone}>
      {t(key)}
    </Badge>
  );
}
