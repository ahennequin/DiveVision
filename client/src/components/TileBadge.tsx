import { Clock, RefreshCw, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { TILE_STATUS_KEY, type TileStatus } from '@/lib/photos';

import { Badge, type BadgeTone } from './Badge';

const LOOK: Record<Exclude<TileStatus, 'enhanced'>, { icon: LucideIcon; tone: BadgeTone }> = {
  queued: { icon: Clock, tone: 'neutral' },
  enhancing: { icon: Sparkles, tone: 'neutral' },
  retrying: { icon: RefreshCw, tone: 'retrying' },
  failed: { icon: TriangleAlert, tone: 'failed' },
};

/** The one badge of a gallery tile (layout G-A): none once enhanced. */
export function TileBadge({ status }: { status: TileStatus }) {
  const { t } = useTranslation();
  if (status === 'enhanced') return null;
  const { icon, tone } = LOOK[status];
  return (
    <Badge icon={icon} tone={tone}>
      {t(TILE_STATUS_KEY[status])}
    </Badge>
  );
}
